import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run=promisify(execFile);
const serial=process.argv[2];
if(!serial||! /^[A-Za-z0-9_.:-]{1,128}$/.test(serial)){
 console.error('Usage: node scripts/inspect-corebar-usb.mjs <ADB serial or address:port>');
 process.exit(1);
}
// Read-only inspection of the interface used by this firmware's keyboard writer.
const command='cat /sys/class/udc/5100000.udc-controller/state; cat /sys/class/udc/5100000.udc-controller/current_speed; cat /config/usb_gadget/g1/idVendor; cat /config/usb_gadget/g1/idProduct; cat /config/usb_gadget/g1/functions/hid.usb0/report_length';
try{
 const {stdout}=await run('adb',['-s',serial,'shell',command],{timeout:10000,maxBuffer:16000});
 const lines=stdout.trim().split(/\r?\n/);
 if(lines.length!==5||!/^0x[\da-f]{4}$/i.test(lines[2])||!/^0x[\da-f]{4}$/i.test(lines[3])||!/^\d+$/.test(lines[4]))throw Error('Unsupported or incomplete firmware USB state');
 let mac=null;
 if(process.platform==='darwin'){
  const {stdout:usb}=await run('ioreg',['-p','IOUSB','-l','-w','0'],{timeout:10000,maxBuffer:2_000_000});
  mac={corebarNamedDevicePresent:/"USB Product Name" = "CB01"/.test(usb),wchBridgePresent:/"USB Product Name" = "WCH UART TO KB-MS/.test(usb)};
 }
 console.log(JSON.stringify({readOnly:true,device:{state:lines[0],speed:lines[1],vendorId:lines[2],productId:lines[3],reportBytes:Number(lines[4])},mac,
  interpretation:lines[0]==='not attached'?'CoreBAR native USB interface is not attached. A WCH bridge alone does not establish this keyboard path.':'USB state observed; verify a harmless keystroke separately.',
  limits:'Specific to the inspected CoreBAR firmware layout. Does not change USB mode, test key output, or establish which cable/port is connected.'},null,2));
}catch(error){console.error(`USB inspection unavailable: ${error.code||error.message}`);process.exitCode=1;}
