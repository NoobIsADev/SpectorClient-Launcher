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
    const clientInfo = await page.evaluate(() => window.launcher.getClientInfo());
    assert.equal(clientInfo.defaultGameVersion, '26.3');
    const fabric = clientInfo.supportedVersions.find(profile => profile.gameVersion === '26.4.1');
    assert.equal(fabric.loader, 'fabric');
    assert.equal(fabric.modUrl, 'https://spectorclient.com/mod/download');
    assert.equal(fabric.javaMajor, 25);
    assert.equal(path.basename(path.dirname(fabric.modsDirectory)), '26.4.1');
    const isolatedUserData=await instance.evaluate(({app})=>app.getPath('userData'));
    require('node:fs').writeFileSync(path.join(isolatedUserData,'settings.json'),JSON.stringify({theme:'prince',layoutDensity:'compact',hoverSounds:false,accounts:[]}));
    const migrated=await page.evaluate(()=>window.launcher.getSettings());
    assert.equal(migrated.selectedGameVersion, '26.3', 'Missing selection uses the first-install default');
    await page.evaluate(current => window.launcher.saveSettings({...current, selectedGameVersion:'26.2'}), migrated);
    assert.equal((await page.evaluate(()=>window.launcher.getSettings())).selectedGameVersion, '26.2');
    assert.equal(migrated.theme,'classic');assert.equal(migrated.layoutDensity,'comfortable');assert.equal(migrated.hoverSounds,true);
    await page.evaluate(async()=>{const current=await window.launcher.getSettings();return window.launcher.saveSettings({...current,hoverSounds:false});});
    assert.equal((await page.evaluate(()=>window.launcher.getSettings())).hoverSounds,false,'Explicit mute preference remains available after migration');
    await page.evaluate(async()=>{const current=await window.launcher.getSettings();return window.launcher.saveSettings({...current,hoverSounds:true});});
    const prefs=await page.evaluate(()=>window.launcher.saveAppearance({backgroundDim:44,accentColor:'#b8dd9f'}));
    assert.equal(prefs.backgroundDim,44);
    assert.equal((await page.evaluate(()=>window.launcher.getSettings())).accentColor,'#b8dd9f');
    await page.evaluate(()=>window.launcher.saveAppearance({backgroundDim:35,accentColor:''}));
    assert.equal(await page.evaluate(()=>typeof window.launcher.getDownloads),'undefined');
    await page.locator('[data-view="settings"]').click();
    await page.locator('#backgroundFileInput').setInputFiles(path.join(__dirname,'../src/assets/steve-default.png'));
    await page.waitForFunction(()=>!document.getElementById('chooseBackgroundBtn').disabled);
    await page.waitForTimeout(400);
    const withBackground=await page.evaluate(()=>window.launcher.getSettings());
    assert(withBackground.customBackground.startsWith('spector-background://local/current?v='));
    const persisted=JSON.parse(require('node:fs').readFileSync(path.join(isolatedUserData,'settings.json'),'utf8'));
    assert.equal(persisted.customBackground,withBackground.customBackground,'Real settings file retains a short asset URL');
    const decoded=await page.evaluate(async url=>{const image=new Image();image.src=url;await image.decode();return [image.naturalWidth,image.naturalHeight];},withBackground.customBackground);
    assert.deepEqual(decoded,[64,64],'Real main protocol serves the uploaded file');
    await page.locator('#resetBackgroundBtn').click();
    await page.waitForTimeout(400);
    await page.locator('[data-view="home"]').click();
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
    console.log('PASS actual Electron main: isolated settings, new IPC handlers, persisted appearance, Downloads removal and detached log window.');
  } finally { await instance.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
