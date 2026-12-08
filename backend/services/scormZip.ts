// Safe paths inside SCORM packages. Packages are unpacked by the reader service (reader/src/paths.rs has the same
// rules; both are checked against reader/tests/zip-paths.json); the player uses this to check each requested path.

export const normalizeZipPath = (raw: string): string | null => {
  const clean = raw.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!clean || clean.endsWith('/')) return null;
  const parts = clean.split('/').filter(Boolean);
  if (parts.some(p => p === '..' || p === '.' || p.includes('\0'))) return null;
  const joined = parts.join('/');
  if (joined.startsWith('__MACOSX/') || joined.endsWith('.DS_Store')) return null;
  // At most 500 UTF-16 units; a character the cut would split in half is left out whole (as the reader does).
  const cut = joined.slice(0, 500);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};
