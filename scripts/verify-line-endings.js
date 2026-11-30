'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const sourceFs=require('./source-fs');
const root=path.resolve(__dirname,'..');
const fixtureParent=path.join(root,'.qa');fs.mkdirSync(fixtureParent,{recursive:true});
const temp=fs.mkdtempSync(path.join(fixtureParent,'line-endings-'));
const commands=require('../package.json').scripts['verify:ui'].split('&&').map(s=>s.trim());
function convert(directory,eol) {
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})) {
    const file=path.join(directory,entry.name);
    if(entry.isDirectory())convert(file,eol);
    else if(/\.(js|cjs|json|html|css|md|yml|yaml|ps1)$/.test(entry.name))fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n').replace(/\n/g,eol));
  }
}
try {
  const sample=path.join(temp,'fixture.txt');fs.writeFileSync(sample,'one\r\ntwo\r\n');
  assert.equal(sourceFs.readFileSync(sample,'utf8'),'one\ntwo\n');
  assert(sourceFs.readFileSync(sample).equals(fs.readFileSync(sample)),'Binary reads must remain byte-for-byte unchanged');
  for(const [label,eol] of [['LF','\n'],['CRLF','\r\n']]) {
    const fixture=path.join(temp,label);fs.mkdirSync(fixture);
    for(const name of ['src','scripts','build','.github','package.json','README.md','ROLLBACK.md']) {
      const source=path.join(root,name);if(fs.existsSync(source))fs.cpSync(source,path.join(fixture,name),{recursive:true});
    }
    convert(fixture,eol);
    const built=spawnSync(process.execPath,['scripts/build-ui.js'],{cwd:fixture,encoding:'utf8'});
    assert.equal(built.status,0,built.stdout+built.stderr);
    for(const command of commands) {
      const match=/^node (scripts\/verify-v\d+\.js)$/.exec(command);assert(match,'Unsupported regression command: '+command);
      const result=spawnSync(process.execPath,[match[1]],{cwd:fixture,encoding:'utf8'});
      if(result.status!==0)throw Error(`${label}: ${match[1]} failed\n${result.stdout}\n${result.stderr}`);
    }
    console.log(`PASS ${label}: all ${commands.length} regression scripts against a full source fixture.`);
  }
} finally {
  // temp is allocated directly below this project's .qa directory.
  const resolved=path.resolve(temp),allowed=path.resolve(fixtureParent)+path.sep;
  if(resolved.startsWith(allowed))fs.rmSync(resolved,{recursive:true,force:true});
}
