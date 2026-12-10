import { randomUUID } from 'node:crypto';
import type { openDatabase } from '@ultra-craft/database';
import { account, authSchema, session, user, workspaces } from '@ultra-craft/database/schema';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth/minimal';
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';

type Database = Awaited<ReturnType<typeof openDatabase>>['db'];

/** The single workspace provisioned in each installation. */
export const workspaceId = 'default';
/** Keeps local records owned by the same identity when web sign-in is enabled. */
export const localOwnerId = 'local-owner';

const minimumPasswordLength = 12;
const maximumPasswordLength = 128;

/** Sets up credential authentication with database-backed sessions and rate limits. */
export function createOwnerAuth(db: Database, origin: string, secret: string) {
  const url = URL.parse(origin);
  const loopback = url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!url || origin !== url.origin || !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback))) {
    throw new Error('Authentication requires HTTPS or a local HTTP origin');
  }
  const auth = betterAuth({
    appName: 'Ultra Craft',
    baseURL: origin,
    secret,
    telemetry: { enabled: false },
    logger: { disabled: true },
    database: drizzleAdapter(db, { provider: 'pg', schema: authSchema, transaction: true }),
    trustedOrigins: [origin],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: minimumPasswordLength,
      maxPasswordLength: maximumPasswordLength,
      revokeSessionsOnPasswordReset: true,
    },
    session: { cookieCache: { enabled: false }, disableSessionRefresh: true },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      customRules: { '/sign-in/email': { window: 60, max: 5 } },
    },
    advanced: {
      cookiePrefix: 'ultra-craft',
      useSecureCookies: url.protocol === 'https:',
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
      ipAddress: { ipAddressHeaders: ['x-ultra-craft-auth-ip'] },
    },
  });

  return {
    handle: auth.handler,
    async session(headers: Headers, ownerId: string) {
      const result = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
      if (result?.user.id !== ownerId) return null;
      return {
        user: { name: result.user.name, email: result.user.email },
        session: { expiresAt: result.session.expiresAt },
      };
    },
  };
}

/** Reads the provisioned owner used for repository scoping and authorization. */
export async function readOwner(db: Database) {
  const [owner] = await db.select({ id: user.id, email: user.email })
    .from(workspaces).innerJoin(user, eq(user.id, workspaces.ownerId))
    .where(eq(workspaces.id, workspaceId));
  return owner ?? null;
}

function checkPassword(password: string) {
  if (password.length < minimumPasswordLength || password.length > maximumPasswordLength) {
    throw new OwnerSetupError('invalid', `Password must contain ${minimumPasswordLength} to ${maximumPasswordLength} characters`);
  }
}

/** Safe validation and conflict messages for owner provisioning. */
export class OwnerSetupError extends Error {
  constructor(readonly kind: 'invalid' | 'conflict', message: string) { super(message); }
}

/** Provisions the first credential account, retaining the existing local owner ID. */
export async function bootstrapOwner(db: Database, email: string, password: string, mode: 'local' | 'docker' = 'docker') {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new OwnerSetupError('invalid', 'Enter a valid owner email address');
  }
  checkPassword(password);
  const passwordHash = await hashPassword(password);
  const id = mode === 'local' ? localOwnerId : randomUUID();

  await db.transaction(async (transaction) => {
    await transaction.insert(workspaces).values({ id: workspaceId, ownerId: id }).onConflictDoNothing();
    const [workspace] = await transaction.select({ ownerId: workspaces.ownerId }).from(workspaces)
      .where(eq(workspaces.id, workspaceId)).for('update');
    const [existing] = await transaction.select({ id: user.id }).from(user).where(eq(user.id, id));
    if (workspace?.ownerId !== id || existing) throw new OwnerSetupError('conflict', 'Owner has already been provisioned');
    await transaction.insert(user).values({ id, name: 'Owner', email: normalizedEmail });
    await transaction.insert(account).values({
      id: randomUUID(), accountId: id, providerId: 'credential', userId: id, password: passwordHash,
    });
  });
}

/** Replaces the provisioned owner's password and revokes all sessions atomically. */
export async function resetOwnerPassword(db: Database, password: string) {
  checkPassword(password);
  const passwordHash = await hashPassword(password);

  await db.transaction(async (transaction) => {
    const [owner] = await transaction.select({ id: workspaces.ownerId }).from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (!owner) throw new Error('Provision the owner before resetting the password');

    const [credential] = await transaction.update(account).set({ password: passwordHash, updatedAt: new Date() })
      .where(and(eq(account.userId, owner.id), eq(account.providerId, 'credential')))
      .returning({ id: account.id });
    if (!credential) throw new Error('Owner credential is missing');
    await transaction.delete(session).where(eq(session.userId, owner.id));
  });
}
