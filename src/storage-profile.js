'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const accountKeys = new Set(['accounts', 'selectedAccountId', 'socialPresenceMode']);

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

async function writeJson(file, data) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 });
    await fs.rename(temporary, file);
  } finally { await fs.rm(temporary, { force: true }); }
}

function splitSettings(settings) {
  const accounts = {}, preferences = {};
  for (const [key, value] of Object.entries(settings)) {
    (accountKeys.has(key) ? accounts : preferences)[key] = value;
  }
  return { accounts, preferences };
}

async function readSettings(profile, data) {
  const settings = await readJson(path.join(profile, 'settings.json'), {});
  if (profile === data) return settings;
  const preferences = await readJson(path.join(data, 'preferences.json'), {});
  return { ...splitSettings(preferences).preferences, ...splitSettings(settings).accounts };
}

let writes = Promise.resolve();
function storeSettings(profile, data, settings) {
  const save = async () => {
    if (profile === data) return writeJson(path.join(profile, 'settings.json'), settings);
    const { accounts, preferences } = splitSettings(settings);
    await writeJson(path.join(data, 'preferences.json'), preferences);
    await writeJson(path.join(profile, 'settings.json'), accounts);
  };
  writes = writes.catch(() => {}).then(save);
  return writes;
}

module.exports = { readJson, writeJson, splitSettings, readSettings, storeSettings };
