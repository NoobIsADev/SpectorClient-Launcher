const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
app.setPath('userData', path.join(__dirname,'../.qa/profile'));
app.on('window-all-closed',()=>app.quit());
const base = {selectedAccountId:null,accounts:[],selectedGameVersion:'26.2',minRamGb:4,maxRamGb:6,width:1280,height:720,uiScale:1,soundVolume:42,soundsEnabled:true,animationsEnabled:true,theme:'classic',layoutDensity:'comfortable',backgroundDim:35,friendsCollapsed:false};
let settings = {...base};
let tasks = [];
let social = {connection:'disconnected',friends:[],incoming:[],outgoing:[],blocked:[]};
globalThis.qaSeed = (next, nextSocial) => { settings = {...base,...next}; social = nextSocial || social; };
const versions = ['26.2','26.3','1.21.11','1.8.9'].map(v=>({gameVersion:v,label:'SpectorClient '+v,loader:v==='1.8.9'?'forge':'fabric',modsDirectory:'SpectorClient/instances/'+v+'/mods',javaMajor:v==='1.8.9'?8:v==='1.21.11'?21:25}));
const items = [
  {projectId:'sodium',title:'Sodium',author:'CaffeineMC',description:'A modern rendering engine that improves frame rates and keeps your world looking beautiful.',downloads:94000000,slug:'sodium'},
  {projectId:'iris',title:'Iris Shaders',author:'IrisShaders',description:'See your world in a different light with beautiful, compatible shader packs.',downloads:42000000},
  {projectId:'fresh',title:'Fresh Animations',author:'FreshLX',description:'Bring your world to life with expressive animations and more character.',downloads:12000000},
  {projectId:'distant',title:'Distant Horizons',author:'James Seibel',description:'Explore farther with breathtaking views beyond the normal render distance.',downloads:18000000}
];
items.forEach(item => { item.iconUrl='assets/spector-logo.png'; });
const channels = [...require('fs').readFileSync(path.join(__dirname,'../src/preload.js'),'utf8').matchAll(/ipcRenderer.invoke\('([^']+)'/g)].map(m=>m[1]);
let window;
for(const channel of channels) ipcMain.handle(channel,async (_,...args)=> {
  if(channel==='settings:get') return {...settings};
  if(channel==='settings:save') return settings={...settings,...args[0]};
  if(channel==='appearance:set-theme') return settings={...settings,theme:args[0]};
  if(channel==='appearance:save') {settings={...settings,...args[0]};return args[0];}
  if(channel==='appearance:choose-background') return {dataUrl:'data:image/png;base64,'+require('fs').readFileSync(path.join(__dirname,'../src/assets/steve-default.png')).toString('base64')};
  if(channel==='downloads:list') return tasks;
  if(channel==='downloads:clear') return tasks=tasks.filter(t=>t.state==='active');
  if(channel==='downloads:retry') {tasks=tasks.filter(t=>t.id!==args[0]);window.webContents.send('downloads-changed',tasks);return tasks;}
  if(channel==='client:info') return {productName:'SpectorClient',gameDirectory:'SpectorClient data',platform:'win32',supportedVersions:versions};
  if(channel==='game:get-status') return {running:false};
  if(channel==='logs:get-history') return [];
  if(channel==='social:get-state'||channel==='social:connect'||channel==='social:reconnect') return social;
  if(channel==='content:list') return [];
  if(channel==='content:statuses') return {};
  if(channel==='content:search') {await new Promise(r=>setTimeout(r,180));return {items,total:4,totalPages:1,page:1,pageSize:24};}
  if(channel==='account:skin-data') return 'data:image/png;base64,'+require('fs').readFileSync(path.join(__dirname,'../src/assets/steve-default.png')).toString('base64');
  if(channel==='account:get-cosmetics') return {skins:[],capes:[]};
  if(channel==='notifications:status') return {supported:false};
  if(channel==='window:control') return true;
  return null;
});
ipcMain.handle('qa:seed',(_,_settings,_tasks,_social)=>{settings={...base,..._settings};tasks=_tasks||[];social=_social||social;});
app.whenReady().then(()=>{
  window=new BrowserWindow({width:1240,height:760,show:false,frame:false,webPreferences:{preload:path.join(__dirname,'../src/preload.js'),contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  window.webContents.session.webRequest.onBeforeRequest((details,callback)=>callback({cancel:/^https?:/.test(details.url)}));
  window.loadFile(path.join(__dirname,'../src/index.html'));
});
