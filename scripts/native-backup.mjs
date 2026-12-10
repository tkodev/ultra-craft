import { backupNativeProject, restoreNativeBackup, verifyNativeBackup } from '@ultra-craft/corebar/native-backup';

const [command, source, destination, ...extra] = process.argv.slice(2);
try {
  if (extra.length || !source || !['create', 'verify', 'restore'].includes(command)
      || (command === 'verify' ? destination : !destination)) {
    throw new Error('Usage: npm run native:backup -- create source.umpf new-directory | verify directory | restore directory new-file.umpf');
  }
  const result = command === 'create' ? await backupNativeProject(source, destination)
    : command === 'verify' ? await verifyNativeBackup(source) : await restoreNativeBackup(source, destination);
  console.log(JSON.stringify({ command, sha256: result.sha256, bytes: result.bytes,
    inventory: result.inventory, deviceRestoreVerified: false }, null, 2));
  console.log('Local project file verified. No device configuration was read or written. Keep backups private.');
} catch (error) {
  console.error(`Native backup failed: ${error.message}`);
  process.exitCode = 1;
}
