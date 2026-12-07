const statuses = new Set(['NOT_INSTALLED', 'DOWNLOADING', 'INSTALLING', 'INSTALLED', 'FAIL']);
const packagePattern = /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

function validatePackage(packageName) {
  if (typeof packageName !== 'string' || packageName.length > 200 || !packagePattern.test(packageName)) throw new Error('Invalid app package');
}
function publicStatus(data) {
  if (!data || !statuses.has(data.status)) throw new Error('Invalid app status');
  const status = { status: data.status };
  if (data.status === 'INSTALLED') {
    if (!Number.isSafeInteger(data.versionCode) || data.versionCode < 0 || typeof data.versionName !== 'string' || data.versionName.length > 100) throw new Error('Invalid installed version');
    status.versionCode = data.versionCode; status.versionName = data.versionName;
  }
  return status;
}

export function createCorebarAppInstaller({ device, timeoutMs = 180000, pollMs = 2000 }) {
  let active = false;
  async function inspect(packageName, { serialNo } = {}) {
    validatePackage(packageName);
    return device.withSession(async session => {
      const response = await session.request(30600, { type: 0, appType: 100, packageName });
      return publicStatus(response.data);
    }, { serialNo });
  }
  async function install({ packageName, versionCode, versionName, serialNo }, onProgress = () => {}) {
    validatePackage(packageName);
    if (!Number.isSafeInteger(versionCode) || versionCode < 0 || typeof versionName !== 'string' || !versionName || versionName.length > 100) throw new Error('Invalid requested app version');
    if (active) throw new Error('App installation already in progress');
    active = true;
    let sent = false;
    const notify = state => { try { onProgress({ packageName, ...state }); } catch { /* Observer failures must not interrupt installation. */ } };
    try {
      const terminal = await device.withSession(async session => {
        const before = publicStatus((await session.request(30600, { type: 0, appType: 100, packageName })).data);
        if (['INSTALLING', 'DOWNLOADING'].includes(before.status)) throw new Error('Device is already processing this app');
        let finish, settled = false, timer, pollTimer, unsubscribe = () => {}, polling;
        const completion = new Promise(resolve => { finish = result => { if (!settled) { settled = true; resolve(result); } }; });
        const poll = () => {
          if (settled) return;
          polling = session.request(30600, { type: 0, appType: 100, packageName }).then(response => {
            const state = publicStatus(response.data);
            if (['INSTALLING', 'DOWNLOADING'].includes(state.status)) notify({ state: state.status.toLowerCase() });
            // Installed inventory alone cannot prove a same-version reinstall completed.
          }).catch(() => finish('uncertain')).finally(() => {
            if (!settled) pollTimer = setTimeout(poll, pollMs);
          });
        };
        try {
          unsubscribe = session.subscribe(message => {
            if (!sent || settled || message.act !== 30601 || message.code !== 200 || message.data?.packageName !== packageName) return;
            const { type, result } = message.data;
            if (type === 'STATUS' && statuses.has(result)) {
              if (result === 'INSTALLED') finish('installed');
              else if (result === 'FAIL') finish('failed');
              else if (['DOWNLOADING', 'INSTALLING'].includes(result)) notify({ state: result.toLowerCase() });
            } else if (['DOWNLOAD', 'INSTALL'].includes(type) && Number.isInteger(result) && result >= 0 && result <= 100) {
              notify({ state: type === 'DOWNLOAD' ? 'downloading' : 'installing', progress: result });
            }
          });
          timer = setTimeout(() => finish('uncertain'), timeoutMs);
          sent = true; notify({ state: 'starting' });
          const acknowledgement = session.request(30600, { type: 1, appType: 100, packageName });
          // Progress can precede the acknowledgement; neither it nor code 200 means installed.
          await acknowledgement.catch(() => finish('uncertain'));
          if (!settled) pollTimer = setTimeout(poll, pollMs);
          return await completion;
        } finally {
          settled = true; clearTimeout(timer); clearTimeout(pollTimer); unsubscribe();
          await polling;
        }
      }, { serialNo });
      if (terminal !== 'installed') return { state: terminal, packageName,
        message: terminal === 'failed' ? 'CoreBAR reported installation failure. Check the installed version before retrying.' : 'Installation outcome is unknown. Reconnect and check the installed version before retrying.' };
      const installed = await inspect(packageName, { serialNo });
      if (installed.status !== 'INSTALLED' || installed.versionCode !== versionCode || installed.versionName !== versionName) {
        return { state: 'uncertain', packageName, observed: installed, message: 'CoreBAR finished an installation, but its version differs from the reviewed catalog entry.' };
      }
      return { state: 'installed', packageName, versionCode: installed.versionCode, versionName: installed.versionName,
        message: 'Installed version verified after reconnecting.' };
    } catch {
      return { state: sent ? 'uncertain' : 'failed', packageName,
        message: sent ? 'Installation outcome is unknown. Reconnect and check the installed version before retrying.' : 'Installation did not start. Check CoreBAR connection and any active install.' };
    } finally { active = false; }
  }
  async function uninstall({ packageName, serialNo }) {
    validatePackage(packageName);
    if (active) throw new Error('App operation already in progress');
    active = true;
    let sent = false;
    try {
      const before = await inspect(packageName, { serialNo });
      if (before.status === 'NOT_INSTALLED') return { state: 'removed', packageName, message: 'App is already absent from CoreBAR.' };
      if (before.status !== 'INSTALLED') throw new Error('App is busy or unavailable');
      await device.withSession(async session => {
        sent = true;
        // The firmware replies only after its uninstall callback completes.
        await session.request(30600, { type: 2, appType: 100, packageName });
      }, { serialNo });
      const observed = await inspect(packageName, { serialNo });
      if (observed.status !== 'NOT_INSTALLED') return { state: 'uncertain', packageName, observed, message: 'Removal was acknowledged, but the app is still present. Check before retrying.' };
      return { state: 'removed', packageName, observed, message: 'App removal verified after reconnecting.' };
    } catch {
      return { state: sent ? 'uncertain' : 'failed', packageName,
        message: sent ? 'Removal outcome is unknown. Reconnect and check before retrying.' : 'Removal did not start. Check the device and app state.' };
    } finally { active = false; }
  }
  return { install, inspect, uninstall };
}
