import {execFileSync} from 'node:child_process';import {mkdirSync} from 'node:fs';import {fileURLToPath} from 'node:url';
if(process.platform!=='darwin')throw Error('The text-entry helper requires macOS');
const output=fileURLToPath(new URL('../artifacts/runtime/ultra-craft-text-input',import.meta.url));mkdirSync(new URL('../artifacts/runtime/',import.meta.url),{recursive:true});
execFileSync('/usr/bin/clang',['-Wall','-Wextra','-Werror','-mmacosx-version-min=10.15','-framework','ApplicationServices','-framework','AppKit',fileURLToPath(new URL('./native-host-text.m',import.meta.url)),'-o',output],{stdio:'inherit'});
console.log(`Built ${output}. No keyboard events were sent.`);
