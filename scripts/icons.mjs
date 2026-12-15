import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
function crc32(buffer) { let crc=0xffffffff;for(const byte of buffer){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0; }
function chunk(name,data) { const type=Buffer.from(name),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([size,type,data,crc]); }
export async function createIcons() {
  await mkdir('dist/icons',{recursive:true});
  for(const size of [16,32,48,128]) {
    const raw=Buffer.alloc((size*4+1)*size);
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const px=x/size,py=y/size;
      const white=(px>=.32&&px<=.44&&py>=.23&&py<=.78)||(px>=.32&&px<=.71&&py>=.23&&py<=.35)||(px>=.32&&px<=.63&&py>=.46&&py<=.58);
      const i=y*(size*4+1)+1+x*4; raw[i]=white?255:40;raw[i+1]=white?255:89;raw[i+2]=white?255:197;raw[i+3]=255;
    }
    const header=Buffer.alloc(13);header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
    await writeFile(`dist/icons/${size}.png`,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
  }
}
