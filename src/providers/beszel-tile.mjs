import {Resvg} from '@resvg/resvg-js';
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const percent=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?`${Math.round(value)}%`:null;
export function beszelTileSvg({name='Beszel',sample,systemId,sensor,now=Date.now(),stopped=false}={}){
 const age=now-sample?.observedAt;
 const fresh=!stopped&&sample?.status==='live'&&sample.systemId===systemId&&sample.sensor===sensor&&Number.isFinite(age)&&age>=-5000&&Number.isFinite(sample?.staleAfterMs)&&sample.staleAfterMs>0&&age<=Math.min(sample.staleAfterMs,180000);
 const corehdd=sample?.zfsPools&&Object.hasOwn(sample.zfsPools,'corehdd');
 const diskLabel=corehdd?'COREHDD':'DISK';
 const values=fresh?[percent(sample.cpu),percent(sample.ram),percent(corehdd?sample.zfsPools.corehdd:sample.disk),typeof sample.temperature==='number'&&Number.isFinite(sample.temperature)&&sample.temperature>=-100&&sample.temperature<=300?`${Math.round(sample.temperature)}°C`:null]:[null,null,null,null];
 const state=stopped?'PAUSED':!sample?'WAITING':!fresh?'UNAVAILABLE':values.every(v=>v!==null)?'LIVE':'PARTIAL';
 const color=state==='LIVE'?'#6ee7b7':state==='PARTIAL'?'#fbbf24':'#94a3b8';
 const title=String(name).replace(/[\p{Cc}]/gu,'').slice(0,18);
 const time=Number.isFinite(sample?.observedAt)&&Math.abs(sample.observedAt)<=8640000000000000?new Date(sample.observedAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'';
 const cells=[['CPU',24,94,'#93c5fd'],['MEMORY',136,94,'#c4b5fd'],[diskLabel,24,166,'#5eead4'],['TEMP',136,166,'#fdba74']].map(([label,x,y,accent],i)=>`<text x="${x}" y="${y-19}" font-size="11" font-weight="600" letter-spacing="1" fill="#aab4c5">${escape(label)}</text><text x="${x}" y="${y+14}" font-size="30" font-weight="600" fill="${values[i]===null?'#68758a':accent}">${escape(values[i]??'—')}</text>`).join('');
 // Match the native card behind the scaled image; inset text clears its rounded corners.
 // Opaque bounds prevent CoreBAR from trimming transparent pixels before scaling.
 return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" fill="#2d2f2d"/><g font-family="Arial, DejaVu Sans, sans-serif"><circle cx="28" cy="33" r="4" fill="${color}"/><text x="40" y="39" font-size="16" font-weight="600" fill="#eef2ff">${escape(title)}</text><path d="M24 52H216 M120 68V184 M24 130H216" stroke="#303846" stroke-width="1"/>${cells}<path d="M24 196H216" stroke="#303846"/><text x="24" y="214" font-size="10" font-weight="600" letter-spacing="1" fill="${color}">${state}</text><text x="216" y="214" text-anchor="end" font-size="10" fill="#8792a5">${escape(time)}</text></g></svg>`;
}
export function renderBeszelTile(input){return new Resvg(beszelTileSvg(input)).render().asPng();}
