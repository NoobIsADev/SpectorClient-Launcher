'use strict';
const { _electron: electron } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
async function run(baseline) {
  const source = path.resolve(__dirname, '../../spectorclient-v1.6.66/src/main.js');
  const instance = await electron.launch({ args: [path.join(__dirname, 'memory-fixture.cjs')], env: { ...process.env, ...(baseline ? { SPECTOR_QA_SOURCE: source, SPECTOR_QA_BASELINE: '1' } : {}) } });
  try {
    const page = await instance.firstWindow();
    await page.waitForFunction(() => document.getElementById('uiScale').value === '100');
    await instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
    await page.waitForTimeout(600);
    const session = await page.context().newCDPSession(page);
    async function memory() {
      await session.send('HeapProfiler.collectGarbage');
      const heap = await session.send('Runtime.getHeapUsage');
      const metrics = await instance.evaluate(({ app }) => app.getAppMetrics().map(item => ({ type: item.type, workingSetKB: item.memory.workingSetSize, privateKB: item.memory.privateBytes })));
      return { rendererHeapBytes: heap.usedSize, metrics };
    }
    const idle = await memory();
    const retained = await instance.evaluate(() => globalThis.qaStressLogs(4000));
    await page.waitForTimeout(1200);
    const hiddenLogCharacters = await page.locator('#logOutput').evaluate(element => element.textContent.length);
    const stressed = await memory();
    const result = { baseline, idle, stressed, retained, hiddenLogCharacters };
    if (!baseline) {
      assert(retained.entries <= 1500 && retained.characters <= 512 * 1024);
      assert(hiddenLogCharacters < 100, 'Home never accumulates hidden log text');
      await page.waitForFunction(() => typeof skinViewer !== 'undefined' && skinViewer !== null);
      assert.equal(await page.evaluate(() => skinViewer.renderPaused), true, 'Idle preview has no continuous render loop');
      const originalCanvas = await page.locator('#skinViewerCanvas').elementHandle();
      await page.locator('[data-view="settings"]').click();
      assert.equal(await page.evaluate(() => skinViewer === null), true, 'Navigation releases WebGL viewer');
      assert.equal(await originalCanvas.evaluate(element => element.isConnected), false, 'Released canvas detached');
      await page.locator('[data-view="home"]').click();
      await page.waitForFunction(() => skinViewer && skinViewer.spectorSkinKey === 'steve');
      const rotation = await page.evaluate(() => skinViewer.camera.position.toArray());
      const box = await page.locator('#skinViewerCanvas').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
      await page.mouse.move(box.x + box.width * .8, box.y + box.height / 2, { steps: 8 }); await page.mouse.up();
      assert.notDeepEqual(await page.evaluate(() => skinViewer.camera.position.toArray()), rotation, 'Drag-to-rotate remains interactive');
      await instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
      await page.waitForFunction(() => skinViewer === null);
      await instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
      await page.waitForFunction(() => skinViewer && skinViewer.spectorSkinKey === 'steve');
      await instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
      await page.waitForFunction(() => skinViewer === null);
      await instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore());
      await page.waitForFunction(() => skinViewer && skinViewer.spectorSkinKey === 'steve');
      // Inspect the real detached log UI under a second burst.
      const next = instance.waitForEvent('window'); await page.evaluate(() => window.launcher.openLogsWindow('classic'));
      const logs = await next; await logs.waitForSelector('#logOutput');
      await instance.evaluate(() => globalThis.qaStressLogs(2000)); await logs.waitForTimeout(350);
      assert(await logs.locator('.log-row').count() <= 600);
      assert(await logs.locator('#totalCount').evaluate(element => Number(element.textContent)) <= 1500);
      await logs.locator('#logSearch').fill('Stress entry 1999');
      assert.equal(await logs.locator('.log-row').count(), 1, 'Latest log still searchable after stress');
      await logs.locator('#clearBtn').click(); await logs.waitForTimeout(200);
      assert.equal(await logs.locator('#totalCount').textContent(), '0');
      await page.screenshot({ path: '.qa/screenshots/home-optimized.png', animations: 'disabled' });
    }
    return result;
  } finally { await instance.close(); }
}
(async () => {
  fs.mkdirSync('.qa/screenshots', { recursive: true });
  const results = [];
  if (fs.existsSync(path.resolve(__dirname, '../../spectorclient-v1.6.66/src/main.js'))) results.push(await run(true));
  results.push(await run(false));
  fs.writeFileSync('.qa/memory-results.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.map(result => ({ baseline: result.baseline, idleRendererMiB: +(result.idle.rendererHeapBytes / 1048576).toFixed(2), stressedRendererMiB: +(result.stressed.rendererHeapBytes / 1048576).toFixed(2), retainedLogCharacters: result.retained.characters, hiddenLogCharacters: result.hiddenLogCharacters })), null, 2));
  console.log('PASS bounded main/detached logs, idle rendering, preview disposal/recreation, drag rotation, window visibility and search/clear.');
})().catch(error => { console.error(error); process.exitCode = 1; });
