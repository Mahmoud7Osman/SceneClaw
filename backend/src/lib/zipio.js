// Minimal streaming ZIP writer / reader (no dependencies). Archives are written as ZIP64 (sizes and offsets are 64-bit, so files and archives of any
// size work); the reader also accepts ordinary 32-bit zips.
//   writeZip(dest, [{ name, file, open }], { onProgress, signal, password })   entries are streamed one by one, deflated (level 0 for already-compressed media)
//   extractZip(zip, destDir, { maxBytes, signal, password })                  every entry name is checked: nothing can be written outside destDir
//   listZip(zip) -> [{ name, encrypted }]     readEntry(zip, name, { password, maxBytes }) -> Buffer | null
// Password: the standard AES-256 ZIP encryption (WinZip "AE-2"), so 7-Zip, WinRAR… open the file too. Only Node's crypto is used. File names stay
// readable (the format does not hide them); an entry with `open: true` is left unencrypted. The errors carry .code: 'PASSWORD' (none given) or
// 'PASSWORD_WRONG'.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const M32 = 0xffffffff;
const STORE_EXT = /\.(mp4|mov|m4v|webm|mkv|mp3|m4a|aac|ogg|opus|flac|png|jpe?g|webp|gif|zip|gz|glb)$/i;
const dosTime = (d) => ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
const dosDate = (d) => ((Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const Z64_LOCAL = Buffer.concat([u16(1), u16(16), u64(0), u64(0)]); // zip64 extra of a local header: the real sizes follow in the data descriptor

// ---- AES (the "AE-x" format: salt + 2 check bytes + AES-CTR data + the first 10 bytes of an HMAC-SHA1 over that data) ----------------------
const pbkdf2 = promisify(crypto.pbkdf2);
const MAC = 10; const saltLen = (strength) => 4 + 4 * strength; // strength 1 / 2 / 3 = AES-128 / 192 / 256
const coded = (message, code) => Object.assign(new Error(message), { code });
async function aesKeys(password, salt, strength) {
  const n = 8 + 8 * strength; const k = await pbkdf2(Buffer.from(String(password).normalize('NFC'), 'utf8'), salt, 1000, 2 * n + 2, 'sha1'); // 1000 rounds: fixed by the format
  return { bits: n * 8, enc: k.subarray(0, n), mac: k.subarray(n, 2 * n), check: k.subarray(2 * n) };
}
// The format counts its CTR blocks little-endian from 1, Node's CTR mode counts big-endian: the key stream is made here, by encrypting the counters.
function aesCtr({ bits, enc }) {
  const ecb = crypto.createCipheriv(`aes-${bits}-ecb`, enc, null).setAutoPadding(false); const SIZE = 65536; let n = 1; let pad = null; let at = SIZE;
  const more = () => { const c = Buffer.alloc(SIZE); for (let i = 0; i < SIZE; i += 16) { c.writeUInt32LE(n % 2 ** 32, i); c.writeUInt32LE(Math.floor(n / 2 ** 32), i + 4); n++; } pad = ecb.update(c); at = 0; };
  return (chunk) => {
    const out = Buffer.allocUnsafeSlow(chunk.length); let i = 0;
    while (i < chunk.length) {
      if (at === SIZE) more();
      const len = Math.min(SIZE - at, chunk.length - i); const words = len >> 2;
      const a = new Uint32Array(chunk.buffer.slice(chunk.byteOffset + i, chunk.byteOffset + i + words * 4)); const b = new Uint32Array(pad.buffer.slice(pad.byteOffset + at, pad.byteOffset + at + words * 4));
      for (let w = 0; w < words; w++) a[w] ^= b[w]; // 4 bytes at a time: a video of several GB passes through here
      out.set(new Uint8Array(a.buffer), i);
      for (let k = words * 4; k < len; k++) out[i + k] = chunk[i + k] ^ pad[at + k];
      i += len; at += len;
    }
    return out;
  };
}
const aesExtra = (method) => Buffer.concat([u16(0x9901), u16(7), u16(2), Buffer.from('AE'), Buffer.from([3]), u16(method)]);

export async function writeZip(dest, entries, { onProgress, signal, password } = {}) {
  const out = fs.createWriteStream(dest); let pos = 0; const central = []; let done = 0;
  const total = entries.reduce((a, e) => a + (e.size || 0), 0); let sent = 0;
  const put = async (buf) => { pos += buf.length; if (!out.write(buf)) await once(out, 'drain'); };
  try {
    for (const e of entries) {
      if (signal?.aborted) throw new Error('cancelled');
      const name = Buffer.from(e.name.replace(/\\/g, '/'), 'utf8'); const st = fs.statSync(e.file); const when = st.mtime;
      const method = 8; const level = STORE_EXT.test(e.name) ? 0 : 1; const offset = pos;
      const lock = !!password && !e.open; const flags = lock ? 0x0809 : 0x0808; const need = lock ? 51 : 45; const extra = lock ? Buffer.concat([Z64_LOCAL, aesExtra(method)]) : Z64_LOCAL;
      await put(Buffer.concat([u32(0x04034b50), u16(need), u16(flags), u16(lock ? 99 : method), u16(dosTime(when)), u16(dosDate(when)), u32(0), u32(M32), u32(M32), u16(name.length), u16(extra.length), name, extra]));
      let crc = 0; let usize = 0; let csize = 0; let seal = null; let mac = null;
      if (lock) { const salt = crypto.randomBytes(16); const k = await aesKeys(password, salt, 3); seal = aesCtr(k); mac = crypto.createHmac('sha1', k.mac); const head = Buffer.concat([salt, k.check]); csize += head.length; await put(head); }
      const deflate = zlib.createDeflateRaw({ level }); const src = fs.createReadStream(e.file);
      const finished = new Promise((res, rej) => { deflate.on('end', res); deflate.on('error', rej); src.on('error', rej); });
      src.on('data', (c) => { crc = zlib.crc32(c, crc); usize += c.length; sent += c.length; onProgress?.(sent, total); });
      src.pipe(deflate);
      for await (let chunk of deflate) { if (seal) { chunk = seal(chunk); mac.update(chunk); } csize += chunk.length; await put(chunk); if (signal?.aborted) { src.destroy(); throw new Error('cancelled'); } }
      await finished;
      if (mac) { const m = mac.digest().subarray(0, MAC); csize += MAC; await put(m); crc = 0; } // AE-2 leaves the CRC at 0: it would tell something about the content
      await put(Buffer.concat([u32(0x08074b50), u32(crc), u64(csize), u64(usize)]));
      central.push({ name, method, lock, flags, need, when, crc, csize, usize, offset }); done++;
    }
    const cdStart = pos;
    for (const c of central) {
      const extra = Buffer.concat([u16(1), u16(24), u64(c.usize), u64(c.csize), u64(c.offset), ...(c.lock ? [aesExtra(c.method)] : [])]);
      await put(Buffer.concat([u32(0x02014b50), u16(c.need), u16(c.need), u16(c.flags), u16(c.lock ? 99 : c.method), u16(dosTime(c.when)), u16(dosDate(c.when)), u32(c.crc), u32(M32), u32(M32), u16(c.name.length), u16(extra.length), u16(0), u16(0), u16(0), u32(0), u32(M32), c.name, extra]));
    }
    const cdSize = pos - cdStart; const z64End = pos;
    await put(Buffer.concat([u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0), u64(done), u64(done), u64(cdSize), u64(cdStart)])); // zip64 end of central directory
    await put(Buffer.concat([u32(0x07064b50), u32(0), u64(z64End), u32(1)])); // its locator
    await put(Buffer.concat([u32(0x06054b50), u16(0xffff), u16(0xffff), u16(0xffff), u16(0xffff), u32(M32), u32(M32), u16(0)])); // classic end record: "look in the zip64 one"
    out.end(); await once(out, 'finish');
    return { files: done, bytes: pos };
  } catch (e) { out.destroy(); fs.rmSync(dest, { force: true }); throw e; }
}

// -> [{ name, method, crc, csize, usize, offset, encrypted, aes }]  (zip64 and plain zips)
function readDirectory(fd, size) {
  const tail = Math.min(size, 65557 + 76); const buf = Buffer.alloc(tail); fs.readSync(fd, buf, 0, tail, size - tail);
  const i = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); if (i < 0) throw new Error('not a zip file');
  let count = buf.readUInt16LE(i + 10); let cdSize = buf.readUInt32LE(i + 12); let cdOff = buf.readUInt32LE(i + 16);
  if (count === 0xffff || cdSize === M32 || cdOff === M32) { // zip64: the real numbers are in the zip64 end record, which its locator (20 bytes before the end record) points to
    if (i < 20 || buf.readUInt32LE(i - 20) !== 0x07064b50) throw new Error('damaged zip64 directory');
    const at = Number(buf.readBigUInt64LE(i - 20 + 8)); const z = Buffer.alloc(56); fs.readSync(fd, z, 0, 56, at);
    if (z.readUInt32LE(0) !== 0x06064b50) throw new Error('damaged zip64 directory');
    count = Number(z.readBigUInt64LE(32)); cdSize = Number(z.readBigUInt64LE(40)); cdOff = Number(z.readBigUInt64LE(48));
  }
  const cd = Buffer.alloc(cdSize); fs.readSync(fd, cd, 0, cdSize, cdOff); const list = []; let p = 0;
  for (let n = 0; n < count; n++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error('damaged zip directory');
    const flags = cd.readUInt16LE(p + 8); const nl = cd.readUInt16LE(p + 28); const el = cd.readUInt16LE(p + 30); const cl = cd.readUInt16LE(p + 32);
    const e = { name: cd.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nl), method: cd.readUInt16LE(p + 10), crc: cd.readUInt32LE(p + 16), csize: cd.readUInt32LE(p + 20), usize: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42), encrypted: !!(flags & 1), aes: null };
    let x = p + 46 + nl; const xEnd = x + el; // zip64 extra: only the fields that are 0xFFFFFFFF are present, in this order
    while (x + 4 <= xEnd) { const id = cd.readUInt16LE(x); const len = cd.readUInt16LE(x + 2); if (id === 0x9901 && len >= 7) e.aes = { v: cd.readUInt16LE(x + 4), strength: cd[x + 8], method: cd.readUInt16LE(x + 9) }; if (id === 1) { let q = x + 4; if (e.usize === M32) { e.usize = Number(cd.readBigUInt64LE(q)); q += 8; } if (e.csize === M32) { e.csize = Number(cd.readBigUInt64LE(q)); q += 8; } if (e.offset === M32) { e.offset = Number(cd.readBigUInt64LE(q)); } } x += 4 + len; }
    list.push(e); p += 46 + nl + el + cl;
  }
  return list;
}
// A safe relative path ("a/b.png") or null: no absolute paths, no "..", no drive letters, no NUL.
export function safeEntry(name) {
  const n = String(name).replace(/\\/g, '/'); if (!n || n.includes('\0') || n.startsWith('/') || /^[A-Za-z]:/.test(n)) return null;
  const parts = n.split('/').filter((x) => x && x !== '.'); return parts.length && !parts.includes('..') ? parts.join('/') : null;
}
// One entry, decrypted, inflated and checked, into a writable stream.
async function entryTo(zip, fd, e, rel, password, out) {
  const drop = (err) => { out.on('error', () => {}); out.destroy(); return err; };
  const hdr = Buffer.alloc(30); fs.readSync(fd, hdr, 0, 30, e.offset); if (hdr.readUInt32LE(0) !== 0x04034b50) throw drop(new Error('damaged zip entry'));
  let start = e.offset + 30 + hdr.readUInt16LE(26) + hdr.readUInt16LE(28); let size = e.csize; let method = e.method; let keys = null; let tag = null;
  if (e.encrypted) {
    if (!e.aes || method !== 99 || ![1, 2, 3].includes(e.aes.strength)) throw drop(coded('it uses the old ZIP encryption, which SceneClaw does not open. Unpack it with 7-Zip, or make it again with AES-256.', 'PASSWORD_KIND'));
    if (!password) throw drop(coded('a password is needed', 'PASSWORD'));
    const sl = saltLen(e.aes.strength); size -= sl + 2 + MAC; if (size < 0) throw drop(new Error(`the zip entry ${rel} is damaged`));
    const head = Buffer.alloc(sl + 2); fs.readSync(fd, head, 0, head.length, start); keys = await aesKeys(password, head.subarray(0, sl), e.aes.strength);
    if (!crypto.timingSafeEqual(keys.check, head.subarray(sl))) throw drop(coded('wrong password', 'PASSWORD_WRONG'));
    start += head.length; tag = Buffer.alloc(MAC); fs.readSync(fd, tag, 0, MAC, start + size); method = e.aes.method;
  }
  if (method !== 8 && method !== 0) throw drop(new Error(`unsupported compression in the zip (${method})`));
  let crc = 0; let n = 0; const chain = [];
  if (size > 0) { // (a 0-byte read range throws)
    chain.push(fs.createReadStream(zip, { start, end: start + size - 1 }));
    if (keys) { const open = aesCtr(keys); const mac = crypto.createHmac('sha1', keys.mac);
      chain.push(new Transform({ transform(c, _e, cb) { mac.update(c); cb(null, open(c)); }, flush(cb) { cb(crypto.timingSafeEqual(mac.digest().subarray(0, MAC), tag) ? null : coded('wrong password, or the file is damaged', 'PASSWORD_WRONG')); } })); }
    if (method === 8) chain.push(zlib.createInflateRaw());
    // count the bytes really produced: a zip bomb can declare small sizes and inflate far beyond them
    chain.push(new Transform({ transform(c, _e, cb) { crc = zlib.crc32(c, crc); n += c.length; cb(n > e.usize ? new Error(`the zip entry ${rel} is larger than it says (damaged or a zip bomb)`) : null, c); } }));
    await pipeline(...chain, out).catch((err) => { throw keys && !err.code?.startsWith('PASSWORD') && !['ENOSPC', 'EACCES'].includes(err.code) ? coded('wrong password, or the file is damaged', 'PASSWORD_WRONG') : err; }); // 1 wrong password in 65536 passes the 2 check bytes
  } else { out.end(); await once(out, 'finish'); }
  if (n !== e.usize || ((!keys || e.aes.v === 1) && (crc >>> 0) !== e.crc)) throw new Error(`the zip entry ${rel} is damaged`); // AE-2 has no CRC: its HMAC was checked above
}

