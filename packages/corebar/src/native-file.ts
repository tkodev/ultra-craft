import { open, stat } from 'node:fs/promises';
import { hasErrorCode } from './record.ts';

const maximumBytes = 20 * 1024 * 1024;

export async function checkSidecars(path: string) {
  for (const suffix of ['-wal', '-journal']) {
    const sidecar = await stat(`${path}${suffix}`).catch((error: unknown) => {
      if (!hasErrorCode(error, 'ENOENT')) throw error;
    });
    if (sidecar?.size) throw new Error('Close the project and export it before making a backup');
  }
}

// This guards a closed export against common races; it cannot snapshot a live writer.
export async function readClosedNativeFile(path: string) {
  await checkSidecars(path);
  const handle = await open(path, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > maximumBytes) throw new Error('Native project must be a file under 20 MB');
    const bytes = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    const after = await handle.stat(), current = await stat(path);
    await checkSidecars(path);
    const identityFields = ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'] as const;
    if (offset !== bytes.length || identityFields.some(key => before[key] !== after[key] || after[key] !== current[key])) {
      throw new Error('Native project changed while reading; use a closed export');
    }
    return bytes;
  } finally { await handle.close(); }
}
