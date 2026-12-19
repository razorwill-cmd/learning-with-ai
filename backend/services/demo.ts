import crypto from 'crypto';
import { pool } from './database';
import * as mysql from './mysqlService';
import * as plans from './planService';

export const DEMO_EMAIL = 'demo@learning-with-ai.local';
export const isDemoMode = () => (process.env.DEMO_MODE || '').trim().toLowerCase() === 'on';

let demoUserIdCache: string | null = null;

const SHOWCASE_COURSE = {
  format: 'learning-with-ai-course',
  version: 1,
  course: {
    topic: 'Self-Hosted AI & Modern Python (Interactive Showcase)',
    title: 'Interactive Showcase: Self-Hosted AI, Diagrams & Live Code',
    autoWrite: false,
    useSources: false,
    modules: [
      {
        title: 'How the Learning Loop Works',
        description: 'Live Mermaid diagrams, runnable Python in a sandboxed iframe, and spaced repetition in action.',
        quizPassed: true,
        quizScore: 80,
        lessons: [
          {
            title: 'Architecture, Diagrams & Runnable Python',
            description: 'See how Learning with AI combines visual diagrams, sandboxed code execution, and active recall.',
            completed: true,
            concepts: ['Active Recall', 'Spaced Repetition', 'Sandboxed Execution', 'Memory Strength'],
            contentParts: [
              {
                type: 'explanation',
                header: 'Everything in one calm workspace',
                content:
                  'Welcome to the **Learning with AI** interactive showcase! Instead of walls of chat text you forget tomorrow, every topic—or any **PDF, Word doc, Markdown note, web article, or YouTube video**—becomes a structured course with diagrams, runnable code, exam-mode quizzes, and a live Knowledge Map.\n\nTry clicking any **Key concept** badge above to turn it into a flashcard, highlight any sentence to save a note, or click **Run** on the Python block below.',
              },
              {
                type: 'diagram',
                caption: 'The end-to-end Learning with AI retention loop',
                content: `flowchart LR
  A["Topic, PDF, URL or YouTube"] --> B["4-Step Course Wizard"]
  B --> C["Lessons + Diagrams + Live Code"]
  C --> D["Exam-Mode Module Test"]
  D --> E["Today's Review & Flashcards"]
  E --> F["Personal Knowledge Map"]
  F -. "Fading / Weak spots" .-> E`,
              },
              {
                type: 'explanation',
                header: 'Run Python right inside the lesson',
                content:
                  'Every code block runs inside an **opaque-origin sandboxed browser iframe** (Pyodide for Python, isolated worker for JavaScript)—nothing executes on the server and nothing needs to be installed. Click **Run** below to simulate how spaced repetition keeps concepts fresh over 30 days:',
              },
              {
                type: 'code',
                language: 'python',
                content: `import math

def retention(days, strength):
    return math.exp(-days / strength)

print("Day | No Review | With Spaced Review")
print("----+-----------+-------------------")
for day in [1, 3, 7, 14, 30]:
    no_rev = retention(day, 2.5)
    with_rev = retention(day, 28.0)
    print(f"{day:>3} |   {no_rev:>5.0%}   |       {with_rev:>5.0%}")`,
              },
              {
                type: 'video',
                video: {
                  id: 'aircAruvnKk',
                  title: 'But what is a neural network? | Deep learning chapter 1',
                  channel: '3Blue1Brown',
                },
                content: 'Lessons can embed curated YouTube videos right alongside diagrams and runnable code when a visual walkthrough helps.',
              },
              {
                type: 'exercise',
                header: 'Try it yourself',
                content:
                  '1. Edit `strength` in the Python snippet above from `28.0` to `12.0` and click **Run** again.\n2. Open **Knowledge map** in the left sidebar to see how concepts link across your courses.\n3. Open **Notes** in the sidebar to see pre-saved study notes, or open **Admin** to inspect the self-hosted admin panel (read-only in demo mode).',
              },
            ],
          },
          {
            title: 'Private AI with Docker, Ollama & Local Voices',
            description: 'How the self-hosted stack keeps your data on your own machine with Claude, OpenAI, Gemini, or Ollama.',
            completed: true,
            concepts: ['Docker Isolation', 'Local LLMs (Ollama)', 'Offline Kokoro TTS', 'Habit Loop'],
            contentParts: [
              {
                type: 'explanation',
                header: 'Your server, your models, your data',
                content:
                  'Learning with AI runs in Docker (`amd64` and `arm64`) with MySQL 8.4, `HttpOnly` cookie auth, optional **OIDC / SSO** (Authentik, Authelia, Pocket ID, Google), and automatic database migration rehearsal before updates.\n\nSwap between **Claude, OpenAI, Gemini, or free local Ollama** right from the Admin page—and pair it with the optional **offline Kokoro-82M voice container** (CPU or NVIDIA GPU) to listen to lessons aloud.',
              },
              {
                type: 'diagram',
                caption: 'Self-hosted Docker stack with isolated offline TTS network',
                content: `flowchart TD
  U["Browser / PWA"] --> N["Nginx Frontend"]
  N --> API["Node.js + Express API"]
  API --> DB[("MySQL 8.4")]
  API --> AI["Claude / OpenAI / Gemini / Ollama"]
  API --> TTS["Offline Kokoro-82M TTS (Internal Network)"]`,
              },
              {
                type: 'code',
                language: 'javascript',
                content: `// Try running JavaScript in the same sandboxed runner:
const models = [
  { vram: '4 GB', main: 'qwen2.5:3b', note: 'Absolute minimum' },
  { vram: '6-8 GB', main: 'qwen2.5:7b', note: 'Best minimal pick' },
  { vram: '12-16 GB', main: 'qwen2.5:14b', note: 'Deep explanations' },
];
for (const m of models) {
  console.log(\`\${m.vram.padEnd(8)} -> \${m.main.padEnd(12)} (\${m.note})\`);
}`,
              },
            ],
          },
        ],
        quiz: [
          {
            question: 'Where do Python and JavaScript code blocks execute in Learning with AI?',
            options: [
              'Inside an opaque-origin sandboxed browser iframe (never on the server)',
              'Directly inside the MySQL container',
              'On a remote third-party cloud compiler',
              'Inside the host OS shell with root access',
            ],
            correctOptionIndex: 0,
            explanation: 'Code runs in an isolated sandboxed iframe in your browser so untrusted snippets can never reach the server or app cookies.',
          },
          {
            question: 'Which AI providers can you connect in Learning with AI?',
            options: [
              'Only Anthropic Claude',
              'Claude, OpenAI, Google Gemini, or any OpenAI-compatible local server like Ollama',
              'Only OpenAI GPT models',
              'Only local models with no cloud support',
            ],
            correctOptionIndex: 1,
            explanation: 'You can switch between Claude and any OpenAI-compatible endpoint (OpenAI, Gemini, or local Ollama) in Admin or .env.',
          },
          {
            question: 'What does the Personal Knowledge Map visualize?',
            options: [
              'Server CPU usage over time',
              'Every concept across your courses colored by live memory strength (strong, fading, weak) with cross-course links',
              'Only your completed certificates',
              'Your Docker container logs',
            ],
            correctOptionIndex: 1,
            explanation: 'The Knowledge Map plots concepts across all courses by live memory strength so you can spot fading and weak ideas at a glance.',
          },
          {
            question: 'How does the optional Kokoro-82M speech container stay private?',
            options: [
              'It sends lesson text to an external voice API',
              'It runs completely offline on an internal-only Docker network with no internet access',
              'It requires a paid monthly TTS subscription',
              'It only works in Safari',
            ],
            correctOptionIndex: 1,
            explanation: 'Kokoro-82M runs locally on CPU or NVIDIA GPU on an internal Docker network with zero per-use cost.',
          },
          {
            question: 'What happens before scripts/update.sh switches your live app to a new version?',
            options: [
              'It deletes your database and starts fresh',
              'It backs up MySQL, rehearses migrations on a throwaway copy, and keeps :previous for automatic rollback',
              'It requires manually editing SQL tables',
              'It stops the app for 30 minutes while compiling',
            ],
            correctOptionIndex: 1,
            explanation: 'scripts/update.sh builds while the app stays online, backs up MySQL, rehearses migrations, and auto-rolls back if health checks fail.',
          },
        ],
      },
      {
        title: 'Try Exam-Mode Testing & Mastery',
        description: 'Ready to take! Click into the module quiz to try the no-spoiler exam navigator, flagging, timer, and graded review.',
        lessons: [
          {
            title: 'Exam-Mode Tests, Flashcards & Portfolios',
            description: 'How module exams, Anki CSV export, and shareable proof-of-work portfolios work together.',
            completed: true,
            concepts: ['Exam-Mode Testing', 'Anki CSV Export', 'Proof-of-Work Portfolio', 'Forgetting Curve'],
            contentParts: [
              {
                type: 'explanation',
                header: 'Real tests, not spoiler flashcards',
                content:
                  'Module quizzes run in **Exam Mode**: selecting an answer highlights your choice without spoiling whether it is right or wrong. You can move freely with **Previous / Next** or the **Test navigator**, **flag** tricky questions for review, watch the live elapsed timer, and submit everything together for a full graded breakdown (**All / Missed / Correct**).\n\nThis lesson is already marked complete—click **Take the quiz** to try Exam Mode right now!',
              },
            ],
          },
        ],
        quiz: [
          {
            question: 'In Exam Mode, when do you see whether your answers were right or wrong?',
            options: [
              'Immediately after clicking each option',
              'All together on the graded review screen after you submit the test',
              'Only after emailing an administrator',
              'Never—scores are hidden',
            ],
            correctOptionIndex: 1,
            explanation: 'Exam Mode holds spoilers until you submit, then gives you a full All / Missed / Correct graded review with explanations.',
          },
          {
            question: 'What can you do if you are unsure about a question during a module test?',
            options: [
              'You must guess and can never go back',
              'Flag it for review, move on, and jump back via the Test navigator before submitting',
              'Restart the entire course',
              'Skip the module without answering',
            ],
            correctOptionIndex: 1,
            explanation: 'You can flag questions (or press F) and navigate freely before submitting; the pre-submit guard even warns you about flagged or unanswered items.',
          },
          {
            question: 'How can you move your personal flashcards into Anki?',
            options: [
              'Copy and paste them one by one',
              'Click "Export CSV (Anki)" on the Flashcards tab',
              'Flashcards cannot be exported',
              'Only via a paid plugin',
            ],
            correctOptionIndex: 1,
            explanation: 'The Flashcards panel includes a one-click Anki-compatible UTF-8 CSV export.',
          },
          {
            question: 'What does a Shareable Course Preview link (/shared/:token) let someone do?',
            options: [
              'Edit your private notes',
              'Preview the course read-only and clone it into their own library at zero AI cost',
              'Access your Admin panel',
              'Spend your API key budget',
            ],
            correctOptionIndex: 1,
            explanation: 'Shared links give a clean read-only preview and a zero-AI-cost Clone button, and the owner can revoke the link anytime.',
          },
          {
            question: 'What score is required to pass a module exam and unlock the next module?',
            options: ['50%', '70%', '95%', '100%'],
            correctOptionIndex: 1,
            explanation: 'Passing requires 70% or higher; missed questions automatically surface in Weak Spots and Today’s Review.',
          },
        ],
      },
    ],
  },
};

