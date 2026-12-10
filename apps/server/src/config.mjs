import {resolve} from 'node:path';
import { isIP } from 'node:net';
function endpoint(raw, protocols, label) {
  if (!raw) return '';
  const url = new URL(raw);
  if (!protocols.includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error(`Invalid ${label} URL`);
  return url.href.replace(/\/$/, '');
}

export function readConfig(env = process.env) {
  const corebarHost = env.COREBAR_HOST ?? '';
  if (corebarHost && isIP(corebarHost) !== 4) throw new Error('Invalid COREBAR_HOST');
  const port = Number(env.PORT ?? 3140);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');
  return { port, corebarHost, nativeProjectFile: env.NATIVE_PROJECT_FILE ? resolve(env.NATIVE_PROJECT_FILE) : '',
    truenas: { url: endpoint(env.TRUENAS_URL, ['wss:'], 'TrueNAS'), key: env.TRUENAS_API_KEY ?? '', name: env.TRUENAS_NAME || 'TrueNAS', sensor: env.TRUENAS_SENSOR ?? '' },
  };
}
