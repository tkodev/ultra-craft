import { bootstrapOwner, resetOwnerPassword } from '@ultra-craft/auth';
import { readServerConfig } from './config';
import { openServerDatabase } from './storage';

async function passwordFromStdin() {
  if (process.stdin.isTTY) throw new Error('Supply the password through standard input');
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.byteLength;
    if (bytes > 1024) throw new Error('Password input is too long');
    chunks.push(chunk);
  }
  const password = Buffer.concat(chunks, bytes).toString('utf8').replace(/\r?\n$/, '');
  if (/[\r\n\0]/.test(password)) throw new Error('Supply a single password line');
  return password;
}

try {
  const [command, email, ...extra] = process.argv.slice(2);
  if (extra.length || !((command === 'bootstrap' && email) || (command === 'reset-password' && !email))) {
    throw new Error('Use owner bootstrap EMAIL or owner reset-password. Pass the password on standard input.');
  }
  const config = readServerConfig(process.env);
  const password = await passwordFromStdin();
  const database = await openServerDatabase(config);
  try {
    if (command === 'bootstrap') {
      await bootstrapOwner(database.db, email, password, config.mode);
      console.log('Owner provisioned');
    } else {
      await resetOwnerPassword(database.db, password);
      console.log('Owner password reset and all sessions revoked');
    }
  } finally {
    await database.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message.split('\n', 1)[0] : 'Owner command failed');
  process.exitCode = 1;
}
