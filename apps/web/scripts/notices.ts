/**
 * Third-party notices.
 *
 * As an Astro integration: collects every npm package whose code or assets end
 * up in the shipped site, checks each license against an allowlist (failing the
 * build otherwise) and writes dist/THIRD_PARTY.md in the standard layout (Software,
 * Fonts, Data and services, License texts).
 * Shipped = client JS chunks + emitted assets (CSS, fonts, images) of every
 * build environment; server-side prerender chunks never reach visitors.
 *
 * As a script (`node scripts/notices.ts --check | --update`): compares the
 * generated file with THIRD_PARTY.md at the repository root, or copies it there.
 */
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import type { Plugin } from 'vite';

export const NOTICES_FILE = 'THIRD_PARTY.md';

export interface ExtraNotice {
  name: string;
  label?: string;
  /** What the material is used for (the "Used for" cell). */
  use?: string;
  version?: string;
  license: string;
  homepage?: string;
  text: string;
}

export interface Service {
  name: string;
  url?: string;
  use: string;
  terms: string;
  termsUrl?: string;
}

export interface PageParts {
  /** Package names listed under Fonts instead of Software. */
  fonts?: string[];
  /** Markdown paragraph under the Fonts table. */
  fontsNote?: string;
  services?: Service[];
  /** Statements a provider requires verbatim, one per bullet. */
  requiredNotices?: string[];
}

export interface NoticesOptions extends PageParts {
  /** SPDX identifiers that may ship. */
  allow: string[];
  /** Packages that ship without appearing as bundle files (inlined runtimes, generated CSS). */
  alwaysInclude?: string[];
  /** Friendly name and "used for" phrase for the tables, by package name. */
  labels?: Record<string, { name: string; use: string }>;
  /** Non-npm material (ported algorithms, data, etc.). */
  extras?: ExtraNotice[];
}

export interface PackageInfo {
  name: string;
  label?: string;
  use?: string;
  version: string;
  license: string;
  homepage: string;
  text: string;
}

const LICENSE_FILE = /^(licen[cs]e|copying|notice|ofl)([.-].*)?$/i;
const IN_NODE_MODULES = /[\\/]node_modules[\\/]/;

