import { stat } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { importLegacyFiles } from '@ultra-craft/database';
import { readServerConfig, repositoryRoot } from './config';
import { openWorkspaceStorage } from './storage';

try {
  const { values } = parseArgs({ options: {
    backup: { type: 'string' },
    'source-file': { type: 'string', multiple: true },
  } });
  if (!process.env.ULTRA_CRAFT_MODE || !process.env.ULTRA_CRAFT_DATA_DIR || !process.env.ULTRA_CRAFT_STATE_KEY) {
    throw new Error('Set ULTRA_CRAFT_MODE, ULTRA_CRAFT_DATA_DIR and ULTRA_CRAFT_STATE_KEY explicitly before importing');
  }
  if (!values.backup || !isAbsolute(values.backup) || values['source-file']?.some((source) => !isAbsolute(source))) {
    throw new Error('Pass absolute paths to --backup and any --source-file options');
  }
  const config = readServerConfig(process.env);
  if (!(await stat(config.dataDirectory)).isDirectory()) throw new Error('The legacy data directory must exist');
  const sourceFiles = [...(values['source-file'] ?? [])];
  if (process.env.NATIVE_PROJECT_FILE) sourceFiles.push(resolve(repositoryRoot, process.env.NATIVE_PROJECT_FILE));

  const { database, repository } = await openWorkspaceStorage(config);
  try {
    const result = await importLegacyFiles({
      repository, sourceDirectory: config.dataDirectory, backupDirectory: values.backup, sourceFiles,
    });
    console.log(`${result.imported ? 'Imported' : 'Previously imported'} ${result.records} records with ${result.files} backed-up files`);
    console.log(`Backup saved in ${result.folder}`);
  } finally {
    await database.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message.split('\n', 1)[0] : 'Legacy import failed');
  process.exitCode = 1;
}
