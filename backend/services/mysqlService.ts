
import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import { AppUser, LearningPlan, Note, ForumPost, ForumComment, UserAvatar, FormattedCodePart, QuizQuestion, Lesson, ExportData, Module, DefaultTheme, Invitation, LiveChatMessage } from '../types';
import { REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    port: Number(process.env.DB_PORT),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

export const connectToDatabase = async () => {
    try {
        await pool.query('SELECT 1');
        console.log("Successfully connected to MySQL.");
    } catch (error) {
        console.error("Failed to connect to MySQL:", error);
        throw error;
    }
};

const rowToUser = (row: any): AppUser => ({
  id: row.id,
  email: row.email,
  name: row.name,
  avatar: row.avatar,
  defaultTheme: row.defaultTheme,
  model: row.model,
  passwordHash: row.passwordHash,
  isAdmin: Boolean(row.isAdmin)
});

const rowToPlan = (row: any): LearningPlan => ({
  id: row.id,
  ownerId: row.ownerId,
  topic: row.topic,
  title: row.title,
  chatPersona: row.chatPersona,
  modules: typeof row.modules === 'string' ? JSON.parse(row.modules || '[]') : (row.modules || []),
  isCollaborative: Boolean(row.isCollaborative),
  collaborators: typeof row.collaborators === 'string' ? JSON.parse(row.collaborators || '[]') : (row.collaborators || [])
});

const rowToPost = (row: any): ForumPost => ({
  id: row.id,
  userId: row.userId,
  userName: row.userName,
  userAvatar: row.userAvatar,
  title: row.title,
  content: row.content,
  createdAt: Number(row.createdAt),
  commentCount: row.commentCount,
  upvotes: row.upvotes,
  downvotes: row.downvotes,
  userVotes: typeof row.userVotes === 'string' ? JSON.parse(row.userVotes || '{}') : (row.userVotes || {})
});

const rowToComment = (row: any): ForumComment => ({
  id: row.id,
  postId: row.postId,
  userId: row.userId,
  userName: row.userName,
  userAvatar: row.userAvatar,
  content: row.content,
  createdAt: Number(row.createdAt),
  upvotes: row.upvotes,
  downvotes: row.downvotes,
  userVotes: typeof row.userVotes === 'string' ? JSON.parse(row.userVotes || '{}') : (row.userVotes || {}),
  sharedPlanTitle: row.sharedPlanTitle,
  sharedPlanDescription: row.sharedPlanDescription,
  sharedPlanTopic: row.sharedPlanTopic,
  isPlanOfTheWeek: Boolean(row.isPlanOfTheWeek),
});

const rowToLiveChatMessage = (row: any): LiveChatMessage => ({
  id: row.id,
  userId: row.userId,
  userName: row.userName,
  userAvatar: row.userAvatar,
  content: row.content,
  createdAt: Number(row.createdAt),
});


// --- User Management & Auth ---
const SALT_ROUNDS = 10;
const JWT_SECRET = process.env.JWT_SECRET as string; // checked at startup

export const createUserWithEmailAndPassword = async (name: string, email: string, password_plaintext: string) => {
    const lowerEmail = email.toLowerCase();
    const passwordHash = await bcrypt.hash(password_plaintext, SALT_ROUNDS);
    const id = `user-${uuidv4()}`;
    
    const userForDb = {
        id,
        email: lowerEmail,
        name,
        passwordHash,
        avatar: `avatar${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}` as UserAvatar,
        defaultTheme: 'system' as DefaultTheme,
        model: 'claude-sonnet-5-5',
        isAdmin: false, // admins are granted from the command line only
    };
    
    await pool.query('INSERT INTO users SET ?', [userForDb]);
    
    const { passwordHash: _, ...userToReturn } = userForDb;
    
    const token = jwt.sign({ id: userToReturn.id, isAdmin: userToReturn.isAdmin }, JWT_SECRET, { expiresIn: '7d' });

    return { user: userToReturn, token };
};

export const signInWithEmailAndPassword = async (email: string, password_plaintext: string) => {
    const lowerEmail = email.toLowerCase();
    const [rows]: any[] = await pool.query('SELECT * FROM users WHERE email = ?', [lowerEmail]);
    
    if (rows.length === 0) throw new Error('Invalid credentials');

    const user: AppUser = rowToUser(rows[0]);
    const passwordMatch = await bcrypt.compare(password_plaintext, user.passwordHash!);
    
    if (!passwordMatch) throw new Error('Invalid credentials');

    const { passwordHash, ...userToReturn } = user;
    const token = jwt.sign({ id: userToReturn.id, isAdmin: userToReturn.isAdmin }, JWT_SECRET, { expiresIn: '7d' });
    
    return { user: userToReturn, token };
};

export const getUserById = async (id: string): Promise<AppUser | null> => {
    const [rows]: any[] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
    if (rows.length === 0) return null;
    const { passwordHash, ...user } = rowToUser(rows[0]);
    return user;
};

export const getUserByEmail = async (email: string): Promise<AppUser | null> => {
    const [rows]: any[] = await pool.query('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
    if (rows.length === 0) return null;
    const { passwordHash, ...user } = rowToUser(rows[0]);
    return user;
};


export const updateUser = async (userId: string, updates: Partial<AppUser>): Promise<AppUser> => {
    const { password_plaintext } = updates;
    // Only these fields may be changed by a user. Never isAdmin, email or id.
    const updatePayload: any = {};
    if (typeof updates.name === 'string' && updates.name.trim()) updatePayload.name = updates.name.trim().slice(0, 100);
    if (/^avatar(0[1-9]|1[0-2])$/.test(String(updates.avatar))) updatePayload.avatar = updates.avatar;
    if (['light', 'dark', 'system'].includes(String(updates.defaultTheme))) updatePayload.defaultTheme = updates.defaultTheme;

    if (typeof password_plaintext === 'string' && password_plaintext.length >= 8 && Buffer.byteLength(password_plaintext) <= 72) {
        updatePayload.passwordHash = await bcrypt.hash(password_plaintext, SALT_ROUNDS);
    }
    
    
    if(Object.keys(updatePayload).length > 0) {
        await pool.query('UPDATE users SET ? WHERE id = ?', [updatePayload, userId]);
    }
    const updatedUser = await getUserById(userId);
    if (!updatedUser) throw new Error("Failed to retrieve updated user");
    return updatedUser;
};

// --- Learning Plan CRUD ---
export const getPlansForUser = async (userId: string): Promise<LearningPlan[]> => {
    const query = `
        SELECT * FROM learning_plans 
        WHERE ownerId = ? 
        OR JSON_CONTAINS(collaborators, CAST(? AS JSON))
    `;
    const [rows]: any[] = await pool.query(query, [userId, `"${userId}"`]);
    return rows.map(rowToPlan);
};
export const getPlanById = async (planId: string): Promise<LearningPlan | null> => {
    const [rows]: any[] = await pool.query('SELECT * FROM learning_plans WHERE id = ?', [planId]);
    return rows.length > 0 ? rowToPlan(rows[0]) : null;
};
export const savePlanForUser = async (userId: string, planOutline: any): Promise<LearningPlan> => {
    const takenModules = new Set<string>();
    const newPlan = {
      id: `plan-${uuidv4()}`,
      ownerId: userId,
      topic: String(planOutline?.topic ?? '').slice(0, 500) || 'Untitled',
      title: String(planOutline?.title ?? '').slice(0, 500) || 'Untitled plan',
      chatPersona: planOutline.chatPersona,
      modules: JSON.stringify((Array.isArray(planOutline?.modules) ? planOutline.modules : []).map((m: any) => ({ ...m, title: uniqueTitle(m?.title, takenModules) }))),
      isCollaborative: false,
      collaborators: '[]'
    };
    await pool.query('INSERT INTO learning_plans SET ?', [newPlan]);
    return getPlanById(newPlan.id) as Promise<LearningPlan>;
};
export const deletePlan = async (planId: string) => { await pool.query('DELETE FROM learning_plans WHERE id = ?', [planId]); };
export const deleteAllPlansForUser = async (userId: string) => { await pool.query('DELETE FROM learning_plans WHERE ownerId = ?', [userId]); };

const updatePlanModules = async (planId: string, updateFn: (modules: Module[]) => Module[]) => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [rows]: any[] = await connection.query('SELECT * FROM learning_plans WHERE id = ? FOR UPDATE', [planId]);
        if (rows.length) await connection.query('UPDATE learning_plans SET modules = ? WHERE id = ?', [JSON.stringify(updateFn(rowToPlan(rows[0]).modules)), planId]);
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const uniqueTitle = (title: unknown, taken: Set<string>): string => {
    const base = String(title ?? '').trim().slice(0, 200) || 'Untitled';
    let name = base;
    for (let i = 2; taken.has(name); i++) name = `${base} (${i})`;
    taken.add(name);
    return name;
};

export const addLessonsToModule = (planId: string, moduleTitle: string, lessons: Omit<Lesson, 'completed'>[]) =>
    updatePlanModules(planId, modules => {
        const taken = new Set(modules.filter(m => m.title !== moduleTitle).flatMap(m => (m.lessons || []).map(l => l.title)));
        return modules.map(m => {
            // Keep existing lessons, so a repeated request cannot erase progress.
            if (m.title !== moduleTitle || (m.lessons && m.lessons.length)) return m;
            return { ...m, lessons: (Array.isArray(lessons) ? lessons : []).map(l => ({ ...l, title: uniqueTitle(l.title, taken), completed: false })) };
        });
    });

export const saveLessonContent = (planId: string, lessonTitle: string, contentParts: FormattedCodePart[]) =>
    updatePlanModules(planId, modules => modules.map(m => ({ ...m, lessons: (m.lessons || []).map(l => l.title === lessonTitle ? { ...l, contentParts } : l) })));

export const saveLessonExercises = (planId: string, lessonTitle: string, exercises: FormattedCodePart[]) =>
    updatePlanModules(planId, modules => modules.map(m => ({ ...m, lessons: (m.lessons || []).map(l => l.title === lessonTitle ? { ...l, exercises } : l) })));

export const markLessonAsComplete = (planId: string, lessonTitle: string) =>
    updatePlanModules(planId, modules => modules.map(m => ({ ...m, lessons: (m.lessons || []).map(l => l.title === lessonTitle ? { ...l, completed: true } : l) })));

export const saveModuleQuiz = (planId: string, moduleTitle: string, quiz: QuizQuestion[], passed: boolean, score: number) =>
    updatePlanModules(planId, modules => modules.map(m => m.title === moduleTitle ? { ...m, quiz, quizPassed: Boolean(m.quizPassed || passed), quizScore: Math.max(Number(m.quizScore) || 0, Math.min(100, Math.max(0, Number(score) || 0))) } : m));

export const resetModuleQuiz = (planId: string, moduleTitle: string) =>
    updatePlanModules(planId, modules => modules.map(m => {
        if (m.title === moduleTitle && !m.quizPassed) {
            const { quizPassed, quizScore, ...rest } = m;
            return rest;
        }
        return m;
    }));

// --- Invitations ---

export const createInvitation = async (planId: string, inviterId: string, inviteeEmail: string): Promise<Invitation> => {
    const plan = await getPlanById(planId);
    if (!plan || plan.ownerId !== inviterId) {
        throw new Error("Permission denied or plan not found.");
    }
    const invitee = await getUserByEmail(inviteeEmail);
    if (invitee && (plan.collaborators.includes(invitee.id) || plan.ownerId === invitee.id)) {
        throw new Error("User is already a collaborator on this plan.");
    }
    const newInvitation = {
        id: `invite-${uuidv4()}`,
        planId,
        inviterId,
        inviteeEmail: inviteeEmail.toLowerCase(),
        status: 'pending' as 'pending',
        createdAt: Date.now()
    };
    await pool.query('INSERT INTO invitations SET ?', [newInvitation]);
    return newInvitation;
};

export const getInvitationsForUser = async (email: string): Promise<Invitation[]> => {
    const query = `
        SELECT i.*, p.title as planTitle, u.name as inviterName 
        FROM invitations i
        JOIN learning_plans p ON i.planId = p.id
        JOIN users u ON i.inviterId = u.id
        WHERE i.inviteeEmail = ? AND i.status = 'pending'
        ORDER BY i.createdAt DESC
    `;
    const [rows]: any[] = await pool.query(query, [email.toLowerCase()]);
    return rows;
};

export const respondToInvitation = async (invitationId: string, inviteeId: string, status: 'accepted' | 'declined'): Promise<void> => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [invitations]: any[] = await connection.query('SELECT * FROM invitations WHERE id = ? AND status = "pending"', [invitationId]);
        if (invitations.length === 0) {
            throw new Error("Invitation not found or already handled.");
        }
        const invitation = invitations[0];
        const user = await getUserById(inviteeId);
        if (!user || user.email.toLowerCase() !== invitation.inviteeEmail.toLowerCase()) {
            throw new Error("User does not match invitation.");
        }
        
        await connection.query('UPDATE invitations SET status = ? WHERE id = ?', [status, invitationId]);
        
        if (status === 'accepted') {
            const [plans]: any[] = await connection.query('SELECT collaborators FROM learning_plans WHERE id = ?', [invitation.planId]);
            if (plans.length > 0) {
                let collaborators: string[] = [];
                const rawCollaborators = plans[0].collaborators;
                if (rawCollaborators) {
                    try {
                        const parsed = typeof rawCollaborators === 'string' ? JSON.parse(rawCollaborators) : rawCollaborators;
                        if (Array.isArray(parsed)) {
                            collaborators = parsed;
                        }
                    } catch (e) {
                        console.error(`Failed to parse collaborators for plan ${invitation.planId}:`, rawCollaborators);
                    }
                }
                
                if (!collaborators.includes(inviteeId)) {
                    collaborators.push(inviteeId);
                    await connection.query('UPDATE learning_plans SET collaborators = ?, isCollaborative = TRUE WHERE id = ?', [JSON.stringify(collaborators), invitation.planId]);
                }
            }
        }
        
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};


// --- Notes CRUD ---
export const getNotesForUser = async (userId: string) => { const [rows]: any[] = await pool.query('SELECT * FROM notes WHERE userId = ? ORDER BY createdAt DESC', [userId]); return rows; };
export const addNoteForUser = async (userId: string, noteData: Pick<Note, 'title' | 'content'>) => {
    const newNote = { id: `note-${uuidv4()}`, userId, title: String(noteData?.title ?? '').slice(0, 300) || 'Untitled', content: String(noteData?.content ?? ''), createdAt: Date.now() };
    await pool.query('INSERT INTO notes SET ?', [newNote]);
    return newNote;
};
export const getNoteOwner = async (noteId: string): Promise<string | null> => { const [rows]: any[] = await pool.query('SELECT userId FROM notes WHERE id = ?', [noteId]); return rows.length ? rows[0].userId : null; };
export const updateNote = async (noteId: string, updates: Partial<Note>) => {
    const set: any = {};
    if (typeof updates?.title === 'string') set.title = updates.title.slice(0, 300);
    if (typeof updates?.content === 'string') set.content = updates.content;
    if (Object.keys(set).length) await pool.query('UPDATE notes SET ? WHERE id = ?', [set, noteId]);
};
export const deleteNote = async (noteId: string) => { await pool.query('DELETE FROM notes WHERE id = ?', [noteId]); };

// --- Forum CRUD ---
export const getForumPosts = async () => { const [rows]: any[] = await pool.query('SELECT * FROM forum_posts ORDER BY createdAt DESC'); return rows.map(rowToPost); };
export const getForumPost = async (postId: string) => { const [rows]: any[] = await pool.query('SELECT * FROM forum_posts WHERE id = ?', [postId]); return rows.length > 0 ? rowToPost(rows[0]) : null; };
export const getCommentsForPost = async (postId: string) => { const [rows]: any[] = await pool.query('SELECT * FROM forum_comments WHERE postId = ? ORDER BY createdAt ASC', [postId]); return rows.map(rowToComment); };
export const addForumPost = async (postData: any) => {
    const newPost = { id: `post-${uuidv4()}`, userId: postData.userId, userName: postData.userName, userAvatar: postData.userAvatar, title: postData.title, content: postData.content, createdAt: Date.now(), commentCount: 0, upvotes: 0, downvotes: 0, userVotes: '{}' };
    await pool.query('INSERT INTO forum_posts SET ?', [newPost]);
    return rowToPost(newPost);
};
export const addCommentToPost = async (commentData: any) => {
    const newComment = { id: `comment-${uuidv4()}`, postId: commentData.postId, userId: commentData.userId, userName: commentData.userName, userAvatar: commentData.userAvatar, content: commentData.content, createdAt: Date.now(), upvotes: 0, downvotes: 0, userVotes: '{}', sharedPlanTitle: commentData.sharedPlanTitle, sharedPlanDescription: commentData.sharedPlanDescription, sharedPlanTopic: commentData.sharedPlanTopic };
    await pool.query('INSERT INTO forum_comments SET ?', [newComment]);
    await pool.query('UPDATE forum_posts SET commentCount = commentCount + 1 WHERE id = ?', [commentData.postId]);
    return rowToComment(newComment);
};
export const handleVote = async (collectionName: 'forumPosts' | 'forumComments', docId: string, userId: string, voteType: 'up' | 'down') => {
    const tableName = collectionName === 'forumPosts' ? 'forum_posts' : 'forum_comments';

    if (!['forum_posts', 'forum_comments'].includes(tableName)) {
        throw new Error(`Invalid collection for voting: ${collectionName}`);
    }

    const [rows]: any[] = await pool.query(`SELECT userVotes, upvotes, downvotes FROM ${tableName} WHERE id = ?`, [docId]);
    if (rows.length === 0) return;

    let { userVotes, upvotes, downvotes } = rows[0];
    userVotes = typeof userVotes === 'string' ? JSON.parse(userVotes || '{}') : (userVotes || {});
    
    const userVote = userVotes[userId];
    let upvotesChange = 0;
    let downvotesChange = 0;

    if (userVote === voteType) { // Toggle off
        delete userVotes[userId];
        voteType === 'up' ? upvotesChange-- : downvotesChange--;
    } else if (userVote) { // Change vote
        userVotes[userId] = voteType;
        if (voteType === 'up') { upvotesChange++; downvotesChange--; } else { upvotesChange--; downvotesChange++; }
    } else { // New vote
        userVotes[userId] = voteType;
        voteType === 'up' ? upvotesChange++ : downvotesChange++;
    }
    
    await pool.query(`UPDATE ${tableName} SET userVotes = ?, upvotes = upvotes + ?, downvotes = downvotes + ? WHERE id = ?`, [JSON.stringify(userVotes), upvotesChange, downvotesChange, docId]);
};

export const getPlanOfTheWeek = async (): Promise<ForumComment | null> => {
    const [rows]: any[] = await pool.query('SELECT * FROM forum_comments WHERE isPlanOfTheWeek = TRUE LIMIT 1');
    return rows.length > 0 ? rowToComment(rows[0]) : null;
};

export const setPlanOfTheWeek = async (commentId: string): Promise<void> => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        // Unset any previous plan of the week
        await connection.query('UPDATE forum_comments SET isPlanOfTheWeek = FALSE WHERE isPlanOfTheWeek = TRUE');
        // Set the new one
        await connection.query('UPDATE forum_comments SET isPlanOfTheWeek = TRUE WHERE id = ?', [commentId]);
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        console.error("Transaction failed for setPlanOfTheWeek:", error);
        throw error;
    } finally {
        connection.release();
    }
};

