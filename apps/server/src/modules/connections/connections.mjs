import { fileStateStore } from '../../state-store.mjs';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../../config.mjs';
import { createSource, startTrueNAS } from './connectors.mjs';
import { snapshot } from '@ultra-craft/metrics/metrics';

export const connectionsFile = fileURLToPath(new URL('../../../../../artifacts/connections.json', import.meta.url));

function validate(value) {
  const fieldLengths = { url: 2048, name: 100, sensor: 200, key: 16384 };
  for (const [field, maximum] of Object.entries(fieldLengths)) {
    if (value[field] !== undefined && (typeof value[field] !== 'string' || value[field].length > maximum)) throw new Error('Invalid connection field');
  }
  return readConfig({ TRUENAS_URL: value.url, TRUENAS_API_KEY: value.key, TRUENAS_NAME: value.name, TRUENAS_SENSOR: value.sensor }).truenas;
}

async function readSaved(file, stateStore) {
  try { return await stateStore.readJson(file); }
  catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error('Cannot read saved server connections');
  }
}

export async function loadSavedConnections(config, file = connectionsFile, stateStore = fileStateStore) {
  const saved = await readSaved(file, stateStore);
  return { ...config, truenas: validate({ ...config.truenas, ...saved.truenas }) };
}

export function createConnections(config, { stateFile = connectionsFile, stateStore = fileStateStore, ...dependencies } = {}) {
  let settings = config.truenas, source, stopTrueNAS;
  let saving = Promise.resolve();

  function start() {
    stopTrueNAS?.();
    source = createSource('truenas', settings.name, Boolean(settings.url && settings.key), 15000);
    stopTrueNAS = startTrueNAS(source, settings, dependencies);
  }
  start();

  const publicSettings = () => ({
    truenas: { url: settings.url, name: settings.name, sensor: settings.sensor, hasCredential: Boolean(settings.key) },
  });
  function update(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return Promise.reject(new Error('Invalid connection'));
    const operation = saving.then(async () => {
      const truenas = validate({ ...settings, ...input });
      try {
        const saved = await readSaved(stateFile, stateStore);
        await stateStore.writeJson(stateFile, { ...saved, truenas });
      } catch {
        throw new Error('Cannot save server connection');
      }
      settings = truenas;
      start();
      return publicSettings();
    });
    saving = operation.catch(() => {});
    return operation;
  }

  return {
    settings: publicSettings,
    update,
    metrics: () => [snapshot(source)],
    close() { stopTrueNAS(); },
  };
}
