import { crc32, deflateRawSync } from 'node:zlib';

const localSignature = 0x04034b50;
const centralSignature = 0x02014b50;
const endSignature = 0x06054b50;
const utf8Flag = 1 << 11;
const compression = 8;
const firstDosDate = (1 << 5) | 1;

export function encodeZip(files) {
  let position = 0;
  const chunks = [];
  const directory = [];
  for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const name = Buffer.from(file.name);
    const body = deflateRawSync(file.data, { level: 9 });
    const crc = crc32(file.data);

    const header = Buffer.alloc(30);
    header.writeUInt32LE(localSignature, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(utf8Flag, 6);
    header.writeUInt16LE(compression, 8);
    header.writeUInt16LE(firstDosDate, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(file.data.length, 22);
    header.writeUInt16LE(name.length, 26);
    chunks.push(header, name, body);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(centralSignature, 0);
    entry.writeUInt16LE(0x0314, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(utf8Flag, 8);
    entry.writeUInt16LE(compression, 10);
    entry.writeUInt16LE(firstDosDate, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(file.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(0o100644 * 65536, 38);
    entry.writeUInt32LE(position, 42);
    directory.push(entry, name);

    position += header.length + name.length + body.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(endSignature, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.reduce((total, item) => total + item.length, 0), 12);
  end.writeUInt32LE(position, 16);
  return Buffer.concat([...chunks, ...directory, end]);
}
