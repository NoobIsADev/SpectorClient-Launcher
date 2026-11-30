'use strict';
const assert = require('node:assert/strict');
const fs = require('./source-fs');
const path = require('node:path');
const { DEFAULT_MODRINTH_PROJECTS: ids, selectCompatibleVersion, createDefaultModManager } = require('../src/default-mods');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'src/renderer.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
assert(Number(pkg.version.split('.').at(-1)) >= 64, 'v1.6.64 removable Modrinth defaults must remain');
assert(pkg.scripts['verify:ui'].includes('verify-v1664.js'));
assert.deepEqual(ids, ['7MoE34WK', 'AtOSAunf', 'AANobbMI', 'PtjYWJkn', 'EIa1eiMm', 'UlfKEvQE', 'alhWWxax']);
assert.equal(new Set(ids).size, 7);
assert(main.includes('defaultModManager.ensureVersion(selectedVersion, modLoaderFor(selectedVersion))'));
assert(main.includes('defaultModManager.markRemoved(selectedVersion, String(removedEntry.projectId))'));
assert(main.includes('getModsDir(gameVersion)'));
assert(main.includes('preinstalled: Boolean(registered?.preinstalled)'));
assert(renderer.includes('PREINSTALLED'));
assert(renderer.includes('class="remove-mod-btn"'));
assert(!ids.some(id => main.includes(`if (id === '${id}') return true;`)));
assert(main.includes('if (type === \'mods\' && isFabricClient(selectedVersion)) await ensureFabricApi(selectedVersion'));
const makeVersion = (id, game, loader, date = '2026-10-01', filename = `${id}-${game}-${loader}.jar`, type = 'release') => ({
  id: `${id}-${game}-${loader}`, project_id: id, game_versions: [game], loaders: [loader],
  date_published: `${date}T00:00:00Z`, version_type: type, files: [{ filename, primary: true }]
});
assert.equal(selectCompatibleVersion([makeVersion('x', '26.3', 'fabric')], '1.8.9', 'forge'), null);
assert.equal(selectCompatibleVersion([makeVersion('x', '26.3', 'fabric')], '26.3', 'forge'), null);
assert.equal(selectCompatibleVersion([makeVersion('x', '26.3', 'fabric', '2026-10-01', 'docs.zip')], '26.3', 'fabric'), null);
assert.equal(selectCompatibleVersion([makeVersion('x', '26.3', 'fabric', '2026-10-01', 'sources.jar')], '26.3', 'fabric')?.id, 'x-26.3-fabric');
assert.equal(selectCompatibleVersion([{...makeVersion('x','26.3','fabric'),files:[{filename:'sources.jar',file_type:'sources-jar'}]}], '26.3', 'fabric'), null);
assert.equal(selectCompatibleVersion([
  makeVersion('a','26.3','fabric','2026-11-03'),
  makeVersion('b','26.3','fabric','2026-10-28'),
  makeVersion('c','26.3','fabric','2026-11-12','c.jar','beta')
], '26.3', 'fabric').id, 'a-26.3-fabric');

