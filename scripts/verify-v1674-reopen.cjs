// Runs the real launcher twice against an isolated profile. Secondary invocations
// use a different bootstrap userData path to exercise shortcut/restart routing.
const fs = require('node:fs');
const path = require('node:path');

if (process.versions.electron) {
  const { app } = require('electron');
  const isolated = process.env.SPECTOR_QA_REOPEN_DIR;
  if (!isolated) throw new Error('Missing isolated reopen test directory');
  process.env.APPDATA = isolated;
  app.setPath('userData', path.join(isolated, 'entry-' + process.pid));
  const timeout = global.setTimeout;
  global.setTimeout = (fn, delay, ...args) => [450, 1200, 1500, 3200].includes(delay)
    ? timeout(() => {}, 0) : timeout(fn, delay, ...args);
  require('../src/main');
} else {
  const assert = require('node:assert/strict');
  const { execFile } = require('node:child_process');
  const exec = require('node:util').promisify(execFile);
  const electron = require('playwright')._electron;
  const qa = path.resolve(__dirname, '../.qa');
  fs.mkdirSync(qa, { recursive: true });
  const isolated = fs.mkdtempSync(path.join(qa, 'reopen-'));
  const env = { ...process.env, SPECTOR_QA_REOPEN_DIR: isolated };

  async function relaunch() {
    await exec(require('electron'), [__filename], { env, timeout: 12000, windowsHide: true });
  }
  async function run() {
    const primary = await electron.launch({ args: [__filename], env });
    try {
      const initial = await primary.firstWindow();
      await initial.waitForFunction(() => document.querySelector('#gameDirectory')?.textContent.includes('reopen-'));
      const first = await primary.evaluate(({ BrowserWindow }) => {
        const launcher = BrowserWindow.getAllWindows()[0];
        launcher.hide();
        return { pid: process.pid, id: launcher.id };
      });
      await relaunch();
      const restored = await primary.evaluate(({ BrowserWindow }) => {
        const [launcher] = BrowserWindow.getAllWindows();
        return { pid: process.pid, id: launcher.id, visible: launcher.isVisible() };
      });
      assert.deepEqual(restored, { ...first, visible: true }, 'Second invocation restores existing hidden window');
      await primary.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
      await relaunch();
      assert.equal(await primary.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized()), false);

      const next = primary.waitForEvent('window');
      await initial.evaluate(() => window.launcher.openLogsWindow('classic'));
      const logs = await next;
      await logs.waitForSelector('#logOutput');
      await primary.evaluate(({ BrowserWindow }, id) => new Promise(resolve => {
        const launcher = BrowserWindow.fromId(id);
        launcher.once('closed', resolve);
        launcher.close();
      }), first.id);
      assert.equal(await primary.evaluate(({ BrowserWindow }, id) => !!BrowserWindow.fromId(id), first.id), false);
      const replacement = primary.waitForEvent('window');
      await relaunch();
      const reopened = await replacement;
      await reopened.waitForFunction(() => document.querySelector('#gameDirectory')?.textContent.includes('reopen-'));
      const result = await primary.evaluate(({ BrowserWindow }) => {
        const windows = BrowserWindow.getAllWindows();
        return { pid: process.pid, visibleHomes: windows.filter(window => window.isVisible() && window.webContents.getURL().endsWith('/index.html')).length };
      });
      assert.deepEqual(result, { pid: first.pid, visibleHomes: 1 }, 'Recreates one home in the original process when just logs remain');
      console.log('PASS second process exits and reopens hidden, minimized, and closed launcher windows in the first process.');
    } finally {
      await primary.close();
    }
  }
  run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
    if (path.dirname(isolated) === qa) fs.rmSync(isolated, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
}
