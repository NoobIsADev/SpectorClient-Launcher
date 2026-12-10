'use strict';

const fs = require('node:fs');
const path = require('node:path');

if (process.versions.electron) {
  const { app, dialog } = require('electron');
  app.relaunch = () => {}; // The parent drives each restart with the same isolated profile.
  dialog.showMessageBox = async (...args) => { const options = args.at(-1); console.error(options.message, options.detail); app.exit(2); };
  require('prismarine-auth').Authflow.prototype.getMinecraftJavaToken = async () => { throw new Error('Offline QA account'); };
  process.env.APPDATA = process.env.SPECTOR_QA_STORAGE;
  const timeout = global.setTimeout;
  global.setTimeout = (fn, delay, ...args) => [450,1200,1500,3200].includes(delay)
    ? timeout(() => {}, 0) : timeout(fn, delay, ...args);
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [process.env.SPECTOR_QA_TARGET] });
  require('../src/main.js');
} else {
  const assert = require('node:assert/strict');
  const { _electron } = require('playwright');
  const { checkStorage, copyStorage, readLocation } = require('../src/game-storage');
  const qa = path.resolve(__dirname, '../.qa');
  fs.mkdirSync(qa, {recursive:true});
  const sandbox = fs.mkdtempSync(path.join(qa, 'storage-'));
  const root = path.join(sandbox, 'spectorclient');
  const profile = path.join(root, 'launcher-data');
  const parent = path.join(sandbox, 'Other drive');
  const destination = path.join(parent, 'SpectorClient');
  const env = {...process.env, SPECTOR_QA_STORAGE:sandbox, SPECTOR_QA_TARGET:parent};
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, data);
  };
  const id = '01234567-89ab-4def-8123-456789abcdef';
  const account = {id, uuid:id, name:'SavedPlayer'};
  async function run() {
    fs.mkdirSync(parent);
    write(path.join(profile, 'settings.json'), JSON.stringify({accounts:[account], selectedAccountId:id, selectedGameVersion:"26.4", socialPresenceMode:"dnd"}));
    write(path.join(profile, 'accounts', id, 'fixture.json'), 'local account cache');
    write(path.join(profile,'mod-backups','manual.jar'), 'saved backup');
    write(path.join(profile,'default-mods-26.3.json'),'{}');
    write(path.join(profile,'home-background.png'),'background fixture');
    write(path.join(root,'options.txt'), 'modern options');
    const files = {
      'instances/26.3/mods/custom.jar':'manual mod', 'instances/1.8.9/options.txt':'legacy options',
      'instances/26.3/screenshots/private.png':'screenshot', 'saves/Farm/level.dat':'world',
      'resourcepacks/local.zip':'pack', 'shaderpacks/user.zip':'shader', 'config/keys.json':'keybindings',
      'runtime/java-25/fixture.txt':'runtime'
    };
    for (const [name, data] of Object.entries(files)) write(path.join(root,name),data);
    // Choose through the real settings button, then run the offline maintenance boot.
    const first = await _electron.launch({args:[__filename], env});
    const initial = await first.firstWindow();
    await initial.waitForFunction(() => document.querySelector('#gameDirectory').textContent.includes('storage-'));
    await initial.locator('[data-view="settings"]').click();
    await Promise.all([first.waitForEvent('close'), initial.locator('#changeGameFolderBtn').click()]);
    const restart = require('node:util').promisify(require('node:child_process').execFile);
    await restart(require('electron'), [__filename], {env, timeout:45000, windowsHide:true});
    for (let attempt = 0; attempt < 2; attempt++) {
      const app = await _electron.launch({args:[__filename], env});
      try {
        const page = await app.firstWindow();
        await page.waitForFunction(() => document.querySelector('#gameDirectory').textContent.includes('storage-'));
        assert.equal(await page.locator('#gameDirectory').textContent(), destination);
        const info = await page.evaluate(() => window.launcher.getClientInfo());
        assert(info.supportedVersions.every(v => v.modsDirectory.startsWith(destination + path.sep)));
        const settings = await page.evaluate(() => window.launcher.getSettings());
        assert.equal(settings.selectedAccountId, id);
        assert.equal(settings.accounts[0].name, account.name);
        assert.deepEqual(await app.evaluate(({app}) => [app.getPath('userData'),process.env.SPECTORCLIENT_GAME_DIR,
          process.env.SPECTORCLIENT_LAUNCHER_DATA]), [path.join(destination,'launcher-data'),destination,profile]);
        const data = path.join(destination,'launcher-data');
        assert(!fs.existsSync(path.join(data,'accounts')) && !fs.existsSync(path.join(data,'settings.json')));
        assert.equal(fs.readFileSync(path.join(profile,'accounts',id,'fixture.json'),'utf8'),'local account cache');
        assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(profile,'settings.json')))).sort(), ['accounts','selectedAccountId','socialPresenceMode']);
        assert.equal(settings.selectedGameVersion,'26.4');
        assert.equal(fs.readFileSync(path.join(data,'mod-backups','manual.jar'),'utf8'),'saved backup');
        for (const file of ['home-background.png','default-mods-26.3.json']) {
          assert(!fs.existsSync(path.join(profile,file))); assert(fs.existsSync(path.join(data,file)));
        }
        const saved = await page.evaluate(async () => {
          const s=await window.launcher.getSettings(); return window.launcher.saveSettings({...s, soundVolume:17});
        });
        assert.equal(saved.soundVolume,17);
        assert.equal(JSON.parse(fs.readFileSync(path.join(data,'preferences.json'))).soundVolume,17);
        assert(!fs.readFileSync(path.join(data,'preferences.json'),'utf8').includes(id));
        for (const [name, data] of Object.entries(files)) {
          assert.equal(fs.readFileSync(path.join(destination,name),'utf8'),data);
          assert(!fs.existsSync(path.join(root,name)));
        }
        assert.equal(fs.realpathSync(path.join(destination,'instances/26.3/saves')), fs.realpathSync(path.join(destination,'saves')));
        fs.writeFileSync(path.join(destination,'instances/26.3/options.txt'),'new options');
        assert.equal(fs.readFileSync(path.join(destination,'options.txt'),'utf8'),'new options');
        assert(!fs.existsSync(path.join(root,'options.txt')));
      } finally { await app.close(); }
    }
    const location = await readLocation(profile);
    await assert.rejects(copyStorage(destination, destination, profile), /outside/);
    await assert.rejects(copyStorage(root, parent, profile), /already exists/);
    const retryParent = path.join(sandbox,'retry');
    fs.mkdirSync(retryParent);
    await assert.rejects(copyStorage(destination, retryParent, profile, () => { throw Error('Interrupted'); }), /Interrupted/);
    assert.deepEqual(fs.readdirSync(retryParent), []);
    assert.deepEqual(await readLocation(profile), location);
    const second = await copyStorage(destination, retryParent, profile);
    assert.equal(fs.realpathSync(path.join(second.gameDirectory,'instances/26.3/config')), fs.realpathSync(path.join(second.gameDirectory,'config')));
    assert(!fs.existsSync(destination));
    fs.renameSync(second.gameDirectory, second.gameDirectory + '-unmounted');
    await assert.rejects(checkStorage(await readLocation(profile)));
    // Upgrade an already-relocated 1.6.77 installation, including its original backup.
    const legacy = path.join(sandbox, 'old-user'), oldRoot = path.join(legacy, 'spectorclient');
    const oldProfile = path.join(oldRoot, 'launcher-data'), external = path.join(sandbox, 'old-custom-drive');
    const oldId = require('node:crypto').randomUUID();
    write(path.join(oldProfile, 'game-storage.json'), JSON.stringify({id:oldId, gameDirectory:external, launcherDataDirectory:oldProfile}));
    write(path.join(oldProfile,'accounts',id,'fixture.json'),'account cache');
    write(path.join(oldProfile,'settings.json'),JSON.stringify({accounts:[account],selectedAccountId:id,selectedGameVersion:'1.8.9',socialPresenceMode:'dnd'}));
    write(path.join(oldProfile,'Local Storage','fixture.bin'),'renderer state');
    write(path.join(oldProfile,'default-mods-26.3.json'),'opt-outs');
    write(path.join(oldRoot,'saves','Farm','level.dat'),'older world');
    fs.mkdirSync(path.join(oldRoot,'instances','26.3'),{recursive:true});
    fs.symlinkSync(path.join(oldRoot,'saves'),path.join(oldRoot,'instances','26.3','saves'),process.platform==='win32'?'junction':'dir');
    write(path.join(external,'.spector-storage-id'),oldId);
    write(path.join(external,'saves','Farm','level.dat'),'current world');
    const legacyEnv = {...env, SPECTOR_QA_STORAGE:legacy};
    await restart(require('electron'), [__filename], {env:legacyEnv,timeout:45000,windowsHide:true});
    const portable = path.join(external,'launcher-data'), backup = path.join(portable,'previous-game-files');
    assert.equal(fs.readFileSync(path.join(backup,'instances','26.3','saves','Farm','level.dat'),'utf8'),'older world');
    assert.equal(fs.readFileSync(path.join(external,'saves','Farm','level.dat'),'utf8'),'current world');
    assert.equal(fs.readFileSync(path.join(portable,'default-mods-26.3.json'),'utf8'),'opt-outs');
    assert.equal(fs.readFileSync(path.join(portable,'Local Storage','fixture.bin'),'utf8'),'renderer state');
    assert(!fs.existsSync(path.join(oldRoot,'saves')));
    assert(!fs.existsSync(path.join(portable,'accounts')));
    assert.equal(JSON.parse(fs.readFileSync(path.join(portable,'preferences.json'))).selectedGameVersion,'1.8.9');
    assert.equal(JSON.parse(fs.readFileSync(path.join(oldProfile,'settings.json'))).selectedAccountId,id);
    assert.equal((await readLocation(oldProfile)).layoutVersion,2);
    // An absent drive must never initialize fresh storage or a replacement account file.
    fs.renameSync(external,external+'-disconnected');
    await assert.rejects(restart(require('electron'),[__filename],{env:legacyEnv,timeout:15000,windowsHide:true}),e=>e.code===2);
    assert(!fs.existsSync(external));
    assert.equal(fs.readFileSync(path.join(oldProfile,'accounts',id,'fixture.json'),'utf8'),'account cache');
    console.log('PASS 1.6.77 upgrade, backup preservation and unavailable drive handling.');
    console.log('PASS storage picker, restart, independent mods and saves, shared links, stable account profile, repeat copy and failed-copy recovery');
  }
  run().catch(error => { console.error(error); process.exitCode=1; }).finally(() => {
    if (path.dirname(sandbox) === qa) fs.rmSync(sandbox,{recursive:true,force:true});
  });
}

