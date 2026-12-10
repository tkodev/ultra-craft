import {deflateSync} from 'node:zlib';
import {crc32,validateIconPng} from '../workspace/native-assets.mjs';
import {decodeVivoPng} from './native-vivo-archive.mjs';

function png(image){
 const {width,height,rgba}=image;
 const chunk=(type,data)=>{const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(type,4);data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out;};
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const rows=Buffer.alloc((width*4+1)*height);
 for(let y=0;y<height;y++)rgba.copy(rows,y*(width*4+1)+1,y*width*4,(y+1)*width*4);
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}

// Keep-aspect sizing follows QSize's integer arithmetic. Filtering is our own
// alpha-aware bilinear implementation, not a byte-identical Qt smooth scaler.
function scaled(source,boxWidth,boxHeight){
 const fitWidth=Math.floor(boxHeight*source.width/source.height);
 const width=fitWidth<=boxWidth?fitWidth:boxWidth;
 const height=fitWidth<=boxWidth?boxHeight:Math.floor(boxWidth*source.height/source.width);
 if(width<1||height<1)throw Error('Image is too narrow at this scale; choose a larger scale or a less narrow image');
 const rgba=Buffer.alloc(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const sx=Math.max(0,Math.min(source.width-1,(x+.5)*source.width/width-.5));
  const sy=Math.max(0,Math.min(source.height-1,(y+.5)*source.height/height-.5));
  const x0=Math.floor(sx),y0=Math.floor(sy),dx=sx-x0,dy=sy-y0;
  const samples=[[x0,y0,(1-dx)*(1-dy)],[Math.min(x0+1,source.width-1),y0,dx*(1-dy)],
   [x0,Math.min(y0+1,source.height-1),(1-dx)*dy],[Math.min(x0+1,source.width-1),Math.min(y0+1,source.height-1),dx*dy]];
  const sums=[0,0,0];let alpha=0;
  for(const [px,py,weight]of samples){const at=(py*source.width+px)*4,a=source.rgba[at+3]*weight;alpha+=a;for(let c=0;c<3;c++)sums[c]+=source.rgba[at+c]*a;}
  const at=(y*width+x)*4;rgba[at+3]=Math.round(alpha);
  if(alpha)for(let c=0;c<3;c++)rgba[at+c]=Math.round(sums[c]/alpha);
 }
 return {width,height,rgba};
}

export function prepareVivoButtonImages(input,scale){
 if(!Number.isSafeInteger(scale)||scale<1||scale>100)throw Error('Vivo image scale must be between 1 and 100');
 const raw=validateIconPng(input),source=decodeVivoPng(raw);
 // Desktop 1.0.1.0: trunc(scale/100*240), then 80% of normal dimensions.
 const size=Math.trunc(scale/100*240),normal=scaled(source,size,size);
 const pressed=scaled(normal,Math.trunc(normal.width*.8),Math.trunc(normal.height*.8));
 return {raw,unpressed:png(normal),pressed:png(pressed),dimensions:{normal:[normal.width,normal.height],pressed:[pressed.width,pressed.height]}};
}
