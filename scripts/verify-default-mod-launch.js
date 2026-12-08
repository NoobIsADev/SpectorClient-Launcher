'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { DEFAULT_MODRINTH_PROJECTS, selectCompatibleVersion, createDefaultModManager } = require('../src/default-mods');
const main = require('./source-fs').readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');

function section(start, finish) {
  const first = main.indexOf(start);
  const end = main.indexOf(finish, first + start.length);
  assert(first >= 0 && end > first, 'Missing launcher code: ' + start);
  return main.slice(first, end);
}

// Use the actual Play preparation, registry, state files, Modrinth dependency
// installer and Content removal. Only the remote catalog and downloads are fake.
module.exports = async function verifyDefaultModLaunch() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'spector-default-launch-'));
  const game = '26.4';
  const [addon, viaUI, viaFiles, pending, previouslyOffline] = DEFAULT_MODRINTH_PROJECTS;
  const available = new Set([viaUI, viaFiles]);
  const versions = id => ({
    id: id + '-build', project_id: id, game_versions: [game], loaders: ['fabric'],
    files: [{ filename: id + '.jar', url: 'https://example.invalid/' + id }],
    dependencies: id === addon ? [{ project_id: viaFiles, dependency_type: 'required' }] : []
  });
  const counts = new Map();
  const files = v => path.join(root, v, 'mods');
  const registry = v => path.join(root, 'registry-' + v + '.json');
  let offline = true;
  const bindings = {
    path, fsp: fs, URLSearchParams, Set, DEFAULT_MODRINTH_PROJECTS, selectCompatibleVersion, createDefaultModManager,
    MODRINTH_API: 'https://example.invalid', FABRIC_API_PROJECT: 'fabric-api', DEFAULT_GAME_VERSION: game,
    gameLaunchInProgress: true, send() {}, log() {}, normalizeGameVersion: value => value,
    normalizeContentType: value => value, normalizeContentProvider: value => value,
    isFabricClient: () => true, modLoaderFor: () => 'fabric', getContentConfig: () => ({ singular: 'mod' }),
    getInstanceRoot: v => path.join(root, v), getModsDir: files, getContentDir: (_type, v) => files(v),
    getModRegistryPath: registry, getContentRegistryPath: (_type, v) => registry(v),
    launcherDataPath: filename => path.join(root, filename), ensureDirs: () => fs.mkdir(files(game), { recursive: true }),
    ensureFabricProfile: async () => ({}), ensureFabricApi: async () => ({ version: 'fixture' }),
    ensureSpectorMod: async () => ({ skipped: false }), listInstalledContent: async () => [],
    pickModrinthContentFile: version => version.files[0], isCoreModFilename: () => false, modrinthPageUrl: () => '',
    resolveRequiredDependencyVersion: async (_version, dep) => versions(dep.project_id),
    downloadFile: (_url, destination) => fs.writeFile(destination, 'test JAR'),
    request: async url => {
      const parsed = new URL(url);
      const [, , id, action] = parsed.pathname.split('/');
      if (action !== 'version') return { title: id };
      assert.deepEqual(JSON.parse(parsed.searchParams.get('game_versions')), [game]);
      assert.deepEqual(JSON.parse(parsed.searchParams.get('loaders')), ['fabric']);
      counts.set(id, (counts.get(id) || 0) + 1);
      if (offline && id === previouslyOffline) throw new Error('temporarily offline');
      return available.has(id) ? [versions(id)] : [];
    }
  };
  const runtime = () => {
    const ctx = vm.createContext({ ...bindings });
    vm.runInContext([
      section('function registryStorageKey(', 'function isCoreModFilename('),
      section('async function installModrinthContentVersion(', '// Reconcile removable Modrinth defaults'),
      section('async function removeInstalledContent(', 'async function removeInstalledMod('),
      section('async function prepareClient(', '// ---------------------------\n// Content manager'),
      "globalThis.cachedScan = () => defaultModManager.ensureVersion('26.4', 'fabric');"
    ].join('\n'), ctx);
    return ctx;
  };
  try {
    assert(main.includes('const preparedClient = await prepareClient(selectedGameVersion);'));
    const first = runtime();
    await first.prepareClient(game);
    await fs.unlink(path.join(files(game), viaFiles + '.jar'));
    await first.removeInstalledContent(game, 'mods', viaUI + '.jar');
    for (const id of [addon, pending, previouslyOffline]) available.add(id);
    offline = false;

    // Simulate a restart and Content scanning just ahead of the Play request.
    const second = runtime();
    await Promise.all([second.cachedScan(), second.prepareClient(game)]);
    const readFiles = () => fs.readdir(files(game));
    assert.deepEqual((await readFiles()).sort(), [pending + '.jar', previouslyOffline + '.jar'].sort());
    const ledger = JSON.parse(await fs.readFile(path.join(root, 'default-mods-' + game + '.json'), 'utf8'));
    assert.equal(ledger.projects[viaFiles].status, 'removed');
    assert.equal(ledger.projects[viaUI].status, 'removed');
    assert.equal(ledger.projects[addon].status, 'error', 'A new add-on cannot recreate its removed dependency');
    assert.equal(ledger.projects[pending].filename, pending + '.jar');
    const unresolved = DEFAULT_MODRINTH_PROJECTS.at(-1);
    const before = counts.get(unresolved);
    await runtime().prepareClient(game);
    assert.equal(counts.get(unresolved), before + 1, 'Each Play retries unavailable projects');
    assert.equal(counts.get(viaUI), 1);
    assert.equal(counts.get(viaFiles), 1);
    assert.equal(counts.get(pending), 2, 'Healthy installed files do not call the compatibility endpoint');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
};
