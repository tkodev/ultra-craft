import { isIP } from 'node:net';
import { discoverCorebar } from './corebar.ts';
import { connectCorebar } from './corebar-session.ts';
import type { CorebarSession } from './corebar-session.ts';
import { isRecord } from './record.ts';

interface SavedPairing {
  host: string;
  serialNo: string;
  token: string;
}

type InspectionSession = Pick<CorebarSession, 'authenticate' | 'request' | 'close'>;
interface InspectionDependencies {
  discover?: (host: string) => Promise<Pick<Awaited<ReturnType<typeof discoverCorebar>>, 'serialNo' | 'advertisedTcpPort' | 'version'>>;
  connect?: (host: string, options: { port: number }) => Promise<InspectionSession>;
}

function inventory(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > 2000 || !value.every(isRecord)) throw new Error('Invalid inventory');
  return value;
}
function text(value: unknown) {
  if (typeof value !== 'string' || value.length > 512) throw new Error('Invalid inventory field');
  return value;
}
function boolean(value: unknown) {
  if (typeof value !== 'boolean') throw new Error('Invalid inventory flag');
  return value;
}

// Explicit read operations only. None provides a restorable profile backup.
export async function inspectCorebar(saved: SavedPairing, { discover = discoverCorebar, connect = connectCorebar }: InspectionDependencies = {}) {
  if (!saved || isIP(saved.host) !== 4 || typeof saved.serialNo !== 'string' || !saved.serialNo
      || typeof saved.token !== 'string' || !saved.token) throw new Error('Invalid saved pairing');
  const device = await discover(saved.host);
  if (device.serialNo !== saved.serialNo) throw new Error('CoreBAR identity changed; inspection stopped');
  const session = await connect(saved.host, { port: device.advertisedTcpPort });
  try {
    await session.authenticate(saved.token);
    type Section = 'profiles' | 'modules' | 'apps';
    const errors: { section: Section; message: string }[] = [];
    async function read<T>(section: Section, act: number, data: unknown, sanitize: (response: unknown) => T) {
      try { return sanitize((await session.request(act, data)).data); }
      catch {
        errors.push({ section, message: 'Read failed or returned an unsupported shape' });
        return null;
      }
    }
    return {
      format: 'ultra-craft-inspection', version: 1, observedAt: new Date().toISOString(),
      firmware: device.version, authenticated: true, restorableBackup: false, deploymentReady: false,
      profiles: await read('profiles', 30710, null, data => inventory(data).map(item => ({ name: text(item.label) }))),
      modules: await read('modules', 30730, [], data => inventory(data).map(item => ({ online: boolean(item.online) }))),
      apps: await read('apps', 30740, { type: 'APP_LIST', value: 'ALL' }, data => inventory(data).map(item => ({
        name: text(item.appName), application: text(item.application), version: text(item.versionName),
        allowProfile: boolean(item.allowProfile), configurable: boolean(item.config),
      }))),
      errors,
    };
  } finally { session.close(); }
}
