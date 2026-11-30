// Launch the actual main process against isolated QA data. Skip only its four
// startup warmups, so this smoke test never downloads Java or contacts Satellite.
const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow } = require('electron');
const setAppDetails=BrowserWindow.prototype.setAppDetails;
if (process.platform==='win32') BrowserWindow.prototype.setAppDetails=function(details) {
  const result=setAppDetails.call(this,details);
  this.__qaAppDetails=details;
  return result;
};
const isolated = path.join(__dirname,'../.qa/real-main-data');
fs.mkdirSync(isolated,{recursive:true});
process.env.APPDATA = isolated;
app.setPath('userData',path.join(isolated,'profile'));
const timeout = global.setTimeout;
global.setTimeout = (fn,delay,...args) => [450,1200,1500,3200].includes(delay) ? timeout(()=>{},0) : timeout(fn,delay,...args);
require('../src/main.js');
