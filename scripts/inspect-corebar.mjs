import { readFile, mkdir, open, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectCorebar } from '@ultra-craft/corebar/corebar-inspection';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: npm run device:inspect -- [saved-pairing.json] [new-report.json]\nDefaults: artifacts/corebar-auth.json and a new report in artifacts/inspections/.\nRead-only inventory, not a device backup. Existing reports are never overwritten.');
} else if (args.length > 2) {
  console.error('Expected at most a saved-pairing path and a new report path.');
  process.exitCode = 1;
} else {
  const pairingFile = resolve(args[0] ?? `${root}/artifacts/corebar-auth.json`);
  const output = resolve(args[1] ?? `${root}/artifacts/inspections/${Date.now()}.json`);
  let file;
  try {
    const saved = JSON.parse(await readFile(pairingFile, 'utf8'));
    await mkdir(dirname(output), { recursive: true, mode: 0o700 });
    file = await open(output, 'wx', 0o600);
    const report = await inspectCorebar(saved);
    await file.writeFile(`${JSON.stringify(report, null, 2)}\n`);
    await file.close(); file = null;
    console.log(`Authenticated. Profiles: ${report.profiles?.length ?? 'unavailable'}; modules: ${report.modules?.length ?? 'unavailable'}; apps: ${report.apps?.length ?? 'unavailable'}.`);
    console.log(`Inventory saved to ${output}. This is not a restorable backup.`);
    if (report.errors.length) process.exitCode = 1;
  } catch {
    if (file) { await file.close().catch(() => {}); await rm(output).catch(() => {}); }
    console.error('Inspection failed. Check the saved pairing, device connection, and that the output file does not already exist.');
    process.exitCode = 1;
  }
}
