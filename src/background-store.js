'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

function createBackgroundStore(directory, { protocol, net }) {
  const destination = path.join(directory, 'home-background.png');
  protocol.handle('spector-background', async request => {
    const url = new URL(request.url);
    if (url.hostname !== 'local' || url.pathname !== '/current') return new Response(null, { status: 404 });
    try { return await net.fetch(pathToFileURL(destination).href); }
    catch { return new Response(null, { status: 404 }); }
  });
  return async bytes => {
    if (!(bytes instanceof ArrayBuffer) && !ArrayBuffer.isView(bytes)) throw new Error('Invalid background image.');
    const buffer = bytes instanceof ArrayBuffer ? Buffer.from(bytes) : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (buffer.length < 33 || buffer.length > 20 * 1024 * 1024 || !buffer.subarray(0, 8).equals(PNG) || buffer.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Invalid background image.');
    const width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20);
    if (!width || !height || width > 2048 || height > 2048) throw new Error('Background must be resized before saving.');
    await fs.mkdir(directory, { recursive: true });
    const temporary = destination + '.tmp';
    await fs.writeFile(temporary, buffer);
    await fs.rename(temporary, destination);
    return `spector-background://local/current?v=${Date.now()}`;
  };
}
module.exports = { createBackgroundStore };