/**
 * Ensures the public demo account ("Alex Rivera", admin with read-only admin protections)
 * exists with rich showcase courses, completed progress, due review cards, weak spots,
 * flashcards, and study notes so demo visitors immediately see everything the app can do.
 */
export const ensureDemoUser = async (): Promise<{ id: string; token: string }> => {
  const [rows]: any[] = await pool.query(
    'SELECT id, isAdmin, tokenVersion FROM users WHERE email = ? LIMIT 1',
    [DEMO_EMAIL],
  );
  if (rows.length > 0) {
    demoUserIdCache = rows[0].id;
    return { id: rows[0].id, token: mysql.signSessionToken(rows[0]) };
  }

  const randomPw = crypto.randomBytes(32).toString('hex');
  // Demo user is an admin so visitors can explore the Admin dashboard (all admin writes are blocked in DEMO_MODE)
  const created = await mysql.createUserWithEmailAndPassword('Alex Rivera', DEMO_EMAIL, randomPw, true);
  const uid = created.user.id;
  await pool.query("UPDATE users SET defaultTheme = 'dark', accent = 'teal' WHERE id = ?", [uid]);

  // 1. Seed the rich interactive showcase course (with Mermaid diagrams, runnable Python & JS, YouTube embed, and an unlocked Exam-Mode quiz)
  let showcasePlanId: string | null = null;
  try {
    showcasePlanId = await plans.insertCourseWithProgress(uid, SHOWCASE_COURSE.course);
  } catch (e) {
    console.error('Demo showcase course seed failed:', e);
  }

  // 2. Also seed the standard "Learn How to Learn" sample course so Knowledge Map shows cross-course links
  const samplePlanId = await plans.addSampleCourse(uid).catch(() => null);

  // 3. Seed realistic review cards (due + 1 weak-spot lapse) & activity streak so Dashboard, Review, Weak Spots, and Knowledge Map shine
  const now = Date.now();
  const DAY = 86_400_000;
  try {
    if (showcasePlanId) {
      const [mods]: any[] = await pool.query('SELECT id FROM plan_modules WHERE planId = ? ORDER BY position ASC', [showcasePlanId]);
      if (mods[0]) {
        // Due review cards + 1 lapsed card (appears in Weak Spots & marks concept as weak on Knowledge Map).
        // Use ON DUPLICATE KEY UPDATE because insertCourseWithProgress already seeded cards for the passed module.
        await pool.query(
          `INSERT INTO review_cards (userId, moduleId, position, stage, dueAt, lapses)
           VALUES (?, ?, 0, 2, ?, 0), (?, ?, 1, 1, ?, 0), (?, ?, 2, 0, ?, 1)
           ON DUPLICATE KEY UPDATE stage = VALUES(stage), dueAt = VALUES(dueAt), lapses = VALUES(lapses)`,
          [uid, mods[0].id, now - 3600_000, uid, mods[0].id, now - 7200_000, uid, mods[0].id, now - 4 * DAY],
        );
      }
    }
    if (samplePlanId) {
      const [sLessons]: any[] = await pool.query(
        'SELECT l.id FROM plan_lessons l JOIN plan_modules m ON m.id = l.moduleId WHERE m.planId = ? ORDER BY m.position ASC, l.position ASC LIMIT 2',
        [samplePlanId],
      );
      if (sLessons[0]) {
        await pool.query('INSERT IGNORE INTO lesson_progress (userId, lessonId, completedAt) VALUES (?, ?, ?)', [uid, sLessons[0].id, now - 2 * DAY]);
      }
      if (sLessons[1]) {
        // Completed 18 days ago so it shows as "Fading soon" (amber) on the Knowledge Map
        await pool.query('INSERT IGNORE INTO lesson_progress (userId, lessonId, completedAt) VALUES (?, ?, ?)', [uid, sLessons[1].id, now - 18 * DAY]);
      }
    }
    // 4-day study streak
    for (let d = 0; d < 4; d++) {
      const dayStr = new Date(now - d * DAY).toISOString().slice(0, 10);
      await pool.query('INSERT IGNORE INTO activity_days (userId, day) VALUES (?, ?)', [uid, dayStr]).catch(() => undefined);
    }
  } catch (e) {
    console.error('Demo progress seed failed:', e);
  }

  // 4. Seed realistic study notes so the Notes page is immediately rich
  const demoNotes = [
    {
      title: 'Why Active Recall Beats Rereading',
      content:
        'Key takeaway from Learn How to Learn:\n\n- Rereading creates the "illusion of fluency" — recognizing text feels like knowing it, but fails when you have to produce the answer from scratch.\n- Testing yourself (quizzes, flashcards, Teach It Back) forces retrieval and flattens the forgetting curve.\n- Best habit: 10–15 minutes a day via Today’s Review.',
    },
    {
      title: 'Self-Hosting Checklist (Docker + Ollama)',
      content:
        '- Quick install: curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh\n- Recommended minimal local model: qwen2.5:7b (6–8 GB VRAM) + qwen2.5:3b for fast checks.\n- Enable offline Kokoro-82M voices with COMPOSE_PROFILES=tts and TTS_URL=http://tts:8880.\n- Put Caddy in front for automatic HTTPS + PWA offline install.',
    },
    {
      title: 'Security Architecture Notes',
      content:
        '- Python (Pyodide) & JS lessons execute inside an opaque-origin <iframe sandbox="allow-scripts"> — zero server-side code execution.\n- Sessions use HttpOnly cookies with tokenVersion revocation.\n- URL & YouTube material imports resolve DNS and block private/loopback IP ranges across redirects.',
    },
  ];
  for (const n of demoNotes) {
    await mysql.addNoteForUser(uid, n).catch(() => undefined);
  }

  // 5. Seed starter flashcards (due now + ready for Today's Review & Anki CSV export)
  const starters = [
    ['What is the "illusion of fluency"?', 'When rereading familiar notes feels like mastery, even though you cannot recall the idea without looking.'],
    ['Where does in-browser Python code execute in Learning with AI?', 'Inside an opaque-origin <iframe sandbox="allow-scripts"> using Pyodide — never on the server.'],
    ['What is the recommended minimal local Ollama model?', 'qwen2.5:7b (~4.7 GB, 6–8 GB VRAM) for lessons/exams, paired with qwen2.5:3b for fast checks.'],
    ['How does Exam Mode differ from flashcard quizzes?', 'No spoilers per question — you navigate freely, flag tricky items, and get a full graded review after submitting.'],
  ];
  for (let i = 0; i < starters.length; i++) {
    await pool.query(
      'INSERT IGNORE INTO flashcards (id, userId, planId, lessonId, front, back, stage, dueAt, lapses, createdAt) VALUES (?, ?, ?, NULL, ?, ?, 0, ?, 0, ?)',
      [`demo-fc-${i}`, uid, showcasePlanId || samplePlanId, starters[i][0], starters[i][1], now - (i + 1) * 1000, now],
    ).catch(() => undefined);
  }

  demoUserIdCache = uid;
  return { id: uid, token: created.token };
};

export const isDemoUserId = (userId: string) => isDemoMode() && Boolean(demoUserIdCache && userId === demoUserIdCache);
