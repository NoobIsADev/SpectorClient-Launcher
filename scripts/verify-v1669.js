'use strict';
const assert=require('node:assert/strict');
const fs=require('./source-fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createDownloadTracker}=require('../src/download-tracker');
const {normalizeAppearance}=require('../src/appearance');
const {validateUpdateConfig}=require('../src/update-config');
const main=fs.readFileSync(path.join(__dirname,'../src/main.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../src/index.html'),'utf8');
const renderer=fs.readFileSync(path.join(__dirname,'../src/renderer.js'),'utf8');
assert.equal(normalizeAppearance({layoutDensity:'compact'}).layoutDensity,'comfortable');
for(const id of ['layoutDensity','previewSoundsBtn','themeNameValue'])assert(!html.includes(`id="${id}"`),`Removed requested setting: ${id}`);
assert(!html.includes('data-theme-option'));
assert(!renderer.includes('class="compatibility-badge"'));
assert(html.includes('id="hoverSounds" type="checkbox" checked'));
for(const id of ['backgroundDim','uiScale','soundVolume'])assert(new RegExp(`id="${id}" class="native-range"`).test(html));
for(const yaml of ['provider: github\nowner: NoobIsADev\nrepo: SpectorClient-Launcher\n','provider: "github" # canonical feed\r\nowner: \'NoobIsADev\'\r\nrepo: "SpectorClient-Launcher"\r\n'])assert.equal(validateUpdateConfig(yaml,'NoobIsADev','SpectorClient-Launcher').provider,'github');
assert.throws(()=>validateUpdateConfig('provider: github\nowner: other\nrepo: other','NoobIsADev','SpectorClient-Launcher'));
async function checkInstall(provider, background=false) {
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'spector-single-task-'));
  const downloads=createDownloadTracker(()=>{});
  let registry={};let transferCount=0;
  const project=provider==='modrinth'?{title:'Entity Culling',icon_url:'https://example.invalid/entity.png'}:{name:'Entity Culling',slug:'entity-culling',logo:{thumbnailUrl:'https://example.invalid/entity.png'}};
  const version={id:'version1',project_id:'entity',game_versions:['1.8.9'],loaders:['forge'],dependencies:[],version_number:'1',files:[{filename:'entity.jar',url:'https://example.invalid/entity.jar',size:4}]};
  const file={id:1,fileName:'entity.jar',fileLength:4,displayName:'1',dependencies:[]};
  const ctx=vm.createContext({downloads,path,fsp,version,MODRINTH_API:'https://example.invalid',FABRIC_API_PROJECT:'fabric-api',CURSEFORGE_API_KEY:'',
    normalizeGameVersion:v=>v,normalizeContentType:v=>v,getContentConfig:()=>({singular:'mod',extensions:['jar']}),modLoaderFor:()=> 'forge',isFabricClient:()=>false,
    request:async()=>project,getCurseForgeProject:async()=>project,getCompatibleCurseForgeFile:async()=>file,getCurseForgeDownloadUrl:async()=>({url:'https://example.invalid/entity.jar'}),
    getContentDir:()=>dir,loadContentRegistry:async()=>({...registry}),saveContentRegistry:async(_type,_game,next)=>{registry=next;},registryStorageKey:(_type,source,id)=>source+':'+id,
    pickModrinthContentFile:v=>v.files[0],modrinthPageUrl:()=>'',contentFilenameAllowed:()=>true,isCoreModFilename:()=>false,send:(channel,data)=>downloads.observe(channel,data),log:()=>{},
    downloadFile:(url,destination,title,options={})=>downloads.file('file:'+destination,title,async progress=>{transferCount++;progress({percent:50,text:'Downloading'});await fsp.writeFile(destination,'test');return destination;},{iconUrl:options.iconUrl})
  });
  const start=main.indexOf(provider==='modrinth'?'async function installModrinthContentVersion(':'async function installCurseForgeContent(');
  const end=main.indexOf(provider==='modrinth'?'// Installer state is separate':'async function installContent(',start);
  vm.runInContext(main.slice(start,end),ctx);
  const operation=()=>vm.runInContext(provider==='modrinth'?"installModrinthContentVersion('1.8.9','mods',version)":"installCurseForgeContent('1.8.9','mods','123')",ctx);
  try {
    if(background)await operation();else await downloads.run('content:1.8.9:mods:'+provider+':entity','Installing…','content',operation);
    const tasks=downloads.snapshot();
    assert.equal(tasks.length,1,`${provider} creates one task, not parent + file`);
    assert.equal(tasks[0].title,'Entity Culling');assert.equal(tasks[0].iconUrl,project.icon_url||project.logo.thumbnailUrl);
    assert.equal(tasks[0].state,'complete');assert.equal(transferCount,1);assert.equal(Object.keys(registry).length,1,'Registry behavior retained');
    downloads.flush();
  } finally {await fsp.rm(dir,{recursive:true,force:true});}
}
(async()=>{await checkInstall('modrinth');await checkInstall('curseforge');await checkInstall('modrinth',true);console.log('PASS v1.6.69: real installer bodies produce single named/artwork tasks for both providers; fixed comfortable, native sliders, removed controls and YAML validation.');})().catch(error=>{console.error(error);process.exitCode=1;});
