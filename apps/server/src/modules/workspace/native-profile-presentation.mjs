import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {validateIconPng} from './native-assets.mjs';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export function setNativeProfilePresentation(path,{id,iconPng,clearIcon}={}) {
  if(!Number.isSafeInteger(id)||id<=0||clearIcon!==undefined&&typeof clearIcon!=='boolean'
    ||clearIcon&&iconPng!==undefined||iconPng===undefined&&clearIcon!==true)throw Error('Invalid profile presentation');
  let bytes;
  if(iconPng!==undefined){
    if(typeof iconPng!=='string'||iconPng.length>700000||!iconPng.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(iconPng))throw Error('Invalid PNG icon');
    bytes=Buffer.from(iconPng,'base64');if(bytes.toString('base64')!==iconPng)throw Error('Invalid PNG icon');validateIconPng(bytes);
  }
  summarizeNativeProject(path);const db=new DatabaseSync(path);db.exec('PRAGMA trusted_schema=OFF');
  try{db.exec('BEGIN IMMEDIATE');try{
    const row=db.prepare("SELECT columns,data FROM json_store WHERE type='profile' AND id=?").get(id);
    if(!row)throw Error('Unknown native profile');
    const columns=JSON.parse(row.columns),data=JSON.parse(row.data);
    if(!object(columns)||!object(data)||data.ultraCraft!==undefined&&!object(data.ultraCraft))throw Error('Unsupported profile presentation');
    if(bytes){
      const sha256=createHash('sha256').update(bytes).digest('hex'),name=`image/profile-${id}-${sha256}.png`;
      const rows=db.prepare("SELECT owner_id FROM file_store WHERE owner_id=? AND file_name='profile_icon'").all(id);
      if(rows.length>1)throw Error('Ambiguous profile icon attachment');
      if(rows.length)db.prepare("UPDATE file_store SET data=? WHERE owner_id=? AND file_name='profile_icon'").run(bytes,id);
      else db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(id,'profile_icon',bytes);
      columns.icon=`file://${name}`;data.ultraCraft={...data.ultraCraft,profileIcon:{sha256,path:name}};
    }else if(clearIcon){
      columns.icon='';if(data.ultraCraft){delete data.ultraCraft.profileIcon;if(!Object.keys(data.ultraCraft).length)delete data.ultraCraft;}
      // Keep the attachment for project recovery; it is no longer deployed.
    }
    db.prepare("UPDATE json_store SET columns=?,data=? WHERE type='profile' AND id=?").run(JSON.stringify(columns),JSON.stringify(data),id);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}

export function showNativeProfileNames(path) {
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
    const update = db.prepare("UPDATE json_store SET columns=? WHERE type='profile' AND id=?");
    for (const row of db.prepare("SELECT id,columns FROM json_store WHERE type='profile'").all()) {
      const columns = JSON.parse(row.columns);
      if (!object(columns)) throw Error('Unsupported profile presentation');
      if (columns.showName !== true) update.run(JSON.stringify({...columns,showName:true}),row.id);
    }
    db.exec('COMMIT');
  } finally { db.close(); }
}

export function appendNativeProfileIcons(db,entries,hasFiles){
  for(const row of db.prepare("SELECT id,columns,data FROM json_store WHERE type='profile'").all()){
    const columns=JSON.parse(row.columns),data=JSON.parse(row.data),manifest=data.ultraCraft?.profileIcon;
    if(!manifest&&!columns.icon?.startsWith('file://'))continue;
    const name=columns.icon?.slice(7);
    if(!/^image\/[A-Za-z0-9_-]{1,100}\.png$/.test(name??''))throw Error('Unsupported profile icon path');
    const rows=hasFiles?db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='profile_icon'").all(row.id):[];
    if(rows.length!==1)throw Error('Missing or ambiguous profile icon attachment');
    const bytes=validateIconPng(rows[0].data);
    if(manifest&&(manifest.path!==name||manifest.sha256!==createHash('sha256').update(bytes).digest('hex')))throw Error('Profile icon integrity mismatch');
    if(entries.has(name))throw Error('Duplicate profile icon path');entries.set(name,bytes);
  }
}
