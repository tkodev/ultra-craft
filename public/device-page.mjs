import {element as el} from './widgets.mjs';
import {pageContents} from './navigation.mjs';
import {mountDevice} from './device.mjs';
import {navigationCopy as c} from './constants/navigation.mjs';
export function mountDevicePage(root){const main=el('main','workspace device-page');main.append(el('h1','',c.deviceTitle),el('p','page-intro',c.deviceIntro));const panel=el('section','panel device-panel');panel.append(el('p','hint',c.deviceHint));main.append(panel);pageContents(root,main,'/device');return mountDevice(panel);}