// --- Live Chat ---
export const getLiveChatMessages = async (since: number = 0): Promise<LiveChatMessage[]> => {
    const query = since > 0
        ? 'SELECT * FROM live_chat_messages WHERE createdAt > ? ORDER BY createdAt ASC'
        : 'SELECT * FROM (SELECT * FROM live_chat_messages ORDER BY createdAt DESC LIMIT 100) AS sub ORDER BY createdAt ASC';
    const params = since > 0 ? [since] : [];
    const [rows]: any[] = await pool.query(query, params);
    return rows.map(rowToLiveChatMessage);
};

export const addLiveChatMessage = async (userId: string, userName: string, userAvatar: UserAvatar, content: string): Promise<LiveChatMessage> => {
    const newMessage = {
        id: `livechat-${uuidv4()}`,
        userId,
        userName,
        userAvatar,
        content,
        createdAt: Date.now(),
    };
    await pool.query('INSERT INTO live_chat_messages SET ?', [newMessage]);
    return newMessage;
};


// --- Data I/O ---
export const exportUserData = async (userId: string): Promise<ExportData> => {
    const user = await getUserById(userId);
    const plans = await getPlansForUser(userId);
    const { name, avatar, defaultTheme } = user!;
    return { exportedAt: new Date().toISOString(), user: { name, avatar, defaultTheme }, plans };
};
export const importUserData = async (userId: string, data: ExportData) => {
    // Check the whole file before deleting anything, so a bad backup cannot wipe existing plans.
    const ok = Array.isArray(data?.plans) && data.plans.every(p => p && typeof p.topic === 'string' && typeof p.title === 'string' && Array.isArray(p.modules));
    if (!ok) throw Object.assign(new Error('That file is not a valid backup.'), { status: 400 });
    const [old]: any[] = await pool.query('SELECT id FROM learning_plans WHERE ownerId = ?', [userId]);
    for (const plan of data.plans) {
        await savePlanForUser(userId, plan);
    }
    for (const o of old) await deletePlan(o.id);
    if (data.user) await updateUser(userId, data.user);
    return { success: true, message: 'Data imported successfully!' };
};

