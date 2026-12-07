import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
if(process.platform!=='darwin')throw Error('The host metrics helper requires macOS');
const output=fileURLToPath(new URL('../artifacts/runtime/ultra-craft-host-metrics',import.meta.url));mkdirSync(new URL('../artifacts/runtime/',import.meta.url),{recursive:true});
execFileSync('/usr/bin/clang',['-Wall','-Wextra','-Werror','-fobjc-arc','-mmacosx-version-min=10.15','-framework','Foundation',fileURLToPath(new URL('./native-host-metrics.m',import.meta.url)),'-o',output],{stdio:'inherit'});
console.log(`Built ${output}. No metrics were sent to CoreBAR.`);
