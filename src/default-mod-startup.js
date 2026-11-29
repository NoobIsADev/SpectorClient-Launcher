'use strict';

const fs = require('fs/promises');
const path = require('path');

// ensureDirs() creates empty instance folders for every supported Minecraft
// version. Do not mistake those empty placeholders for installed clients: a
// startup repair only targets the selected edition and previously used ones.
async function hasEntries(directory, predicate, fsApi = fs) {
  try {
    const entries = await fsApi.readdir(directory, { withFileTypes: true });
    return entries.some((entry) => predicate(entry));
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function fileExists(file, fsApi = fs) {
  try { return (await fsApi.stat(file)).isFile(); }
  catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
}

async function findDefaultModStartupVersions({ gameVersions, selectedVersion, getInstanceRoot, getRegistryPath, getDefaultStatePath, fsApi = fs }) {
  if (!Array.isArray(gameVersions) || !gameVersions.length) throw new TypeError('Minecraft versions are required');
  const candidates = new Set(gameVersions);
  const versions = [];
  if (candidates.has(selectedVersion)) versions.push(selectedVersion);
  for (const version of gameVersions) {
    if (versions.includes(version)) continue;
    const root = getInstanceRoot(version);
    const used = await fileExists(getRegistryPath(version), fsApi)
      || await fileExists(getDefaultStatePath(version), fsApi)
      || await hasEntries(path.join(root, 'versions'), (e) => e.isFile() || e.isDirectory(), fsApi)
      || await hasEntries(path.join(root, 'mods'), (e) => e.isFile() && e.name.toLowerCase().endsWith('.jar'), fsApi);
    if (used) versions.push(version);
  }
  return versions;
}

module.exports = { findDefaultModStartupVersions };