const withDirectory = async (zip, fn) => { const fd = fs.openSync(zip, 'r'); try { return await fn(fd, readDirectory(fd, fs.fstatSync(fd).size)); } finally { fs.closeSync(fd); } };
export const listZip = (zip) => withDirectory(zip, (_fd, list) => list.map((e) => ({ name: e.name, encrypted: e.encrypted, size: e.usize })));
// A small entry straight into memory (null: not in the zip).
export const readEntry = (zip, name, { password, maxBytes = 8 * 2 ** 20 } = {}) => withDirectory(zip, async (fd, list) => {
  const e = list.find((x) => x.name === name); if (!e) return null; if (e.usize > maxBytes) throw new Error(`the zip entry ${name} is too large`);
  const parts = []; await entryTo(zip, fd, e, name, password, new Writable({ write(c, _e, cb) { parts.push(c); cb(); } })); return Buffer.concat(parts);
});

export async function extractZip(zip, destDir, { maxBytes = 40 * 2 ** 30, signal, password } = {}) {
  const size = fs.statSync(zip).size; const fd = fs.openSync(zip, 'r'); const files = []; let bytes = 0;
  try {
    const list = readDirectory(fd, size); const root = path.resolve(destDir);
    for (const e of list) {
      if (signal?.aborted) throw new Error('cancelled');
      if (e.name.endsWith('/')) continue;
      const rel = safeEntry(e.name); if (!rel) throw new Error(`unsafe path in the zip: ${e.name}`);
      const target = path.resolve(root, rel); if (!target.startsWith(root + path.sep)) throw new Error(`unsafe path in the zip: ${e.name}`);
      bytes += e.usize; if (bytes > maxBytes) throw new Error('the zip expands to more than the allowed size');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      try { await entryTo(zip, fd, e, rel, password, fs.createWriteStream(target)); } catch (err) { fs.rmSync(target, { force: true }); throw err; }
      files.push(rel);
    }
  } finally { fs.closeSync(fd); }
  return { files, bytes };
}
