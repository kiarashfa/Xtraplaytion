// Cloud save settings of this app. The cloud code itself is shared (types.ts, engine.ts, ...).
// Keep this file small: pages that only show the dot import it. Never rename the file or the
// keys: visitors who connected a cloud already have saves and settings under these names.

import { url } from '../url.ts';
import type { CloudConfig } from './types.ts';

export const SAVE_FILE_NAME = 'xtraplaytion-save.json';
/** The largest save the cloud accepts (characters). */
export const MAX_SAVE = 100 * 1024 * 1024;

export const cloudConfig: CloudConfig = {
  fileName: SAVE_FILE_NAME,
  keys: { cloud: 'xp-cloud', changed: 'xp-changed', pkce: 'xp-dropbox-pkce' },
  events: { cloud: 'xp:cloud', changed: 'xp:changed' },
  googleClientId: import.meta.env.PUBLIC_GOOGLE_CLIENT_ID ?? '',
  dropboxAppKey: import.meta.env.PUBLIC_DROPBOX_APP_KEY ?? '',
  redirectUri: () => new URL(url('user/'), location.origin).href,
  maxBytes: MAX_SAVE,
};
