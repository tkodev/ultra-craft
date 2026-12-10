import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url));

type LocalConfig = { mode: 'local'; port: number; dataDirectory: string; stateKey?: string; origin: URL };
type HostedConfig = {
  mode: 'docker';
  port: number;
  dataDirectory: string;
  stateKey: string;
  databaseUrl: string;
  origin: URL;
  authSecret: string;
  proxySecret: string;
};
export type ServerConfig = LocalConfig | HostedConfig;

/** Allows the local macOS companion capabilities. */
export function supportsMacHostActions(mode: ServerConfig['mode']) {
  return mode === 'local' && process.platform === 'darwin';
}

/** Validates the state encryption key without printing its value. */
export function stateEncryptionKey(value: string, label = 'ULTRA_CRAFT_STATE_KEY') {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length !== 32 || bytes.toString('base64') !== value) {
    throw new Error(`${label} must be a base64-encoded 32-byte key`);
  }
  return value;
}

function requiredSecret(name: string, value: string | undefined) {
  if (!value || !/^[A-Za-z0-9+/=_-]{32,256}$/.test(value)) {
    throw new Error(`${name} must be a secret of 32 to 256 characters`);
  }
  return value;
}

/** Resolves and validates server configuration before any listener starts. */
export function readServerConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const mode = env.ULTRA_CRAFT_MODE ?? 'local';
  if (mode !== 'local' && mode !== 'docker') throw new Error('ULTRA_CRAFT_MODE must be local or docker');

  const port = env.ULTRA_CRAFT_BRIDGE_PORT ?? '3141';
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
    throw new Error('Invalid ULTRA_CRAFT_BRIDGE_PORT');
  }
  const stateKey = env.ULTRA_CRAFT_STATE_KEY === undefined ? undefined : stateEncryptionKey(env.ULTRA_CRAFT_STATE_KEY);
  const dataDirectory = resolve(repositoryRoot, env.ULTRA_CRAFT_DATA_DIR || 'artifacts');
  if (mode === 'local') {
    const publicOrigin = env.ULTRA_CRAFT_PUBLIC_ORIGIN ?? 'http://127.0.0.1:3140';
    const origin = URL.parse(publicOrigin);
    if (!origin || publicOrigin !== origin.origin || !['http:', 'https:'].includes(origin.protocol)
      || !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) {
      throw new Error('ULTRA_CRAFT_PUBLIC_ORIGIN must be a fixed HTTP or HTTPS loopback origin in local mode');
    }
    return { mode, port: Number(port), dataDirectory, stateKey, origin };
  }

  if (!env.ULTRA_CRAFT_DATA_DIR) throw new Error('ULTRA_CRAFT_DATA_DIR is required in Docker mode');
  if (!stateKey) throw new Error('ULTRA_CRAFT_STATE_KEY is required in Docker mode');
  const authSecret = requiredSecret('ULTRA_CRAFT_AUTH_SECRET', env.ULTRA_CRAFT_AUTH_SECRET);
  const proxySecret = requiredSecret('ULTRA_CRAFT_PROXY_SECRET', env.ULTRA_CRAFT_PROXY_SECRET);
  if (authSecret === proxySecret) throw new Error('Authentication and proxy secrets must differ');

  const origin = URL.parse(env.ULTRA_CRAFT_PUBLIC_ORIGIN ?? '');
  if (!origin || origin.protocol !== 'https:' || env.ULTRA_CRAFT_PUBLIC_ORIGIN !== origin.origin) {
    throw new Error('ULTRA_CRAFT_PUBLIC_ORIGIN must be a fixed HTTPS origin');
  }
  const databaseUrl = env.DATABASE_URL ?? '';
  const database = URL.parse(databaseUrl);
  if (!database?.hostname || !['postgresql:', 'postgres:'].includes(database.protocol)) {
    throw new Error('DATABASE_URL must point to PostgreSQL in Docker mode');
  }
  return { mode, port: Number(port), dataDirectory, stateKey, authSecret, proxySecret, origin, databaseUrl };
}
