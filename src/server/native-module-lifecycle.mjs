import {DatabaseSync} from 'node:sqlite';
import {summarizeNativeProject} from './native-project.mjs';

// Desktop ModuleDetailsDialog changes the module bean's name field only.
// Pairing identity, gateway configuration, bindings and attachments stay intact.
export function renameNativeModule(path, {moduleId, name} = {}) {
  if (!Number.isSafeInteger(moduleId) || moduleId <= 0 || typeof name !== 'string'
      || !name.trim() || name.trim().length > 100 || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new Error('Choose a module and a name of 1–100 characters');
  }
  summarizeNativeProject(path);
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
    try {
      const row = db.prepare("SELECT columns FROM json_store WHERE id=? AND type='module'").get(moduleId);
      if (!row) throw new Error('Unknown module');
      if (typeof row.columns !== 'string' || row.columns.length > 1048576) throw new Error('Invalid module record');
      const columns = JSON.parse(row.columns);
      if (!columns || typeof columns !== 'object' || Array.isArray(columns)
          || typeof columns.sn !== 'string' || !columns.sn || columns.sn.length > 200
          || !Number.isSafeInteger(columns.productId) || columns.productId <= 0) {
        throw new Error('Module identity is unavailable');
      }
      columns.name = name.trim();
      db.prepare("UPDATE json_store SET columns=? WHERE id=? AND type='module'").run(JSON.stringify(columns), moduleId);
      db.exec('COMMIT');
      return {moduleId, name:columns.name};
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}