function findPackageRoot(file: string): string | undefined {
  let dir = dirname(file);
  for (let i = 0; i < 16; i++) {
    const pj = join(dir, 'package.json');
    if (existsSync(pj)) {
      try {
        const json = JSON.parse(readFileSync(pj, 'utf8')) as { name?: string; version?: string };
        if (json.name && json.version) return dir;
      } catch {
        // keep walking
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

function cleanUrl(raw: string): string {
  return raw
    .replace(/^git\+/, '')
    .replace(/^github:/, 'https://github.com/')
    .replace(/^git:\/\//, 'https://')
    .replace(/\.git$/, '');
}

function readPackage(root: string): PackageInfo {
  const json = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    license?: string | { type?: string };
    homepage?: string;
    repository?: string | { url?: string };
  };
  const license =
    typeof json.license === 'string' ? json.license : (json.license?.type ?? 'UNKNOWN');
  const repo = typeof json.repository === 'string' ? json.repository : json.repository?.url;
  const homepage = cleanUrl(json.homepage ?? repo ?? `https://www.npmjs.com/package/${json.name}`);
  const text = readdirSync(root)
    .filter((f) => LICENSE_FILE.test(f))
    .sort()
    .map((f) => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n').trim())
    .join('\n\n');
  return { name: json.name, version: json.version, license, homepage, text };
}

/** Tiny SPDX expression evaluator: OR, AND, parentheses, trailing "+". */
export function licenseAllowed(expr: string, allow: ReadonlySet<string>): boolean {
  const tokens = expr.replace(/[()]/g, ' $& ').trim().split(/\s+/);
  let pos = 0;
  const primary = (): boolean => {
    const tok = tokens[pos++];
    if (tok === '(') {
      const v = or();
      pos++; // ')'
      return v;
    }
    return tok !== undefined && allow.has(tok.replace(/\+$/, ''));
  };
  const and = (): boolean => {
    let v = primary();
    while (tokens[pos] === 'AND') {
      pos++;
      v = primary() && v;
    }
    return v;
  };
  const or = (): boolean => {
    let v = and();
    while (tokens[pos] === 'OR') {
      pos++;
      v = and() || v;
    }
    return v;
  };
  return or();
}

const cell = (s: string) => s.replace(/\|/g, '\\|');

const LICENSE_NAMES: Record<string, string> = {
  MIT: 'MIT License',
  ISC: 'ISC License',
  'OFL-1.1': 'SIL Open Font License 1.1',
  'Apache-2.0': 'Apache License 2.0',
  'MPL-2.0': 'Mozilla Public License 2.0',
  'BSD-3-Clause': 'BSD 3-Clause License',
};

/** The first copyright holder named in a license text, without years or "All rights reserved". */
function copyrightHolder(text: string): string {
  // A real notice reads "Copyright (c) ..." or "Copyright 2020 ...", not the word in license boilerplate.
  const line = text.split('\n').find((l) => /copyright\s*(\(c\)|©|\d{4})/i.test(l));
  if (!line) return '';
  const holder = (
    line
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^.*?copyright\s*/i, '')
      .replace(/^(\(c\)|©)\s*/i, '')
      .replace(/^[\d\s,\-–]+(present,?)?\s*/i, '')
      .replace(/^by\s+/i, '')
      .replace(/\s*all rights reserved\.?/i, '')
      .split(/\s\(|;/)[0] ?? ''
  )
    .replace(/(?<!\b(?:Inc|Corp|Co|al))\.\s*$/, '')
    .trim();
  return holder.length > 60 ? `${holder.slice(0, 57).trim()}...` : holder;
}

const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

export function renderNotices(
  packages: PackageInfo[],
  extras: ExtraNotice[],
  page: PageParts = {},
): string {
  const fonts = new Set(page.fonts ?? []);
  const entries = [...packages, ...extras].sort((a, b) =>
    (a.label ?? a.name).localeCompare(b.label ?? b.name, 'en'),
  );
  const title = (e: ExtraNotice) =>
    e.homepage ? `[${cell(e.label ?? e.name)}](${e.homepage})` : cell(e.label ?? e.name);
  const software = entries
    .filter((e) => !fonts.has(e.name))
    .map((e) => `| ${title(e)} | ${cell(e.use ?? '')} | ${cell(e.license)} |`);
  const fontRows = entries
    .filter((e) => fonts.has(e.name))
    .map(
      (e) =>
        `| ${cell(e.label ?? e.name)} | ${cell(e.license)} | ${e.homepage ? `[${host(e.homepage)}](${e.homepage})` : ''} |`,
    );
  const services = (page.services ?? []).map(
    (s) =>
      `| ${s.url ? `[${cell(s.name)}](${s.url})` : cell(s.name)} | ${cell(s.use)} | ${s.termsUrl ? `[${cell(s.terms)}](${s.termsUrl})` : cell(s.terms)} |`,
  );
  // One collapsed block per distinct license text, naming every package it covers.
  const groups = new Map<string, { license: string; names: string[] }>();
  for (const e of entries) {
    const text = e.text || `This package includes no license file. License: ${e.license}.`;
    const g = groups.get(text) ?? { license: e.license, names: [] };
    g.names.push(`${e.name}${e.version ? ` ${e.version}` : ''}`);
    groups.set(text, g);
  }
  // The title is the license name; when several blocks share a name, the first copyright holder tells them apart.
  const nameOf = (license: string) => LICENSE_NAMES[license] ?? license;
  const sameName = new Map<string, number>();
  for (const g of groups.values())
    sameName.set(nameOf(g.license), (sameName.get(nameOf(g.license)) ?? 0) + 1);
  const titleOf = (text: string, g: { license: string; names: string[] }) => {
    const name = nameOf(g.license);
    if ((sameName.get(name) ?? 0) < 2) return name;
    return `${name}: ${copyrightHolder(text) || g.names[0]}`;
  };
  const texts = [...groups].map(([text, g]) =>
    [
      '<details>',
      `<summary>${titleOf(text, g)}</summary>`,
      '',
      '````text',
      text,
      '````',
      '',
      '</details>',
    ].join('\n'),
  );
  const section = (heading: string, ...body: string[][]) =>
    body.flat().length ? ['', `## ${heading}`, '', ...body.flat()] : [];
  return [
    '# Third-party material',
    '',
    'Xtraplaytion includes or relies on the third-party material listed here. Each item stays under its own license, and the KFA Source-Available License does not apply to it. The software, fonts and license texts below are generated from the files the website actually ships.',
    ...section(
      'Required notices',
      (page.requiredNotices ?? []).map((n) => `- ${n}`),
    ),
    ...section(
      'Software',
      software.length ? ['| Name | Used for | License |', '| --- | --- | --- |', ...software] : [],
    ),
    ...section(
      'Fonts',
      fontRows.length ? ['| Font | License | Source |', '| --- | --- | --- |', ...fontRows] : [],
      page.fontsNote ? ['', page.fontsNote] : [],
    ),
    ...section(
      'Data and services',
      services.length ? ['| Name | Used for | Terms |', '| --- | --- | --- |', ...services] : [],
    ),
    ...section('License texts', [texts.join('\n\n')]),
    '',
  ].join('\n');
}

export function thirdPartyNotices(options: NoticesOptions): AstroIntegration {
  const allow = new Set(options.allow);
  const roots = new Set<string>();

  const collector: Plugin = {
    name: 'xp-third-party-notices',
    apply: 'build',
    generateBundle(_out, bundle) {
      const env = this.environment;
      const add = (id: string) => {
        const abs = resolve(env.config.root, id.replace(/^\0/, '').replace(/[?#].*$/, ''));
        if (!IN_NODE_MODULES.test(abs)) return;
        const root = findPackageRoot(abs);
        if (root) roots.add(realpathSync(root));
      };
      for (const item of Object.values(bundle)) {
        if (item.type === 'asset') {
          for (const f of item.originalFileNames) add(f);
        } else if (env.name === 'client') {
          for (const id of Object.keys(item.modules)) add(id);
        }
      }
    },
  };

  return {
    name: 'xp-third-party-notices',
    hooks: {
      'astro:config:setup': ({ updateConfig, command }) => {
        if (command === 'build') updateConfig({ vite: { plugins: [collector] } });
      },
      'astro:build:done': ({ dir, logger }) => {
        for (const name of options.alwaysInclude ?? []) {
          const pj = join(process.cwd(), 'node_modules', name, 'package.json');
          if (!existsSync(pj)) throw new Error(`Notices: cannot find package ${name}`);
          roots.add(realpathSync(dirname(pj)));
        }
        const byKey = new Map<string, PackageInfo>();
        for (const root of roots) {
          const info = readPackage(root);
          const label = options.labels?.[info.name];
          byKey.set(
            `${info.name}@${info.version}`,
            label ? { ...info, label: label.name, use: label.use } : info,
          );
        }
        const packages = [...byKey.values()];
        const bad = packages.filter((p) => !licenseAllowed(p.license, allow));
        if (bad.length) {
          throw new Error(
            `Disallowed licenses in shipped files: ${bad.map((p) => `${p.name}@${p.version} (${p.license})`).join(', ')}`,
          );
        }
        writeFileSync(
          join(fileURLToPath(dir), NOTICES_FILE),
          renderNotices(packages, options.extras ?? [], options),
        );
        logger.info(`${NOTICES_FILE}: ${packages.length + (options.extras?.length ?? 0)} entries`);
      },
    },
  };
}

// CLI: node scripts/notices.ts --check | --update
if (import.meta.main) {
  const generated = fileURLToPath(new URL(`../dist/${NOTICES_FILE}`, import.meta.url));
  const committed = fileURLToPath(new URL(`../../../${NOTICES_FILE}`, import.meta.url));
  const norm = (s: string) => s.replace(/\r\n/g, '\n');
  if (!existsSync(generated)) {
    console.error('No generated notices found. Run `pnpm build` first.');
    process.exit(1);
  }
  if (process.argv.includes('--update')) {
    copyFileSync(generated, committed);
    console.log(`${NOTICES_FILE} updated.`);
  } else if (
    !existsSync(committed) ||
    norm(readFileSync(committed, 'utf8')) !== norm(readFileSync(generated, 'utf8'))
  ) {
    console.error(`${NOTICES_FILE} is out of date. Run \`pnpm build && pnpm notices:update\`.`);
    process.exit(1);
  } else {
    console.log(`${NOTICES_FILE} is up to date.`);
  }
}
