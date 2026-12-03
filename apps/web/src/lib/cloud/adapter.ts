// What this app saves to the cloud and how a cloud copy is merged in: the save file
// (lib/account/save.ts). Loaded on demand with the cloud code.

import {
  exportSave,
  importSave,
  nothingNew,
  parseSave,
  type MergeSummary,
} from '../account/save.ts';
import { CloudError } from './errors.ts';
import type { CloudAdapter } from './types.ts';

export const adapter: CloudAdapter<MergeSummary> = {
  async exportText() {
    return (await exportSave()).text;
  },
  async importText(text) {
    const parsed = parseSave(text);
    if (typeof parsed === 'string')
      throw new CloudError('unreadable', { params: { reason: parsed } });
    const summary = await importSave(parsed.save);
    return { imported: nothingNew(summary) ? null : summary };
  },
};
