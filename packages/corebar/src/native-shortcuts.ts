import { isRecord } from './record.ts';

interface ShortcutKey {
  value: number;
  label: string;
  modifier?: boolean;
}

// Keyboard usages recovered from UltraWorkspace's HidKeyboardDef initializer.
// Media/system usages use separate encodings and are deliberately excluded.
export const shortcutKeyCatalog: ShortcutKey[] = [
  ...['Control','Shift','Option / Alt','Command / Windows'].map((label,index)=>({value:224+index,label:`Left ${label}`,modifier:true})),
  ...['Control','Shift','Option / Alt','Command / Windows'].map((label,index)=>({value:228+index,label:`Right ${label}`,modifier:true})),
  ...Array.from({length:26},(_,index)=>({value:4+index,label:String.fromCharCode(65+index)})),
  ...Array.from({length:10},(_,index)=>({value:30+index,label:String((index+1)%10)})),
  ...([[40,'Return'],[41,'Escape'],[42,'Backspace'],[43,'Tab'],[44,'Space'],[45,'Minus'],[46,'Equals'],[47,'Left bracket'],[48,'Right bracket'],[49,'Backslash'],[51,'Semicolon'],[52,'Quote'],[53,'Backtick'],[54,'Comma'],[55,'Period'],[56,'Slash']] as const).map(([value,label])=>({value,label})),
  ...Array.from({length:12},(_,index)=>({value:58+index,label:`F${index+1}`})),
  ...([[73,'Insert'],[74,'Home'],[75,'Page up'],[76,'Delete forward'],[77,'End'],[78,'Page down'],[79,'Right arrow'],[80,'Left arrow'],[81,'Down arrow'],[82,'Up arrow']] as const).map(([value,label])=>({value,label})),
];
const keysByValue = new Map(shortcutKeyCatalog.map(key=>[key.value,key]));

export function validShortcutKeys(keys: unknown): keys is number[] {
  return Array.isArray(keys) && keys.length>=1 && keys.length<=6
    && new Set(keys).size===keys.length
    && keys.every((key: unknown)=>typeof key === 'number' && Number.isInteger(key) && keysByValue.has(key))
    && keys.some(key=>!keysByValue.get(key)?.modifier);
}

export function shortcutLabel(keys: unknown) {
  return validShortcutKeys(keys)?keys.map(key=>keysByValue.get(key)?.label).join(' + '):'';
}

export function isNativeShortcutWidget(columns: unknown, data: unknown) {
  if (!isRecord(columns) || !isRecord(data) || !isRecord(data.deploymentData)) return false;
  const dto = data.deploymentData, param = dto.param;
  return columns.widgetType==='pcCtrl' && typeof columns.uid==='string' && columns.uid.length>0
    && !data.pluginUuid && data.typeId==='hotKey' && (data.extCmd===undefined||data.extCmd==='')
    && !['rawData','deployData','value','values'].some(key=>Object.hasOwn(data,key))
    && dto.id===columns.uid && dto.type==='PC_CONTROL' && isRecord(param) && param.output===5
    && Object.keys(param).every(key=>['output','keys'].includes(key)) && validShortcutKeys(param.keys)
    && typeof columns.name==='string' && columns.name.trim().length>0 && columns.name.length<=100
    && !/[\p{Cc}]/u.test(columns.name) && data.name===columns.name && dto.name===columns.name
    && typeof data.iconScale === 'number' && Number.isInteger(data.iconScale) && data.iconScale>=25 && data.iconScale<=100 && dto.iconScale===data.iconScale;
}
