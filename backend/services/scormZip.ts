// Reading uploaded SCORM .zip packages: safe paths and size limits. No database, so it can be tested on its own.
import zlib from 'zlib';

const MAX_UNPACKED = 60 * 1024 * 1024;
const tooBig = () => Object.assign(new Error('Extracted SCORM package exceeds 60 MB limit.'), { status: 413 });

export const normalizeZipPath = (raw: string): string | null => {
  const clean = raw.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!clean || clean.endsWith('/')) return null;
  const parts = clean.split('/').filter(Boolean);
  if (parts.some(p => p === '..' || p === '.' || p.includes('\0'))) return null;
  const joined = parts.join('/');
  if (joined.startsWith('__MACOSX/') || joined.endsWith('.DS_Store')) return null;
  return joined.slice(0, 500);
};

// --- Minimal zero-dependency ZIP extractor (supports Stored 0 & Deflate 8) ---
export const extractZip = (buf: Buffer): { filePath: string; data: Buffer }[] => {
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw Object.assign(new Error('Invalid ZIP file (missing directory header).'), { status: 400 });

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (totalEntries === 0) throw Object.assign(new Error('ZIP archive is empty.'), { status: 400 });
  if (totalEntries > 500) throw Object.assign(new Error('SCORM package exceeds 500 file limit.'), { status: 400 });

  const files: { filePath: string; data: Buffer }[] = [];
  let ptr = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > buf.length || buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOffset = buf.readUInt32LE(ptr + 42);
    const rawName = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    const filePath = normalizeZipPath(rawName);
    if (!filePath) continue;

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue;
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compSlice = buf.subarray(dataStart, dataStart + compSize);

    // Never unpack more than what is left under the limit: the sizes in the headers can lie (a "zip bomb").
    const left = MAX_UNPACKED - totalUncompressed;
    if (uncompSize > left) throw tooBig();
    let data: Buffer;
    if (method === 0) {
      if (compSlice.length > left) throw tooBig();
      data = Buffer.from(compSlice);
    } else if (method === 8) {
      try {
        data = zlib.inflateRawSync(compSlice, { maxOutputLength: Math.max(1, left) });
      } catch (e) {
        if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw tooBig();
        throw Object.assign(new Error(`A file in the package is damaged: ${filePath}`), { status: 400 });
      }
    } else {
      continue;
    }

    totalUncompressed += data.length;
    if (totalUncompressed > MAX_UNPACKED) throw tooBig();
    files.push({ filePath, data });
  }

  return files;
};