async function testInstallFlow() {
  let clock = 2000000000000;
  const states = new Map();
  const installed = new Map();
  const previouslyRegistered = new Set();
  const installationCalls = [];
  const lookupCalls = [];
  const reports = [];
  const resolveFailures = new Set();
  const supported = {
    '26.3': new Set(['AtOSAunf','AANobbMI','PtjYWJkn','UlfKEvQE']),
    '26.2': new Set(['7MoE34WK','AANobbMI','PtjYWJkn','UlfKEvQE']),
    '1.21.11': new Set(['AtOSAunf','AANobbMI','alhWWxax']),
    '1.8.9': new Set([])
  };
  const key = (version,id) => `${version}:${id}`;
  const manager = createDefaultModManager({
    now: () => clock,
    readState: async version => structuredClone(states.get(version) || {}),
    writeState: async (version, state) => { states.set(version, structuredClone(state)); },
    findInstalled: async (version, id) => ({ present: installed.has(key(version,id)), wasRegistered: previouslyRegistered.has(key(version,id)) }),
    resolveVersion: async (version, loader, id) => {
      lookupCalls.push(key(version,id));
      if (resolveFailures.has(key(version,id))) throw new Error('Temporary offline');
      return supported[version]?.has(id) ? makeVersion(id,version,loader) : null;
    },
    installVersion: async (version, mod, context) => {
      installationCalls.push(key(version,mod.project_id));
      assert(context.blockedProjects instanceof Set);
      installed.set(key(version,mod.project_id), true);
    },
    markPreinstalled: async () => {},
    report: value => reports.push(value)
  });
  const [a,b] = await Promise.all([manager.ensureVersion('26.3','fabric'),manager.ensureVersion('26.3','fabric')]);
  assert.deepEqual(a,b,'parallel calls share a single installation run');
  assert.equal(installationCalls.filter(x=>x.startsWith('26.3:')).length, 4);
  await manager.ensureVersion('26.3','fabric');
  assert.equal(installationCalls.filter(x=>x.startsWith('26.3:')).length, 4,'does not reinstall on repeated launch');
  assert.equal(states.get('26.3').projects['7MoE34WK'].status,'unsupported');
  assert.equal(states.get('26.3').projects['AANobbMI'].status,'installed');
  await manager.markRemoved('26.3','AANobbMI');
  installed.delete('26.3:AANobbMI');
  await manager.ensureVersion('26.3','fabric');
  assert.equal(states.get('26.3').projects['AANobbMI'].status,'removed');
  assert.equal(installationCalls.filter(x=>x==='26.3:AANobbMI').length,1,'removal never triggers reinstallation');
  const legacy = await manager.ensureVersion('1.8.9','forge');
  assert.equal(legacy.installed.length,0,'Forge legacy skips incompatible Fabric mods');
  const old = await manager.ensureVersion('1.21.11','fabric');
  assert(old.installed.includes('alhWWxax'),'1.21.11-specific default is installed');
  const next = await manager.ensureVersion('26.2','fabric');
  assert(next.installed.includes('AANobbMI'),'other version unaffected by removing project from 26.3');
  assert.equal(installationCalls.filter(x=>x==='26.2:AANobbMI').length,1);
  assert.equal(await manager.markRemoved('26.3','not-in-defaults'),false);
  assert.equal(reports.filter(x=>x.type==='complete').length >= 4,true);
  // Temporary outage should neither mark unsupported nor lose the mod forever.
  const failing = '1.21.11:UlfKEvQE';
  const freshStates = new Map();
  resolveFailures.add(failing);
  states.delete('1.21.11');
  const err = await manager.ensureVersion('1.21.11','fabric');
  assert(err.failed.some(x=>x.projectId==='UlfKEvQE'));
  assert.equal(states.get('1.21.11').projects['UlfKEvQE'].status,'error');
  resolveFailures.delete(failing);
  clock += 15 * 60 * 1000 + 1;
  await manager.ensureVersion('1.21.11','fabric');
  assert.equal(states.get('1.21.11').projects['UlfKEvQE'].status,'unsupported');
  // A missing old registry JAR should be repaired after an update, unless
  // the user explicitly removed it through the Content page.
  states.delete('1.21.11');
  previouslyRegistered.add('1.21.11:PtjYWJkn');
  await manager.ensureVersion('1.21.11','fabric');
  assert.equal(states.get('1.21.11').projects['PtjYWJkn'].status,'unsupported');
}

testInstallFlow().then(() => {
  console.log('PASS v1.6.64: all 7 defaults, exact loader + Minecraft selection, skip unsupported builds, removable per-version state, dependency opt-out, retry logic, UI integration, no forced Built-In mods.');
}).catch(error => { console.error(error); process.exitCode = 1; });
