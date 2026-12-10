'use strict';
// v1.6.65: upgrade-time reconciliation of removable Modrinth defaults and
// the Content sidebar label. All tests are offline and side-effect isolated.
const assert = require('node:assert/strict');
const fs = require('./source-fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { DEFAULT_MODRINTH_PROJECTS, createDefaultModManager, selectCompatibleVersion } = require('../src/default-mods');
const { findDefaultModStartupVersions } = require('../src/default-mod-startup');
const pkg = require('../package.json');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');

assert(Number(pkg.version.split('.').at(-1)) >= 65, 'Upgrade reconciliation must remain available');
assert(pkg.scripts['verify:ui'].includes('verify-v1664.js'));
assert(pkg.scripts['verify:ui'].includes('verify-v1665.js'));
assert.deepEqual(DEFAULT_MODRINTH_PROJECTS, ['7MoE34WK','AtOSAunf','AANobbMI','PtjYWJkn','EIa1eiMm','UlfKEvQE','alhWWxax']);
assert(/data-view="mods" title="Content" aria-label="Content"/.test(html));
assert(/<span class="rail-label">Content<\/span>/.test(html));
assert(!/data-view="mods" title="Mods"/.test(html));
assert(/data-content-type-shortcut="mods"/.test(html), 'Internal Mods category must remain available');
assert(/const \{ findDefaultModStartupVersions \} = require\('\.\/default-mod-startup'\)/.test(main));
assert(/async function reconcileDefaultModsAfterStartup\(\)/.test(main));
assert(main.includes('useGameFiles(reconcileDefaultModsAfterStartup).catch'));
assert(/defaultModManager\.ensureVersion\(version, modLoaderFor\(version\), \{ recheckUnavailable \}\)/.test(main));
assert(/defaultModManager\.ensureVersion\(selectedVersion, modLoaderFor\(selectedVersion\)\)/.test(main), 'Play and Content paths still scan');
assert(/defaultModManager\.markRemoved\(selectedVersion, String\(removedEntry\.projectId\)\)/.test(main));
assert(/\bgetModsDir\(gameVersion\)/.test(main), 'Mods must remain version-specific');
assert(/if \(type === 'mods' && isFabricClient\(selectedVersion\)\) await ensureFabricApi/.test(main), 'Fabric API only for Fabric versions');

function v(id, game='26.3', loader='fabric') {
  return { id: `${id}-${game}-${loader}`, project_id:id, game_versions:[game], loaders:[loader], version_type:'release', files:[{ filename:`${id}.jar`, url:`https://example.invalid/${id}.jar` }] };
}
assert(selectCompatibleVersion([v('x','26.3','fabric')], '26.3', 'fabric'));
assert.equal(selectCompatibleVersion([v('x','26.3','fabric')], '1.8.9', 'forge'), null);

async function testReconciliation() {
  const state = new Map();
  const installed = new Set();
  const staleRegistry = new Set();
  const installCalls = [];
  const resolutionCalls = [];
  let clock = 2_000_000_000_000;
  const supported = new Set(['AANobbMI','AtOSAunf']);
  const manager = createDefaultModManager({
    now: () => clock,
    readState: async ver => structuredClone(state.get(ver) || {}),
    writeState: async (ver,data) => { state.set(ver,structuredClone(data)); },
    findInstalled: async (ver,id) => ({ present:installed.has(`${ver}:${id}`), wasRegistered:staleRegistry.has(`${ver}:${id}`) || installed.has(`${ver}:${id}`) }),
    resolveVersion: async (ver,loader,id) => {
      resolutionCalls.push(`${ver}:${loader}:${id}`);
      return supported.has(id) && ver === '26.3' && loader === 'fabric' ? v(id, ver, loader) : null;
    },
    installVersion: async (ver,mod) => { installCalls.push(`${ver}:${mod.project_id}`); installed.add(`${ver}:${mod.project_id}`); },
    markPreinstalled: async () => {}
  });
  await manager.ensureVersion('26.3','fabric');
  assert.deepEqual(installCalls, ['26.3:AtOSAunf', '26.3:AANobbMI']);
  assert.equal(state.get('26.3').projects.AANobbMI.status, 'installed');
  await manager.ensureVersion('26.3','fabric');
  assert.equal(installCalls.length,2, 'Healthy installed mods are not downloaded again');

  // Upgrade from old source: state claims installed but JAR is missing.
  installed.delete('26.3:AANobbMI');
  const before = resolutionCalls.length;
  await manager.ensureVersion('26.3','fabric');
  assert.equal(installCalls.filter(x=>x==='26.3:AANobbMI').length,1, 'A file removal must never reinstall');
  assert.equal(resolutionCalls.length,before,'File removal skips resolution');

  // Some older installs only have a registry record. Preserve folder removals there too.
  state.delete('26.3');
  installed.delete('26.3:AANobbMI');
  staleRegistry.add('26.3:AANobbMI');
  await manager.ensureVersion('26.3','fabric');
  assert.equal(installCalls.filter(x=>x==='26.3:AANobbMI').length,1, 'Missing legacy registry file stays removed');

  // An explicit Remove action creates a durable opt-out for this version only.
  await manager.markRemoved('26.3','AANobbMI');
  installed.delete('26.3:AANobbMI');
  await manager.ensureVersion('26.3','fabric', { recheckUnavailable: true });
  assert.equal(installCalls.filter(x=>x==='26.3:AANobbMI').length,1, 'Explicit removal must be respected');
  assert.equal(state.get('26.3').projects.AANobbMI.status,'removed');

  // Unsupported builds are rechecked on Play and launcher upgrade, but remain excluded
  // if Modrinth reports no exact game version + loader match.
  assert.equal(state.get('26.3').projects.EIa1eiMm.status,'unsupported');
  supported.add('EIa1eiMm');
  await manager.ensureVersion('26.3','fabric');
  assert(!installed.has('26.3:EIa1eiMm'), 'Unsupported cache throttles repeated queries');
  await manager.ensureVersion('26.3','fabric', { recheckUnavailable:true });
  assert(installed.has('26.3:EIa1eiMm'), 'Newly compatible build installs on forced recheck');

  await manager.ensureVersion('1.8.9','forge', { recheckUnavailable:true });
  assert(!installCalls.some(x=>x.startsWith('1.8.9:')), 'Fabric-only versions never install for 1.8.9 Forge');
}

async function testStartupVersions() {
  const tmp=await fsp.mkdtemp(path.join(os.tmpdir(),'spector-defaults-'));
  try {
    const versions=['26.2','26.3','1.21.11','1.8.9'];
    const getInstanceRoot=ver=>path.join(tmp,'instances',ver);
    const getRegistryPath=ver=>path.join(tmp,`mods-registry-${ver}.json`);
    const getDefaultStatePath=ver=>path.join(tmp,`default-mods-${ver}.json`);
    for(const ver of versions){ await fsp.mkdir(path.join(getInstanceRoot(ver),'mods'),{recursive:true}); await fsp.mkdir(path.join(getInstanceRoot(ver),'versions'),{recursive:true}); }
    const params={gameVersions:versions,selectedVersion:'26.3',getInstanceRoot,getRegistryPath,getDefaultStatePath};
    assert.deepEqual(await findDefaultModStartupVersions(params),['26.3'], 'New empty dirs are not treated as already installed');
    await fsp.writeFile(getRegistryPath('26.2'),'{}');
    await fsp.writeFile(path.join(getInstanceRoot('1.21.11'),'versions','1.21.11.json'),'{}');
    await fsp.writeFile(path.join(getInstanceRoot('1.8.9'),'mods','legacy-example.jar'),'x');
    assert.deepEqual(await findDefaultModStartupVersions(params), ['26.3','26.2','1.21.11','1.8.9'], 'Existing instances and the selected edition all get scanned');
  } finally { await fsp.rm(tmp,{recursive:true,force:true}); }
}

Promise.all([testReconciliation(), testStartupVersions(), require('./verify-default-mod-launch')()]).then(()=>console.log('PASS default mods: startup backfill, real Play retries, client/filesystem removals, dependency opt-outs, concurrency and restart persistence.'))
  .catch(error=>{console.error(error);process.exitCode=1;});
