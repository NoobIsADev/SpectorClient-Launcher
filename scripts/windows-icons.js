const fs = require('node:fs/promises');
const path = require('node:path');
const { PNG } = require('pngjs');
function createWindowsIcon(buffer) {
  const source = PNG.sync.read(buffer);
  const sizes = [16,24,32,48,64,128,256];
  const frames = sizes.map(size => {
    const image = new PNG({width:size,height:size});
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const x0=Math.floor(x*source.width/size),x1=Math.ceil((x+1)*source.width/size);
      const y0=Math.floor(y*source.height/size),y1=Math.ceil((y+1)*source.height/size);
      let r=0,g=0,b=0,alpha=0,count=0;
      for(let sy=y0;sy<y1;sy++) for(let sx=x0;sx<x1;sx++) {
        const i=(sy*source.width+sx)*4, a=source.data[i+3]/255;
        r+=source.data[i]*a;g+=source.data[i+1]*a;b+=source.data[i+2]*a;alpha+=a;count++;
      }
      const i=(y*size+x)*4;
      image.data[i]=alpha?r/alpha:0;image.data[i+1]=alpha?g/alpha:0;image.data[i+2]=alpha?b/alpha:0;image.data[i+3]=255*alpha/count;
    }
    return PNG.sync.write(image);
  });
  const header=Buffer.alloc(6+16*sizes.length);header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
  let offset=header.length;
  frames.forEach((frame,i)=>{const o=6+16*i;header[o]=sizes[i]===256?0:sizes[i];header[o+1]=header[o];header.writeUInt16LE(1,o+4);header.writeUInt16LE(32,o+6);header.writeUInt32LE(frame.length,o+8);header.writeUInt32LE(offset,o+12);offset+=frame.length;});
  return Buffer.concat([header,...frames]);
}
async function writeWindowsIcons(png) {
  const root=path.join(__dirname,'..'), icon=createWindowsIcon(png);
  await Promise.all([fs.writeFile(path.join(root,'build/icon.ico'),icon),fs.writeFile(path.join(root,'src/assets/spectorclient.ico'),icon)]);
}
module.exports={createWindowsIcon,writeWindowsIcons};
if(require.main===module) fs.readFile(path.join(__dirname,'../build/icon.png')).then(writeWindowsIcons).then(()=>console.log('Generated multi-resolution Windows application icons.')).catch(error=>{console.error(error);process.exitCode=1;});
