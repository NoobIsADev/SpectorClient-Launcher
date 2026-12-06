'use strict';
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { PNG } = require('pngjs');
(async () => {
  fs.mkdirSync('.qa/screenshots', { recursive: true });
  const instance = await electron.launch({ args: [path.join(__dirname, 'ui-fixture.cjs')] });
  try {
    const page = await instance.firstWindow();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => document.getElementById('uiScale').value === '100');
    await page.locator('[data-view="settings"]').click();
    // Deliberately exceeds the previous 3 MB limit; portrait with random pixels.
    const large = new PNG({ width: 1000, height: 4000 });
    let seed = 123;
    for (let index = 0; index < large.data.length; index++) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      large.data[index] = index % 4 === 3 ? 255 : seed & 255;
    }
    const bytes = PNG.sync.write(large);
    assert(bytes.length > 3 * 1024 * 1024);
    const formats = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = 600;
      const context = canvas.getContext('2d'); context.fillStyle = '#c05080'; context.fillRect(0, 0, canvas.width, canvas.height);
      return ['image/jpeg', 'image/webp'].map(mime => ({ mime, data: canvas.toDataURL(mime).split(',')[1] }));
    });
    const cases = [
      { name: 'large-portrait.png', mimeType: 'image/png', buffer: bytes, width: 512, height: 2048 },
      { name: 'panorama.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="6000" height="500"><rect width="6000" height="500" fill="#5599aa"/></svg>'), width: 2048, height: 171 },
      ...formats.map((format, index) => ({ name: index ? 'wide.webp' : 'wide.jpg', mimeType: format.mime, buffer: Buffer.from(format.data, 'base64'), width: 2048, height: 512 })),
      { name: 'square.gif', mimeType: 'image/gif', buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), width: 1, height: 1 }
    ];
    for (const item of cases) {
      await page.locator('#backgroundFileInput').setInputFiles({ name: item.name, mimeType: item.mimeType, buffer: item.buffer });
      await page.waitForFunction(() => !document.getElementById('chooseBackgroundBtn').disabled);
      await page.waitForTimeout(400);
      const settings = await page.evaluate(() => window.launcher.getSettings());
      assert(settings.customBackground.startsWith('spector-background://local/current?v='));
      const dimensions = await page.evaluate(async url => {
        const image = new Image(); image.src = url; await image.decode();
        return { width: image.naturalWidth, height: image.naturalHeight };
      }, settings.customBackground);
      assert.deepEqual(dimensions, { width: item.width, height: item.height }, item.name);
      assert(!JSON.stringify(settings).includes('data:image/'), 'No embedded image data in settings');
      console.log('PASS background ' + item.name + ' → ' + dimensions.width + '×' + dimensions.height);
    }
    const before = (await page.evaluate(() => window.launcher.getSettings())).customBackground;
    await page.locator('#backgroundFileInput').setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await page.waitForFunction(() => !document.getElementById('chooseBackgroundBtn').disabled);
    assert.equal((await page.evaluate(() => window.launcher.getSettings())).customBackground, before);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--hero-image').includes('spector-background:'));
    const styles = await page.locator('.home-stage').evaluate(element => { const css = getComputedStyle(element, '::before'); return [css.backgroundSize, css.backgroundPosition]; });
    assert.deepEqual(styles, ['cover', '50% 50%']);
    await page.locator('[data-view="settings"]').click(); await page.locator('#resetBackgroundBtn').click();
    await page.waitForTimeout(400);
    assert.equal((await page.evaluate(() => window.launcher.getSettings())).customBackground, '');
    // Older releases stored the PNG in settings. Verify the automatic migration.
    const legacy = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../src/assets/steve-default.png')).toString('base64');
    await instance.evaluate((_electron, image) => globalThis.qaSeed({ customBackground: image }), legacy);
    await page.reload();
    await page.waitForFunction(async () => (await window.launcher.getSettings()).customBackground?.startsWith('spector-background:'));
    assert.deepEqual(errors, []);
    console.log('PASS persistence, centered cover sizing, invalid-image recovery, reset, and legacy background migration.');
  } finally { await instance.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
