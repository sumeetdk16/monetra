// Packs the extension (manifest + src, icons, fonts) into a .zip that people can
// download from the site and load unpacked. Plain Node, no `zip` binary needed,
// so it also runs on Vercel's build machines.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';

const ENTRIES = ['manifest.json', 'src', 'icons', 'fonts'];

function walk(root, p, files) {
  const full = join(root, p);
  if (statSync(full).isDirectory()) {
    for (const f of readdirSync(full).sort()) {
      if (f.startsWith('.')) continue;
      walk(root, join(p, f), files);
    }
  } else files.push(p);
}

export function zipExtension(root, folder = 'monetra') {
  const files = [];
  for (const e of ENTRIES) walk(root, e, files);

  const locals = [];
  const centrals = [];
  let offset = 0;
  // fixed DOS date (1980-01-01) so builds are reproducible
  const time = 0, date = (0 << 9) | (1 << 5) | 1;

  for (const p of files) {
    const data = readFileSync(join(root, p));
    const packed = deflateRawSync(data, { level: 9 });
    const name = Buffer.from(`${folder}/${p.split(sep).join('/')}`);
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0x0800, 6);       // UTF-8 names
    local.writeUInt16LE(8, 8);            // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);         // version made by
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + packed.length;
  }

  const cdSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, ...centrals, end]);
}
