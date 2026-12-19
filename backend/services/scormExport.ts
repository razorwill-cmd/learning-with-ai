import zlib from 'zlib';
import { LearningPlan } from '../types';

// --- Minimal zero-dependency ZIP archive writer (DEFLATE + CRC32) ---
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

const crc32 = (buf: Buffer): number => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const createZip = (files: { name: string; content: string | Buffer }[]): Buffer => {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const raw = Buffer.isBuffer(f.content) ? f.content : Buffer.from(f.content, 'utf8');
    const compressed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
};

const xmlEsc = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const SCORM_JS = `// SCORM 1.2 Runtime API Wrapper
(function () {
  function findAPI(win) {
    var tries = 0;
    while (win && !win.API && win.parent && win.parent !== win && tries < 12) {
      tries++;
      win = win.parent;
    }
    return (win && win.API) || (window.opener && window.opener.API) || null;
  }
  var api = findAPI(window);
  var initialized = false;
  window.LwaScorm = {
    init: function () {
      if (!api || initialized) return;
      try {
        initialized = String(api.LMSInitialize('')) === 'true';
        if (initialized) {
          var status = api.LMSGetValue('cmi.core.lesson_status');
          if (!status || status === 'not attempted') {
            api.LMSSetValue('cmi.core.lesson_status', 'incomplete');
            api.LMSCommit('');
          }
        }
      } catch (e) {}
    },
    loadState: function () {
      if (!api || !initialized) return null;
      try {
        var raw = api.LMSGetValue('cmi.suspend_data');
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    },
    saveState: function (state, location) {
      if (!api || !initialized) return;
      try {
        if (location !== undefined) api.LMSSetValue('cmi.core.lesson_location', String(location));
        var data = JSON.stringify(state);
        if (data.length <= 4096) api.LMSSetValue('cmi.suspend_data', data);
        api.LMSCommit('');
      } catch (e) {}
    },
    reportScore: function (scorePercent, status) {
      if (!api || !initialized) return;
      try {
        api.LMSSetValue('cmi.core.score.min', '0');
        api.LMSSetValue('cmi.core.score.max', '100');
        api.LMSSetValue('cmi.core.score.raw', String(Math.round(scorePercent)));
        var s = typeof status === 'string' ? status : (status ? 'passed' : 'incomplete');
        api.LMSSetValue('cmi.core.lesson_status', s);
        api.LMSCommit('');
      } catch (e) {}
    },
    finish: function () {
      if (!api || !initialized) return;
      try { api.LMSCommit(''); api.LMSFinish(''); initialized = false; } catch (e) {}
    }
  };
  window.addEventListener('load', function () { window.LwaScorm.init(); });
  window.addEventListener('beforeunload', function () { window.LwaScorm.finish(); });
})();
`;

