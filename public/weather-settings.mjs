import {element as el} from './widgets.mjs';

export function weatherSettingsPanel({weather,locked=false,save}){
 const section=el('details','panel');section.append(el('summary','','Weather settings for export'));
 if(!weather){section.append(el('p','hint','Weather configuration is unavailable.'));return section;}
 section.append(el('p','hint',weather.reason),el('p','hint','These settings stay in the project. Exported .umpf files include the API key. Saving or applying profiles does not change Weather on CoreBAR.'));
 if(!weather.available)return section;
 section.append(el('p','',weather.configured?'A key is saved in this project. Device configuration is unverified.':'No key is saved in this project. Device configuration is unverified.'));
 const keyLabel=el('label','field','AccuWeather API key'),key=el('input');key.type='password';key.autocomplete='new-password';key.maxLength=512;key.placeholder=weather.configured?'Leave blank to keep the saved key':'Enter your API key';keyLabel.append(key);
 const unitsLabel=el('label','field','Temperature unit'),units=el('select');for(const [value,label]of [['false','Celsius'],['true','Fahrenheit']]){const option=el('option','',label);option.value=value;units.append(option);}units.value=String(weather.isUnitFahrenheit);unitsLabel.append(units);
 const clearLabel=el('label','check-field'),clear=el('input');clear.type='checkbox';clearLabel.append(clear,el('span','','Remove the key from this project only'));
 const confirmLabel=el('label','check-field'),confirm=el('input');confirm.type='checkbox';confirmLabel.append(confirm,el('span','','I understand exports include the key and CoreBAR will remain unchanged'));
 const button=el('button','','Save Weather settings locally');button.type='button';button.disabled=true;
 for(const field of [key,units,clear,confirm])field.disabled=locked;
 confirm.addEventListener('change',()=>button.disabled=locked||!confirm.checked);
 clear.addEventListener('change',()=>{key.disabled=locked||clear.checked;if(clear.checked)key.value='';});
 button.addEventListener('click',()=>{if(locked||!confirm.checked)return;const apiKey=key.value;key.value='';save({isUnitFahrenheit:units.value==='true',confirmLocal:true,...(clear.checked?{clearKey:true}:apiKey?{apiKey}:{})});});
 section.append(keyLabel,unitsLabel,clearLabel,confirmLabel,button);
 return section;
}
