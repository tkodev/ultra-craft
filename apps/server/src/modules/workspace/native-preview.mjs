import { DatabaseSync } from 'node:sqlite';
import { summarizeNativeProject } from '@ultra-craft/corebar/native-project';
import { validateIconPng } from './native-assets.mjs';
import { assertNativeVivoProfile, nativeVivoDisplay } from '../vivo/native-vivo-profile.mjs';

// Resolve owned assets through saved records, never a caller-supplied file path.
export function nativePreviewAsset(path, { kind, id, buttonId, pressed = false, profileId }) {
  if (!Number.isSafeInteger(id) || id <= 0) throw Error('Invalid preview owner');
  summarizeNativeProject(path);
  const db = new DatabaseSync(path, { readOnly: true });
  db.exec('PRAGMA trusted_schema=OFF');
  try {
    const row = db.prepare('SELECT type, columns, data FROM json_store WHERE id=?').get(id);
    if (!row) throw Error('Preview owner unavailable');
    let fileName;
    if (kind === 'widget' && row.type === 'profileCbWidget') fileName = 'widget_icon';
    else if (kind === 'profile' && row.type === 'profile' && JSON.parse(row.columns).icon) fileName = 'profile_icon';
    else if (kind === 'vivo' && row.type === 'module') {
      if (JSON.parse(row.columns).productId !== 268435459 || !Number.isSafeInteger(buttonId) || buttonId <= 0) throw Error('Invalid Vivo preview');
      assertNativeVivoProfile(db,profileId,id);
      const { dataConfig, attachmentPrefix } = nativeVivoDisplay(JSON.parse(row.data),profileId);
      const widget = dataConfig?.layers?.flatMap(layer => layer.widgets ?? []).find(widget => widget.id === buttonId);
      if (!widget) throw Error('Vivo button unavailable');
      fileName = pressed ? widget.iconPressed : widget.iconUnpressed;
      if (fileName !== `widget/${buttonId}/${pressed ? 'pressedIcon' : 'unpressedIcon'}`) throw Error('Vivo preview unavailable');
      fileName = attachmentPrefix + fileName;
    } else throw Error('Unsupported preview');
    const rows = db.prepare('SELECT data FROM file_store WHERE owner_id=? AND file_name=?').all(id, fileName);
    if (rows.length !== 1) throw Error('Preview unavailable');
    return validateIconPng(rows[0].data);
  } finally { db.close(); }
}