// --- Admin ---
export const getAllUsers = async () => { const [rows]: any[] = await pool.query('SELECT id, email, name, avatar, defaultTheme, model, isAdmin FROM users'); return rows.map(rowToUser); };
export const getAllPlans = async () => { const [rows]: any[] = await pool.query('SELECT * FROM learning_plans'); return rows.map(rowToPlan); };
export const deleteUserAndData = async (userId: string) => { await pool.query('DELETE FROM users WHERE id = ?', [userId]); }; // Cascade delete handles the rest
export const deletePostAndComments = async (postId: string) => { await pool.query('DELETE FROM forum_posts WHERE id = ?', [postId]); };
export const clearEntireDatabase = async () => { await Promise.all([ pool.query('DELETE FROM live_chat_messages'), pool.query('DELETE FROM invitations'), pool.query('DELETE FROM forum_comments'), pool.query('DELETE FROM forum_posts'), pool.query('DELETE FROM notes'), pool.query('DELETE FROM learning_plans'), pool.query('DELETE FROM users') ]); };

// --- Database Seeding ---
export const seedStaticPosts = async () => {
    const faqContent = JSON.stringify({
        faqs: [
            { question: "How do I create a new learning plan?", answer: "Simply go to the main welcome screen (or click **New Plan** in the top bar) and type any topic you want to learn into the input box. Our AI will generate a structured curriculum with modules and lessons." },
            { question: "How do lessons and modules work?", answer: "Your learning plan is broken down into modules. You must complete all the lessons in a module and then pass a quiz with at least **70%** to unlock the next module." },
            { question: "What is the AI Assistant?", answer: "The AI Assistant is your personal tutor. When you're in a learning plan, the AI's personality changes to be an expert on that specific topic!" },
            { question: "What is the Community Forum?", answer: "The forum is a place to connect with other learners. You can share plans, request features, and ask questions." },
            { question: "How do I manage my data?", answer: "Click on your avatar and go to **Settings**. From there you can change your theme, export a backup of your data, import a backup, and manage your plans." }
        ]
    });

    const postsToSeed = [
        { id: REQUEST_MODULE_POST_ID, userId: 'system', userName: 'Admin', userAvatar: 'avatar01', title: "Request Additional AI Modules & Features", content: "Have an idea for a new feature or a topic? Share your suggestions below!", createdAt: Date.now() + 1000, userVotes: '{}' },
        { id: FAQ_POST_ID, userId: 'system', userName: 'Admin', userAvatar: 'avatar01', title: "Frequently Asked Questions (FAQ)", content: faqContent, createdAt: Date.now(), userVotes: '{}' },
        { id: SHARE_PLAN_POST_ID, userId: 'system', userName: 'Admin', userAvatar: 'avatar01', title: "Share Your Learning Plan!", content: "Have a learning plan you're proud of? Share it here to inspire others!", createdAt: Date.now() + 2000, userVotes: '{}' }
    ];

    for (const post of postsToSeed) {
        await pool.query('INSERT INTO forum_posts (id, userId, userName, userAvatar, title, content, createdAt, userVotes) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title=VALUES(title), content=VALUES(content)',
            [post.id, post.userId, post.userName, post.userAvatar, post.title, post.content, post.createdAt, post.userVotes]);
    }
    console.log("Static forum posts seeded successfully.");
};

// --- AI spending ---
export const ensureAiUsageTable = async () => {
    await pool.query('CREATE TABLE IF NOT EXISTS ai_usage (day DATE NOT NULL, userId VARCHAR(255) NOT NULL, calls INT NOT NULL DEFAULT 0, cost DECIMAL(12,6) NOT NULL DEFAULT 0, PRIMARY KEY (day, userId))');
};
export const addAiUsage = async (userId: string, cost: number) => {
    await pool.query('INSERT INTO ai_usage (day, userId, calls, cost) VALUES (CURDATE(), ?, 1, ?) ON DUPLICATE KEY UPDATE calls = calls + 1, cost = cost + VALUES(cost)', [userId, cost]);
};
export const getAiSpendToday = async (userId: string): Promise<{ mine: number; total: number }> => {
    const [rows]: any[] = await pool.query('SELECT COALESCE(SUM(IF(userId = ?, cost, 0)), 0) AS mine, COALESCE(SUM(cost), 0) AS total FROM ai_usage WHERE day = CURDATE()', [userId]);
    return { mine: Number(rows[0].mine), total: Number(rows[0].total) };
};
