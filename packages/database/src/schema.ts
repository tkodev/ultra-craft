import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => instant('created_at').notNull().defaultNow();
const updatedAt = () => instant('updated_at').notNull().defaultNow();

export const user = pgTable('auth_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable('auth_session', {
  id: text('id').primaryKey(),
  token: text('token').notNull().unique(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: instant('expires_at').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
}, table => [index('auth_session_user_idx').on(table.userId)]);

export const account = pgTable('auth_account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: instant('access_token_expires_at'),
  refreshTokenExpiresAt: instant('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [index('auth_account_user_idx').on(table.userId)]);

export const verification = pgTable('auth_verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: instant('expires_at').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [index('auth_verification_identifier_idx').on(table.identifier)]);

export const rateLimit = pgTable('auth_rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

export const authSchema = { user, session, account, verification, rateLimit };

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  createdAt: createdAt(),
});

export const stateFiles = pgTable('bridge_state', {
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id),
  path: text('path').notNull(),
  content: text('content').notNull(),
  revision: integer('revision').notNull().default(1),
  updatedAt: updatedAt(),
}, table => [primaryKey({ columns: [table.workspaceId, table.path] })]);

export const devices = pgTable('devices', {
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id),
  id: text('id').notNull(),
  host: text('host'),
  serialNo: text('serial_no'),
  updatedAt: updatedAt(),
}, table => [primaryKey({ columns: [table.workspaceId, table.id] })]);

export const deviceCredentials = pgTable('device_credentials', {
  workspaceId: text('workspace_id').notNull(),
  deviceId: text('device_id').notNull(),
  ciphertext: text('ciphertext').notNull(),
  updatedAt: updatedAt(),
}, table => [primaryKey({ columns: [table.workspaceId, table.deviceId] })]);

export const providerConnections = pgTable('provider_connections', {
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id),
  kind: text('kind').notNull(),
  settings: jsonb('settings').notNull(),
  ciphertext: text('ciphertext').notNull(),
  updatedAt: updatedAt(),
}, table => [primaryKey({ columns: [table.workspaceId, table.kind] })]);

export const configurations = pgTable('configurations', {
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id),
  id: text('id').notNull(),
  label: text('label').notNull(),
  sourcePath: text('source_path').notNull(),
  active: boolean('active').notNull(),
  selectionRevision: text('selection_revision').notNull(),
}, table => [primaryKey({ columns: [table.workspaceId, table.id] })]);

export const preferences = pgTable('preferences', {
  workspaceId: text('workspace_id').primaryKey().references(() => workspaces.id),
  theme: text('theme').notNull().default('dark'),
  updatedAt: updatedAt(),
});

export const operations = pgTable('operations', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id),
  target: text('target').notNull(),
  kind: text('kind').notNull(),
  state: text('state').notNull(),
  startedAt: createdAt(),
  finishedAt: instant('finished_at'),
}, table => [index('operations_target_idx').on(table.workspaceId, table.target)]);

export const hardwareLeases = pgTable('hardware_leases', {
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id),
  target: text('target').notNull(),
  operationId: text('operation_id').notNull().references(() => operations.id),
  expiresAt: instant('expires_at').notNull(),
}, table => [primaryKey({ columns: [table.workspaceId, table.target] })]);

export const legacyImports = pgTable('legacy_imports', {
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id),
  id: text('id').notNull(),
  sha256: text('sha256').notNull(),
  manifest: jsonb('manifest').notNull(),
  completedAt: createdAt(),
}, table => [primaryKey({ columns: [table.workspaceId, table.id] })]);
