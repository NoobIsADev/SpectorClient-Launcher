const {_electron:electron}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const instance=await electron.launch({args:[path.join(__dirname,'main-smoke.cjs')]});
  try {
    const page=await instance.firstWindow();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.waitForFunction(()=>document.getElementById('gameDirectory').textContent.includes('real-main-data'));
    const original=await page.evaluate(()=>window.launcher.getSettings());
    assert.equal(original.accounts.length,0,'Test uses isolated settings');
    assert(original.gameDirectory.includes('real-main-data'));
    const isolatedUserData=await instance.evaluate(({app})=>app.getPath('userData'));
    require('node:fs').writeFileSync(path.join(isolatedUserData,'settings.json'),JSON.stringify({theme:'prince',layoutDensity:'compact',hoverSounds:false,accounts:[]}));
    const migrated=await page.evaluate(()=>window.launcher.getSettings());
    assert.equal(migrated.theme,'classic');assert.equal(migrated.layoutDensity,'comfortable');assert.equal(migrated.hoverSounds,true);
    await page.evaluate(async()=>{const current=await window.launcher.getSettings();return window.launcher.saveSettings({...current,hoverSounds:false});});
    assert.equal((await page.evaluate(()=>window.launcher.getSettings())).hoverSounds,false,'Explicit mute preference remains available after migration');
    await page.evaluate(async()=>{const current=await window.launcher.getSettings();return window.launcher.saveSettings({...current,hoverSounds:true});});
    const prefs=await page.evaluate(()=>window.launcher.saveAppearance({backgroundDim:44,accentColor:'#b8dd9f'}));
    assert.equal(prefs.backgroundDim,44);
    assert.equal((await page.evaluate(()=>window.launcher.getSettings())).accentColor,'#b8dd9f');
    await page.evaluate(()=>window.launcher.saveAppearance({backgroundDim:35,accentColor:''}));
    assert(Array.isArray(await page.evaluate(()=>window.launcher.getDownloads())));
    if (process.platform==='win32') {
      const branding=await instance.evaluate(({BrowserWindow,nativeImage})=>{
        const window=BrowserWindow.getAllWindows()[0], details=window.__qaAppDetails;
        const handle=window.getNativeWindowHandle();
        return { details, handle:(handle.length===8?handle.readBigUInt64LE():BigInt(handle.readUInt32LE())).toString(), iconValid:details && !nativeImage.createFromPath(details.appIconPath).isEmpty() };
      });
      assert(branding.iconValid,'Actual running window uses a decodable Windows icon');
      assert.equal(branding.details.appId,'client.spector.launcher');
      assert(branding.details.appIconPath.endsWith('spectorclient.ico'));
      require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'read-window-icon.ps1'),'-WindowHandle',branding.handle,'-OutputPath',path.resolve('.qa/native-window-icon.png')],{windowsHide:true});
    }
    const next=instance.waitForEvent('window');
    await page.evaluate(()=>window.launcher.openLogsWindow('classic'));
    const logs=await next;
    await logs.waitForSelector('#logOutput');
    await logs.screenshot({path:'.qa/screenshots/logs-real.png',animations:'disabled'});
    await page.screenshot({path:'.qa/screenshots/home-real.png',animations:'disabled'});
    assert.deepEqual(errors,[]);
    console.log('PASS actual Electron main: isolated settings, new IPC handlers, persisted appearance, activity snapshot and detached log window.');
  } finally { await instance.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
