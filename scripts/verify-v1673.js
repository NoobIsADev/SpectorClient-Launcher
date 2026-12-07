'use strict';
// Exercise the production downloader against a real local HTTPS server. Earlier
// installer tests mocked this function and missed exceptions in its data event.
const assert = require('node:assert/strict');
const fs = require('./source-fs');
const nativeFs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const https = require('node:https');
const vm = require('node:vm');
const { pipeline, Writable } = require('node:stream');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(process.argv[2] || path.join(root, 'src/main.js'), 'utf8');
const begin = source.indexOf('async function downloadFile(');
const end = source.indexOf('async function removeMatchingMods(', begin);
assert(begin >= 0 && end > begin, 'Real downloader bodies found');
const helperBegin = source.indexOf('function shareOperation(');
const helperEnd = source.indexOf('\n}\n', helperBegin) + 2;
// Self-signed localhost fixture only; never bundled into the launcher.
const certificate = nativeFs.readFileSync(path.join(__dirname, 'fixtures/download-localhost-cert.pem'));
const key = nativeFs.readFileSync(path.join(__dirname, 'fixtures/download-localhost-key.pem'));
const body = Buffer.alloc(64 * 1024);
for (let index = 0; index < body.length; index++) body[index] = index % 251;
const counts = new Map();
const server = https.createServer({ cert: certificate, key }, async (request, response) => {
  const route = new URL(request.url, 'https://localhost').pathname;
  counts.set(route, (counts.get(route) || 0) + 1);
  if (route === '/redirect' || route === '/loop') {
    response.writeHead(302, { Location: route === '/loop' ? '/loop' : '/file' }); response.end(); return;
  }
  if (route === '/downgrade') { response.writeHead(302, { Location: 'http://127.0.0.1:9/file' }); response.end(); return; }
  if (route === '/invalid-redirect') { response.writeHead(302, { Location: 'http://[' }); response.end(); return; }
  if (route === '/error') { response.writeHead(503); response.end('Unavailable'); return; }
  if (route === '/empty') { response.writeHead(200, { 'Content-Length': '0' }); response.end(); return; }
  if (route === '/slow') { response.writeHead(200, { 'Content-Length': body.length }); response.flushHeaders(); return; }
  response.writeHead(200, route === '/chunked' ? {} : { 'Content-Length': body.length });
  response.flushHeaders();
  for (let offset = 0; offset < body.length; offset += 128) {
    if (response.destroyed) return;
    response.write(body.subarray(offset, offset + 128));
    if (route === '/abort' && offset >= 1024) { response.destroy(); return; }
    await new Promise(resolve => setImmediate(resolve));
  }
  response.end();
});
const parent = path.join(root, '.qa');
let directory;
(async () => {
  await fsp.mkdir(parent, { recursive: true });
  directory = await fsp.mkdtemp(path.join(parent, 'download-v1673-'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `https://127.0.0.1:${server.address().port}`;
  const statuses = [], messages = [];
  const context = vm.createContext({
    URL, path, fs: nativeFs, fsp, pipeline, USER_AGENT: 'SpectorClient-offline-regression',
    activeFileDownloads: new Map(),
    send: (channel, payload) => statuses.push({ channel, ...payload }),
    log: message => messages.push(message),
    https: { get(url, options, callback) {
      assert.equal(new URL(url).hostname, '127.0.0.1', 'Only loopback traffic allowed');
      const request = https.get(url, { ...options, ca: certificate }, callback);
      if (new URL(url).pathname === '/slow') {
        const original = request.setTimeout;
        request.setTimeout = (_milliseconds, listener) => original.call(request, 80, listener);
      }
      return request;
    } }
  });
  vm.runInContext(source.slice(helperBegin, helperEnd), context);
  vm.runInContext(source.slice(begin, end), context);
  const destination = name => path.join(directory, name);
  const download = (route, name, options) => context.downloadFileBytes(base + route, destination(name), 'Test download', options);
  const progress = [];
  await download('/file', 'normal.jar', { progress: item => progress.push(item.percent) });
  assert(nativeFs.readFileSync(destination('normal.jar')).equals(body), 'Every byte survives duplicate-percent suppression');
  assert(progress.length > 0 && progress.length <= 101);
  assert.equal(progress.at(-1), 100);
  assert.equal(new Set(progress).size, progress.length, 'Repeated percentages coalesced');
  assert(progress.every((value, index) => index === 0 || value > progress[index - 1]));
  assert.equal(statuses.length, progress.length, 'Original install-state progress preserved');
  const startingCount = statuses.length;
  await download('/file', 'silent.jar', { silent: true });
  assert.equal(statuses.length, startingCount, 'Silent downloads stay silent');
  await download('/chunked', 'chunked.jar');
  assert(nativeFs.readFileSync(destination('chunked.jar')).equals(body), 'Unknown-length responses still complete');
  await download('/redirect', 'redirected.jar');
  assert(nativeFs.readFileSync(destination('redirected.jar')).equals(body));
  const firstProgress = [], secondProgress = [];
  await Promise.all([
    download('/file', 'parallel-a.jar', { progress: value => firstProgress.push(value.percent) }),
    download('/file', 'parallel-b.jar', { progress: value => secondProgress.push(value.percent) })
  ]);
  assert.equal(firstProgress.at(-1), 100); assert.equal(secondProgress.at(-1), 100, 'Progress counter belongs to each transfer');
  const before = counts.get('/file');
  await Promise.all([
    context.downloadFile(base + '/file', destination('deduplicated.jar'), 'Shared'),
    context.downloadFile(base + '/file', destination('deduplicated.jar'), 'Shared')
  ]);
  assert.equal(counts.get('/file') - before, 1, 'Duplicate requests share one network transfer');
  assert.equal(context.activeFileDownloads.size, 0);
  for (const [route, pattern] of [['/error', /HTTP 503/], ['/empty', /empty file/], ['/abort', /aborted|premature|reset|socket/i], ['/slow', /timed out/], ['/downgrade', /HTTPS/], ['/invalid-redirect', /Invalid URL/], ['/loop', /HTTP 302/]]) {
    const name = route.slice(1) + '.jar';
    await fsp.writeFile(destination(name), 'existing mod');
    await assert.rejects(download(route, name), pattern, route);
    assert.equal(nativeFs.readFileSync(destination(name), 'utf8'), 'existing mod', 'Failed download preserves existing file');
    assert(!nativeFs.existsSync(destination(name) + '.download'), 'Partial download removed after ' + route);
  }
  await assert.rejects(download('/file', 'callback-error.jar', { progress() { throw new Error('Progress callback failed'); } }), /Progress callback failed/);
  assert(!nativeFs.existsSync(destination('callback-error.jar.download')));
  context.fs = { ...nativeFs, createWriteStream: () => new Writable({ write(_chunk, _encoding, callback) { callback(new Error('Simulated disk full')); } }) };
  await assert.rejects(download('/file', 'write-error.jar'), /Simulated disk full/);
  context.fs = { ...nativeFs, createWriteStream() { throw new Error('Cannot open output file'); } };
  await assert.rejects(download('/file', 'open-error.jar'), /Cannot open output file/);
  context.fs = nativeFs;
  await context.downloadFile(base + '/file', destination('recovered.jar'), 'Recovered');
  assert(nativeFs.readFileSync(destination('recovered.jar')).equals(body), 'A later download succeeds after failures');
  await assert.rejects(context.downloadFileBytes('http://127.0.0.1/file', destination('insecure.jar'), 'Unsafe'), /HTTPS/);
  console.log('PASS v1.6.73 real HTTPS: streamed bytes, independent/throttled progress, silent/chunked/redirected/concurrent downloads, deduplication, aborts/timeouts/callback/write errors, cleanup and recovery.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  server.closeAllConnections();
  server.close();
  if (directory && path.dirname(path.resolve(directory)) === path.resolve(parent)) await fsp.rm(directory, { recursive: true, force: true });
});
