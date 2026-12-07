import { isIP } from 'node:net';
import { discoverCorebar } from './corebar.mjs';
import { connectCorebar } from './corebar-session.mjs';

function array(value) {
  if (!Array.isArray(value) || value.length > 2000 || value.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
    throw new Error('Invalid inventory');
  }
  return value;
}
function text(value) {
  if (typeof value !== 'string' || value.length > 512) throw new Error('Invalid inventory field');
  return value;
}
function boolean(value) {
  if (typeof value !== 'boolean') throw new Error('Invalid inventory flag');
  return value;
}

// Explicit read operations only. None provides a restorable profile backup.
export async function inspectCorebar(saved, { discover = discoverCorebar, connect = connectCorebar } = {}) {
  if (!saved || isIP(saved.host) !== 4 || typeof saved.serialNo !== 'string' || !saved.serialNo
      || typeof saved.token !== 'string' || !saved.token) throw new Error('Invalid saved pairing');
  const device = await discover(saved.host);
  if (device.serialNo !== saved.serialNo) throw new Error('CoreBAR identity changed; inspection stopped');
  const session = await connect(saved.host, { port: device.advertisedTcpPort });
  try {
    await session.authenticate(saved.token);
    const report = {
      format: 'ultra-craft-inspection', version: 1, observedAt: new Date().toISOString(),
      firmware: device.version, authenticated: true, restorableBackup: false, deploymentReady: false,
      profiles: null, modules: null, apps: null, errors: [],
    };
    const reads = [
      ['profiles', 30710, null, data => array(data).map(item => ({ name: text(item.label) }))],
      ['modules', 30730, [], data => array(data).map(item => ({ online: boolean(item.online) }))],
      ['apps', 30740, { type: 'APP_LIST', value: 'ALL' }, data => array(data).map(item => ({
        name: text(item.appName), application: text(item.application), version: text(item.versionName),
        allowProfile: boolean(item.allowProfile), configurable: boolean(item.config),
      }))],
    ];
    for (const [key, act, data, sanitize] of reads) {
      try { report[key] = sanitize((await session.request(act, data)).data); }
      catch { report.errors.push({ section: key, message: 'Read failed or returned an unsupported shape' }); }
    }
    return report;
  } finally { session.close(); }
}
