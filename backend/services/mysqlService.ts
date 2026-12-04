
import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import { Accent, AppUser, Note, ForumPost, ForumComment, UserAvatar, DefaultTheme, Invitation, LiveChatMessage, Privacy } from '../types';
import { pool } from './database';
import { getPlanMeta } from './planMeta';
import { REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';

// Who can find you and invite you. Anything not chosen is the default: everyone, with the email hint shown.
export const DEFAULT_PRIVACY: Privacy = { nameSearch: 'everyone', emailSearch: 'everyone', invites: 'everyone', emailHint: true };
const either = (v: unknown, fallback: 'everyone' | 'nobody') => (v === 'everyone' || v === 'nobody' ? v : fallback);
export const privacyOf = (raw: unknown, base: Privacy = DEFAULT_PRIVACY): Privacy => {
  let p: any = raw;
  if (typeof raw === 'string') { try { p = JSON.parse(raw); } catch { p = null; } }
  if (!p || typeof p !== 'object') return { ...base };
  return { nameSearch: either(p.nameSearch, base.nameSearch), emailSearch: either(p.emailSearch, base.emailSearch), invites: either(p.invites, base.invites), emailHint: typeof p.emailHint === 'boolean' ? p.emailHint : base.emailHint };
};

const rowToUser = (row: any): AppUser => ({
  id: row.id,
  email: row.email,
  name: row.name,
  username: row.username ?? null,
  avatar: row.avatar,
  defaultTheme: row.defaultTheme,
  accent: row.accent ?? null,
  model: row.model,
  passwordHash: row.passwordHash,
  isAdmin: Boolean(row.isAdmin),
  privacy: privacyOf(row.privacy),
  tokenVersion: Number(row.tokenVersion || 0),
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
const ACCENTS: Accent[] = ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'graphite'];
const SALT_ROUNDS = 10;
const JWT_SECRET = process.env.JWT_SECRET as string; // checked at startup

export const createUserWithEmailAndPassword = async (name: string, email: string, password_plaintext: string, isAdmin = false, username?: string | null) => {
    const lowerEmail = email.toLowerCase();
    const cleanUsername = username ? username.trim().replace(/^@+/, '') : null;
    if (cleanUsername) {
        if (!/^[a-zA-Z0-9._-]{2,32}$/.test(cleanUsername)) {
            throw Object.assign(new Error('Username must be 2–32 characters (letters, numbers, ., _, or -).'), { status: 400 });
        }
        const [taken]: any[] = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1', [cleanUsername]);
        if (taken.length) throw Object.assign(new Error('That username is already taken.'), { status: 409 });
    }
    const passwordHash = await bcrypt.hash(password_plaintext, SALT_ROUNDS);
    const id = `user-${uuidv4()}`;
    
    const userForDb = {
        id,
        email: lowerEmail,
        name,
        username: cleanUsername,
        passwordHash,
        avatar: `avatar${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}` as UserAvatar,
        defaultTheme: 'system' as DefaultTheme,
        model: 'claude-sonnet-5-5',
        isAdmin, // only through the setup code on a new site, or scripts/make-admin.sh
    };
    
    await pool.query('INSERT INTO users SET ?', [userForDb]);
    
    const { passwordHash: _, ...userToReturn } = userForDb;
    
    const token = jwt.sign({ id: userToReturn.id, isAdmin: userToReturn.isAdmin, tv: 0 }, JWT_SECRET, { expiresIn: '7d' });

    return { user: userToReturn, token };
};

export const signInWithEmailAndPassword = async (email: string, password_plaintext: string) => {
    const lowerEmail = email.toLowerCase();
    const [rows]: any[] = await pool.query('SELECT * FROM users WHERE email = ?', [lowerEmail]);
    
    if (rows.length === 0) throw new Error('Invalid credentials');

    const user: AppUser = rowToUser(rows[0]);
    const passwordMatch = await bcrypt.compare(password_plaintext, user.passwordHash!);
    
    if (!passwordMatch) throw new Error('Invalid credentials');

    const { passwordHash, tokenVersion, ...userToReturn } = user;
    const token = jwt.sign({ id: userToReturn.id, isAdmin: userToReturn.isAdmin, tv: tokenVersion || 0 }, JWT_SECRET, { expiresIn: '7d' });
    
    return { user: userToReturn, token };
};

export const signSessionToken = (user: { id: string; isAdmin?: boolean; tokenVersion?: number }) =>
    jwt.sign({ id: user.id, isAdmin: Boolean(user.isAdmin), tv: user.tokenVersion || 0 }, JWT_SECRET, { expiresIn: '7d' });

export const revokeUserSessions = async (userId: string) => {
    await pool.query('UPDATE users SET tokenVersion = tokenVersion + 1 WHERE id = ?', [userId]);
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
    if (updates.username !== undefined) {
        const raw = typeof updates.username === 'string' ? updates.username.trim().replace(/^@+/, '') : '';
        if (!raw) {
            updatePayload.username = null;
        } else if (!/^[a-zA-Z0-9._-]{2,32}$/.test(raw)) {
            throw Object.assign(new Error('Username must be 2–32 characters (letters, numbers, ., _, or -).'), { status: 400 });
        } else {
            const [taken]: any[] = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id <> ? LIMIT 1', [raw, userId]);
            if (taken.length) throw Object.assign(new Error('That username is already taken.'), { status: 409 });
            updatePayload.username = raw;
        }
    }
    if (/^avatar(0[1-9]|1[0-2])$/.test(String(updates.avatar))) updatePayload.avatar = updates.avatar;
    if (['light', 'dark', 'mixed', 'system'].includes(String(updates.defaultTheme))) updatePayload.defaultTheme = updates.defaultTheme;
    if (ACCENTS.includes(updates.accent as Accent)) updatePayload.accent = updates.accent;
    // Privacy: a partial choice changes only what it names, in one statement, so two saved at the same moment are
    // both kept.
    const choice: any = updates.privacy && typeof updates.privacy === 'object' ? updates.privacy : {};
    const paths: string[] = [], values: string[] = [];
    for (const k of ['nameSearch', 'emailSearch', 'invites']) if (choice[k] === 'everyone' || choice[k] === 'nobody') { paths.push(`'$.${k}', ?`); values.push(choice[k]); }
    if (typeof choice.emailHint === 'boolean') { paths.push(`'$.emailHint', CAST(? AS JSON)`); values.push(String(choice.emailHint)); }
    if (paths.length) await pool.query(`UPDATE users SET privacy = JSON_SET(IF(JSON_TYPE(privacy) = 'OBJECT', privacy, JSON_OBJECT()), ${paths.join(', ')}) WHERE id = ?`, [...values, userId]);

    let passwordChanged = false;
    if (password_plaintext !== undefined && password_plaintext !== '') {
        if (typeof password_plaintext !== 'string' || password_plaintext.length < 8 || Buffer.byteLength(password_plaintext) > 72) {
            throw Object.assign(new Error('Password must be between 8 and 72 characters.'), { status: 400 });
        }
        const [pwRows]: any[] = await pool.query('SELECT passwordHash FROM users WHERE id = ?', [userId]);
        const current = updates.currentPassword;
        if (!pwRows.length || typeof current !== 'string' || !current || !(await bcrypt.compare(current, pwRows[0].passwordHash))) {
            throw Object.assign(new Error('Current password is incorrect.'), { status: 400 });
        }
        updatePayload.passwordHash = await bcrypt.hash(password_plaintext, SALT_ROUNDS);
        passwordChanged = true;
    }
    
    
    if(Object.keys(updatePayload).length > 0) {
        await pool.query('UPDATE users SET ? WHERE id = ?', [updatePayload, userId]);
    }
    if (passwordChanged) await revokeUserSessions(userId);
    const updatedUser = await getUserById(userId);
    if (!updatedUser) throw new Error("Failed to retrieve updated user");
    return updatedUser;
};

// --- Invitations ---

// --- Finding people to invite ---
// Names match anywhere in the name; an email only when typed in full. Each person's privacy choices decide whether
// they can be found that way at all, whether they take invites, and whether a hint of their email is shown.
export interface Person { id: string; name: string; avatar: UserAvatar; emailHint: string; status: 'invite' | 'invited' | 'member' }
const hint = (email: string) => { const [local, domain] = email.split('@'); return `${local.slice(0, 1)}•••@${domain}`; };
const esc = (q: string) => q.replace(/[\\%_]/g, c => '\\' + c);
export const searchPeople = async (planId: string, searcherId: string, query: string): Promise<Person[]> => {
    const q = query.trim().slice(0, 200);
    if (q.length < 2) return [];
    const plan = await getPlanMeta(planId);
    if (!plan) return [];
    const byEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q);
    // Privacy is applied here, before the limit, so hidden people can't crowd out people who can be found (and again
    // below with the same rules as everywhere else). A missing setting means "everyone".
    const allows = (field: string) => `COALESCE(JSON_UNQUOTE(JSON_EXTRACT(privacy, '$.${field}')), 'everyone') <> 'nobody'`;
    const [rows]: any[] = await pool.query(byEmail ? `SELECT id, name, avatar, email, privacy FROM users WHERE id <> ? AND email = ? AND ${allows('invites')} AND ${allows('emailSearch')} LIMIT 1`
        // Names that start with what was typed come first, then a later word that does, then the rest.
        : `SELECT id, name, avatar, email, privacy FROM users WHERE id <> ? AND name LIKE ? AND ${allows('invites')} AND ${allows('nameSearch')} ORDER BY name LIKE ? DESC, name LIKE ? DESC, name LIMIT 40`,
        byEmail ? [searcherId, q.toLowerCase()] : [searcherId, `%${esc(q)}%`, `${esc(q)}%`, `% ${esc(q)}%`]);
    const found = rows.map((r: any) => ({ r, p: privacyOf(r.privacy) }))
        .filter(({ p }: any) => p.invites === 'everyone' && (byEmail ? p.emailSearch === 'everyone' : p.nameSearch === 'everyone'))
        .slice(0, 8);
    if (!found.length) return [];
    const [pending]: any[] = await pool.query("SELECT inviteeEmail FROM invitations WHERE planId = ? AND status = 'pending'", [planId]);
    const invited = new Set(pending.map((x: any) => String(x.inviteeEmail).toLowerCase()));
    return found.map(({ r, p }: any) => ({
        id: r.id, name: r.name, avatar: r.avatar, emailHint: p.emailHint ? hint(r.email) : '',
        // "Invited" only for someone who can be found by email: otherwise inviting a typed email and then seeing
        // who shows as Invited would tell which account the email belongs to.
        status: plan.ownerId === r.id || plan.collaborators.includes(r.id) ? 'member' : p.emailSearch === 'everyone' && invited.has(String(r.email).toLowerCase()) ? 'invited' : 'invite',
    }));
};

// The same words whatever happened, so nobody's settings or account are revealed by inviting them.
export const NEUTRAL_INVITE = 'If they have an account and accept invites, they’ll see it in their Invitations.';

// `picked`: the person was chosen in the search, where they already showed as "In this course"; saying so again
// reveals nothing. For a typed email, a member gets no invite and the inviter the same neutral answer as anyone.
export const createInvitation = async (planId: string, inviterId: string, inviteeEmail: string, picked = false, isAdmin = false): Promise<Invitation | null> => {
    const plan = await getPlanMeta(planId);
    if (!plan || (plan.ownerId !== inviterId && !isAdmin)) {
        throw Object.assign(new Error("Permission denied or plan not found."), { status: 403 });
    }
    const invitee = await getUserByEmail(inviteeEmail);
    if (invitee && (plan.collaborators.includes(invitee.id) || plan.ownerId === invitee.id)) {
        if (picked) throw Object.assign(new Error('They’re already in this course.'), { status: 400 });
        return null;
    }
    // (Someone who takes no invites gets no row, an unknown email does: a few milliseconds apart. Accepted: the answer
    // and status are the same, and a dummy write to hide it would cost more than it protects.)
    // Someone who takes no invites gets none (the inviter isn't told); and a pending invite isn't made twice.
    const [same]: any[] = await pool.query("SELECT * FROM invitations WHERE planId = ? AND inviteeEmail = ? AND status = 'pending' LIMIT 1", [planId, inviteeEmail.toLowerCase()]);
    if ((invitee && invitee.privacy?.invites === 'nobody') || same.length) return same[0] || { id: '', planId, inviterId, inviteeEmail: inviteeEmail.toLowerCase(), status: 'pending', createdAt: Date.now() };
    const newInvitation = {
        id: `invite-${uuidv4()}`,
        planId,
        inviterId,
        inviteeEmail: inviteeEmail.toLowerCase(),
        status: 'pending' as const,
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

        const [invitations]: any[] = await connection.query('SELECT * FROM invitations WHERE id = ? AND status = "pending" FOR UPDATE', [invitationId]);
        if (invitations.length === 0) {
            throw Object.assign(new Error("Invitation not found or already handled."), { status: 404 });
        }
        const invitation = invitations[0];
        const user = await getUserById(inviteeId);
        if (!user || user.email.toLowerCase() !== invitation.inviteeEmail.toLowerCase()) {
            throw Object.assign(new Error("User does not match invitation."), { status: 403 });
        }
        
        await connection.query('UPDATE invitations SET status = ? WHERE id = ?', [status, invitationId]);
        
        if (status === 'accepted') {
            const [plans]: any[] = await connection.query('SELECT collaborators FROM learning_plans WHERE id = ? FOR UPDATE', [invitation.planId]);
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

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [rows]: any[] = await connection.query(`SELECT userVotes FROM ${tableName} WHERE id = ? FOR UPDATE`, [docId]);
        if (rows.length === 0) { await connection.rollback(); return; }

        const stored = rows[0].userVotes;
        const userVotes: Record<string, string> = typeof stored === 'string' ? JSON.parse(stored || '{}') : (stored || {});

        if (userVotes[userId] === voteType) delete userVotes[userId];
        else userVotes[userId] = voteType;

        let upvotes = 0, downvotes = 0;
        for (const v of Object.values(userVotes)) {
            if (v === 'up') upvotes++;
            else if (v === 'down') downvotes++;
        }

        await connection.query(`UPDATE ${tableName} SET userVotes = ?, upvotes = ?, downvotes = ? WHERE id = ?`, [JSON.stringify(userVotes), upvotes, downvotes, docId]);
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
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
        ? 'SELECT * FROM live_chat_messages WHERE createdAt > ? ORDER BY createdAt ASC LIMIT 200'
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


// --- Admin ---
export const getAllUsers = async () => { const [rows]: any[] = await pool.query('SELECT id, email, name, avatar, defaultTheme, model, isAdmin FROM users'); return rows.map(rowToUser); };
export const deleteUserAndData = async (userId: string) => {
    await pool.query('DELETE FROM ai_usage WHERE userId = ?', [userId]);
    await pool.query('DELETE FROM users WHERE id = ?', [userId]); // Cascade delete handles the rest
};
export const deletePostAndComments = async (postId: string) => { await pool.query('DELETE FROM forum_posts WHERE id = ?', [postId]); };
export const clearEntireDatabase = async () => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        await connection.query('DELETE FROM live_chat_messages');
        await connection.query('DELETE FROM invitations');
        await connection.query('DELETE FROM forum_comments');
        await connection.query('DELETE FROM forum_posts');
        await connection.query('DELETE FROM notes');
        await connection.query('DELETE FROM learning_plans');
        await connection.query('DELETE FROM signup_invites');
        await connection.query('DELETE FROM ai_usage');
        await connection.query('DELETE FROM users');
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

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
export const addAiUsage = async (userId: string, cost: number) => {
    await pool.query('INSERT INTO ai_usage (day, userId, calls, cost) VALUES (CURDATE(), ?, 1, ?) ON DUPLICATE KEY UPDATE calls = calls + 1, cost = cost + VALUES(cost)', [userId, cost]);
};
export const getAiSpendToday = async (userId: string): Promise<{ mine: number; total: number }> => {
    const [rows]: any[] = await pool.query('SELECT COALESCE(SUM(IF(userId = ?, cost, 0)), 0) AS mine, COALESCE(SUM(cost), 0) AS total FROM ai_usage WHERE day = CURDATE()', [userId]);
    return { mine: Number(rows[0].mine), total: Number(rows[0].total) };
};
export const getAiUsageReport = async () => {
    const [[today]]: any[] = await pool.query('SELECT COALESCE(SUM(cost), 0) AS cost, COALESCE(SUM(calls), 0) AS calls FROM ai_usage WHERE day = CURDATE()');
    const [days]: any[] = await pool.query("SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day, COALESCE(SUM(cost), 0) AS cost, COALESCE(SUM(calls), 0) AS calls FROM ai_usage WHERE day >= DATE_SUB(CURDATE(), INTERVAL 29 DAY) GROUP BY day ORDER BY day ASC");
    const [users]: any[] = await pool.query(`SELECT a.userId, COALESCE(u.name, 'Deleted user') AS name, COALESCE(u.email, '') AS email,
        COALESCE(SUM(IF(a.day = CURDATE(), a.cost, 0)), 0) AS todayCost,
        COALESCE(SUM(a.cost), 0) AS monthCost, COALESCE(SUM(a.calls), 0) AS calls
        FROM ai_usage a LEFT JOIN users u ON u.id = a.userId
        WHERE a.day >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
        GROUP BY a.userId, u.name, u.email ORDER BY monthCost DESC LIMIT 50`);
    const dailyLimit = Number(process.env.AI_DAILY_LIMIT_TOTAL_USD) || 3;
    const perUserLimit = Number(process.env.AI_DAILY_LIMIT_PER_USER_USD) || 1;
    return {
        today: { cost: Number(today.cost), calls: Number(today.calls), limit: dailyLimit, perUserLimit },
        days: days.map((d: any) => ({ day: d.day as string, cost: Number(d.cost), calls: Number(d.calls) })),
        users: users.map((u: any) => ({ userId: u.userId as string, name: u.name as string, email: u.email as string, todayCost: Number(u.todayCost), monthCost: Number(u.monthCost), calls: Number(u.calls) })),
    };
};
