import { PoolConnection } from 'mysql2/promise';
import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { DmRow, planDmMigration } from './inboxRules';

// Changes to the database, applied once each, in order, at startup. Never edit one that has shipped; add a new one.
interface Migration { id: string; up: (c: PoolConnection) => Promise<void> }

const list = (v: any): any[] => { const x = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(x) ? x : []; };
const json = (v: any): string | null => (Array.isArray(v) && v.length ? JSON.stringify(v) : null);

const migrations: Migration[] = [
  {
    id: '001-ai-usage',
    up: async c => {
      await c.query('CREATE TABLE IF NOT EXISTS ai_usage (day DATE NOT NULL, userId VARCHAR(255) NOT NULL, calls INT NOT NULL DEFAULT 0, cost DECIMAL(12,6) NOT NULL DEFAULT 0, PRIMARY KEY (day, userId))');
    },
  },
  {
    id: '002-modules-lessons-progress-tables',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS plan_modules (
        id VARCHAR(64) PRIMARY KEY, planId VARCHAR(255) NOT NULL, position INT NOT NULL, title TEXT NOT NULL, description TEXT, quiz JSON,
        INDEX idx_module_plan (planId, position), FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS plan_lessons (
        id VARCHAR(64) PRIMARY KEY, moduleId VARCHAR(64) NOT NULL, position INT NOT NULL, title TEXT NOT NULL, description TEXT, concepts JSON, contentParts JSON, exercises JSON,
        INDEX idx_lesson_module (moduleId, position), FOREIGN KEY (moduleId) REFERENCES plan_modules(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS lesson_progress (
        userId VARCHAR(255) NOT NULL, lessonId VARCHAR(64) NOT NULL, completedAt BIGINT NOT NULL, PRIMARY KEY (userId, lessonId),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (lessonId) REFERENCES plan_lessons(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS quiz_progress (
        userId VARCHAR(255) NOT NULL, moduleId VARCHAR(64) NOT NULL, passed BOOLEAN NOT NULL DEFAULT FALSE, bestScore INT NOT NULL DEFAULT 0, attempts INT NOT NULL DEFAULT 0, updatedAt BIGINT NOT NULL,
        PRIMARY KEY (userId, moduleId), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (moduleId) REFERENCES plan_modules(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Copies each plan out of its JSON column. The column is left as it was, as a fallback.
    id: '003-copy-plans-from-json',
    up: async c => {
      const now = Date.now();
      const [plans]: any[] = await c.query('SELECT id, ownerId, modules, collaborators FROM learning_plans');
      const [users]: any[] = await c.query('SELECT id FROM users');
      const known = new Set(users.map((u: any) => u.id));
      let wantModules = 0, wantLessons = 0;
      for (const plan of plans) {
        // Progress used to be shared, so everyone on the plan keeps it.
        const people = [...new Set([plan.ownerId, ...list(plan.collaborators)])].filter(id => known.has(id));
        for (const [mi, m] of list(plan.modules).entries()) {
          const moduleId = `mod-${uuid()}`;
          wantModules++;
          await c.query('INSERT INTO plan_modules SET ?', [{ id: moduleId, planId: plan.id, position: mi, title: String(m.title || 'Untitled'), description: String(m.description || ''), quiz: json(m.quiz) }]);
          if (m.quizPassed) for (const userId of people) await c.query('INSERT INTO quiz_progress SET ?', [{ userId, moduleId, passed: true, bestScore: Math.round(Number(m.quizScore) || 0), attempts: 1, updatedAt: now }]);
          for (const [li, l] of list(m.lessons).entries()) {
            const lessonId = `les-${uuid()}`;
            wantLessons++;
            await c.query('INSERT INTO plan_lessons SET ?', [{ id: lessonId, moduleId, position: li, title: String(l.title || 'Untitled'), description: String(l.description || ''), concepts: JSON.stringify(list(l.concepts)), contentParts: json(l.contentParts), exercises: json(l.exercises) }]);
            if (l.completed) for (const userId of people) await c.query('INSERT INTO lesson_progress SET ?', [{ userId, lessonId, completedAt: now }]);
          }
        }
      }
      const [[got]]: any[] = await c.query('SELECT (SELECT COUNT(*) FROM plan_modules) m, (SELECT COUNT(*) FROM plan_lessons) l');
      if (Number(got.m) !== wantModules || Number(got.l) !== wantLessons) throw new Error(`Plan copy mismatch: modules ${got.m}/${wantModules}, lessons ${got.l}/${wantLessons}`);
      console.log(`Copied ${plans.length} plans, ${wantModules} modules, ${wantLessons} lessons.`);
    },
  },
  {
    id: '004-plan-preferences',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'learning_plans' AND column_name = 'preferences'");
      if (!has.length) await c.query('ALTER TABLE learning_plans ADD COLUMN preferences JSON NULL');
    },
  },
  {
    id: '005-review',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS review_cards (
        userId VARCHAR(255) NOT NULL, moduleId VARCHAR(64) NOT NULL, position INT NOT NULL, stage INT NOT NULL DEFAULT 0, dueAt BIGINT NOT NULL, lapses INT NOT NULL DEFAULT 0,
        PRIMARY KEY (userId, moduleId, position), INDEX idx_review_due (userId, dueAt),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (moduleId) REFERENCES plan_modules(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS review_log (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, userId VARCHAR(255) NOT NULL, reviewedAt BIGINT NOT NULL, correct BOOLEAN NOT NULL,
        INDEX idx_review_log (userId, reviewedAt), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
      // Quizzes taken before review existed: ready from tomorrow.
      const [taken]: any[] = await c.query('SELECT q.userId, q.moduleId, JSON_LENGTH(m.quiz) AS n FROM quiz_progress q JOIN plan_modules m ON m.id = q.moduleId WHERE q.attempts > 0 AND m.quiz IS NOT NULL');
      for (const t of taken) for (let i = 0; i < t.n; i++) await c.query('INSERT IGNORE INTO review_cards (userId, moduleId, position, stage, dueAt) VALUES (?, ?, ?, 0, ?)', [t.userId, t.moduleId, i, Date.now() + 20 * 3600 * 1000]);
    },
  },
  {
    id: '006-ai-jobs',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS ai_jobs (
        id VARCHAR(64) PRIMARY KEY, userId VARCHAR(255) NOT NULL, kind VARCHAR(20) NOT NULL, activeKey VARCHAR(120) UNIQUE, status VARCHAR(10) NOT NULL, step INT NOT NULL DEFAULT 0,
        title VARCHAR(300) NOT NULL, error TEXT, planId VARCHAR(255), targetId VARCHAR(64), dismissed BOOLEAN NOT NULL DEFAULT FALSE, createdAt BIGINT NOT NULL, updatedAt BIGINT NOT NULL,
        INDEX idx_job_user (userId, status), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE)`);
    },
  },
  {
    id: '007-sources',
    up: async c => {
      const add = async (table: string, column: string, type: string) => {
        const [has]: any[] = await c.query('SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?', [table, column]);
        if (!has.length) await c.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      };
      await add('learning_plans', 'useSources', 'BOOLEAN NOT NULL DEFAULT TRUE');
      await add('plan_lessons', 'sources', 'JSON NULL');
      await add('plan_lessons', 'checkedAt', 'BIGINT NULL');
      await add('plan_lessons', 'previousContent', 'JSON NULL');
    },
  },
  {
    id: '008-auto-write',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'learning_plans' AND column_name = 'autoWrite'");
      if (!has.length) await c.query('ALTER TABLE learning_plans ADD COLUMN autoWrite BOOLEAN NOT NULL DEFAULT TRUE');
    },
  },  {
    id: '009-app-settings',
    up: async c => {
      await c.query('CREATE TABLE IF NOT EXISTS app_settings (name VARCHAR(64) PRIMARY KEY, value TEXT NOT NULL, updatedAt BIGINT NOT NULL)');
    },
  },
  {
    // A learner's own material a course is built from (see materials.ts). planId is empty until the course exists.
    id: '010-plan-materials',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS plan_materials (
        id VARCHAR(64) PRIMARY KEY, userId VARCHAR(255) NOT NULL, planId VARCHAR(255) NULL, name VARCHAR(200) NOT NULL, text MEDIUMTEXT NOT NULL, createdAt BIGINT NOT NULL,
        INDEX idx_material_plan (planId), FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE, FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Module projects (projectService.ts): the brief on the module, each learner's attempts and feedback.
    id: '011-projects',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'plan_modules' AND column_name = 'project'");
      if (!has.length) await c.query('ALTER TABLE plan_modules ADD COLUMN project JSON NULL');
      await c.query(`CREATE TABLE IF NOT EXISTS project_submissions (
        id VARCHAR(64) PRIMARY KEY, userId VARCHAR(255) NOT NULL, moduleId VARCHAR(64) NOT NULL, work MEDIUMTEXT NOT NULL, feedback JSON NOT NULL, createdAt BIGINT NOT NULL,
        INDEX idx_sub_user_module (userId, moduleId, createdAt), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (moduleId) REFERENCES plan_modules(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Certificates of completion (certificates.ts). The name and course are copied, so a link keeps saying what was earned.
    id: '012-certificates',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS certificates (
        code VARCHAR(32) PRIMARY KEY, userId VARCHAR(255) NOT NULL, planId VARCHAR(255) NOT NULL, name VARCHAR(120) NOT NULL, course VARCHAR(300) NOT NULL,
        modules INT NOT NULL, score INT NOT NULL, issuedAt BIGINT NOT NULL, UNIQUE KEY one_per_course (userId, planId),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Streaks (activity.ts) and daily reminders (reminders.ts).
    id: '013-streaks-reminders',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS activity_days (userId VARCHAR(255) NOT NULL, day DATE NOT NULL, PRIMARY KEY (userId, day),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint VARCHAR(1000) NOT NULL, userId VARCHAR(255) NOT NULL, keysJson TEXT NOT NULL,
        hour TINYINT NOT NULL, tz SMALLINT NOT NULL, lastDay CHAR(10) NULL, PRIMARY KEY (endpoint(255)), INDEX idx_push_user (userId),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Invite-only sign-up (invites.ts): single-use links an admin makes.
    id: '014-invites',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS signup_invites (
        code VARCHAR(32) PRIMARY KEY, note VARCHAR(120) NOT NULL DEFAULT '', createdBy VARCHAR(255) NULL, createdAt BIGINT NOT NULL, expiresAt BIGINT NOT NULL,
        usedAt BIGINT NULL, usedBy VARCHAR(255) NULL, INDEX idx_invites_created (createdAt),
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL, FOREIGN KEY (usedBy) REFERENCES users(id) ON DELETE SET NULL)`);
    },
  },
  {
    // Transcripts (transcripts.ts): a frozen record of chosen courses. passedAt is the first pass of a module's quiz;
    // passes from before this have no reliable date and stay NULL.
    id: '015-transcripts',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'quiz_progress' AND column_name = 'passedAt'");
      if (!has.length) await c.query('ALTER TABLE quiz_progress ADD COLUMN passedAt BIGINT NULL');
      await c.query(`CREATE TABLE IF NOT EXISTS transcripts (
        code VARCHAR(32) PRIMARY KEY, userId VARCHAR(255) NOT NULL, issuedAt BIGINT NOT NULL, data JSON NOT NULL,
        INDEX idx_tr_user (userId, issuedAt), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
    },
  },
  {
    // The look follows the account: users.defaultTheme (already there) holds light or dark, this holds the accent.
    // NULL, like defaultTheme 'system', means the person hasn't chosen, so each browser keeps its own.
    id: '016-account-accent',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'accent'");
      if (!has.length) await c.query('ALTER TABLE users ADD COLUMN accent VARCHAR(20) NULL');
    },
  },
  {
    // Passages a person marked in a lesson, with an optional note. Found again by their quote and a little
    // surrounding text, so a rewrite of the lesson never moves them onto other words. Private to their owner.
    id: '017-highlights',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS highlights (
        id VARCHAR(64) PRIMARY KEY, userId VARCHAR(255) NOT NULL, planId VARCHAR(255) NOT NULL, lessonId VARCHAR(64) NOT NULL, part INT NOT NULL,
        quote TEXT NOT NULL, prefix VARCHAR(64) NOT NULL DEFAULT '', suffix VARCHAR(64) NOT NULL DEFAULT '', note TEXT NULL,
        createdAt BIGINT NOT NULL, updatedAt BIGINT NOT NULL, INDEX idx_highlights_lesson (userId, lessonId),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (lessonId) REFERENCES plan_lessons(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Who can find you in the people search, and who can invite you: NULL means the defaults (everyone).
    id: '018-privacy',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'privacy'");
      if (!has.length) await c.query('ALTER TABLE users ADD COLUMN privacy JSON NULL');
    },
  },
  {
    // The help desk: a report is a conversation between its sender and the admins, with a status.
    id: '019-help-desk',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS help_tickets (
        id VARCHAR(64) PRIMARY KEY, userId VARCHAR(255) NOT NULL, kind VARCHAR(20) NOT NULL, title VARCHAR(200) NOT NULL,
        page VARCHAR(500) NOT NULL DEFAULT '', agent VARCHAR(300) NOT NULL DEFAULT '', status VARCHAR(20) NOT NULL DEFAULT 'new',
        userUnread BOOLEAN NOT NULL DEFAULT FALSE, adminUnread BOOLEAN NOT NULL DEFAULT TRUE, createdAt BIGINT NOT NULL, updatedAt BIGINT NOT NULL,
        INDEX idx_help_user (userId), INDEX idx_help_updated (updatedAt), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS help_messages (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, ticketId VARCHAR(64) NOT NULL, authorId VARCHAR(255) NULL, fromAdmin BOOLEAN NOT NULL, body TEXT NOT NULL, createdAt BIGINT NOT NULL,
        INDEX idx_help_ticket (ticketId), FOREIGN KEY (ticketId) REFERENCES help_tickets(id) ON DELETE CASCADE, FOREIGN KEY (authorId) REFERENCES users(id) ON DELETE SET NULL)`);
    },
  },
  {
    // Topic of the day, one per person per day, so a restart doesn't change it.
    id: '020-daily-topics',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS daily_topics (
        userId VARCHAR(255) NOT NULL, day DATE NOT NULL, data JSON NOT NULL, keepUntil BIGINT NOT NULL, createdAt BIGINT NOT NULL,
        PRIMARY KEY (userId, day), INDEX idx_daily_day (day), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Key push subscriptions by (userId, SHA-256 of full endpoint) so long endpoints never collide on a 255-char
    // prefix and one user can never overwrite another user's subscription.
    id: '021-push-endpoint-hash',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'push_subscriptions' AND column_name = 'endpointHash'");
      if (!has.length) {
        await c.query("ALTER TABLE push_subscriptions ADD COLUMN endpointHash CHAR(64) NOT NULL DEFAULT '' AFTER endpoint");
      }
      await c.query("UPDATE push_subscriptions SET endpointHash = SHA2(endpoint, 256) WHERE endpointHash = ''");
      const [pk]: any[] = await c.query("SHOW INDEX FROM push_subscriptions WHERE Key_name = 'PRIMARY' AND Column_name = 'endpointHash'");
      if (!pk.length) {
        await c.query('ALTER TABLE push_subscriptions DROP PRIMARY KEY, ADD PRIMARY KEY (userId, endpointHash)');
      }
    },
  },
  {
    // Session revocation (tokenVersion) and admin-issued one-time password reset links.
    id: '022-token-version-and-resets',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'tokenVersion'");
      if (!has.length) await c.query('ALTER TABLE users ADD COLUMN tokenVersion INT NOT NULL DEFAULT 0');
      await c.query(`CREATE TABLE IF NOT EXISTS password_resets (
        code VARCHAR(32) PRIMARY KEY, userId VARCHAR(255) NOT NULL, createdBy VARCHAR(255) NULL,
        createdAt BIGINT NOT NULL, expiresAt BIGINT NOT NULL, usedAt BIGINT NULL,
        INDEX idx_pr_user (userId),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL)`);
    },
  },
  {
    // Learner flashcards (from highlights, key concepts, or written by hand), with spaced review scheduling.
    id: '023-flashcards',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS flashcards (
        id VARCHAR(64) PRIMARY KEY, userId VARCHAR(255) NOT NULL, planId VARCHAR(255) NULL, lessonId VARCHAR(64) NULL,
        front TEXT NOT NULL, back TEXT NOT NULL, stage INT NOT NULL DEFAULT 0, dueAt BIGINT NOT NULL,
        lapses INT NOT NULL DEFAULT 0, createdAt BIGINT NOT NULL,
        INDEX idx_fc_user_due (userId, dueAt),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE SET NULL)`);
    },
  },
  {
    // Public read-only share links for finished courses (courseShares.ts).
    id: '024-course-shares',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS course_shares (
        token VARCHAR(32) PRIMARY KEY, planId VARCHAR(255) NOT NULL UNIQUE, createdBy VARCHAR(255) NOT NULL, createdAt BIGINT NOT NULL,
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE,
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Shareable proof-of-work learner portfolios (portfolios.ts).
    id: '025-portfolios',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS portfolios (
        code VARCHAR(32) PRIMARY KEY, userId VARCHAR(255) NOT NULL UNIQUE, headline VARCHAR(200) NOT NULL DEFAULT '',
        bio TEXT, showProjects BOOLEAN NOT NULL DEFAULT TRUE, showCertificates BOOLEAN NOT NULL DEFAULT TRUE, updatedAt BIGINT NOT NULL,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
    },
  },
  {
    // OIDC / SSO subject identifier on users (oidc.ts).
    id: '026-oidc',
    up: async c => {
      const [cols]: any[] = await c.query("SHOW COLUMNS FROM users LIKE 'oidcSub'");
      if (!cols.length) {
        await c.query('ALTER TABLE users ADD COLUMN oidcSub VARCHAR(255) NULL, ADD INDEX idx_users_oidc_sub (oidcSub)');
      }
    },
  },
  {
    // Team/classroom cohorts & cached 2-host audio overview scripts.
    id: '027-cohorts-and-audio',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS cohorts (
        id VARCHAR(64) PRIMARY KEY, name VARCHAR(200) NOT NULL, planId VARCHAR(255) NOT NULL,
        dueAt BIGINT NULL, createdBy VARCHAR(255) NOT NULL, createdAt BIGINT NOT NULL,
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE,
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS cohort_members (
        cohortId VARCHAR(64) NOT NULL, userId VARCHAR(255) NOT NULL, addedAt BIGINT NOT NULL,
        PRIMARY KEY (cohortId, userId),
        FOREIGN KEY (cohortId) REFERENCES cohorts(id) ON DELETE CASCADE,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
      await c.query(`CREATE TABLE IF NOT EXISTS audio_overviews (
        moduleId VARCHAR(255) PRIMARY KEY, script JSON NOT NULL, createdAt BIGINT NOT NULL,
        FOREIGN KEY (moduleId) REFERENCES plan_modules(id) ON DELETE CASCADE)`);
    },
  },
  {
    // Multi-style & full-course podcast cache keyed by composite cacheKey (cascades on plan delete).
    id: '028-podcast-episodes',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS podcast_episodes (
        cacheKey VARCHAR(255) PRIMARY KEY, planId VARCHAR(255) NOT NULL, script JSON NOT NULL, createdAt BIGINT NOT NULL,
        INDEX idx_pe_plan (planId),
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE)`);
      await c.query(`INSERT IGNORE INTO podcast_episodes (cacheKey, planId, script, createdAt)
        SELECT a.moduleId, m.planId, a.script, a.createdAt
        FROM audio_overviews a JOIN plan_modules m ON m.id = a.moduleId`);
    },
  },
  {
    // Optional public username handle for in-app display (keeping legal name for transcripts & certificates).
    id: '029-username',
    up: async c => {
      const [cols]: any[] = await c.query("SHOW COLUMNS FROM users LIKE 'username'");
      if (!cols.length) {
        await c.query('ALTER TABLE users ADD COLUMN username VARCHAR(64) NULL UNIQUE');
      }
    },
  },
  {
    // Multi-channel live chat + private 1-on-1 direct messages between learners.
    id: '030-chat-channels-dms',
    up: async c => {
      const [cols]: any[] = await c.query("SHOW COLUMNS FROM live_chat_messages LIKE 'channel'");
      if (!cols.length) {
        await c.query("ALTER TABLE live_chat_messages ADD COLUMN channel VARCHAR(64) NOT NULL DEFAULT 'general'");
      }
      const [idx]: any[] = await c.query("SHOW INDEX FROM live_chat_messages WHERE Key_name = 'idx_lcm_channel_created'");
      if (!idx.length) {
        await c.query('CREATE INDEX idx_lcm_channel_created ON live_chat_messages (channel, createdAt)');
      }
      await c.query(`CREATE TABLE IF NOT EXISTS direct_messages (
        id VARCHAR(64) PRIMARY KEY,
        senderId VARCHAR(255) NOT NULL,
        recipientId VARCHAR(255) NOT NULL,
        content TEXT NOT NULL,
        createdAt BIGINT NOT NULL,
        readAt BIGINT NULL,
        INDEX idx_dm_pair (senderId, recipientId, createdAt),
        INDEX idx_dm_recipient_unread (recipientId, readAt)
      )`);
    },
  },
  {
    // Cached AI-generated interactive lesson labs + adaptive target-date study schedules.
    id: '031-labs-and-planner',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS lesson_labs (
        lessonId VARCHAR(255) PRIMARY KEY,
        planId VARCHAR(255) NOT NULL,
        title VARCHAR(255) NOT NULL,
        instructions TEXT NOT NULL,
        html MEDIUMTEXT NOT NULL,
        createdAt BIGINT NOT NULL,
        INDEX idx_ll_plan (planId),
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS study_schedules (
        userId VARCHAR(255) NOT NULL,
        planId VARCHAR(255) NOT NULL,
        targetDate VARCHAR(16) NOT NULL,
        minutesPerDay INT NOT NULL DEFAULT 30,
        updatedAt BIGINT NOT NULL,
        PRIMARY KEY (userId, planId),
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE
      )`);
    },
  },
  {
    // Weekly streak freeze / grace days so busy days don't trigger shame-based churn.
    id: '032-streak-freezes',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS streak_freezes (
        userId VARCHAR(255) NOT NULL,
        day DATE NOT NULL,
        createdAt BIGINT NOT NULL,
        PRIMARY KEY (userId, day),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )`);
    },
  },
  {
    id: '033-live-meetings',
    up: async (c) => {
      await c.query(`CREATE TABLE IF NOT EXISTS live_meetings (
        id VARCHAR(64) PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        scheduledAt BIGINT NOT NULL,
        durationMin INT NOT NULL DEFAULT 60,
        roomSlug VARCHAR(120) NOT NULL,
        externalUrl VARCHAR(500) NULL,
        status ENUM('scheduled', 'live', 'ended') NOT NULL DEFAULT 'scheduled',
        createdBy VARCHAR(64) NOT NULL,
        createdByName VARCHAR(120) NOT NULL,
        createdAt BIGINT NOT NULL,
        INDEX idx_live_meetings_sched (scheduledAt DESC)
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS live_meeting_rsvps (
        meetingId VARCHAR(64) NOT NULL,
        userId VARCHAR(64) NOT NULL,
        createdAt BIGINT NOT NULL,
        PRIMARY KEY (meetingId, userId),
        FOREIGN KEY (meetingId) REFERENCES live_meetings(id) ON DELETE CASCADE,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )`);
    },
  },
  {
    id: '034-chat-attachments',
    up: async (c) => {
      await c.query(`CREATE TABLE IF NOT EXISTS chat_attachments (
        id VARCHAR(64) PRIMARY KEY,
        userId VARCHAR(64) NOT NULL,
        filename VARCHAR(255) NOT NULL,
        mimeType VARCHAR(120) NOT NULL,
        kind ENUM('image', 'video', 'file') NOT NULL,
        sizeBytes INT NOT NULL,
        data LONGBLOB NOT NULL,
        createdAt BIGINT NOT NULL,
        INDEX idx_chat_att_user (userId, createdAt DESC)
      )`);
    },
  },
  {
    id: '035-meeting-invites',
    up: async (c) => {
      const [cols]: any[] = await c.query("SHOW COLUMNS FROM live_meetings LIKE 'isPrivate'");
      if (!cols.length) {
        await c.query('ALTER TABLE live_meetings ADD COLUMN isPrivate TINYINT(1) NOT NULL DEFAULT 0 AFTER status');
      }
      await c.query(`CREATE TABLE IF NOT EXISTS live_meeting_invites (
        meetingId VARCHAR(64) NOT NULL,
        userId VARCHAR(64) NOT NULL,
        createdAt BIGINT NOT NULL,
        PRIMARY KEY (meetingId, userId),
        FOREIGN KEY (meetingId) REFERENCES live_meetings(id) ON DELETE CASCADE,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )`);
    },
  },
  {
    id: '036-enterprise-gradebook-xapi',
    up: async (c) => {
      await c.query(`CREATE TABLE IF NOT EXISTS gradebook_overrides (
        planId VARCHAR(255) NOT NULL,
        userId VARCHAR(255) NOT NULL,
        overrideScore INT NULL,
        feedback TEXT NULL,
        updatedBy VARCHAR(255) NULL,
        updatedAt BIGINT NOT NULL,
        PRIMARY KEY (planId, userId),
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS xapi_statements (
        id VARCHAR(64) PRIMARY KEY,
        userId VARCHAR(255) NOT NULL,
        verb VARCHAR(64) NOT NULL,
        objectId VARCHAR(512) NOT NULL,
        objectName VARCHAR(300) NOT NULL,
        scoreRaw INT NULL,
        scoreScaled DOUBLE NULL,
        success TINYINT(1) NULL,
        completion TINYINT(1) NULL,
        statementJson LONGTEXT NOT NULL,
        forwarded TINYINT(1) NOT NULL DEFAULT 0,
        createdAt BIGINT NOT NULL,
        INDEX idx_xapi_created (createdAt),
        INDEX idx_xapi_user (userId)
      )`);
    },
  },
  {
    id: '037-scorm-packages',
    up: async (c) => {
      await c.query(`CREATE TABLE IF NOT EXISTS scorm_packages (
        id VARCHAR(64) PRIMARY KEY,
        title VARCHAR(300) NOT NULL,
        version VARCHAR(16) NOT NULL DEFAULT '1.2',
        launchFile VARCHAR(512) NOT NULL,
        fileCount INT NOT NULL DEFAULT 0,
        sizeBytes INT NOT NULL DEFAULT 0,
        createdBy VARCHAR(255) NULL,
        createdAt BIGINT NOT NULL
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS scorm_files (
        packageId VARCHAR(64) NOT NULL,
        filePath VARCHAR(512) NOT NULL,
        mimeType VARCHAR(128) NOT NULL,
        data LONGBLOB NOT NULL,
        PRIMARY KEY (packageId, filePath),
        FOREIGN KEY (packageId) REFERENCES scorm_packages(id) ON DELETE CASCADE
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS scorm_progress (
        packageId VARCHAR(64) NOT NULL,
        userId VARCHAR(255) NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'not attempted',
        scoreRaw INT NULL,
        cmiData LONGTEXT NULL,
        updatedAt BIGINT NOT NULL,
        PRIMARY KEY (packageId, userId),
        FOREIGN KEY (packageId) REFERENCES scorm_packages(id) ON DELETE CASCADE,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )`);
    },
  },
  {
    id: '038-scorm-cohorts',
    up: async (c) => {
      await c.query('ALTER TABLE cohorts MODIFY COLUMN planId VARCHAR(255) NULL');
      const [cols]: any[] = await c.query("SHOW COLUMNS FROM cohorts LIKE 'scormPackageId'");
      if (!cols.length) {
        await c.query(
          `ALTER TABLE cohorts
           ADD COLUMN scormPackageId VARCHAR(64) NULL AFTER planId,
           ADD CONSTRAINT fk_cohorts_scorm FOREIGN KEY (scormPackageId) REFERENCES scorm_packages(id) ON DELETE CASCADE`,
        );
      }
    },
  },  {
    // The learner Inbox. Old direct messages are copied in (direct_messages is kept, read-only, for rollback).
    id: '039-inbox',
    up: async (c) => {
      await c.query(`CREATE TABLE IF NOT EXISTS inbox_threads (
        id VARCHAR(64) PRIMARY KEY,
        kind VARCHAR(16) NOT NULL,
        noticeType VARCHAR(16) NULL,
        subject VARCHAR(150) NOT NULL,
        planId VARCHAR(255) NULL,
        link VARCHAR(255) NULL,
        createdBy VARCHAR(255) NULL,
        createdAt BIGINT NOT NULL,
        lastMessageAt BIGINT NOT NULL,
        pairKey VARCHAR(520) NULL,
        UNIQUE KEY uq_inbox_pair (pairKey),
        INDEX idx_inbox_plan (planId),
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE SET NULL
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS inbox_participants (
        threadId VARCHAR(64) NOT NULL,
        userId VARCHAR(255) NOT NULL,
        lastReadAt BIGINT NULL,
        starred TINYINT(1) NOT NULL DEFAULT 0,
        archived TINYINT(1) NOT NULL DEFAULT 0,
        PRIMARY KEY (threadId, userId),
        INDEX idx_inbox_user (userId, archived),
        FOREIGN KEY (threadId) REFERENCES inbox_threads(id) ON DELETE CASCADE,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS inbox_messages (
        id VARCHAR(64) PRIMARY KEY,
        threadId VARCHAR(64) NOT NULL,
        senderId VARCHAR(255) NULL,
        body TEXT NOT NULL,
        createdAt BIGINT NOT NULL,
        INDEX idx_inbox_msgs (threadId, createdAt),
        FOREIGN KEY (threadId) REFERENCES inbox_threads(id) ON DELETE CASCADE
      )`);

      // Only this migration writes here before it is recorded, so a retry after a failed run starts clean.
      await c.query('DELETE FROM inbox_threads');
      const [dms]: any[] = await c.query('SELECT id, senderId, recipientId, content, createdAt, readAt FROM direct_messages');
      if (!dms.length) return;
      const [users]: any[] = await c.query("SELECT id, COALESCE(NULLIF(username, ''), name) AS name, isAdmin FROM users");
      const [plans]: any[] = await c.query('SELECT id, title FROM learning_plans');
      const names = new Map<string, string>(users.map((u: any) => [String(u.id), String(u.name || '')]));
      const admins = new Set<string>(users.filter((u: any) => Number(u.isAdmin) === 1).map((u: any) => String(u.id)));
      const rows: DmRow[] = dms.map((r: any) => ({
        id: String(r.id), senderId: String(r.senderId), recipientId: String(r.recipientId), content: String(r.content ?? ''),
        createdAt: Number(r.createdAt), readAt: r.readAt === null ? null : Number(r.readAt),
      }));
      const out = planDmMigration(rows, names, new Map(plans.map((p: any) => [String(p.id), String(p.title)])), id => admins.has(id), () => uuid());
      for (const t of out.threads) await c.query('INSERT INTO inbox_threads SET ?', [t]);
      // A participant whose account is gone is skipped (the users foreign key); their messages stay.
      for (const p of out.participants) {
        if (names.has(p.userId)) await c.query('INSERT INTO inbox_participants SET ?', [{ ...p, starred: 0, archived: 0 }]);
      }
      for (const m of out.messages) await c.query('INSERT INTO inbox_messages SET ?', [m]);
      const [[moved]]: any[] = await c.query('SELECT COUNT(*) AS n FROM inbox_messages');
      if (Number(moved.n) !== rows.length) throw new Error(`Inbox migration lost messages: ${moved.n} of ${rows.length}.`);
    },
  },
  {
    // Cached AI-generated explainer scenes (originally Manim Python; now {"v":1,"steps":[...]} JSON for the Rust renderer).
    id: '040-lesson-explainers',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS lesson_explainers (
        lessonId VARCHAR(255) PRIMARY KEY,
        planId VARCHAR(255) NOT NULL,
        title VARCHAR(255) NOT NULL,
        narration TEXT NOT NULL,
        code MEDIUMTEXT NOT NULL,
        createdAt BIGINT NOT NULL,
        INDEX idx_explainers_plan (planId),
        FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE
      )`);
    },
  },
  {
    // A Forum reply that shared a course as a copy remembers which course; it is copied through that course's Share link.
    id: '041-forum-shared-plan',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'forum_comments' AND column_name = 'sharedPlanId'");
      if (!has.length) await c.query('ALTER TABLE forum_comments ADD COLUMN sharedPlanId VARCHAR(255) NULL');
    },
  },
  {
    // When each account was made, so the first admin can be found (the Forum's pinned threads wear their avatar).
    // Accounts from before this column get the time of their earliest recorded activity; one with none stays NULL.
    id: '042-user-created-at',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'createdAt'");
      if (!has.length) await c.query('ALTER TABLE users ADD COLUMN createdAt BIGINT NULL');
      const [tables]: any[] = await c.query(`SELECT a.table_name AS t FROM information_schema.columns a
        JOIN information_schema.columns b ON b.table_schema = a.table_schema AND b.table_name = a.table_name AND b.column_name = 'createdAt' AND b.data_type = 'bigint'
        WHERE a.table_schema = DATABASE() AND a.column_name = 'userId' AND a.table_name <> 'users'`);
      if (!tables.length) return;
      const seen = tables.map((r: any) => `SELECT userId, MIN(createdAt) AS at FROM \`${String(r.t).replace(/`/g, '')}\` GROUP BY userId`).join(' UNION ALL ');
      await c.query(`UPDATE users u JOIN (SELECT userId, MIN(at) AS at FROM (${seen}) s GROUP BY userId) f ON f.userId = u.id
        SET u.createdAt = f.at WHERE u.createdAt IS NULL`);
    },
  },
  {
    // The uploaded logo, as PNGs (logo, logo-dark, favicon, icon-192, icon-512), so backups and updates keep it.
    id: '043-brand-assets',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS brand_assets (
        name VARCHAR(32) PRIMARY KEY,
        data MEDIUMBLOB NOT NULL,
        width INT NOT NULL, height INT NOT NULL,
        updatedAt BIGINT NOT NULL
      )`);
    },
  },
  {
    // Persisted error-level debug logs (backend + frontend client crashes) so critical issues survive container restarts.
    id: '044-debug-error-logs',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS debug_error_logs (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        ts BIGINT NOT NULL,
        level VARCHAR(16) NOT NULL,
        source VARCHAR(24) NOT NULL,
        message TEXT NOT NULL,
        requestId VARCHAR(40),
        method VARCHAR(12),
        path VARCHAR(512),
        status INT,
        durationMs DOUBLE,
        userId VARCHAR(255),
        userEmail VARCHAR(255),
        ip VARCHAR(64),
        stack MEDIUMTEXT,
        metaJson MEDIUMTEXT,
        INDEX idx_debug_error_logs_ts (ts)
      )`);
    },
  },
  {
    // Files are read in the background (imports.ts), so a material has a state; and lessons remember whether their
    // page references were checked against it (citations.ts).
    id: '045-material-imports',
    up: async c => {
      const add = async (table: string, column: string, type: string) => {
        const [has]: any[] = await c.query('SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?', [table, column]);
        if (!has.length) await c.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      };
      await add('plan_materials', 'status', "VARCHAR(10) NOT NULL DEFAULT 'ready'");
      await add('plan_materials', 'message', 'VARCHAR(300) NULL');
      await add('plan_materials', 'language', 'VARCHAR(8) NULL');
      for (const column of ['pages', 'pagesDone', 'pagesTotal', 'scanned', 'unread']) await add('plan_materials', column, 'INT NULL');
      await add('plan_lessons', 'referencesChecked', 'TINYINT(1) NOT NULL DEFAULT 0');
    },
  },
  {
    // The quick review after a lesson (quickReview.ts): its questions, shared by everyone on the course.
    id: '046-quick-review',
    up: async c => {
      const [has]: any[] = await c.query("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'plan_lessons' AND column_name = 'quickReview'");
      if (!has.length) await c.query('ALTER TABLE plan_lessons ADD COLUMN quickReview JSON NULL');
    },
  },
  {
    // The Study Planner's week (planner.ts): minutes for each weekday, Monday first, shared by every course.
    id: '047-study-time',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS study_time (userId VARCHAR(255) PRIMARY KEY, minutes JSON NOT NULL, updatedAt BIGINT NOT NULL,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`);
    },
  },
  {
    id: '048-feature-requests',
    up: async c => {
      const [cols]: any[] = await c.query("SHOW COLUMNS FROM forum_comments LIKE 'requestInfo'");
      if (!cols.length) await c.query('ALTER TABLE forum_comments ADD COLUMN requestInfo JSON NULL');
    },
  },
  {
    id: '049-community-hub',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS forum_marks (
        userId VARCHAR(255) NOT NULL, postId VARCHAR(255) NOT NULL,
        saved BOOLEAN NOT NULL DEFAULT FALSE, following BOOLEAN NOT NULL DEFAULT FALSE,
        PRIMARY KEY (userId, postId), INDEX (postId, following),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (postId) REFERENCES forum_posts(id) ON DELETE CASCADE
      )`);
      await c.query(`CREATE TABLE IF NOT EXISTS forum_alerts (
        userId VARCHAR(255) NOT NULL, sourceId VARCHAR(270) NOT NULL,
        postId VARCHAR(255) NOT NULL, commentId VARCHAR(255), kind VARCHAR(30) NOT NULL, createdAt BIGINT NOT NULL,
        PRIMARY KEY (userId, sourceId), INDEX (userId, createdAt),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (postId) REFERENCES forum_posts(id) ON DELETE CASCADE,
        FOREIGN KEY (commentId) REFERENCES forum_comments(id) ON DELETE CASCADE
      )`);
      // Preserve existing alerts during the switch to recipient-specific delivery.
      await c.query(`INSERT IGNORE INTO forum_alerts (userId, sourceId, postId, commentId, kind, createdAt)
        SELECT u.id, c.id, p.id, c.id, 'forum_reply', c.createdAt FROM forum_comments c
        JOIN forum_posts p ON p.id=c.postId JOIN users u ON u.id=p.userId
        WHERE c.userId <> u.id AND c.createdAt >= ?`, [Date.now() - 14 * 86400000]);
    },
  },
  {
    id: '050-tutor-memory',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS tutor_memory (
        userId VARCHAR(255) PRIMARY KEY, enabled BOOLEAN NOT NULL, useProgress BOOLEAN NOT NULL,
        goal VARCHAR(300) NOT NULL, preferences VARCHAR(500) NOT NULL, notes TEXT NOT NULL,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )`);
    },
  },
  {
    id: '051-ai-credit-balance',
    up: async c => {
      await c.query(`CREATE TABLE IF NOT EXISTS ai_credit_balance (
        id TINYINT PRIMARY KEY,
        startingBalance DECIMAL(12,6) NOT NULL,
        remainingBalance DECIMAL(12,6) NOT NULL,
        spentSinceReset DECIMAL(12,6) NOT NULL DEFAULT 0,
        callsSinceReset INT NOT NULL DEFAULT 0,
        resetAt BIGINT NOT NULL,
        updatedAt BIGINT NOT NULL,
        lowThreshold DECIMAL(12,6) NOT NULL DEFAULT 1.000000,
        outOfCreditAt BIGINT NULL
      )`);
    },
  },
];

export const runMigrations = async () => {
  const c = await pool.getConnection();
  try {
    const [[lock]]: any[] = await c.query("SELECT GET_LOCK('lwa_migrations', 60) AS ok");
    if (!lock.ok) throw new Error('Another copy of the app is migrating the database.');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (id VARCHAR(100) PRIMARY KEY, appliedAt BIGINT NOT NULL)');
    const [done]: any[] = await c.query('SELECT id FROM schema_migrations');
    const applied = new Set(done.map((r: any) => r.id));
    for (const m of migrations) {
      if (applied.has(m.id)) continue;
      await c.beginTransaction();
      try {
        await m.up(c);
        await c.query('INSERT INTO schema_migrations SET ?', [{ id: m.id, appliedAt: Date.now() }]);
        await c.commit();
        console.log(`Database migration ${m.id} applied.`);
      } catch (error) {
        await c.rollback();
        throw error;
      }
    }
  } finally {
    await c.query("SELECT RELEASE_LOCK('lwa_migrations')").catch(() => undefined);
    c.release();
  }
};