export const buildScorm12Package = (plan: LearningPlan): { filename: string; buffer: Buffer } => {
  const safeId = plan.id.replace(/[^a-zA-Z0-9_-]/g, '_') || 'course';
  const slug = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course';

  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="LWA_${xmlEsc(safeId)}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="ORG_${xmlEsc(safeId)}">
    <organization identifier="ORG_${xmlEsc(safeId)}">
      <title>${xmlEsc(plan.title)}</title>
      <item identifier="ITEM_1" identifierref="RES_1" isvisible="true">
        <title>${xmlEsc(plan.title)}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES_1" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html" />
      <file href="scorm.js" />
    </resource>
  </resources>
</manifest>
`;

  const courseData = {
    title: plan.title,
    topic: plan.topic,
    modules: plan.modules.map((m, mi) => ({
      index: mi + 1,
      title: m.title,
      description: m.description || '',
      lessons: (m.lessons || []).map(l => ({
        title: l.title,
        description: l.description || '',
        parts: (l.contentParts || []).map(p => ({
          type: p.type,
          header: p.header || '',
          content: p.content || '',
          language: p.language || '',
        })),
      })),
      quiz: (m.quiz || []).map((q: any) => ({
        question: q.question,
        options: q.options || [],
        correctOptionIndex: Number(q.correctOptionIndex ?? q.correctAnswer ?? 0),
        explanation: q.explanation || '',
      })),
    })),
  };

  const safeJson = JSON.stringify(courseData).replace(/</g, '\\u003c');

  const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${xmlEsc(plan.title)} — SCORM 1.2</title>
<script src="scorm.js"></script>
<style>
  :root { --bg:#f5f4f1; --card:#ffffff; --text:#18181b; --muted:#52525b; --border:#e4e4e7; --accent:#0e7490; --good:#15803d; --bad:#b91c1c; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--text); display:flex; min-height:100vh; }
  aside { width:280px; background:#18181b; color:#f4f4f5; padding:20px 14px; flex-shrink:0; overflow-y:auto; }
  aside h1 { font-size:15px; margin:0 0 14px; line-height:1.35; }
  .nav-mod { font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:#a1a1aa; margin:14px 8px 6px; }
  .nav-btn { display:block; width:100%; text-align:left; background:none; border:0; color:#e4e4e7; padding:8px 10px; border-radius:8px; cursor:pointer; font-size:13px; margin-bottom:2px; }
  .nav-btn:hover { background:rgba(255,255,255,.08); }
  .nav-btn.active { background:var(--accent); color:#fff; font-weight:600; }
  main { flex:1; padding:32px; max-width:900px; margin:0 auto; width:100%; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:24px; margin-bottom:18px; box-shadow:0 1px 2px rgba(0,0,0,.04); }
  h2 { margin:0 0 8px; font-size:24px; }
  h3 { margin:18px 0 8px; font-size:17px; }
  p { line-height:1.65; color:var(--text); }
  .muted { color:var(--muted); font-size:13px; }
  pre { background:#18181b; color:#f4f4f5; padding:14px; border-radius:10px; overflow-x:auto; font-size:13px; }
  .btn { background:var(--accent); color:#fff; border:0; border-radius:9px; padding:10px 16px; font-size:13px; font-weight:600; cursor:pointer; }
  .opt { display:block; width:100%; text-align:left; padding:10px 12px; margin:6px 0; border-radius:9px; border:1px solid var(--border); background:#fff; cursor:pointer; font-size:14px; }
  .opt.picked { border-color:var(--accent); background:#ecfeff; font-weight:600; }
  .opt.right { border-color:var(--good); background:#dcfce7; color:var(--good); font-weight:600; }
  .opt.wrong { border-color:var(--bad); background:#fee2e2; color:var(--bad); }
  @media (max-width:820px){ body{flex-direction:column;} aside{width:100%;} main{padding:18px;} }
</style>
</head>
<body>
<aside>
  <h1 id="course-title"></h1>
  <div id="nav"></div>
</aside>
<main id="stage"></main>
<script>
const COURSE = ${safeJson};
const items = [];
COURSE.modules.forEach((m, mi) => {
  m.lessons.forEach((l, li) => items.push({ kind: 'lesson', mi, li, label: l.title, mod: m, data: l }));
  if (m.quiz && m.quiz.length) items.push({ kind: 'quiz', mi, label: 'Quiz: ' + m.title, mod: m, data: m.quiz });
});
let cur = 0;
const completed = new Set();
const quizScores = {};

function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function md(s){
  return esc(s)
    .replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>')
    .replace(/\`([^\`]+)\`/g, '<code>$1</code>')
    .replace(/^### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^## (.+)$/gm, '<h3>$1</h3>')
    .replace(/\\n\\n/g, '</p><p>')
    .replace(/\\n/g, '<br/>');
}

function reportProgress(){
  const hasQuizzes = items.some(it => it.kind === 'quiz');
  const scoreVals = Object.values(quizScores);
  const avgQuiz = scoreVals.length ? Math.round(scoreVals.reduce((a,b)=>a+b,0)/scoreVals.length) : null;
  const pct = items.length ? Math.round((completed.size / items.length) * 100) : 100;
  const finalScore = avgQuiz !== null ? avgQuiz : pct;
  const allDone = completed.size >= items.length;
  const status = !allDone ? 'incomplete' : (hasQuizzes ? (finalScore >= 70 ? 'passed' : 'failed') : 'completed');
  if (window.LwaScorm) {
    window.LwaScorm.saveState({ cur, completed: Array.from(completed), quizScores }, cur);
    window.LwaScorm.reportScore(finalScore, status);
  }
}

function renderNav(){
  document.getElementById('course-title').textContent = COURSE.title;
  const nav = document.getElementById('nav');
  nav.innerHTML = '';
  let lastMod = -1;
  items.forEach((it, idx) => {
    if (it.mi !== lastMod) {
      lastMod = it.mi;
      const h = document.createElement('div');
      h.className = 'nav-mod';
      h.textContent = 'Module ' + (it.mi + 1) + ': ' + it.mod.title;
      nav.appendChild(h);
    }
    const b = document.createElement('button');
    b.className = 'nav-btn' + (idx === cur ? ' active' : '');
    b.textContent = (completed.has(idx) ? '✓ ' : '') + it.label;
    b.onclick = () => { cur = idx; render(); };
    nav.appendChild(b);
  });
}

function render(){
  renderNav();
  const stage = document.getElementById('stage');
  const it = items[cur];
  if (!it) { stage.innerHTML = '<div class="card"><h2>No content</h2></div>'; return; }
  if (it.kind === 'lesson') {
    const partsHtml = (it.data.parts || []).map(p => {
      if (p.type === 'code') return (p.header ? '<h3>'+esc(p.header)+'</h3>' : '') + '<pre><code>' + esc(p.content) + '</code></pre>';
      return (p.header ? '<h3>'+esc(p.header)+'</h3>' : '') + '<p>' + md(p.content) + '</p>';
    }).join('');
    stage.innerHTML = '<div class="card"><h2>' + esc(it.data.title) + '</h2><p class="muted">' + esc(it.data.description) + '</p>' + (partsHtml || '<p>Lesson ready.</p>') + '<div style="margin-top:24px"><button class="btn" id="done-btn">' + (cur < items.length - 1 ? 'Mark complete &amp; Next →' : 'Mark course complete ✓') + '</button></div></div>';
    document.getElementById('done-btn').onclick = () => {
      completed.add(cur);
      if (cur < items.length - 1) cur++;
      reportProgress();
      render();
    };
  } else {
    const picks = {};
    const qHtml = it.data.map((q, qi) => '<div class="card"><h3>Q'+(qi+1)+'. '+esc(q.question)+'</h3><div id="q-'+qi+'">' + q.options.map((o, oi) => '<button class="opt" data-q="'+qi+'" data-o="'+oi+'">'+esc(o)+'</button>').join('') + '</div><p class="muted" id="exp-'+qi+'" style="display:none"></p></div>').join('');
    stage.innerHTML = '<div class="card"><h2>' + esc(it.label) + '</h2><p class="muted">Answer all questions and submit to record your SCORM score.</p></div>' + qHtml + '<div class="card"><button class="btn" id="submit-quiz">Submit Quiz</button><span id="quiz-res" style="margin-left:14px;font-weight:600"></span></div>';
    stage.querySelectorAll('.opt').forEach(btn => {
      btn.onclick = () => {
        const qi = Number(btn.getAttribute('data-q'));
        const oi = Number(btn.getAttribute('data-o'));
        picks[qi] = oi;
        stage.querySelectorAll('.opt[data-q="'+qi+'"]').forEach(b => b.classList.remove('picked'));
        btn.classList.add('picked');
      };
    });
    document.getElementById('submit-quiz').onclick = () => {
      let right = 0;
      it.data.forEach((q, qi) => {
        const chosen = picks[qi];
        if (chosen === q.correctOptionIndex) right++;
        stage.querySelectorAll('.opt[data-q="'+qi+'"]').forEach(b => {
          const oi = Number(b.getAttribute('data-o'));
          b.classList.remove('picked');
          if (oi === q.correctOptionIndex) b.classList.add('right');
          else if (oi === chosen) b.classList.add('wrong');
        });
        if (q.explanation) {
          const exp = document.getElementById('exp-' + qi);
          exp.textContent = q.explanation;
          exp.style.display = 'block';
        }
      });
      const pct = Math.round((right / it.data.length) * 100);
      quizScores[it.mi] = pct;
      completed.add(cur);
      reportProgress();
      document.getElementById('quiz-res').textContent = 'Score: ' + pct + '% (' + right + '/' + it.data.length + ')';
      renderNav();
    };
  }
}
window.addEventListener('load', function () {
  if (window.LwaScorm) {
    window.LwaScorm.init();
    var saved = window.LwaScorm.loadState();
    if (saved && typeof saved === 'object') {
      if (Array.isArray(saved.completed)) saved.completed.forEach(function (n) { if (Number.isInteger(n) && n >= 0 && n < items.length) completed.add(n); });
      if (saved.quizScores && typeof saved.quizScores === 'object') Object.assign(quizScores, saved.quizScores);
      if (Number.isInteger(saved.cur) && saved.cur >= 0 && saved.cur < items.length) cur = saved.cur;
      render();
    }
  }
});
render();
</script>
</body>
</html>`;

  const buffer = createZip([
    { name: 'imsmanifest.xml', content: manifest },
    { name: 'scorm.js', content: SCORM_JS },
    { name: 'index.html', content: indexHtml },
  ]);

  return { filename: `${slug}-scorm12.zip`, buffer };
};
