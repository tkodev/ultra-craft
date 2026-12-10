import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { previewNativeProfiles } from '@ultra-craft/corebar/native-project';
import { readClosedNativeFile } from '@ultra-craft/corebar/native-file';

const [source, output, ...extra] = process.argv.slice(2);
if (!source || !output || extra.length) {
  console.error('Usage: npm run native:preview -- source.umpf new-private-preview.json');
  process.exitCode = 1;
} else {
  let temporary;
  try {
    const bytes = await readClosedNativeFile(source);
    temporary = await mkdtemp(join(tmpdir(), 'ultra-preview-'));
    const snapshot = join(temporary, 'source.umpf');
    await writeFile(snapshot, bytes, { mode: 0o600, flag: 'wx' });
    const report = previewNativeProfiles(snapshot);
    report.sourceSha256 = createHash('sha256').update(bytes).digest('hex');
    await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    console.log(`Private preview: ${resolve(output)} (${report.request.data.length} profiles). Nothing sent to CoreBAR. Not a complete restore payload.`);
  } catch {
    console.error('Preview failed. Use a closed native export with supported records and ordering, and a new output path in an existing private directory.');
    process.exitCode = 1;
  } finally { if (temporary) await rm(temporary, { recursive: true, force: true }); }
}
