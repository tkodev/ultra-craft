import { resolve } from 'node:path';
import { bootstrapOwner, createOwnerAuth, readOwner } from '@ultra-craft/auth';
import { readConfig } from './config.mjs';
import { loadSavedConnections } from './modules/connections/connections.mjs';
import { createApp } from './app';
import { createStateStore } from './state-store.mjs';
import { readServerConfig, repositoryRoot, supportsMacHostActions } from './config';
import { installHttpPolicy } from './http';
import { authenticationSecret, openWorkspaceStorage } from './storage';

async function start() {
  const config = readServerConfig(process.env);
  process.chdir(repositoryRoot);
  const { database, repository, owner } = await openWorkspaceStorage(config);

  let server: ReturnType<typeof createApp> | undefined;
  try {
    const auth = createOwnerAuth(database.db, config.origin.origin, await authenticationSecret(config));
    const stateStore = createStateStore({ root: config.dataDirectory, repository });
    const hardware = await loadSavedConnections(
      readConfig({ ...process.env, PORT: String(config.port) }),
      resolve(config.dataDirectory, 'connections.json'),
      stateStore,
    );
    server = createApp(hardware, {
      artifactsDirectory: config.dataDirectory, stateStore, browserAppConfiguration: config.mode === 'docker',
      macMetricsAvailable: supportsMacHostActions(config.mode),
    });
    const policy = { repository, ownerId: owner.id, auth };
    installHttpPolicy(server, config.mode === 'local' ? {
      ...config, ...policy, setup: {
        required: async () => (await readOwner(database.db)) === null,
        provision: (email, password) => bootstrapOwner(database.db, email, password, 'local'),
      },
    } : { ...config, ...policy });
    const hostname = config.mode === 'docker' ? '0.0.0.0' : '127.0.0.1';
    await server.listen({ port: config.port, host: hostname });
    console.log(`Ultra Craft ${config.mode} server listening on ${hostname}:${config.port}`);

    const running = server;
    await new Promise<void>((resolve, reject) => {
      const stop = () => {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        void running.close().then(resolve, reject);
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  } finally {
    try { await server?.close(); } finally { await database.close(); }
  }
}

try {
  await start();
} catch (error) {
  console.error(error instanceof Error ? error.message.split('\n', 1)[0] : 'Ultra Craft server could not start');
  process.exitCode = 1;
}
