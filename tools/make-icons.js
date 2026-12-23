'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function distance(x, y, ax, ay, bx, by) {
  const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay));
}

function makeIcon(size) {
  const rows = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const rgba = [0, 0, 0, 0];
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const px = (x + (sx + .5) / 4) / size;
        const py = (y + (sy + .5) / 4) / size;
        const qx = Math.max(.18 - px, 0, px - .82);
        const qy = Math.max(.18 - py, 0, py - .82);
        if (Math.hypot(qx, qy) > .15) continue;
        const check = Math.min(distance(px, py, .25, .51, .43, .68), distance(px, py, .43, .68, .76, .32)) < .065;
        const color = check ? [255, 255, 255] : [50, 103, 210];
        for (let index = 0; index < 3; index++) rgba[index] += color[index];
        rgba[3] += 255;
      }
      const offset = y * (1 + size * 4) + 1 + x * 4;
      const samples = rgba[3] / 255;
      for (let index = 0; index < 3; index++) rows[offset + index] = samples ? Math.round(rgba[index] / samples) : 0;
      rows[offset + 3] = Math.round(rgba[3] / 16);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const directory = path.resolve(__dirname, '../extension/icons');
fs.mkdirSync(directory, { recursive: true });
for (const size of [16, 32, 48, 128]) fs.writeFileSync(path.join(directory, `icon${size}.png`), makeIcon(size));
console.log('Generated 16/32/48/128 px extension icons.');
