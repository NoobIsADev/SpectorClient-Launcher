// Loads the real application with isolated storage and offline startup warmups.
const path = require('node:path');
const fs = require('node:fs');
const Module = require('node:module');
const { app } = require('electron');
const sourcePath = process.env.SPECTOR_QA_SOURCE || path.join(__dirname, '../src/main.js');
const isolated = path.join(__dirname, '../.qa/memory-' + (process.env.SPECTOR_QA_BASELINE ? 'baseline' : 'optimized'));
fs.mkdirSync(isolated, { recursive: true });
process.env.APPDATA = isolated;
app.setPath('userData', path.join(isolated, 'profile'));
const timeout = global.setTimeout;
global.setTimeout = (fn, delay, ...args) => [450, 1200, 1500, 3200].includes(delay) ? timeout(() => {}, 0) : timeout(fn, delay, ...args);
const compiled = new Module(sourcePath, module);
compiled.filename = sourcePath;
compiled.paths = Module._nodeModulePaths(path.dirname(sourcePath));
compiled._compile(fs.readFileSync(sourcePath, 'utf8') + `
globalThis.qaStressLogs = async count => {
  for (let index = 0; index < count; index++) {
    log('Stress entry ' + index + ': ' + 'x'.repeat(2048), 'game');
    if (index % 100 === 0) await new Promise(resolve => setImmediate(resolve));
  }
  return { entries: logBuffer.length, characters: logBuffer.reduce((total, entry) => total + entry.line.length, 0) };
};
`, sourcePath);
