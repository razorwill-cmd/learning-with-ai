import crypto from 'crypto';
import path from 'path';
import { pool } from './database';
import { recordXapiEvent } from './xapi';
import * as inbox from './inbox';
import { UserAvatar } from '../types';
import { normalizeZipPath } from './scormZip';
import { readZip } from './reader';

export interface ScormPackageSummary {
  id: string;
  title: string;
  version: '1.2' | '2004';
  launchFile: string;
  fileCount: number;
  sizeBytes: number;
  createdAt: number;
  myStatus: string;
  myScore: number | null;
  myLastSavedAt: number | null;
  cohort?: { id: string; name: string; dueAt: number | null } | null;
  completedLearners?: number;
  startedLearners?: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

const mimeFor = (filePath: string): string => {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
};

const decodeXmlEntities = (s: string): string =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => {
      const cp = Number(n);
      return Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      const cp = parseInt(h, 16);
      return Number.isInteger(cp) && cp >= 0x20 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&amp;/g, '&');

const parseManifest = (xml: string): { title: string; version: '1.2' | '2004'; launchFile: string | null } => {
  const version: '1.2' | '2004' = /2004|CAM\s*1\.3|adlcp_v1p3/i.test(xml) ? '2004' : '1.2';
  const titleMatch = xml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeXmlEntities(titleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')).trim().slice(0, 240)
    : '';
  // Look for resource href (prefer adlcp:scormtype="sco" or first resource with href)
  const scoMatch = xml.match(/<resource\b[^>]*scormtype=["']sco["'][^>]*\bhref=["']([^"']+)["']/i)
    || xml.match(/<resource\b[^>]*\bhref=["']([^"']+)["'][^>]*scormtype=["']sco["']/i)
    || xml.match(/<resource\b[^>]*\bhref=["']([^"']+)["']/i);
  const launchFile = scoMatch ? decodeXmlEntities(scoMatch[1]).trim().replace(/^\/+/, '').replace(/^(?:\.\/)+/, '') : null;
  return { title, version, launchFile };
};

export const uploadScormPackage = async (
  buf: Buffer,
  filename: string,
  createdBy: string,
): Promise<{ id: string; title: string; version: '1.2' | '2004'; launchFile: string; fileCount: number }> => {
  const files = await readZip(buf); // unpacked by the reader service, with the size and path rules
  if (!files.length) throw Object.assign(new Error('No readable files found in ZIP.'), { status: 400 });

  // Handle single top-level wrapper folder if imsmanifest.xml is nested one level down
  let manifestFile = files.find(f => f.filePath.toLowerCase() === 'imsmanifest.xml');
  let prefix = '';
  if (!manifestFile) {
    const nested = files.find(f => f.filePath.toLowerCase().endsWith('/imsmanifest.xml'));
    if (nested) {
      manifestFile = nested;
      prefix = nested.filePath.slice(0, nested.filePath.length - 'imsmanifest.xml'.length);
    }
  }

  const rawNormalized = prefix
    ? files
        .filter(f => f.filePath.startsWith(prefix))
        .map(f => ({ filePath: f.filePath.slice(prefix.length), data: f.data }))
        .filter(f => Boolean(f.filePath))
    : files;

  // Deduplicate case-insensitively because MySQL's default utf8mb4_0900_ai_ci primary key is case-insensitive.
  const deduped = new Map<string, { filePath: string; data: Buffer }>();
  for (const f of rawNormalized) {
    const key = f.filePath.toLowerCase();
    if (!deduped.has(key)) deduped.set(key, f);
  }
  const normalizedFiles = [...deduped.values()];

  let title = filename.replace(/\.zip$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 240) || 'SCORM Course';
  let version: '1.2' | '2004' = '1.2';
  let launchFile: string | null = null;

  if (manifestFile) {
    const parsed = parseManifest(manifestFile.data.toString('utf8'));
    if (parsed.title) title = parsed.title;
    version = parsed.version;
    launchFile = parsed.launchFile;
  }

  const fileSet = new Set(normalizedFiles.map(f => f.filePath));
  // Only the path names the ZIP entry. Some packages also use a query or
  // fragment to pick a lesson, language or mode at launch.
  if (launchFile) {
    const entry = launchFile.split(/[?#]/, 1)[0];
    let file = entry;
    if (!fileSet.has(file)) {
      try { file = decodeURIComponent(entry); } catch { /* fall back to an HTML entry */ }
    }
    launchFile = fileSet.has(file) && !/[?#]/.test(file) ? file + launchFile.slice(entry.length) : null;
    if (launchFile && launchFile.length > 512) {
      throw Object.assign(new Error('SCORM launch URL exceeds 512 characters.'), { status: 400 });
    }
  }
  if (!launchFile) {
    const htmlCandidate =
      normalizedFiles.find(f => /^index\.html?$/i.test(f.filePath)) ||
      normalizedFiles.find(f => /\.html?$/i.test(f.filePath));
    if (!htmlCandidate) {
      throw Object.assign(new Error('SCORM package does not contain an HTML launch file.'), { status: 400 });
    }
    launchFile = htmlCandidate.filePath;
  }

  const id = `scorm-${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  const c = await pool.getConnection();
  let storedFiles = 0;
  try {
    await c.beginTransaction();
    await c.query(
      `INSERT INTO scorm_packages (id, title, version, launchFile, fileCount, sizeBytes, createdBy, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, title, version, launchFile, normalizedFiles.length, buf.length, createdBy, now],
    );
    for (const f of normalizedFiles) {
      const [ins]: any[] = await c.query(
        'INSERT IGNORE INTO scorm_files (packageId, filePath, mimeType, data) VALUES (?, ?, ?, ?)',
        [id, f.filePath, mimeFor(f.filePath), f.data],
      );
      if (ins?.affectedRows) storedFiles++;
    }
    if (storedFiles !== normalizedFiles.length) {
      await c.query('UPDATE scorm_packages SET fileCount = ? WHERE id = ?', [storedFiles, id]);
    }
    await c.commit();
  } catch (err) {
    await c.rollback();
    throw err;
  } finally {
    c.release();
  }

  return { id, title, version, launchFile, fileCount: storedFiles };
};

export const listScormPackages = async (userId: string, isAdmin: boolean): Promise<ScormPackageSummary[]> => {
  const [rows]: any[] = await pool.query('SELECT * FROM scorm_packages ORDER BY createdAt DESC');
  if (!rows.length) return [];

  const [myProg]: any[] = await pool.query('SELECT packageId, status, scoreRaw, updatedAt FROM scorm_progress WHERE userId = ?', [userId]);
  const myMap = new Map<string, { status: string; score: number | null; lastSavedAt: number }>(
    myProg.map((r: any) => [
      String(r.packageId),
      {
        status: String(r.status || 'not attempted'),
        score: r.scoreRaw != null ? Number(r.scoreRaw) : null,
        lastSavedAt: Number(r.updatedAt),
      },
    ]),
  );

  const statsMap = new Map<string, { completed: number; started: number }>();
  if (isAdmin) {
    const [agg]: any[] = await pool.query(
      `SELECT packageId,
              COUNT(*) AS started,
              SUM(CASE WHEN status IN ('passed', 'completed') THEN 1 ELSE 0 END) AS completed
       FROM scorm_progress GROUP BY packageId`,
    );
    for (const r of agg) {
      statsMap.set(String(r.packageId), { completed: Number(r.completed) || 0, started: Number(r.started) || 0 });
    }
  }

  const [myCohorts]: any[] = await pool
    .query(
      `SELECT c.id, c.name, c.scormPackageId, c.dueAt
       FROM cohorts c
       JOIN cohort_members cm ON cm.cohortId = c.id
       WHERE cm.userId = ? AND c.scormPackageId IS NOT NULL
       ORDER BY (c.dueAt IS NULL) ASC, c.dueAt ASC`,
      [userId],
    )
    .catch(() => [[]]);
  const cohortMap = new Map<string, { id: string; name: string; dueAt: number | null }>();
  for (const r of myCohorts) {
    const pid = String(r.scormPackageId);
    if (!cohortMap.has(pid)) {
      cohortMap.set(pid, { id: String(r.id), name: String(r.name), dueAt: r.dueAt ? Number(r.dueAt) : null });
    }
  }

  return rows.map((r: any) => {
    const id = String(r.id);
    const mine = myMap.get(id);
    const st = statsMap.get(id);
    return {
      id,
      title: String(r.title),
      version: r.version === '2004' ? '2004' : '1.2',
      launchFile: String(r.launchFile),
      fileCount: Number(r.fileCount) || 0,
      sizeBytes: Number(r.sizeBytes) || 0,
      createdAt: Number(r.createdAt),
      myStatus: mine?.status || 'not attempted',
      myScore: mine?.score ?? null,
      myLastSavedAt: mine?.lastSavedAt ?? null,
      cohort: cohortMap.get(id) || null,
      ...(isAdmin ? { completedLearners: st?.completed || 0, startedLearners: st?.started || 0 } : {}),
    };
  });
};

export const getScormFile = async (packageId: string, filePath: string): Promise<{ mimeType: string; data: Buffer } | null> => {
  const clean = normalizeZipPath(filePath);
  if (!clean) return null;
  const [[row]]: any[] = await pool.query(
    'SELECT mimeType, data FROM scorm_files WHERE packageId = ? AND filePath = ? LIMIT 1',
    [packageId, clean],
  );
  if (!row) return null;
  return { mimeType: String(row.mimeType), data: Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data) };
};

export const getScormCmi = async (packageId: string, userId: string): Promise<{ status: string; scoreRaw: number | null; cmi: Record<string, string> }> => {
  const [[row]]: any[] = await pool.query(
    'SELECT status, scoreRaw, cmiData FROM scorm_progress WHERE packageId = ? AND userId = ? LIMIT 1',
    [packageId, userId],
  );
  let cmi: Record<string, string> = {};
  if (row?.cmiData) {
    try { cmi = JSON.parse(String(row.cmiData)); } catch { /* ignore */ }
  }
  return {
    status: row?.status ? String(row.status) : 'not attempted',
    scoreRaw: row?.scoreRaw !== null && row?.scoreRaw !== undefined ? Number(row.scoreRaw) : null,
    cmi,
  };
};

export const saveScormCmi = async (
  packageId: string,
  userId: string,
  cmiInput: Record<string, unknown>,
): Promise<{ status: string; scoreRaw: number | null }> => {
  const [[pkg]]: any[] = await pool.query('SELECT id, title FROM scorm_packages WHERE id = ? LIMIT 1', [packageId]);
  if (!pkg) throw Object.assign(new Error('SCORM package not found.'), { status: 404 });

  const prev = await getScormCmi(packageId, userId);
  const cmi: Record<string, string> = Object.create(null);
  for (const [k, v] of Object.entries(prev.cmi)) {
    if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') cmi[k] = v;
  }
  for (const [k, v] of Object.entries(cmiInput || {})) {
    if (typeof k !== 'string' || k.length > 120 || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    // Suspend data can be a serialized course state. Truncation corrupts it on resume.
    // Keep the aggregate UTF-8 limit below and reject oversized saves atomically.
    cmi[k] = k === 'cmi.suspend_data' ? String(v ?? '') : String(v ?? '').slice(0, 8000);
    if (Object.keys(cmi).length > 200) {
      throw Object.assign(new Error('Too many SCORM data fields.'), { status: 400 });
    }
  }
  const cmiJson = JSON.stringify(cmi);
  if (Buffer.byteLength(cmiJson, 'utf8') > 65_536) {
    throw Object.assign(new Error('SCORM progress payload is too large.'), { status: 400 });
  }

  // Extract normalized status & score across both SCORM 1.2 and SCORM 2004 keys
  const hasBookmark = cmi['cmi.core.lesson_location'] || cmi['cmi.location'] || cmi['cmi.suspend_data'];
  const fallback = prev.status === 'not attempted' && hasBookmark ? 'incomplete' : prev.status;
  const rawStatus = (
    cmi['cmi.success_status'] === 'passed' || cmi['cmi.success_status'] === 'failed'
      ? cmi['cmi.success_status']
      : cmi['cmi.core.lesson_status'] || cmi['cmi.completion_status'] || fallback || 'incomplete'
  ).toLowerCase();
  const status = ['passed', 'failed', 'completed', 'incomplete', 'browsed', 'not attempted'].includes(rawStatus)
    ? rawStatus
    : 'incomplete';

  const rawScoreStr = cmi['cmi.core.score.raw']?.trim() || cmi['cmi.score.raw']?.trim() || '';
  const scaledScoreStr = cmi['cmi.score.scaled']?.trim() || '';
  const minStr = cmi['cmi.core.score.min']?.trim() || cmi['cmi.score.min']?.trim() || '';
  const maxStr = cmi['cmi.core.score.max']?.trim() || cmi['cmi.score.max']?.trim() || '';
  let scoreRaw: number | null = prev.scoreRaw;
  if (rawScoreStr !== '') {
    const rawNum = Number(rawScoreStr);
    if (Number.isFinite(rawNum)) {
      const minNum = minStr !== '' && Number.isFinite(Number(minStr)) ? Number(minStr) : 0;
      const maxNum = maxStr !== '' && Number.isFinite(Number(maxStr)) ? Number(maxStr) : 100;
      const pct = maxNum > minNum && (maxNum !== 100 || minNum !== 0)
        ? ((rawNum - minNum) / (maxNum - minNum)) * 100
        : rawNum;
      scoreRaw = Math.min(100, Math.max(0, Math.round(pct)));
    }
  } else if (scaledScoreStr !== '') {
    const scaled = Number(scaledScoreStr);
    if (Number.isFinite(scaled)) {
      scoreRaw = Math.min(100, Math.max(0, Math.round(scaled * 100)));
    }
  }

  await pool.query(
    `INSERT INTO scorm_progress (packageId, userId, status, scoreRaw, cmiData, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE status = VALUES(status), scoreRaw = VALUES(scoreRaw), cmiData = VALUES(cmiData), updatedAt = VALUES(updatedAt)`,
    [packageId, userId, status, scoreRaw, cmiJson, Date.now()],
  );

  // Emit xAPI statement when transitioning to passed / failed / completed
  if (
    (status === 'passed' || status === 'failed' || status === 'completed') &&
    (prev.status !== status || prev.scoreRaw !== scoreRaw)
  ) {
    void recordXapiEvent({
      userId,
      verb: status === 'passed' ? 'passed' : status === 'failed' ? 'failed' : 'completed',
      objectType: 'course',
      objectId: packageId,
      objectName: String(pkg.title),
      scoreRaw: scoreRaw ?? undefined,
      success: status === 'passed' ? true : status === 'failed' ? false : undefined,
      completion: true,
    });
  }

  return { status, scoreRaw };
};

export const deleteScormPackage = async (packageId: string): Promise<void> => {
  await pool.query('DELETE FROM scorm_packages WHERE id = ?', [packageId]);
};

export interface ScormLearnerResult {
  userId: string;
  userName: string;
  userEmail: string;
  status: string;
  scoreRaw: number | null;
  scoreMin: number | null;
  scoreMax: number | null;
  timeSpent: string;
  bookmark: string;
  updatedAt: number | null;
  cmi: Record<string, string>;
}

export interface ScormPackageResults {
  package: {
    id: string;
    title: string;
    version: '1.2' | '2004';
    fileCount: number;
    sizeBytes: number;
    createdAt: number;
  };
  stats: {
    enrolledCount: number;
    startedCount: number;
    completedCount: number;
    passedCount: number;
    failedCount: number;
    inProgressCount: number;
    notStartedCount: number;
    completionRate: number;
    passRate: number | null;
    avgScore: number | null;
  };
  learners: ScormLearnerResult[];
}

const formatScormTime = (cmi: Record<string, string>): string => {
  const raw = (cmi['cmi.core.total_time'] || cmi['cmi.total_time'] || cmi['cmi.core.session_time'] || cmi['cmi.session_time'] || '').trim();
  if (!raw) return '—';
  // Convert ISO 8601 duration (SCORM 2004 e.g. PT12M34.5S or P0DT0H12M34S) to compact H:MM:SS
  const iso = raw.match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (iso && (iso[1] || iso[2] || iso[3] || iso[4])) {
    const h = Number(iso[1] || 0) * 24 + Number(iso[2] || 0);
    const m = Number(iso[3] || 0);
    const s = Math.round(Number(iso[4] || 0));
    if (h === 0 && m === 0 && s === 0) return '—';
    return h > 0 ? `${h}h ${m}m ${s}s` : m > 0 ? `${m}m ${s}s` : `${s}s`;
  }
  // Convert SCORM 1.2 HH:MM:SS(.ss)
  const hms = raw.match(/^(\d+):(\d{2}):(\d{2})/);
  if (hms) {
    const h = Number(hms[1]);
    const m = Number(hms[2]);
    const s = Number(hms[3]);
    if (h === 0 && m === 0 && s === 0) return '—';
    return h > 0 ? `${h}h ${m}m ${s}s` : m > 0 ? `${m}m ${s}s` : `${s}s`;
  }
  return raw.slice(0, 24);
};

export const getScormPackageResults = async (packageId: string): Promise<ScormPackageResults> => {
  const [[pkg]]: any[] = await pool.query('SELECT * FROM scorm_packages WHERE id = ? LIMIT 1', [packageId]);
  if (!pkg) throw Object.assign(new Error('SCORM package not found.'), { status: 404 });

  const [cohortCheck]: any[] = await pool
    .query('SELECT 1 FROM cohorts WHERE scormPackageId = ? LIMIT 1', [packageId])
    .catch(() => [[]]);
  const hasCohorts = cohortCheck.length > 0;

  const [rows]: any[] = hasCohorts
    ? await pool.query(
        `SELECT u.id AS userId,
                COALESCE(NULLIF(u.name, ''), NULLIF(u.username, ''), u.email) AS userName,
                u.email AS userEmail,
                p.status,
                p.scoreRaw,
                p.cmiData,
                p.updatedAt
         FROM users u
         LEFT JOIN scorm_progress p ON p.userId = u.id AND p.packageId = ?
         WHERE p.userId IS NOT NULL
            OR EXISTS (SELECT 1 FROM cohorts c JOIN cohort_members cm ON cm.cohortId = c.id WHERE c.scormPackageId = ? AND cm.userId = u.id)
         ORDER BY (p.updatedAt IS NULL) ASC, p.updatedAt DESC, userName ASC`,
        [packageId, packageId],
      )
    : await pool.query(
        `SELECT u.id AS userId,
                COALESCE(NULLIF(u.name, ''), NULLIF(u.username, ''), u.email) AS userName,
                u.email AS userEmail,
                p.status,
                p.scoreRaw,
                p.cmiData,
                p.updatedAt
         FROM users u
         LEFT JOIN scorm_progress p ON p.userId = u.id AND p.packageId = ?
         ORDER BY (p.updatedAt IS NULL) ASC, p.updatedAt DESC, userName ASC`,
        [packageId],
      );

  const learners: ScormLearnerResult[] = rows.map((r: any) => {
    let cmi: Record<string, string> = {};
    if (r.cmiData) {
      try { cmi = JSON.parse(String(r.cmiData)); } catch { /* ignore */ }
    }
    const status = r.status ? String(r.status) : 'not attempted';
    const scoreRaw = r.scoreRaw !== null && r.scoreRaw !== undefined ? Number(r.scoreRaw) : null;
    const minStr = cmi['cmi.core.score.min'] ?? cmi['cmi.score.min'];
    const maxStr = cmi['cmi.core.score.max'] ?? cmi['cmi.score.max'];
    const scoreMin = minStr !== undefined && minStr !== '' && Number.isFinite(Number(minStr)) ? Number(minStr) : null;
    const scoreMax = maxStr !== undefined && maxStr !== '' && Number.isFinite(Number(maxStr)) ? Number(maxStr) : null;
    const bookmark = (cmi['cmi.core.lesson_location'] || cmi['cmi.location'] || '').trim().slice(0, 120);

    return {
      userId: String(r.userId),
      userName: String(r.userName || 'Learner'),
      userEmail: String(r.userEmail || ''),
      status,
      scoreRaw,
      scoreMin,
      scoreMax,
      timeSpent: formatScormTime(cmi),
      bookmark,
      updatedAt: r.updatedAt ? Number(r.updatedAt) : null,
      cmi,
    };
  });

  const enrolledCount = learners.length;
  const passedCount = learners.filter(l => l.status === 'passed').length;
  const completedOnlyCount = learners.filter(l => l.status === 'completed').length;
  const completedCount = passedCount + completedOnlyCount;
  const failedCount = learners.filter(l => l.status === 'failed').length;
  const notStartedCount = learners.filter(l => l.status === 'not attempted').length;
  const inProgressCount = enrolledCount - completedCount - failedCount - notStartedCount;
  const startedCount = enrolledCount - notStartedCount;
  const completionRate = enrolledCount > 0 ? Math.round((completedCount / enrolledCount) * 100) : 0;
  const gradedOutcomes = passedCount + failedCount;
  const passRate = gradedOutcomes > 0 ? Math.round((passedCount / gradedOutcomes) * 100) : null;
  const scored = learners.filter(l => l.scoreRaw !== null).map(l => l.scoreRaw as number);
  const avgScore = scored.length > 0 ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;

  return {
    package: {
      id: String(pkg.id),
      title: String(pkg.title),
      version: pkg.version === '2004' ? '2004' : '1.2',
      fileCount: Number(pkg.fileCount) || 0,
      sizeBytes: Number(pkg.sizeBytes) || 0,
      createdAt: Number(pkg.createdAt),
    },
    stats: {
      enrolledCount,
      startedCount,
      completedCount,
      passedCount,
      failedCount,
      inProgressCount,
      notStartedCount,
      completionRate,
      passRate,
      avgScore,
    },
    learners,
  };
};

const csvCell = (val: string | number | null | undefined): string => {
  let s = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const buildScormResultsCsv = async (packageId: string): Promise<{ filename: string; csv: string }> => {
  const res = await getScormPackageResults(packageId);
  const header = ['Learner', 'Email', 'SCORM Course', 'Version', 'Status', 'Score (%)', 'Time Spent', 'Bookmark', 'Last Activity'];
  const lines = [
    header.join(','),
    ...res.learners.map(l =>
      [
        csvCell(l.userName),
        csvCell(l.userEmail),
        csvCell(res.package.title),
        csvCell(`SCORM ${res.package.version}`),
        csvCell(l.status),
        csvCell(l.scoreRaw !== null ? l.scoreRaw : ''),
        csvCell(l.timeSpent === '—' ? '' : l.timeSpent),
        csvCell(l.bookmark),
        csvCell(l.updatedAt ? new Date(l.updatedAt).toISOString() : ''),
      ].join(','),
    ),
  ];
  const slug = res.package.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'scorm';
  return { filename: `scorm-results-${slug}.csv`, csv: lines.join('\n') };
};

export const resetScormProgress = async (packageId: string, userId: string): Promise<void> => {
  await pool.query('DELETE FROM scorm_progress WHERE packageId = ? AND userId = ?', [packageId, userId]);
};

export const nudgeScormLearners = async (
  packageId: string,
  actor: { id: string; name: string; avatar: UserAvatar },
  input: { userId?: unknown; message?: unknown },
): Promise<{ sent: number }> => {
  const res = await getScormPackageResults(packageId);
  const singleUid = typeof input.userId === 'string' && input.userId.trim() ? input.userId.trim() : null;
  const targets = singleUid
    ? res.learners.filter(l => l.userId === singleUid)
    : res.learners.filter(l => l.status !== 'passed' && l.status !== 'completed');

  const filtered = targets.filter(l => l.userId !== actor.id);
  if (!filtered.length) return { sent: 0 };

  const customMsg = typeof input.message === 'string' ? input.message.trim().slice(0, 800) : '';
  const text =
    customMsg ||
    `Friendly reminder: please complete the SCORM training "${res.package.title}". You'll find it in SCORM Courses.`;

  let sent = 0;
  for (const t of filtered) {
    try {
      await inbox.postNotice(t.userId, { noticeType: 'cohort', subject: `Reminder: ${res.package.title}`, body: text, senderId: actor.id });
      sent++;
    } catch (e) {
      console.error('SCORM reminder failed:', e);
    }
  }

  return { sent };
};
