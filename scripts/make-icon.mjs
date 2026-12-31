// Build a Windows ICO from the suite's native vector mark. Optional design-time tool.
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const sharp=require(process.env.WORKSHOP_SHARP||'sharp');
const png=await sharp(new URL('../ui/assets/workshop.svg',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')).resize(256,256).png().toBuffer();
const header=Buffer.alloc(22);header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);header.writeUInt32LE(png.length,14);header.writeUInt32LE(22,18);
await fs.writeFile(new URL('../desktop/workshop.ico',import.meta.url),Buffer.concat([header,png]));
