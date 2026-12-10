'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { readJson, writeJson, splitSettings } = require('./storage-profile');
const { COPYFILE_EXCL } = require('node:fs').constants;

const marker = '.spector-storage-id';
const locator = 'game-storage.json';
const receipt = '.spector-transfer.json';

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

async function checkStorage(location) {
  if (!location) return;
  const { gameDirectory, id } = location;
  if (!path.isAbsolute(gameDirectory) || !id || (await fs.readFile(path.join(gameDirectory, marker), 'utf8')) !== id) {
    throw new Error('The selected folder does not contain this SpectorClient installation.');
  }
  if (location.layoutVersion === 2) await fs.access(path.join(gameDirectory, 'launcher-data', 'preferences.json'));
}

async function readLocation(profile) {
  let raw;
  try { raw = await fs.readFile(path.join(profile, locator), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const location = JSON.parse(raw);
  if (!location || typeof location.gameDirectory !== 'string' || !path.isAbsolute(location.gameDirectory) || !location.id) {
    throw new Error('Invalid game storage location in ' + path.join(profile, locator));
  }
  return location;
}

const pendingFile = 'storage-move.json';
const reserved = new Set(['accounts', 'settings.json', locator, pendingFile, 'singletonlock', 'singletonsocket', 'singletoncookie', 'lockfile']);
function staysLocal(name) {
  return reserved.has(name.toLowerCase()) || /^(settings|storage-move|game-storage)\.json\..+\.tmp$/i.test(name);
}

async function newDestination(source, parent, profile, transferId) {
  source = await fs.realpath(source);
  parent = await fs.realpath(parent);
  const destination = path.join(parent, 'SpectorClient');
  if (inside(source, destination) || inside(destination, source) || inside(await fs.realpath(profile), destination)) {
    throw new Error('Choose a folder outside the current game and account folders.');
  }
  try {
    await fs.lstat(destination);
    if (transferId) {
      const existing = await readJson(path.join(destination, receipt), null);
      if (existing?.ready && existing.id === transferId && existing.profile === profile && existing.source === source) return destination;
    }
    throw new Error('A SpectorClient folder already exists there. Choose another parent folder.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return destination;
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function copyStorage(source, parent, profile, onProgress = () => {}, options = {}) {
  source = await fs.realpath(source);
  const physicalProfile = await fs.realpath(profile);
  const upgrading = Boolean(options.upgrade);
  const destination = upgrading ? path.join(source, 'launcher-data') : await newDestination(source, parent, profile, options.id);
  const hardlinks = new Map();
  const originals = [];
  const location = { gameDirectory: upgrading ? source : destination, launcherDataDirectory: profile, layoutVersion: 2,
    id: options.id || randomUUID() };
  const transaction = { id: location.id, profile, source };
  const published = await readJson(path.join(destination, receipt), null);
  if (published?.ready && published.id === location.id && published.profile === profile && published.source === source) {
    // Power loss between publishing the verified tree and switching the pointer.
    await checkStorage(location);
    await writeJson(path.join(profile, locator), location);
    const old = await readJson(path.join(profile, 'settings.json'), {});
    await writeJson(path.join(profile, 'settings.json'), splitSettings(old).accounts);
    await fs.unlink(path.join(destination, receipt));
    return { ...location, retained: [upgrading ? path.dirname(profile) : source] };
  }
  const key = createHash('sha256').update(location.id).digest('hex').slice(0, 24);
  const stage = path.join(path.dirname(destination), '.spector-copy-' + key);
  const partial = await readJson(path.join(stage, receipt), null);
  if (partial?.id === location.id && partial.profile === profile && partial.source === source && (await fs.lstat(stage)).isDirectory()) {
    await fs.rm(stage, {recursive:true});
  }
  await fs.mkdir(stage);
  const legacyProfile = upgrading || path.relative(path.dirname(physicalProfile), source) === '';
  let lastProgress = 0, bytes = 0;
  async function copyEntry(relative, from = path.join(source, relative)) {
    if (upgrading && path.relative(source, from) === '') return;
    const to = path.join(stage, relative);
    const info = await fs.lstat(from, { bigint: true });
    if (Date.now() - lastProgress >= 200) {
      onProgress(relative, bytes);
      lastProgress = Date.now();
    }
    if (info.isSymbolicLink()) {
      const raw = await fs.readlink(from);
      const target = path.resolve(path.dirname(from), raw);
      let mapped = target;
      if (legacyProfile && inside(physicalProfile, target)) {
        const within = path.relative(physicalProfile, target);
        if (within && !staysLocal(within.split(path.sep)[0])) mapped = path.join(destination, upgrading ? '' : 'launcher-data', within);
      } else if (upgrading && !inside(source, target) && inside(path.dirname(physicalProfile), target)) {
        mapped = path.join(destination, 'previous-game-files', path.relative(path.dirname(physicalProfile), target));
      } else if (!upgrading && inside(source, target)) {
        mapped = path.join(destination, path.relative(source, target));
      }
      const type = process.platform === 'win32' && (await fs.stat(from)).isDirectory() ? 'junction' : 'file';
      // Links inside the staging tree must name their target at its final location.
      await fs.symlink(path.isAbsolute(raw) || type === 'junction' ? mapped :
        path.relative(path.dirname(path.join(destination, relative)), mapped), to, type);
    } else if (info.isDirectory()) {
      await fs.mkdir(to);
      for (const name of await fs.readdir(from)) await copyEntry(path.join(relative, name), path.join(from, name));
      await fs.chmod(to, Number(info.mode & 0o777n));
    } else if (info.isFile()) {
      const key = info.nlink > 1n && info.ino !== 0n ? info.dev + ':' + info.ino : null;
      if (key && hardlinks.has(key)) {
        await fs.link(hardlinks.get(key), to);
      } else {
        await fs.copyFile(from, to, COPYFILE_EXCL);
        const after = await fs.stat(from, {bigint:true});
        if ((await digest(from)) !== (await digest(to))) throw new Error('Copy verification failed for ' + relative);
        if (after.size !== info.size || after.mtimeNs !== info.mtimeNs || (await fs.stat(to, {bigint:true})).size !== info.size) {
          throw new Error('File changed while copying: ' + relative + '. Close its editor and retry.');
        }
        await fs.utimes(to, Number(info.atimeMs) / 1000, Number(info.mtimeMs) / 1000);
        if (key) hardlinks.set(key, to);
        bytes += Number(info.size);
      }
    } else {
      throw new Error('Unsupported file type: ' + relative);
    }
    originals.push({ from, info });
  }

  try {
    await writeJson(path.join(stage, receipt), transaction);
    if (process.platform === 'win32') {
      // Instances use directory junctions for saves and hard links for options.txt.
      const probe = await fs.mkdtemp(path.join(stage, '.links-'));
      try {
        await fs.mkdir(path.join(probe, 'folder'));
        await fs.symlink(path.join(probe, 'folder'), path.join(probe, 'junction'), 'junction');
        await fs.writeFile(path.join(probe, 'file'), '');
        await fs.link(path.join(probe, 'file'), path.join(probe, 'hardlink'));
      } catch (error) {
        throw new Error('Choose a drive that supports Windows junctions and hard links, such as NTFS. ' + error.message);
      } finally {
        await fs.rm(probe, {recursive:true, force:true});
      }
    }
    if (!upgrading) {
      for (const name of await fs.readdir(source)) {
        if ((legacyProfile && name.toLowerCase() === 'launcher-data') || name === marker) continue;
        await copyEntry(name);
      }
      await fs.writeFile(path.join(stage, marker), location.id, {flag:'wx'});
    }
    let accountSettings;
    if (legacyProfile) {
      const sub = upgrading ? '' : 'launcher-data';
      if (sub) await fs.mkdir(path.join(stage, sub));
      for (const name of await fs.readdir(physicalProfile)) {
        if (!staysLocal(name)) await copyEntry(path.join(sub, name), path.join(physicalProfile, name));
      }
      if (upgrading) {
        // 1.6.77 kept the entire original game tree after switching drives.
        // Keep that snapshot separate from the newer, active worlds and mods.
        const originalRoot = path.dirname(physicalProfile);
        for (const name of await fs.readdir(originalRoot)) {
          if (name.toLowerCase() === 'launcher-data') continue;
          await fs.mkdir(path.join(stage, 'previous-game-files'), {recursive:true});
          await copyEntry(path.join('previous-game-files', name), path.join(originalRoot, name));
        }
      }
      if (options.oldUpdateCache) {
        const cache = await fs.lstat(options.oldUpdateCache).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
        if (cache?.isDirectory()) {
          await fs.mkdir(path.join(stage, sub, 'updates'), {recursive:true});
          await copyEntry(path.join(sub, 'updates', path.basename(options.oldUpdateCache)), options.oldUpdateCache);
        }
      }
      const old = await readJson(path.join(profile, 'settings.json'), {});
      const split = splitSettings(old);
      accountSettings = split.accounts;
      await writeJson(path.join(stage, sub, 'preferences.json'), split.preferences);
    }
    const prefsFile = path.join(stage, upgrading ? '' : 'launcher-data', 'preferences.json');
    const prefs = await readJson(prefsFile, {});
    for (const key of ['javaPath', 'java8Path', 'java21Path', 'java25Path']) {
      const value = prefs[key];
      if (typeof value !== 'string' || !path.isAbsolute(value)) continue;
      if (!upgrading && inside(source, value)) prefs[key] = path.join(destination, path.relative(source, value));
      else if (upgrading && !inside(source, value) && inside(path.dirname(physicalProfile), value)) {
        prefs[key] = path.join(destination, 'previous-game-files', path.relative(path.dirname(physicalProfile), value));
      }
    }
    await writeJson(prefsFile, prefs);
    await writeJson(path.join(stage, receipt), { ...transaction, ready: true });
    await fs.rename(stage, destination);
    try {
      await writeJson(path.join(profile, locator), location);
    } catch (error) {
      await fs.rename(destination, stage);
      throw error;
    }

    // Commit the new location before touching the old files. Only remove the
    // exact entries observed during this copy. A new or edited file stays put.
    const retained = [];
    if (legacyProfile) {
      try { await writeJson(path.join(profile, 'settings.json'), accountSettings); }
      catch { retained.push(path.join(profile, 'settings.json')); }
    }
    for (const { from, info } of originals) {
      try {
        const now = await fs.lstat(from, { bigint: true });
        if (now.dev !== info.dev || now.ino !== info.ino || (!info.isDirectory() &&
            (now.size !== info.size || now.mtimeNs !== info.mtimeNs))) { retained.push(from); continue; }
        if (info.isDirectory()) await fs.rmdir(from);
        else await fs.unlink(from);
      } catch (error) { if (error.code !== 'ENOENT') retained.push(from); }
    }
    if (!upgrading && !legacyProfile) {
      try {
        await fs.unlink(path.join(source, marker));
        await fs.rmdir(source);
      } catch (error) { if (error.code !== 'ENOENT') retained.push(source); }
    }
    await fs.unlink(path.join(destination, receipt));
    return { ...location, retained };
  } finally {
    await fs.rm(stage, {recursive:true, force:true});
  }
}

module.exports = { readLocation, checkStorage, newDestination, copyStorage, pendingFile, receipt };
