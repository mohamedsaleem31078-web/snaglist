import fs from 'fs';
import zlib from 'zlib';

function createPng(width, height, colorR, colorG, colorB) {
  // Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // color type (truecolor)
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(len + 12);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4, 4, 'ascii');
    data.copy(buf, 8);
    // CRC32
    const crc = crc32(Buffer.concat([Buffer.from(type, 'ascii'), data]));
    buf.writeUInt32BE(crc, len + 8);
    return buf;
  }

  // Raw image data with filter byte 0 per line
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (width * 3 + 1);
    raw[rowOffset] = 0; // Filter None
    for (let x = 0; x < width; x++) {
      const px = rowOffset + 1 + x * 3;
      // Draw amber-orange pyramid background
      const distFromCenter = Math.hypot(x - width / 2, y - height / 2);
      if (distFromCenter < width * 0.45) {
        raw[px] = colorR;
        raw[px + 1] = colorG;
        raw[px + 2] = colorB;
      } else {
        raw[px] = 15;
        raw[px + 1] = 34;
        raw[px + 2] = 55;
      }
    }
  }

  const compressed = zlib.deflateSync(raw);
  const idat = makeChunk('IDAT', compressed);
  const iend = makeChunk('IEND', Buffer.alloc(0));
  const ihdr = makeChunk('IHDR', ihdrData);

  return Buffer.concat([signature, ihdr, idat, iend]);
}

// CRC32 table
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) c = 0xedb88320 ^ (c >>> 1);
    else c = c >>> 1;
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ -1) >>> 0;
}

// Write icons
const png192 = createPng(192, 192, 234, 88, 12);
fs.writeFileSync('public/pwa-192x192.png', png192);

const png512 = createPng(512, 512, 234, 88, 12);
fs.writeFileSync('public/pwa-512x512.png', png512);
fs.writeFileSync('public/pwa-maskable-512x512.png', png512);
fs.writeFileSync('public/apple-touch-icon.png', png192);

console.log('PWA PNG Icons generated successfully!');
