import { once } from 'node:events';
import { resolve } from 'node:path';
import { bootstrapOwner, createOwnerAuth, readOwner } from '@ultra-craft/auth';
import { readConfig } from './config.mjs';
import { loadSavedConnections } from './connections.mjs';
import { createApp } from './index.mjs';
import { createStateStore } from './state-store.mjs';
import { readServerConfig, repositoryRoot, supportsMacHostActions } from './config';
import { installHttpPolicy } from './http';
import { authenticationSecret, openWorkspaceStorage } from './storage';

async function start() {
  const config = readServerConfig(process.env);
  process.chdir(repositoryRoot);
  const { database, repository, owner } = await openWorkspaceStorage(config);

  try {
    const auth = createOwnerAuth(database.db, config.origin.origin, await authenticationSecret(config));
    const stateStore = createStateStore({ root: config.dataDirectory, repository });
    let temperatureConfigured = false;
    try {
      await stateStore.readJson(resolve(config.dataDirectory, 'beszel-temperature.json'), { maxBytes: 32_768 });
      temperatureConfigured = true;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    }
    const hardware = await loadSavedConnections(
      readConfig({ ...process.env, PORT: String(config.port) }),
      resolve(config.dataDirectory, 'connections.json'),
      stateStore,
    );
    const server = createApp(hardware, {
      artifactsDirectory: config.dataDirectory, stateStore, browserAppConfiguration: config.mode === 'docker',
      temperatureConfigured, macMetricsAvailable: supportsMacHostActions(config.mode),
    });
    const policy = { repository, ownerId: owner.id, auth };
    installHttpPolicy(server, config.mode === 'local' ? {
      ...config, ...policy, setup: {
        required: async () => (await readOwner(database.db)) === null,
        provision: (email, password) => bootstrapOwner(database.db, email, password, 'local'),
      },
    } : { ...config, ...policy });
    server.requestTimeout = 40_000;
    const hostname = config.mode === 'docker' ? '0.0.0.0' : '127.0.0.1';
    server.listen(config.port, hostname);
    await once(server, 'listening');
    console.log(`Ultra Craft ${config.mode} server listening on ${hostname}:${config.port}`);

    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
    await once(server, 'close');
  } finally {
    await database.close();
  }
}

try {
  await start();
} catch (error) {
  console.error(error instanceof Error ? error.message.split('\n', 1)[0] : 'Ultra Craft server could not start');
  process.exitCode = 1;
}
