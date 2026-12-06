'use strict';
const assert = require('node:assert/strict');
const fs = require('./source-fs');
const path = require('node:path');
const vm = require('node:vm');
const { createLogStore } = require('../src/log-store');
const { createBackgroundStore } = require('../src/background-store');
const { normalizeAppearance } = require('../src/appearance');
const main = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
const store = createLogStore();
for (let index = 0; index < 10000; index++) store.append({ id: index, line: 'x'.repeat(index % 2 ? 20000 : 1024) });
assert(store.entries.length <= 1500);
assert(store.entries.reduce((total, entry) => total + entry.line.length, 0) <= 512 * 1024);
assert.equal(store.entries.at(-1).id, 9999, 'Most recent output retained');
assert(store.entries.at(-1).line.endsWith('[truncated]'));
store.clear();
assert.equal(store.entries.length, 0);
const small = createLogStore();
for (let index = 0; index < 3000; index++) small.append({ id: index, line: 'short' });
assert.equal(small.entries.length, 1500, 'Short output also has an entry bound');
function fn(name) {
  const start = main.indexOf('function ' + name + '(');
  return main.slice(start, main.indexOf('\n}\n', start) + 2);
}
const context = vm.createContext({ curseForgeProjectCache: new Map() });
vm.runInContext(fn('cacheCurseForgeProject'), context);
for (let index = 0; index < 1000; index++) context.cacheCurseForgeProject(index, { id: index });
assert.equal(context.curseForgeProjectCache.size, 64);
const native = [];
const social = vm.createContext({
  satelliteState: { me: { id: 'me' }, friends: [{ id: 'friend', username: 'Friend' }] },
  gameLaunchInProgress: false, activeGameProcess: null,
  normalizeSocialPresenceMode: value => value || 'online',
  send() {}, refreshSatelliteFriends: async () => {}, log() {},
  showNativeNotification: (...args) => native.push(args)
});
for (const name of ['isMinecraftRunning', 'satelliteDesktopNotificationsEnabled', 'handleSatellitePacket']) vm.runInContext(fn(name), social);
const packets = [{ type: 'message.new', message: { from: 'friend', to: 'me', text: 'Hello' } }, { type: 'friend.request', from: { username: 'Friend' } }, { type: 'friend.accepted', user: { username: 'Friend' } }];
for (const packet of packets) social.handleSatellitePacket(packet);
assert.equal(native.length, 3, 'Idle messages, requests and acceptances use native notifications');
social.activeGameProcess = { exitCode: null };
for (const packet of packets) social.handleSatellitePacket(packet);
assert.equal(native.length, 3, 'No Satellite notifications during gameplay');
social.activeGameProcess = null; social.gameLaunchInProgress = true;
for (const packet of packets) social.handleSatellitePacket(packet);
assert.equal(native.length, 3, 'No Satellite notifications while launching');
social.gameLaunchInProgress = false; social.satelliteState.presenceMode = 'dnd';
for (const packet of packets) social.handleSatellitePacket(packet);
assert.equal(native.length, 3, 'DND respected');
vm.runInContext(fn('shareOperation'), context);
(async () => {
  let finish, calls = 0;
  const map = new Map();
  const first = context.shareOperation(map, 'file', () => { calls++; return new Promise(resolve => finish = resolve); });
  assert.equal(context.shareOperation(map, 'file', () => { throw Error('duplicate'); }), first);
  await Promise.resolve(); finish('ready'); await first;
  assert.equal(calls, 1); assert.equal(map.size, 0, 'Completed operation closures released');
  await assert.rejects(context.shareOperation(map, 'fail', () => { throw Error('network'); }), /network/);
  assert.equal(map.size, 0, 'Failed operations released and can be retried normally');
  let handler;
  const save = createBackgroundStore('/unused', { protocol: { handle: (_scheme, callback) => handler = callback }, net: { fetch: () => { throw Error('Missing asset'); } } });
  assert.equal((await handler({ url: 'spector-background://local/../../private' })).status, 404);
  await assert.rejects(save(new ArrayBuffer(10)), /Invalid/);
  const invalid = Buffer.alloc(33); Buffer.from('89504e470d0a1a0a', 'hex').copy(invalid); invalid.write('IHDR', 12); invalid.writeUInt32BE(9000, 16); invalid.writeUInt32BE(100, 20);
  await assert.rejects(save(invalid), /resized/);
  const url = 'spector-background://local/current?v=1234';
  assert.equal(normalizeAppearance({ customBackground: url }).customBackground, url);
  assert.equal(normalizeAppearance({ customBackground: 'spector-background://local/private?v=1' }).customBackground, '');
  console.log('PASS v1.6.72: bounded logs/cache, download deduplication and cleanup, native Satellite notifications/quiet modes, background validation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
