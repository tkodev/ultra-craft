import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {validShortcutKeys} from '@ultra-craft/corebar/native-shortcuts';

export function addNativeShortcutWidget(path,{profileId,name,keys,iconScale=50}={}) {
  if(!Number.isSafeInteger(profileId)||profileId<=0)throw Error('Invalid profile');
  if(typeof name!=='string'||!name.trim()||name.length>100||/[\p{Cc}]/u.test(name))throw Error('Enter a widget name of 1 to 100 characters');
  if(!validShortcutKeys(keys))throw Error('Choose one to six distinct supported keys, including a non-modifier key');
  if(!Number.isInteger(iconScale)||iconScale<25||iconScale>100)throw Error('Icon size must be 25 to 100 percent');
  name=name.trim();summarizeNativeProject(path);
  const db=new DatabaseSync(path);db.exec('PRAGMA trusted_schema=OFF');
  try {db.exec('BEGIN IMMEDIATE');try {
    if(!db.prepare("SELECT id FROM json_store WHERE type='profile' AND id=?").get(profileId))throw Error('Unknown profile');
    const layout=nativeProfileLayout(path).find(p=>p.profileId===profileId);
    if(!layout||layout.unknownSize||!layout.canAdd)throw Error('Profile has no verified free slot');
    const uid=randomUUID().replaceAll('-','').slice(0,16),icon='resId://scene_widget_icon';
    const columns={uid,name,icon:'',widgetType:'pcCtrl'},data={name,typeId:'hotKey',icon,iconName:'',extCmd:'',iconScale,ultraCraft:{created:true},deploymentData:{id:uid,type:'PC_CONTROL',name,icon,iconScale,param:{output:5,keys:[...keys]}}};
    const previous=db.prepare("SELECT sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId)),order=previous.length?Math.max(...previous.map(r=>r.sort_id))+1:0;
    if(!Number.isSafeInteger(order))throw Error('Invalid widget order');
    const result=db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget',String(profileId),JSON.stringify(columns),JSON.stringify(data),order);
    db.exec('COMMIT');return {id:Number(result.lastInsertRowid),name};
  }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
