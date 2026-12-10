'use strict';

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { readLocation, checkStorage, copyStorage, pendingFile, receipt } = require('./game-storage');
const { readJson, writeJson, splitSettings } = require('./storage-profile');

// Chromium chooses its disk profile before ready. During a move, open a
// temporary session so all original databases are closed and safe to copy.
function configureStorage(app, profile, defaultRoot) {
  let location, maintenance = false;
  try {
    let raw;
    try { raw = fs.readFileSync(path.join(profile, 'game-storage.json'), 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (raw !== undefined) {
      location = JSON.parse(raw);
      if (!path.isAbsolute(location.gameDirectory) || location.layoutVersion !== 2 ||
          fs.readFileSync(path.join(location.gameDirectory, '.spector-storage-id'), 'utf8') !== location.id) {
        maintenance = true;
      }
      if (!maintenance) {
        fs.accessSync(path.join(location.gameDirectory, 'launcher-data', 'preferences.json'));
        maintenance = [location.gameDirectory, path.join(location.gameDirectory, 'launcher-data')].some(
          directory => fs.existsSync(path.join(directory, receipt)));
      }
    }
    if (fs.existsSync(path.join(profile, pendingFile))) maintenance = true;
  } catch { maintenance = true; }
  const root = location?.gameDirectory || defaultRoot;
  const key = createHash('sha256').update(profile).digest('hex').slice(0, 24);
  const temporary = path.join(os.tmpdir(), 'spector-storage-' + key);
  const owner = path.join(temporary, '.spector-maintenance');
  if (!maintenance && fs.existsSync(owner)) {
    try {
      if (fs.lstatSync(temporary).isDirectory() && fs.readFileSync(owner, 'utf8') === profile) {
        fs.rmSync(temporary, {recursive:true, force:true});
      }
    } catch { /* May still be closing on Windows. Retry at next startup. */ }
  }
  const data = maintenance ? temporary : path.join(root, 'launcher-data');
  fs.mkdirSync(data, { recursive: true });
  if (maintenance) fs.writeFileSync(owner, profile);
  app.setPath('userData', data);
  app.setPath('sessionData', data);
  app.setPath('crashDumps', path.join(data, 'Crashpad'));
  app.setAppLogsPath(path.join(data, 'logs'));
  return { root, data, location, maintenance };
}

async function finishStorageMove({app, BrowserWindow, dialog}, profile, defaultRoot, oldUpdateCache) {
  let window;
  const progress = (file, bytes) => {
    if (!window || window.isDestroyed()) return;
    window.setTitle('Moving SpectorClient · ' + Math.floor(bytes / 1048576) + ' MiB · ' + path.basename(file));
  };
  try {
    const old = await readLocation(profile);
    await checkStorage(old);
    if (old?.layoutVersion === 2) {
      for (const directory of [old.gameDirectory, path.join(old.gameDirectory, 'launcher-data')]) {
        const file = path.join(directory, receipt);
        const transfer = await readJson(file, null);
        if (!transfer) continue;
        if (transfer.id !== old.id || !transfer.ready || transfer.profile !== profile) throw new Error('Unexpected storage transfer record at ' + file);
        const local = await readJson(path.join(profile, 'settings.json'), {});
        await writeJson(path.join(profile, 'settings.json'), splitSettings(local).accounts);
        await dialog.showMessageBox({type:'info', message:'The new storage is ready. Cleanup was interrupted.',
          detail:'Some original files may remain in ' + transfer.source});
        await fsp.unlink(file);
      }
    }
    const pending = await readJson(path.join(profile, pendingFile), null);
    if ((pending && old?.id !== pending.id) || (old && old.layoutVersion !== 2)) {
      window = new BrowserWindow({ width: 500, height: 150, resizable: false, autoHideMenuBar: true, closable: false,
        title: 'Moving SpectorClient', webPreferences: {sandbox:true, contextIsolation:true} });
      await window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
        '<body style="color:#edf5fa;background:#171e26;font:16px system-ui;padding:8px 20px">Moving and verifying your files…<p style="font-size:13px">The launcher will reopen when the move finishes.</p></body>'));
      window.setProgressBar(2);
      const result = await copyStorage(old?.gameDirectory || defaultRoot, pending?.parent, profile, progress,
        { id: pending?.id || old.id, upgrade: !pending, oldUpdateCache });
      if (result.retained.length) {
        await dialog.showMessageBox(window, {type:'info', message:'Storage moved. Some original files were kept.',
          detail:result.retained.slice(0, 8).join('\n')});
      }
    }
    await fsp.rm(path.join(profile, pendingFile), {force:true});
    app.relaunch();
    app.exit(0);
  } catch (error) {
    const pending = await readJson(path.join(profile, pendingFile), null).catch(() => null);
    const buttons = pending ? ['Retry', 'Cancel move'] : ['Retry', 'Quit'];
    const response = await dialog.showMessageBox({type:'error', buttons, cancelId:1,
      message:'SpectorClient could not open or move the storage folder.', detail:error.message});
    if (response.response === 0) app.relaunch();
    else if (pending) {
      await fsp.rm(path.join(profile, pendingFile), {force:true});
      app.relaunch();
    }
    app.exit(0);
  }
}

module.exports = { configureStorage, finishStorageMove };
