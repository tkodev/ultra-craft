import {element as el} from './widgets.mjs';
import {navigationCopy as c} from './constants/navigation.mjs';
export function icon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.5');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','ui-icon');
 const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',c.icons[name]||c.icons.profiles);svg.append(path);return svg;
}
export function navigation(current) {
 const header=el('header','app-header'),brand=el('a','brand');brand.href='/';const mark=el('span','brand-mark');mark.setAttribute('aria-hidden','true');for(let i=0;i<3;i++)mark.append(el('i'));brand.append(mark,el('span','brand-name',c.title));
 const nav=el('nav','primary-nav');nav.setAttribute('aria-label',c.label);
 for(const [href,label,key] of c.links){const link=el('a');link.href=href;link.append(icon(key),el('span','',label));if(href===current)link.setAttribute('aria-current','page');nav.append(link);}
 const footer=el('div','nav-footer');footer.append(icon('device'),el('strong','',c.local),el('p','',c.localNote));header.append(brand,el('p','nav-group',c.group),nav,footer);return header;
}
export function pageContents(root,main,current){
 root.classList.add('management');main.id='workspace';main.tabIndex=-1;
 const skip=el('a','skip-link',c.skip);skip.href='#workspace';root.replaceChildren(skip,navigation(current),main);
}
export function focusResult(root){const node=root.querySelector('[role="alert"]:not(:empty)')||root.querySelector('[role="status"]');if(node){node.tabIndex=-1;node.focus();}}
