import type { Activity, Hub, Mark } from '../lib/communityHub';

// This service is the main API layer for the application.
// It uses the browser's fetch API to communicate with a backend server.
// The rest of the app should only interact with this file.

import { AppUser, LearningPlan, PlanPreferences, ExportData, Note, ForumPost, ForumComment, RequestInfo, RequestStatus, UserAvatar, Invitation, LiveChatMessage, ChatMember, DirectMessage } from '../types';

// --- Configuration ---
import type { IconBackground } from '../lib/logoGeometry';
import { createSseParser } from '../lib/sse';

const API_BASE_URL = '/api'; // proxied to the backend by nginx

// --- Types ---
export type Unsubscribe = () => void;
type AuthListener = (user: AppUser | null) => void;

// --- Local State Management ---
let currentUser: AppUser | null = null;
let sessionVersion = 0;
let authListeners: AuthListener[] = [];
let isAuthInitialized = false;

// --- Helper Functions ---

// Legacy token helper: used only to seamlessly migrate existing localStorage sessions to HttpOnly cookies.
const legacyToken = (): string | null => { try { return localStorage.getItem('authToken'); } catch { return null; } };
const clearLegacyToken = (): void => { try { localStorage.removeItem('authToken'); } catch { /* ignore */ } };
const AUTH_SYNC_KEY = 'lwa:auth-sync';

const clearApiCache = () => {
    try { navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_API_CACHE' }); } catch { /* ignore */ }
    try { if (typeof caches !== 'undefined') void caches.delete('lwa-api-v3').catch(() => undefined); } catch { /* ignore */ }
};

const broadcastAuth = (type: 'logout' | 'login', userId?: string) => {
    try { localStorage.setItem(AUTH_SYNC_KEY, JSON.stringify({ type, userId: userId ?? null, ts: Date.now() })); } catch { /* ignore */ }
};

class ApiError extends Error {
    constructor(public status: number, message: string, public problem?: string) { super(message); }
}

const endSession = (broadcast = true) => {
    clearLegacyToken();
    clearApiCache();
    currentTutorMode = 'tutor';
    currentTutorLanguage = 'English';
    sessionVersion++;
    if (broadcast) broadcastAuth('logout');
    if (!currentUser) return;
    currentUser = null;
    notifyAuthListeners();
};

if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e: StorageEvent) => {
        if (e.key !== AUTH_SYNC_KEY || !e.newValue) return;
        try {
            const msg = JSON.parse(e.newValue);
            if (msg?.type === 'logout') {
                endSession(false);
            } else if (msg?.type === 'login' && currentUser && msg.userId && msg.userId !== currentUser.id) {
                endSession(false);
            }
        } catch { /* ignore */ }
    });
}

const apiFetch = async (endpoint: string, options: RequestInit = {}): Promise<any> => {
    const session = sessionVersion;
    const token = legacyToken();
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    headers.set('X-Timezone-Offset', String(new Date().getTimezoneOffset())); // for streak days in the learner's time zone

    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    let response: Response;
    try {
        response = await fetch(`${API_BASE_URL}${endpoint}`, { credentials: 'same-origin', ...options, headers });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        throw new ApiError(0, 'Could not reach the server. Check that the app is running.');
    }

    if (!response.ok) {
        let errorData;
        try {
            errorData = await response.json();
        } catch (e) {
            errorData = { message: [502, 503, 504].includes(response.status) ? 'The app was restarting. Please try again in a few seconds.' : `Something went wrong (error ${response.status}).` };
        }
        // An expired session signs the user out instead of failing everywhere.
        if (response.status === 401 && currentUser && session === sessionVersion && endpoint !== '/auth/login') endSession();
        throw new ApiError(response.status, errorData.message || 'Something went wrong.', errorData.problem);
    }

    if (response.status === 204) { // No Content
        return;
    }

    const contentType = response.headers.get("content-type");
    if (contentType && contentType.indexOf("application/json") !== -1) {
        return response.json();
    }
    if (contentType?.startsWith('audio/') || contentType?.startsWith('video/')) return response.blob(); // a paragraph read aloud, an explainer video
    return;
};


// --- Authentication ---

const notifyAuthListeners = () => {
    authListeners.forEach(listener => listener(currentUser));
};

let authInitStarted = false;
const initializeAuth = async () => {
    if (authInitStarted) return;
    authInitStarted = true;
    const session = sessionVersion;
    try {
        // Verify HttpOnly session cookie (or migrate legacy localStorage token once).
        const user = await apiFetch('/auth/me');
        if (session === sessionVersion) {
            currentUser = user;
            clearLegacyToken();
        }
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
            clearLegacyToken();
            clearApiCache();
        }
        if (session === sessionVersion) currentUser = null;
    }
    isAuthInitialized = true;
    notifyAuthListeners();
};


export const onAuthStateChanged = (callback: (user: AppUser | null) => void): Unsubscribe => {
    authListeners.push(callback);
    if (!isAuthInitialized) initializeAuth();
    else callback(currentUser);

    return () => {
        authListeners = authListeners.filter(listener => listener !== callback);
    };
};

// setup: the site has no admin yet, so the sign-up page offers the setup code from the server log.
export interface SignupStatus { inviteOnly: boolean; invite: 'none' | 'valid' | 'used' | 'expired' | 'unknown'; setup: boolean }
export const getSignupStatus = (invite?: string): Promise<SignupStatus> => apiFetch(`/auth/signup${invite ? `?invite=${encodeURIComponent(invite)}` : ''}`);

export const registerUser = async (name: string, email: string, password_plaintext: string, invite?: string, setupCode?: string, username?: string): Promise<AppUser> => {
    clearApiCache();
    const { user } = await apiFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password: password_plaintext, invite, setupCode, username }),
    });
    clearApiCache();
    return user;
};

export const loginUser = async (email: string, password_plaintext: string): Promise<AppUser> => {
    clearApiCache();
    const { user } = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: password_plaintext }),
    });
    clearLegacyToken();
    clearApiCache();
    sessionVersion++;
    currentUser = user;
    broadcastAuth('login', user.id);
    notifyAuthListeners();
    return user;
};

export const logoutUser = async () => {
    const session = sessionVersion;
    try {
        await apiFetch('/auth/logout', { method: 'POST' });
    } catch (error) {
        console.warn("Could not notify server of logout. Clearing session locally.", error);
    }
    if (session === sessionVersion) endSession();
};

export const updateUser = async (userId: string, updates: Partial<AppUser>): Promise<{ success: boolean, message: string }> => {
    if (userId !== currentUser?.id) {
        return { success: false, message: "Authentication error." };
    }
    const updatedUser = await apiFetch(`/users/${userId}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
    });
    if (currentUser?.id !== userId) return { success: true, message: '' }; // signed out (or another account) meanwhile: ignore the late reply
    currentUser = updatedUser; // Update local state
    notifyAuthListeners();
    return { success: true, message: 'Profile updated successfully!' };
};

// --- Learning Plan Management ---

export const getPlansForUser = (userId: string, summary = false): Promise<LearningPlan[]> => {
    return apiFetch(summary ? `/users/${userId}/plans?summary=1` : `/users/${userId}/plans`);
};

export const getPlanById = (planId: string): Promise<LearningPlan | null> => {
    return apiFetch(`/plans/${planId}`);
};

export const deletePlan = (planId: string): Promise<void> => {
    return apiFetch(`/plans/${planId}`, { method: 'DELETE' });
};

export const deleteAllPlansForUser = (userId: string): Promise<void> => {
    return apiFetch(`/users/${userId}/plans`, { method: 'DELETE' });
};

export const markLessonAsComplete = (planId: string, lessonId: string): Promise<void> =>
    apiFetch(`/plans/${planId}/lessons/${lessonId}/complete`, { method: 'POST' });

// The server grades the answers.
export const submitQuiz = (planId: string, moduleId: string, answers: number[]): Promise<{ score: number; passed: boolean }> =>
    apiFetch(`/plans/${planId}/modules/${moduleId}/quiz/result`, { method: 'POST', body: JSON.stringify({ answers }) });

// --- Invitations ---

export const getInvitations = (): Promise<Invitation[]> => {
    return apiFetch('/invitations');
};

export const respondToInvitation = (invitationId: string, status: 'accepted' | 'declined'): Promise<void> => {
    return apiFetch(`/invitations/${invitationId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
    });
};

// --- Notes Management ---

export const getNotesForUser = (userId: string): Promise<Note[]> => {
    return apiFetch(`/users/${userId}/notes`);
};

export const addNoteForUser = (userId: string, noteData: Pick<Note, 'title' | 'content'>): Promise<Note> => {
    return apiFetch(`/users/${userId}/notes`, {
        method: 'POST',
        body: JSON.stringify(noteData),
    });
};

export const updateNote = (noteId: string, updates: Partial<Note>): Promise<void> => {
    return apiFetch(`/notes/${noteId}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
    });
};

export const deleteNote = (noteId: string): Promise<void> => {
    return apiFetch(`/notes/${noteId}`, { method: 'DELETE' });
};

// --- Forum Management ---

export const getForumHub = async (): Promise<Hub> => {
    const [data, featured] = await Promise.all([
        apiFetch('/forum/hub') as Promise<{ marks: (Mark & { postId: string })[]; activity: (Activity & { postId: string })[] }>,
        getPlanOfTheWeek(),
    ]);
    return {
        marks: Object.fromEntries(data.marks.map(m => [m.postId, m])),
        activity: Object.fromEntries(data.activity.map(a => [a.postId, a])),
        featured,
    };
};

export const setForumMark = (postId: string, key: keyof Mark, value: boolean): Promise<void> =>
    apiFetch(`/forum/posts/${encodeURIComponent(postId)}/mark`, { method: 'PUT', body: JSON.stringify({ key, value }) });

export const getTrendingDiscussions = (): Promise<Pick<ForumPost, 'id' | 'title' | 'commentCount'>[]> => apiFetch('/forum/trending');
export const getForumPosts = (): Promise<ForumPost[]> => {
    return apiFetch('/forum/posts');
};

export const getForumPost = (postId: string): Promise<ForumPost | null> => {
    return apiFetch(`/forum/posts/${postId}`);
};

export const getCommentsForPost = (postId: string): Promise<ForumComment[]> => {
    return apiFetch(`/forum/posts/${postId}/comments`);
};

export const addForumPost = (postData: { userId: string, userName: string, userAvatar: UserAvatar, title: string, content: string }): Promise<ForumPost> => {
    return apiFetch('/forum/posts', {
        method: 'POST',
        body: JSON.stringify(postData),
    });
};

export const addCommentToPost = (commentData: { requestInfo?: RequestInfo, postId: string, userId: string, userName: string, userAvatar: UserAvatar, content: string, sharedPlanTitle?: string, sharedPlanDescription?: string, sharedPlanTopic?: string, sharedPlanId?: string }): Promise<ForumComment> => {
    return apiFetch(`/forum/posts/${commentData.postId}/comments`, {
        method: 'POST',
        body: JSON.stringify(commentData),
    });
};

export const updateFeatureRequest = (id: string, status: RequestStatus, response: string): Promise<void> =>
    apiFetch(`/admin/feature-requests/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ status, response }) });

export const handleVote = (collectionName: 'forumPosts' | 'forumComments', docId: string, userId: string, voteType: 'up' | 'down'): Promise<void> => {
    return apiFetch(`/vote/${collectionName}/${docId}`, {
        method: 'POST',
        body: JSON.stringify({ userId, voteType }),
    });
};

export const getPlanOfTheWeek = (): Promise<ForumComment | null> => {
    return apiFetch('/forum/plan-of-the-week');
};


export const setDoc = async <T extends { id: string }>(collectionName: string, id: string, data: Omit<T, 'id'>): Promise<T> => {
    console.warn(`db.setDoc call was ignored for ${collectionName}:${id}. Seeding is handled by the backend.`);
    return Promise.resolve({ ...data, id } as T);
};

// --- Features & Live Chat ---

export const getFeatures = (): Promise<{ liveChat: boolean; liveMeet?: boolean; devMode?: boolean }> => apiFetch('/features');

export const setLiveChatEnabled = (liveChat: boolean): Promise<{ liveChat: boolean }> =>
    apiFetch('/admin/features', { method: 'PUT', body: JSON.stringify({ liveChat }) });

// Admins: whether learners may start Inbox conversations with a teacher.
export const getAdminFeatures = (): Promise<{ liveChat: boolean; learnerConversations: boolean; devMode: boolean }> => apiFetch('/admin/features');
export const setLearnerConversations = (learnerConversations: boolean): Promise<{ liveChat: boolean; learnerConversations: boolean; devMode: boolean }> =>
    apiFetch('/admin/features', { method: 'PUT', body: JSON.stringify({ learnerConversations }) });
export const setDevModeEnabled = (devMode: boolean): Promise<{ liveChat: boolean; learnerConversations: boolean; devMode: boolean }> =>
    apiFetch('/admin/features', { method: 'PUT', body: JSON.stringify({ devMode }) });

export const getLiveChatMessages = (since?: number, channel: string = 'general'): Promise<LiveChatMessage[]> => {
    const q = new URLSearchParams({ channel });
    if (since) q.set('since', String(since));
    return apiFetch(`/chat/live?${q.toString()}`);
};

export const sendLiveChatMessage = (content: string, channel: string = 'general'): Promise<LiveChatMessage> => {
    return apiFetch('/chat/live', {
        method: 'POST',
        body: JSON.stringify({ content, channel }),
    });
};

export const clearLiveChatChannel = (channel: string = 'general'): Promise<void> =>
    apiFetch(`/chat/live?channel=${encodeURIComponent(channel)}`, { method: 'DELETE' });

export interface LiveMeeting {
    id: string;
    title: string;
    description: string;
    scheduledAt: number;
    durationMin: number;
    roomSlug: string;
    externalUrl: string | null;
    status: 'scheduled' | 'live' | 'ended';
    isPrivate?: boolean;
    invitedUserIds?: string[];
    invitedNames?: string[];
    createdBy: string;
    createdByName: string;
    createdAt: number;
    rsvpCount: number;
    rsvped: boolean;
}

export const getLiveMeetings = (): Promise<LiveMeeting[]> => apiFetch('/chat/meetings');

export const createLiveMeeting = (input: {
    title: string;
    description?: string;
    scheduledAt?: number;
    durationMin?: number;
    externalUrl?: string;
    startNow?: boolean;
    announceInChat?: boolean;
    isPrivate?: boolean;
    invitedUserIds?: string[];
}): Promise<LiveMeeting> =>
    apiFetch('/chat/meetings', { method: 'POST', body: JSON.stringify(input) });

export const updateLiveMeetingStatus = (id: string, status: 'scheduled' | 'live' | 'ended'): Promise<{ ok: boolean; id: string; status: string }> =>
    apiFetch(`/chat/meetings/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status }) });

export const deleteLiveMeeting = (id: string): Promise<void> =>
    apiFetch(`/chat/meetings/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const toggleMeetingRsvp = (id: string): Promise<{ rsvped: boolean; rsvpCount: number }> =>
    apiFetch(`/chat/meetings/${encodeURIComponent(id)}/rsvp`, { method: 'POST' });

export interface ChatAttachment {
    id: string;
    filename: string;
    mimeType: string;
    kind: 'image' | 'video' | 'file';
    sizeBytes: number;
    url: string;
}

export const uploadChatAttachment = async (file: File): Promise<ChatAttachment> => {
    const res = await fetch(`${API_BASE_URL}/chat/attachments`, {
        method: 'POST',
        credentials: 'include',
        headers: {
            'Content-Type': file.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name || 'attachment'),
            'X-File-Type': file.type || 'application/octet-stream',
        },
        body: file,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message || `Upload failed (${res.status})`);
    return data as ChatAttachment;
};

export const deleteLiveChatMessage = (id: string): Promise<void> =>
    apiFetch(`/chat/live/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const getChatMembers = (): Promise<ChatMember[]> => apiFetch('/chat/members');

export const getDirectMessages = (peerId: string, since?: number): Promise<DirectMessage[]> => {
    const endpoint = since ? `/chat/dm/${encodeURIComponent(peerId)}?since=${since}` : `/chat/dm/${encodeURIComponent(peerId)}`;
    return apiFetch(endpoint);
};

export const sendDirectMessage = (peerId: string, content: string): Promise<DirectMessage> =>
    apiFetch(`/chat/dm/${encodeURIComponent(peerId)}`, {
        method: 'POST',
        body: JSON.stringify({ content }),
    });

export const deleteDirectMessage = (id: string): Promise<void> =>
    apiFetch(`/chat/dm/${encodeURIComponent(id)}`, { method: 'DELETE' });


// --- Data Import / Export ---

export const exportUserData = async (userId: string): Promise<ExportData | null> => {
    const data = await apiFetch(`/users/${userId}/export`);
    const jsonString = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const date = new Date().toISOString().slice(0, 10);
    a.download = `learning-ai-backup-${date}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return data;
};

export const importUserData = async (userId: string, data: ExportData): Promise<{ success: boolean, message: string }> => {
    try {
        await apiFetch(`/users/${userId}/import`, {
            method: 'POST',
            body: JSON.stringify(data),
        });
        return { success: true, message: 'Data imported successfully! The app will now refresh.' };
    } catch (error: any) {
        return { success: false, message: error.message };
    }
};

export const clearEntireDatabase = (): Promise<void> => {
    return apiFetch('/admin/database', { method: 'DELETE' });
};


// The learner's own material for a new course: a file, pasted text, or a web/YouTube URL. A file is read in the
// background; `message` is why it failed or, once ready, what was left out.
export interface ImportState {
  id: string; name: string; status: 'reading' | 'ready' | 'failed'; chars: number; waiting?: boolean;
  pages?: number; pagesDone?: number; pagesTotal?: number; scanned?: number; unread?: number; language?: string; message?: string; canReadAgain?: boolean;
}
export const getTextbookPage = (planId: string, page: number, signal: AbortSignal): Promise<{ name: string; text: string }> =>
  apiFetch(`/plans/${encodeURIComponent(planId)}/material/pages/${page}`, { signal });
export const uploadMaterial = async (m: { name?: string; text?: string; url?: string }): Promise<ImportState> => ({ status: 'ready', ...(await apiFetch('/materials', { method: 'POST', body: JSON.stringify({ ...m, language: navigator.language }) })) });

// Languages scanned pages can be read in, by the reader's names. The browser's own is used if it is one of them.
export const SCAN_LANGUAGES = [['eng', 'English'], ['spa', 'Spanish'], ['fra', 'French'], ['deu', 'German'], ['ita', 'Italian'], ['por', 'Portuguese']] as const;
const scanLanguage = () => ({ es: 'spa', fr: 'fra', de: 'deu', it: 'ita', pt: 'por' } as Record<string, string>)[navigator.language.slice(0, 2).toLowerCase()] ?? 'eng';

export const MAX_FILE_BYTES = 100_000_000;
// Sends a file in pieces, so no proxy's limit on a request matters. A piece that doesn't get through is sent again.
export const uploadFile = async (file: File, onSent: (fraction: number) => void, signal: AbortSignal): Promise<ImportState> => {
  const { id, pieceBytes }: { id: string; pieceBytes: number } = await apiFetch('/materials/uploads', { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size }), signal });
  for (let i = 0; i * pieceBytes < file.size; i++) {
    const body = file.slice(i * pieceBytes, (i + 1) * pieceBytes);
    for (let attempt = 1; ; attempt++) {
      try {
        await apiFetch(`/materials/uploads/${id}/${i}`, { method: 'PUT', body, signal, headers: { 'Content-Type': 'application/octet-stream' } });
        break;
      } catch (e) {
        if (signal.aborted || attempt >= 4 || !(e instanceof ApiError) || (e.status > 0 && e.status < 500)) throw e;
        await new Promise(r => setTimeout(r, attempt * 1000));
        signal.throwIfAborted();
      }
    }
    onSent(Math.min(1, ((i + 1) * pieceBytes) / file.size));
  }
  return apiFetch(`/materials/uploads/${id}/finish`, { method: 'POST', body: JSON.stringify({ language: scanLanguage() }), signal });
};
export const getMaterial = (id: string): Promise<ImportState> => apiFetch(`/materials/${encodeURIComponent(id)}`);
export const currentMaterial = (): Promise<ImportState | null> => apiFetch('/materials/current');
export const removeMaterial = (id: string): Promise<void> => apiFetch(`/materials/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const readMaterialAgain = (id: string, language: string): Promise<ImportState> => apiFetch(`/materials/${encodeURIComponent(id)}/read-again`, { method: 'POST', body: JSON.stringify({ language }) });

// Module projects: the brief, and this learner's attempts with feedback (newest first).
export interface ModuleProject { title: string; brief: string; steps: string[]; deliverable: string; criteria: string[] }
export interface ProjectFeedback { verdict: 'great' | 'good' | 'not-yet'; summary: string; strengths: string[]; improvements: { point: string; how: string }[]; nextStep: string }
export interface ProjectState { project: ModuleProject | null; submissions: { id: string; work: string; feedback: ProjectFeedback; createdAt: number }[] }
const projectUrl = (planId: string, moduleId: string) => `/plans/${planId}/modules/${moduleId}/project`;
export const getProject = (planId: string, moduleId: string): Promise<ProjectState> => apiFetch(projectUrl(planId, moduleId));
export const makeProject = (planId: string, moduleId: string): Promise<ProjectState> => apiFetch(projectUrl(planId, moduleId), { method: 'POST' });
export const submitProject = (planId: string, moduleId: string, work: string): Promise<ProjectState> => apiFetch(`${projectUrl(planId, moduleId)}/submissions`, { method: 'POST', body: JSON.stringify({ work }) });

// Certificates of completion.
export interface CertificateInfo { code: string; name: string; course: string; modules: number; score: number; issuedAt: number }
export const getCertificate = (planId: string): Promise<CertificateInfo | null> => apiFetch(`/plans/${planId}/certificate`);
export const issueCertificate = (planId: string): Promise<CertificateInfo> => apiFetch(`/plans/${planId}/certificate`, { method: 'POST' });
export const removeCertificate = (planId: string): Promise<void> => apiFetch(`/plans/${planId}/certificate`, { method: 'DELETE' });
export const lookupCertificate = (code: string): Promise<CertificateInfo> => apiFetch(`/certificates/${encodeURIComponent(code)}`);

// Transcripts: a frozen record of chosen courses, with a public link (see backend/services/transcripts.ts).
export interface TranscriptModule { n: number; title: string; started: boolean; bestScore: number | null; attempts: number; passed: boolean; passedAt: number | null; lessonsDone: number; lessonsTotal: number }
export interface TranscriptCourse { title: string; status: 'completed' | 'in_progress'; percent: number; quizAverage: number | null; certificate: string | null; projects: { count: number; latest: number | null }; modules: TranscriptModule[] }
export interface TranscriptData {
  name: string; issuedAt: number; learningSince: number | null;
  summary: { courses: number; completed: number; lessonsFinished: number; modulesPassed: number; modulesTotal: number; quizAverage: number | null; projects: number };
  habits: { reviewAnswered: number; reviewCorrectPct: number | null; studyDays: number; bestStreak: number };
  courses: TranscriptCourse[];
}
export interface Transcript { code: string; issuedAt: number; data: TranscriptData; certificatesLive: Record<string, boolean> }
export interface TranscriptListItem { code: string; issuedAt: number; courses: number }
export const isSignedIn = (): boolean => Boolean(currentUser);
export const transcriptCourses = (): Promise<{ id: string; title: string; percent: number }[]> => apiFetch('/transcripts/courses');
export const issueTranscript = (planIds: string[]): Promise<{ code: string; issuedAt: number }> => apiFetch('/transcripts', { method: 'POST', body: JSON.stringify({ planIds }) });
export const myTranscripts = (): Promise<TranscriptListItem[]> => apiFetch('/transcripts');
export const withdrawTranscript = (code: string): Promise<void> => apiFetch(`/transcripts/${encodeURIComponent(code)}`, { method: 'DELETE' });
export const getTranscript = (code: string): Promise<Transcript> => apiFetch(`/transcripts/${encodeURIComponent(code)}`);

// Learning streak, freezes, and daily reminders.
export interface Streak {
  current: number;
  best: number;
  today: boolean;
  frozenToday?: boolean;
  total: number;
  freezesLeft?: number;
  freezesMax?: number;
  canRescueYesterday?: boolean;
  week: { day: string; active: boolean; frozen?: boolean }[];
}
export const getStreak = (): Promise<Streak> => apiFetch('/streak');
export const freezeStreakDay = (day: 'today' | 'yesterday' = 'today'): Promise<Streak> =>
  apiFetch('/streak/freeze', { method: 'POST', body: JSON.stringify({ day }) });
export const recordSprintActivity = (): Promise<Streak> =>
  apiFetch('/streak/activity', { method: 'POST', body: '{}' });
export const reminderKey = (): Promise<{ key: string }> => apiFetch('/reminders/key');
export const reminderStatus = (endpoint: string): Promise<{ on: boolean; hour?: number }> => apiFetch('/reminders/status', { method: 'POST', body: JSON.stringify({ endpoint }) });
export const saveReminder = (subscription: PushSubscriptionJSON, hour: number): Promise<void> => apiFetch('/reminders', { method: 'PUT', body: JSON.stringify({ subscription, hour, tz: new Date().getTimezoneOffset() }) });
export const reminderOff = (endpoint: string): Promise<void> => apiFetch('/reminders/off', { method: 'POST', body: JSON.stringify({ endpoint }) });
export const testReminder = (endpoint: string): Promise<void> => apiFetch('/reminders/test', { method: 'POST', body: JSON.stringify({ endpoint }) });

// --- Admin Functions ---

export interface AiStatus { configured: boolean; source: 'admin' | 'env' | null; last4: string; envKey: boolean; provider?: 'anthropic' | 'openai-compatible'; baseUrl?: string; modelMain?: string; modelFast?: string }
export interface Invite { code: string; note: string; createdAt: number; expiresAt: number; usedAt: number | null; usedByName: string | null }
export const getInvites = (): Promise<{ inviteOnly: boolean; invites: Invite[] }> => apiFetch('/admin/invites');
export const createInvite = (note: string, days: number): Promise<Invite> => apiFetch('/admin/invites', { method: 'POST', body: JSON.stringify({ note, days }) });
export interface SampleOutline { title: string; modules: { title: string; lessons: string[] }[] }
export const getSampleOutline = (): Promise<SampleOutline> => apiFetch('/sample');
// The sample course, for an account that doesn't have it (409 if it does).
export const addSampleCourse = (userId: string): Promise<{ planId: string }> => apiFetch(`/users/${userId}/sample`, { method: 'POST', body: '{}' });
// Who may sign up: 'invite' (invite links only) or 'open' (anyone).
export const setSignupMode = (mode: 'invite' | 'open'): Promise<{ inviteOnly: boolean }> => apiFetch('/admin/signup', { method: 'PUT', body: JSON.stringify({ mode }) });
export const deleteInvite = (code: string): Promise<void> => apiFetch(`/admin/invites/${encodeURIComponent(code)}`, { method: 'DELETE' });
export const getAiStatus = (): Promise<AiStatus> => apiFetch('/admin/ai');
export const saveAiKey = (key: string): Promise<AiStatus> => apiFetch('/admin/ai/key', { method: 'PUT', body: JSON.stringify({ key }) });
export const removeAiKey = (): Promise<AiStatus> => apiFetch('/admin/ai/key', { method: 'DELETE' });
export const saveAiProvider = (cfg: { provider: 'anthropic' | 'openai-compatible'; baseUrl?: string; apiKey?: string; modelMain?: string; modelFast?: string }): Promise<AiStatus> =>
    apiFetch('/admin/ai/provider', { method: 'PUT', body: JSON.stringify(cfg) });

export const getAllUsers = (): Promise<AppUser[]> => {
    return apiFetch('/admin/users');
};

export const setUserAdmin = (userId: string, isAdmin: boolean): Promise<{ userId: string; isAdmin: boolean }> => {
    return apiFetch(`/admin/users/${encodeURIComponent(userId)}/admin`, {
        method: 'PUT',
        body: JSON.stringify({ isAdmin }),
    });
};

export type AdminPlan = LearningPlan & { moduleCount?: number; lessonCount?: number; completedCount?: number };

export const getAllPlans = (): Promise<AdminPlan[]> => {
    return apiFetch('/admin/plans');
};

export const deleteUser = (userIdToDelete: string): Promise<void> => {
    return apiFetch(`/admin/users/${userIdToDelete}`, { method: 'DELETE' });
};

export const deletePostAndComments = (postId: string): Promise<void> => {
    return apiFetch(`/admin/posts/${postId}`, { method: 'DELETE' });
};

export const setPlanOfTheWeek = (commentId: string, featured = true): Promise<void> => {
    return apiFetch('/admin/plan-of-the-week', {
        method: 'POST',
        body: JSON.stringify({ commentId, featured }),
    });
};

export const setPlanSettings = (planId: string, settings: { useSources?: boolean; autoWrite?: boolean }): Promise<void> =>
    apiFetch(`/plans/${planId}/settings`, { method: 'PUT', body: JSON.stringify(settings) });
export const restoreLesson = (planId: string, lessonId: string): Promise<void> =>
    apiFetch(`/plans/${planId}/lessons/${lessonId}/restore`, { method: 'POST' });

// --- AI jobs ---
export type JobKind = 'plan' | 'lessons' | 'content' | 'exercises' | 'quiz' | 'refresh';
export interface Job { id: string; kind: JobKind; status: 'running' | 'done' | 'failed'; step: number; title: string; error: string | null; planId: string | null; targetId: string | null }
export interface Curriculum { title: string; modules: { title: string; description: string }[] }
export const previewCourse = (topic: string, preferences: PlanPreferences, materialId?: string): Promise<Curriculum> =>
    apiFetch('/courses/preview', { method: 'POST', body: JSON.stringify({ topic, preferences, materialId }) });

export interface TutorProfile { enabled: boolean; useProgress: boolean; goal: string; preferences: string; notes: string }
export const getTutorMemory = (): Promise<TutorProfile> => apiFetch('/tutor/memory');
export const saveTutorMemory = (profile: TutorProfile): Promise<TutorProfile> =>
    apiFetch('/tutor/memory', { method: 'PUT', body: JSON.stringify(profile) });
export const deleteTutorMemory = (): Promise<void> => apiFetch('/tutor/memory', { method: 'DELETE' });

export interface InsightDay { day: string; active: number; lessons: number; reviews: number; correct: number; calls: number; cost: number }
export interface AdminInsights { daily: InsightDay[]; active: number; weak: number; running: number; failed: number; done: number; at: number }
export const getAdminInsights = (days: number): Promise<AdminInsights> => apiFetch('/admin/insights?days=' + days);

export type JobRequest = { kind: 'plan'; topic: string; outline?: Curriculum; preferences: PlanPreferences; useSources: boolean; materialId?: string } | { kind: Exclude<JobKind, 'plan'>; planId: string; targetId: string };

export const startJob = (request: JobRequest): Promise<Job> => apiFetch('/jobs', { method: 'POST', body: JSON.stringify(request) });
export const prepareAhead = (planId: string, at: { lessonId?: string; moduleId?: string }): Promise<Job | null> => apiFetch(`/plans/${planId}/ahead`, { method: 'POST', body: JSON.stringify(at) });
export const getJobs = (): Promise<Job[]> => apiFetch('/jobs');
export const getJob = (id: string): Promise<Job> => apiFetch(`/jobs/${id}`);
export const dismissJob = (id: string): Promise<void> => apiFetch(`/jobs/${id}`, { method: 'DELETE' });

// --- Review ---
export interface ReviewCard { stage?: number; lapses?: number; dueAt?: number; weak?: boolean; moduleId: string; position: number; planId: string; planTitle: string; moduleTitle: string; question: string; options: string[] }
export interface ReviewCourse { planId: string; title: string; due: number }
export interface Review { flashcardsDue?: number; courses?: ReviewCourse[]; due: number; total: number; weak?: number; nextAt: number | null; streak: number; reviewedToday: boolean; weakOnly?: boolean; cards: ReviewCard[] }
export interface ReviewResult { correct: boolean; correctOption: string; explanation: string; nextAt: number }

export const getReview = (weakOnly = false, moduleId = ''): Promise<Review> => apiFetch(`/review?tz=${new Date().getTimezoneOffset()}${weakOnly ? '&weak=1' : ''}${moduleId ? `&module=${encodeURIComponent(moduleId)}` : ''}`);

// --- Weak spots: questions missed and not yet answered right twice in a row ---
export interface WeakSpot { planId: string; planTitle: string; moduleId: string; moduleTitle: string; position: number; question: string; answer: string; missed: number; lessonId?: string | null; rightInARow?: number; dueAt?: number }
export const getWeakSpots = (): Promise<{ items: WeakSpot[] }> => apiFetch('/weak-spots');
export const explainWeakSpot = (w: WeakSpot): Promise<{ explanation: string }> => apiFetch(`/weak-spots/${w.moduleId}/${w.position}/explain`, { method: 'POST' });

// --- Inviting people to a course ---
export interface Person { id: string; name: string; avatar: UserAvatar; emailHint: string; status: 'invite' | 'invited' | 'member' }
export const searchPeople = (planId: string, q: string): Promise<Person[]> => apiFetch(`/plans/${planId}/people?q=${encodeURIComponent(q)}`);
export const invitePerson = (planId: string, to: { userId: string } | { inviteeEmail: string }): Promise<{ message: string }> =>
    apiFetch(`/plans/${planId}/invitations`, { method: 'POST', body: JSON.stringify(to) });

// --- Help desk ---
export type HelpKind = 'broken' | 'confusing' | 'idea';
export type HelpStatus = 'new' | 'in-progress' | 'done';
export interface HelpReport { id: string; kind: HelpKind; title: string; page: string; agent: string; status: HelpStatus; unread: boolean; createdAt: number; updatedAt: number; userName?: string }
export interface HelpMessage { id: number; fromAdmin: boolean; body: string; createdAt: number; authorName: string }
export interface HelpThread extends HelpReport { messages: HelpMessage[] }
export const getHelpReports = (): Promise<HelpReport[]> => apiFetch('/help');
export const getHelpUnread = (): Promise<{ count: number }> => apiFetch('/help/unread');
export const sendHelpReport = (r: { kind: HelpKind; text: string; page: string; agent: string }): Promise<{ id: string }> => apiFetch('/help', { method: 'POST', body: JSON.stringify(r) });
export const getHelpReport = (id: string): Promise<HelpThread> => apiFetch(`/help/${id}`);
export const addToHelpReport = (id: string, text: string): Promise<HelpThread> => apiFetch(`/help/${id}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
export const getAllHelpReports = (): Promise<HelpReport[]> => apiFetch('/admin/help');
export const getAnyHelpReport = (id: string): Promise<HelpThread> => apiFetch(`/admin/help/${id}`);
export const replyToHelpReport = (id: string, text: string): Promise<HelpThread> => apiFetch(`/admin/help/${id}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
export const setHelpStatus = (id: string, status: HelpStatus): Promise<HelpThread> => apiFetch(`/admin/help/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });

// --- Listen: Kokoro voices, when the site runs the speech service ---
export interface Voice { id: string; name: string; accent: string }
export const getVoices = (): Promise<{ voices: Voice[] }> => apiFetch('/tts/voices');
export const speakAloud = (text: string, voice: string, signal?: AbortSignal): Promise<Blob> => apiFetch('/tts', { method: 'POST', body: JSON.stringify({ text, voice }), signal });


// --- The quick review after a lesson ---
export interface QuickQuestion { n: number; question: string; options: string[] }
export interface QuickResult { correct: boolean; correctOption: string; explanation: string }
export const prepareQuickReview = (planId: string, lessonId: string): Promise<void> => apiFetch(`/plans/${planId}/lessons/${lessonId}/quick-review/prepare`, { method: 'POST' });
// Never waited for long: no answer in 3 seconds is the same as no questions.
export const getQuickReview = async (planId: string, lessonId: string): Promise<QuickQuestion[]> =>
    (await apiFetch(`/plans/${planId}/lessons/${lessonId}/quick-review`, { signal: AbortSignal.timeout(3000) })).questions;
export const answerQuickReview = (planId: string, lessonId: string, n: number, answer: string): Promise<QuickResult> =>
    apiFetch(`/plans/${planId}/lessons/${lessonId}/quick-review/${n}`, { method: 'POST', body: JSON.stringify({ answer }) });

// --- Teach it back ---
export interface TeachBackResult { verdict: 'spot-on' | 'mostly' | 'not-yet'; right: string[]; missing: string[]; tip: string }
export const teachBack = (planId: string, lessonId: string, explanation: string): Promise<TeachBackResult> =>
    apiFetch(`/plans/${planId}/lessons/${lessonId}/teach-back`, { method: 'POST', body: JSON.stringify({ explanation }) });

// --- Highlights (private to their owner) ---
export interface Anchor { part: number; quote: string; prefix: string; suffix: string }
export interface Highlight extends Anchor { id: string; planId: string; lessonId: string; note: string; createdAt: number; updatedAt: number }
export interface ListedHighlight extends Highlight { planTitle: string; lessonTitle: string }
export const getHighlights = (): Promise<ListedHighlight[]> => apiFetch('/highlights');
export const getLessonHighlights = (planId: string, lessonId: string): Promise<Highlight[]> => apiFetch(`/plans/${planId}/lessons/${lessonId}/highlights`);
export const addHighlight = (planId: string, lessonId: string, a: Anchor & { note?: string }): Promise<Highlight> =>
    apiFetch(`/plans/${planId}/lessons/${lessonId}/highlights`, { method: 'POST', body: JSON.stringify(a) });
export const setHighlightNote = (id: string, note: string): Promise<Highlight> => apiFetch(`/highlights/${id}`, { method: 'PUT', body: JSON.stringify({ note }) });
export const removeHighlight = (id: string): Promise<void> => apiFetch(`/highlights/${id}`, { method: 'DELETE' });
export const answerReview = (card: ReviewCard, answer: string): Promise<ReviewResult> =>
    apiFetch(`/review/${card.moduleId}/${card.position}`, { method: 'POST', body: JSON.stringify({ answer }) });
export const guessedReview = (card: ReviewCard): Promise<{ nextAt: number }> => apiFetch(`/review/${card.moduleId}/${card.position}/guessed`, { method: 'POST' });

// --- AI (handled by the backend) ---

export interface AiCreditBalance {
    startingBalance: number;
    remainingBalance: number;
    spentSinceReset: number;
    callsSinceReset: number;
    resetAt: number;
    updatedAt: number;
    lowThreshold: number;
    outOfCreditAt: number | null;
    isLow: boolean;
    isDepleted: boolean;
}
export interface AnthropicBillingSummary {
    configured: boolean;
    source: 'admin' | 'env' | null;
    last4: string;
    todayUsd?: number;
    monthUsd?: number;
    fetchedAt?: number;
    error?: string;
}
export interface AiUsageReport {
    today: { cost: number; calls: number; limit: number; perUserLimit: number };
    days: { day: string; cost: number; calls: number }[];
    users: { userId: string; name: string; email: string; todayCost: number; monthCost: number; calls: number }[];
    balance: AiCreditBalance | null;
    anthropicBilling?: AnthropicBillingSummary;
}
export const getAiUsage = (refresh = false): Promise<AiUsageReport> =>
    apiFetch(refresh ? '/admin/ai/usage?refresh=1' : '/admin/ai/usage');
export const setAiBalance = (amount: number | string, lowThreshold?: number | string): Promise<{ balance: AiCreditBalance }> =>
    apiFetch('/admin/ai/balance', { method: 'PUT', body: JSON.stringify({ mode: 'set', amount, lowThreshold }) });
export const topUpAiBalance = (amount: number | string): Promise<{ balance: AiCreditBalance }> =>
    apiFetch('/admin/ai/balance', { method: 'PUT', body: JSON.stringify({ mode: 'topup', amount }) });
export const clearAiBalance = (): Promise<{ balance: null }> =>
    apiFetch('/admin/ai/balance', { method: 'DELETE' });
export const saveAnthropicAdminKey = (key: string): Promise<{ anthropicBilling: AnthropicBillingSummary }> =>
    apiFetch('/admin/ai/admin-key', { method: 'PUT', body: JSON.stringify({ key }) });
export const removeAnthropicAdminKey = (): Promise<{ anthropicBilling: AnthropicBillingSummary }> =>
    apiFetch('/admin/ai/admin-key', { method: 'DELETE' });
export const createResetLink = (userId: string): Promise<{ code: string; expiresAt: number }> =>
    apiFetch(`/admin/users/${userId}/reset-link`, { method: 'POST' });
export const getResetStatus = (code: string): Promise<{ status: 'valid' | 'used' | 'expired' | 'unknown'; name?: string }> =>
    apiFetch(`/auth/reset/${encodeURIComponent(code)}`);
export const completeReset = (code: string, password: string): Promise<void> =>
    apiFetch(`/auth/reset/${encodeURIComponent(code)}`, { method: 'POST', body: JSON.stringify({ password }) });

export const exportCourse = (planId: string): Promise<any> => apiFetch(`/plans/${planId}/export`);
export const importCourse = (bundle: unknown): Promise<{ planId: string }> =>
    apiFetch('/plans/import', { method: 'POST', body: JSON.stringify(bundle) });

export interface CourseShare { token: string; planId: string; createdAt: number }
export interface SharedCoursePreview { token: string; author: string; createdAt: number; course: { title: string; topic: string; modules: any[] } }
export const getCourseShare = (planId: string): Promise<{ share: CourseShare | null }> => apiFetch(`/plans/${planId}/share`);
export const createCourseShare = (planId: string): Promise<CourseShare> => apiFetch(`/plans/${planId}/share`, { method: 'POST' });
export const revokeCourseShare = (planId: string): Promise<void> => apiFetch(`/plans/${planId}/share`, { method: 'DELETE' });
export const getSharedCourse = (token: string): Promise<SharedCoursePreview> => apiFetch(`/shared/${encodeURIComponent(token)}`);
export const cloneSharedCourse = (token: string): Promise<{ planId: string }> => apiFetch(`/shared/${encodeURIComponent(token)}/clone`, { method: 'POST' });

export interface PlacementQuestion { id: string; moduleId: string; moduleTitle: string; question: string; options: string[] }
export interface PlacementStart { sessionId: string; questions: PlacementQuestion[] }
export interface PlacementResult {
  score: number; total: number;
  skippedModules: { id: string; title: string }[];
  results: { id: string; moduleId: string; moduleTitle: string; question: string; correct: boolean; chosenOption: string | null; correctOption: string; explanation: string }[];
}
export const startPlacement = (planId: string): Promise<PlacementStart> => apiFetch(`/plans/${planId}/placement/start`, { method: 'POST' });
export const submitPlacement = (planId: string, sessionId: string, answers: Record<string, number>): Promise<PlacementResult> =>
  apiFetch(`/plans/${planId}/placement/submit`, { method: 'POST', body: JSON.stringify({ sessionId, answers }) });

export type MemoryStrength = 'strong' | 'fading' | 'weak' | 'unstarted';
export interface GraphConcept {
  id: string; label: string; planId: string; planTitle: string;
  moduleId: string; moduleTitle: string; lessonId: string; lessonTitle: string;
  strength: MemoryStrength; completedAt: number | null;
}
export interface GraphModule {
  id: string; title: string; lessonsDone: number; lessonsTotal: number; passed: boolean; open: boolean; strength: MemoryStrength;
  lessons: { id: string; title: string; completedAt: number | null; strength: MemoryStrength }[];
}
export interface GraphCourse {
  id: string; title: string; percent: number; concepts: GraphConcept[]; modules: GraphModule[];
  next: { kind: 'lesson' | 'quiz' | 'module'; id: string; title: string; moduleId: string } | null;
}
export interface KnowledgeGraph {
  summary: { totalConcepts: number; strong: number; fading: number; weak: number; courses: number; dueQuestions?: number; weakQuestions?: number };
  courses: GraphCourse[];
  connections: { from: string; to: string; sharedTerm: string }[];
}
export const getKnowledgeGraph = (): Promise<KnowledgeGraph> => apiFetch('/knowledge-graph');

export interface MyPortfolio {
  code: string; headline: string; bio: string; showProjects: boolean; showCertificates: boolean; updatedAt: number;
}
export interface PublicPortfolio {
  code: string; name: string; avatar: string; headline: string; bio: string; updatedAt: number;
  certificates: { code: string; course: string; modules: number; score: number; issuedAt: number }[];
  courses: { id: string; title: string; totalModules: number; passedModules: number; avgScore: number | null }[];
  projects: { id: string; courseTitle: string; moduleTitle: string; projectTitle: string; verdict: string; summary: string; strengths: string[]; workExcerpt: string; createdAt: number }[];
}
export const getMyPortfolio = (): Promise<{ portfolio: MyPortfolio | null }> => apiFetch('/portfolio/me');
export const saveMyPortfolio = (p: { headline: string; bio: string; showProjects: boolean; showCertificates: boolean }): Promise<MyPortfolio> =>
  apiFetch('/portfolio/me', { method: 'PUT', body: JSON.stringify(p) });
export const deleteMyPortfolio = (): Promise<void> => apiFetch('/portfolio/me', { method: 'DELETE' });
export const getPublicPortfolio = (code: string): Promise<PublicPortfolio> => apiFetch(`/portfolios/${encodeURIComponent(code)}`);

export interface Flashcard {
    id: string;
    planId: string | null;
    lessonId: string | null;
    front: string;
    back: string;
    stage: number;
    dueAt: number;
    lapses: number;
    createdAt: number;
}
export const getFlashcards = (): Promise<{ due: number; total: number; cards: Flashcard[] }> => apiFetch('/flashcards');
export const addFlashcard = (card: { front: string; back: string; planId?: string; lessonId?: string }): Promise<Flashcard> =>
    apiFetch('/flashcards', { method: 'POST', body: JSON.stringify(card) });
export const reviewFlashcard = (id: string, knew: boolean): Promise<Flashcard> =>
    apiFetch(`/flashcards/${id}/review`, { method: 'POST', body: JSON.stringify({ knew }) });
export const removeFlashcard = (id: string): Promise<void> => apiFetch(`/flashcards/${id}`, { method: 'DELETE' });

export const aiTask = <T>(task: string, input: unknown = {}): Promise<T> =>
    apiFetch(`/ai/${task}`, { method: 'POST', body: JSON.stringify(input) });

export type TutorMode = 'tutor' | 'interview';
let currentTutorMode: TutorMode = 'tutor';
export const getTutorMode = (): TutorMode => currentTutorMode;
export const setTutorMode = (mode: TutorMode) => {
    currentTutorMode = mode;
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('lwa:tutor-mode-changed'));
};

export const COURSE_LANGUAGES = [
    'English', 'Spanish', 'French', 'German', 'Portuguese',
    'Italian', 'Japanese', 'Korean', 'Chinese', 'Hindi', 'Arabic',
] as const;

let currentTutorLanguage = 'English';
export const getTutorLanguage = (): string => currentTutorLanguage;
export const setTutorLanguage = (lang: string) => {
    currentTutorLanguage = lang || 'English';
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('lwa:tutor-mode-changed'));
};

export interface HeatmapData {
    today: string;
    todayCount: number;
    activeDays: number;
    cells: { day: string; count: number }[];
}
export const getActivityHeatmap = (): Promise<HeatmapData> => apiFetch('/activity/heatmap');

export type PodcastStyle = 'deep_dive' | 'debate' | 'cram' | 'eli5';

export interface PodcastTurn {
    speaker: 'A' | 'B' | 'USER';
    text: string;
}

export interface AudioOverview {
    title: string;
    style?: PodcastStyle;
    turns: PodcastTurn[];
    voices: { A: string; B: string };
    availableVoices?: { id: string; name: string; accent: string }[];
    cached?: boolean;
}
export const getModuleAudioOverview = (
    planId: string,
    moduleId?: string,
    opts?: { style?: PodcastStyle; regenerate?: boolean },
): Promise<AudioOverview> => {
    const path = moduleId ? `/plans/${planId}/modules/${moduleId}/audio-overview` : `/plans/${planId}/audio-overview`;
    return apiFetch(path, { method: 'POST', body: JSON.stringify(opts || {}) });
};

export const askPodcastHosts = (
    planId: string,
    body: { title: string; turns: PodcastTurn[]; question: string },
): Promise<{ turns: { speaker: 'A' | 'B'; text: string }[] }> =>
    apiFetch(`/plans/${planId}/audio-overview/ask`, { method: 'POST', body: JSON.stringify(body) });

export interface ProjectLibraryItem {
    planId: string;
    planTitle: string;
    moduleId: string;
    moduleTitle: string;
    projectTitle: string;
    deliverable: string;
    submissionCount: number;
    lastSubmittedAt: number | null;
    verdict: string | null;
}
export const getProjectsLibrary = (): Promise<ProjectLibraryItem[]> => apiFetch('/projects');

export interface PodcastLibraryItem {
    cacheKey: string;
    planId: string;
    planTitle: string;
    moduleId?: string;
    moduleTitle: string;
    style: PodcastStyle;
    title: string;
    turnCount: number;
    createdAt: number;
    canDelete?: boolean;
}
export const getPodcastsLibrary = (): Promise<PodcastLibraryItem[]> => apiFetch('/podcasts');
export const deletePodcast = (cacheKey: string): Promise<void> =>
    apiFetch(`/podcasts/${encodeURIComponent(cacheKey)}`, { method: 'DELETE' });

export interface MarketplaceCourse {
    id: string;
    slug: string;
    title: string;
    topic: string;
    category: string;
    level: string;
    hours: number;
    summary: string;
    tags: string[];
    featured?: boolean;
    modulesCount: number;
    lessonsCount: number;
    quizCount: number;
    projectsCount: number;
    hasCode?: boolean;
    hasDiagrams?: boolean;
    modules: { title: string; lessonsCount: number }[];
    file: string;
    updatedAt: string;
}
export interface MarketplaceCatalog {
    version: number;
    generatedAt: string;
    totalCourses: number;
    targetCourses?: number;
    categories: { name: string; count: number }[];
    courses: MarketplaceCourse[];
}
export const getMarketplaceCatalog = (refresh = false): Promise<MarketplaceCatalog> =>
    apiFetch(refresh ? '/marketplace?refresh=1' : '/marketplace');
export const installMarketplaceCourse = (slug: string): Promise<{ planId: string }> =>
    apiFetch('/marketplace/install', { method: 'POST', body: JSON.stringify({ slug }) });

export interface UpdateStatus {
    repo: string;
    currentCommit: string;
    latestCommit: string;
    latestMessage: string;
    latestDate: string;
    latestRelease: string | null;
    updateAvailable: boolean;
    compareUrl: string;
    releaseUrl: string;
    webhookConfigured: boolean;
    updateCommand: string;
    checkedAt: number;
}
export const checkForUpdates = (refresh = false): Promise<UpdateStatus> =>
    apiFetch(refresh ? '/admin/updates?refresh=1' : '/admin/updates');
export const applyHostUpdate = (): Promise<{ ok: boolean; message: string }> =>
    apiFetch('/admin/updates/apply', { method: 'POST' });
export interface UpdateProgress {
    supported: true;
    state: 'idle' | 'running' | 'succeeded' | 'stopped' | 'rolled_back' | 'broken';
    step: number; // 0 downloading, then the steps of scripts/update.sh
    steps: { step: number; startedAt: number }[];
    lines: string[];
    message: string;
    problem?: string; // what went wrong, for lib/updateHelp.ts
    host?: { user: string; appDir: string; srcDir: string };
    updated: boolean; // a new version runs now (false when it was already the newest)
    startedAt: number;
    finishedAt: number;
    now: number; // the server's clock, for the times above
}
export const getUpdateProgress = (): Promise<UpdateProgress | { supported: false }> => apiFetch('/admin/updates/progress');

export const downloadModulePodcast = async (
    planId: string,
    moduleId: string | undefined,
    opts: { voiceA: string; voiceB: string; style?: PodcastStyle; includeMusic?: boolean; turns?: PodcastTurn[]; title?: string },
): Promise<{ blob: Blob; ext: 'mp3' | 'wav' }> => {
    const token = legacyToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const path = moduleId
        ? `${API_BASE_URL}/plans/${planId}/modules/${moduleId}/audio-overview/download`
        : `${API_BASE_URL}/plans/${planId}/audio-overview/download`;
    const res = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(opts),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new ApiError(res.status, err.message || 'Could not export podcast audio.');
    }
    const ct = res.headers.get('content-type') || '';
    return { blob: await res.blob(), ext: ct.includes('wav') ? 'wav' : 'mp3' };
};

export interface BrandingConfig {
    appName: string;
    tagline: string;
    logoUrl: string;      // versioned address of the uploaded logo, an old Logo URL setting, or ''
    logoDarkUrl: string;  // the dark-background version, or ''
    iconBackground: IconBackground;
}
export const DEFAULT_BRANDING: BrandingConfig = { appName: 'Learning with AI', tagline: '', logoUrl: '', logoDarkUrl: '', iconBackground: 'white' };
export const getBranding = async (): Promise<BrandingConfig> => {
    const res = await fetch(`${API_BASE_URL}/branding`, { credentials: 'same-origin' });
    if (!res.ok) return { ...DEFAULT_BRANDING };
    return { ...DEFAULT_BRANDING, ...(await res.json()) };
};
export const saveBranding = (input: { appName: string; tagline: string }): Promise<BrandingConfig> =>
    apiFetch('/admin/branding', { method: 'PUT', body: JSON.stringify(input) });
// PNG data URLs the browser drew from the admin's crop, at the sizes the server checks.
export interface BrandLogoUpload {
    logo: string;               // 512×512
    favicon: string;            // 64×64
    icon192: string;            // 192×192, background drawn in
    icon512: string;            // 512×512, background drawn in
    logoDark?: string | null;   // 512×512; left out keeps the stored one, null removes it
    iconBackground: IconBackground;
}
export const saveBrandLogo = (input: BrandLogoUpload): Promise<BrandingConfig> =>
    apiFetch('/admin/branding/logo', { method: 'PUT', body: JSON.stringify(input) });
export const deleteBrandLogo = (): Promise<BrandingConfig> => apiFetch('/admin/branding/logo', { method: 'DELETE' });

export interface LearnerActivity {
    id: string; name: string; email: string; isAdmin: boolean;
    activeDays: number; lessons: number; answers: number; correct: number;
}
export const getLearnerActivity = (): Promise<LearnerActivity[]> => apiFetch('/admin/cohorts/activity');
export interface CohortMemberProgress {
    userId: string;
    name: string;
    email: string;
    lessonsDone: number;
    lessonsTotal: number;
    percent: number | null;
    lastActivityAt: number | null;
    needsRetry: boolean;
    scormStatus: string | null;
    nextModule: { title: string; position: number; done: number; total: number; hasQuiz: boolean } | null;
    quizzesPassed: number;
    modulesTotal: number;
    avgScore: number | null;
    grade?: string | null;
    status: 'completed' | 'in_progress' | 'overdue' | 'not_started';
}
export interface CohortSummary {
    id: string;
    name: string;
    kind?: 'plan' | 'scorm';
    planId: string | null;
    scormPackageId?: string | null;
    planTitle: string;
    dueAt: number | null;
    createdAt: number;
    members: CohortMemberProgress[];
}
export const getCohorts = (): Promise<CohortSummary[]> => apiFetch('/admin/cohorts');
export const createCohort = (input: { name: string; planId?: string; scormPackageId?: string; dueAt?: number | null; memberIds: string[] }): Promise<{ id: string }> =>
    apiFetch('/admin/cohorts', { method: 'POST', body: JSON.stringify(input) });
export const createCustomLessonCohort = (input: {
    cohortName: string;
    lessonTitle: string;
    lessonSummary?: string;
    lessonBody: string;
    dueAt?: number | null;
    memberIds: string[];
    quizQuestions?: { question: string; options: string[]; correctAnswer: number; explanation?: string }[];
}): Promise<{ id: string; planId: string }> =>
    apiFetch('/admin/cohorts/custom-lesson', { method: 'POST', body: JSON.stringify(input) });
export interface GeneratedQuizQuestion {
    question: string;
    options: string[];
    correctOptionIndex: number;
    explanation: string;
}

export interface GeneratedCohortQuiz {
    title: string;
    summary: string;
    questions: GeneratedQuizQuestion[];
}

export interface CohortAnswerKey {
    cohortId: string;
    cohortName: string;
    planTitle: string;
    modules: { moduleTitle: string; questions: GeneratedQuizQuestion[] }[];
}

export const generateCohortQuiz = (input: {
    planId: string;
    questionCount: number;
    difficulty: 'beginner' | 'intermediate' | 'advanced';
    notes?: string;
}): Promise<GeneratedCohortQuiz> =>
    apiFetch('/admin/cohorts/generate-quiz', { method: 'POST', body: JSON.stringify(input) });

export const createQuizCohort = (input: {
    cohortName: string;
    quizTitle: string;
    quizSummary?: string;
    dueAt?: number | null;
    memberIds: string[];
    questions: GeneratedQuizQuestion[];
}): Promise<{ id: string; planId: string }> =>
    apiFetch('/admin/cohorts/quiz-cohort', { method: 'POST', body: JSON.stringify(input) });

export const getCohortAnswerKey = (cohortId: string): Promise<CohortAnswerKey> =>
    apiFetch(`/admin/cohorts/${encodeURIComponent(cohortId)}/answer-key`);

export const updateCohort = (id: string, input: { name?: string; dueAt?: number | null }): Promise<void> =>
    apiFetch(`/admin/cohorts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
export const addCohortMembers = (id: string, memberIds: string[]): Promise<{ added: number }> =>
    apiFetch(`/admin/cohorts/${encodeURIComponent(id)}/members`, { method: 'POST', body: JSON.stringify({ memberIds }) });
export const removeCohortMember = (id: string, userId: string): Promise<void> =>
    apiFetch(`/admin/cohorts/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' });
export const nudgeCohort = (id: string, input?: { userId?: string; message?: string }): Promise<{ sent: number }> =>
    apiFetch(`/admin/cohorts/${encodeURIComponent(id)}/nudge`, { method: 'POST', body: JSON.stringify(input || {}) });
export const deleteCohort = (id: string): Promise<void> => apiFetch(`/admin/cohorts/${id}`, { method: 'DELETE' });

// --- Enterprise Gradebook, xAPI & SCORM 1.2 ---
export interface GradebookWeights {
    quizWeight: number;
    lessonWeight: number;
    passThreshold: number;
}

export interface GradebookEntry {
    planId: string;
    planTitle: string;
    userId: string;
    userName: string;
    userEmail: string;
    cohortName: string | null;
    lessonsDone: number;
    lessonsTotal: number;
    lessonPercent: number;
    quizzesPassed: number;
    modulesTotal: number;
    avgQuizScore: number | null;
    autoScore: number;
    overrideScore: number | null;
    finalScore: number;
    letterGrade: string;
    status: 'passed' | 'in_progress' | 'failing' | 'not_started';
    feedback: string;
    updatedAt: number | null;
}

export interface GradebookSummary {
    weights: GradebookWeights;
    entries: GradebookEntry[];
    stats: {
        totalRecords: number;
        passedCount: number;
        avgFinalScore: number;
        overrideCount: number;
    };
}

export interface XapiConfig {
    enabled: boolean;
    endpoint: string;
    key: string;
    hasSecret: boolean;
}

export interface XapiStatementRow {
    id: string;
    userId: string;
    userName: string;
    verb: string;
    objectId: string;
    objectName: string;
    scoreRaw: number | null;
    scoreScaled: number | null;
    success: boolean | null;
    completion: boolean | null;
    forwarded: boolean;
    createdAt: number;
    statement: Record<string, unknown>;
}

export const getGradebook = (planId?: string): Promise<GradebookSummary> =>
    apiFetch(planId ? `/admin/gradebook?planId=${encodeURIComponent(planId)}` : '/admin/gradebook');

export const saveGradebookWeights = (input: { quizWeight: number; passThreshold: number }): Promise<GradebookWeights> =>
    apiFetch('/admin/gradebook/weights', { method: 'PUT', body: JSON.stringify(input) });

export const setGradeOverride = (input: {
    planId: string;
    userId: string;
    overrideScore: number | null;
    feedback: string;
}): Promise<void> =>
    apiFetch('/admin/gradebook/override', { method: 'PUT', body: JSON.stringify(input) });

export const getXapiConfig = (): Promise<XapiConfig> => apiFetch('/admin/xapi/config');

export const saveXapiConfig = (input: {
    enabled: boolean;
    endpoint: string;
    key: string;
    secret?: string;
}): Promise<XapiConfig> =>
    apiFetch('/admin/xapi/config', { method: 'PUT', body: JSON.stringify(input) });

export const testXapiConnection = (): Promise<{ ok: boolean; status?: number; message: string }> =>
    apiFetch('/admin/xapi/test', { method: 'POST' });

export const getXapiStatements = (limit = 100): Promise<XapiStatementRow[]> =>
    apiFetch(`/admin/xapi/statements?limit=${limit}`);

export const scorm12PlanUrl = (planId: string) => `${API_BASE_URL}/plans/${encodeURIComponent(planId)}/export/scorm12`;
export const adminScorm12Url = (planId: string) => `${API_BASE_URL}/admin/plans/${encodeURIComponent(planId)}/scorm12`;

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

export const getScormPackages = (): Promise<ScormPackageSummary[]> => apiFetch('/scorm');

export const uploadScormPackage = async (file: File): Promise<{ id: string; title: string; version: '1.2' | '2004'; launchFile: string; fileCount: number }> => {
    const res = await fetch(`${API_BASE_URL}/admin/scorm/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: {
            'Content-Type': 'application/zip',
            'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
    });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Upload failed (${res.status}).`);
    }
    return res.json();
};

export const deleteScormPackage = (id: string): Promise<void> =>
    apiFetch(`/admin/scorm/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const getScormCmi = (id: string): Promise<{ status: string; scoreRaw: number | null; cmi: Record<string, string> }> =>
    apiFetch(`/scorm/${encodeURIComponent(id)}/cmi`);

export const saveScormCmi = (id: string, cmi: Record<string, string>): Promise<{ status: string; scoreRaw: number | null }> =>
    apiFetch(`/scorm/${encodeURIComponent(id)}/cmi`, { method: 'PUT', body: JSON.stringify({ cmi }) });

export const scormContentUrl = (id: string, launchFile: string, launchTime: number) => {
    const path = launchFile.split(/[?#]/, 1)[0];
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    const url = new URL(`${API_BASE_URL}/scorm/${encodeURIComponent(id)}/content/${encoded}${launchFile.slice(path.length)}`, window.location.origin);
    url.searchParams.set('_lwa', String(launchTime));
    return url.href;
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

export const getScormResults = (id: string): Promise<ScormPackageResults> =>
    apiFetch(`/admin/scorm/${encodeURIComponent(id)}/results`);

export const scormResultsCsvUrl = (id: string) =>
    `${API_BASE_URL}/admin/scorm/${encodeURIComponent(id)}/results.csv`;

export const resetScormProgress = (id: string, userId: string): Promise<void> =>
    apiFetch(`/admin/scorm/${encodeURIComponent(id)}/progress/${encodeURIComponent(userId)}`, { method: 'DELETE' });

export const nudgeScormLearners = (id: string, userId?: string, message?: string): Promise<{ sent: number }> =>
    apiFetch(`/admin/scorm/${encodeURIComponent(id)}/nudge`, {
        method: 'POST',
        body: JSON.stringify({ userId, message }),
    });

export const aiChat = async (body: unknown, options?: { tutor?: boolean; signal?: AbortSignal }): Promise<ReadableStream<Uint8Array>> => {
    const session = sessionVersion;
    const token = legacyToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const payload = body && typeof body === 'object' ? { ...(body as Record<string, unknown>), mode: options?.tutor ? 'tutor' : currentTutorMode, language: currentTutorLanguage } : body;
    let response: Response;
    try {
        response = await fetch(`${API_BASE_URL}/ai/chat`, {
            signal: options?.signal,
            credentials: 'same-origin',
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
        });
    } catch {
        throw new ApiError(0, 'Could not reach the server. Check that the app is running.');
    }
    if (response.status === 401 && currentUser && session === sessionVersion) endSession();
    if (!response.ok || !response.body) {
        const err = await response.json().catch(() => ({}));
        throw new ApiError(response.status, err.message || 'The AI service is unavailable.');
    }
    return response.body;
};

export type LessonStreamPhase = 'analyzing' | 'researching' | 'outlining' | 'writing' | 'finalizing';

export type LessonStreamEvent =
    | { type: 'status'; phase: LessonStreamPhase; message: string; progress?: number }
    | { type: 'token'; text: string }
    | { type: 'done'; status: 'complete'; lessonId: string; partsCount: number; sourcesCount: number; referencesChecked: boolean }
    | { type: 'error'; message: string; code?: number; retryable?: boolean };

export const streamLessonGeneration = async (
    planId: string,
    lessonId: string,
    options: {
        refresh?: boolean;
        signal?: AbortSignal;
        onEvent: (event: LessonStreamEvent) => void;
    },
): Promise<void> => {
    const session = sessionVersion;
    const token = legacyToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'X-Timezone-Offset': String(new Date().getTimezoneOffset()),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    try {
        response = await fetch(
            `${API_BASE_URL}/plans/${encodeURIComponent(planId)}/lessons/${encodeURIComponent(lessonId)}/generate/stream`,
            {
                method: 'POST',
                credentials: 'same-origin',
                headers,
                body: JSON.stringify({ refresh: Boolean(options.refresh) }),
                signal: options.signal,
            },
        );
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        throw new ApiError(0, 'Could not reach the server. Check that the app is running.');
    }

    if (response.status === 401 && currentUser && session === sessionVersion) endSession();
    if (!response.ok || !response.body) {
        const err = await response.json().catch(() => ({}));
        const fallback = [502, 503, 504].includes(response.status)
            ? 'The app was restarting. Please try again in a few seconds.'
            : 'Could not start lesson generation.';
        throw new ApiError(response.status, err.message || fallback);
    }

    const parser = createSseParser(frame => {
        try {
            const parsed = JSON.parse(frame.data);
            if (!parsed || typeof parsed !== 'object') return;
            const type = typeof parsed.type === 'string' ? parsed.type : frame.event;
            if (type === 'status' || type === 'token' || type === 'done' || type === 'error') {
                options.onEvent({ ...parsed, type } as LessonStreamEvent);
            }
        } catch {
            // Ignore malformed SSE payload
        }
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let done = false;
    try {
        for (;;) {
            const step = await reader.read();
            done = step.done;
            if (done) break;
            parser.push(decoder.decode(step.value, { stream: true }));
        }
        const tail = decoder.decode();
        if (tail) parser.push(tail);
        parser.flush();
    } finally {
        if (!done) await reader.cancel().catch(() => undefined);
        reader.releaseLock();
    }
};

// --- Adaptive AI Teacher, Learning Analytics & Interactive Labs ---
export interface RemediationLesson {
    misconception: string;
    freshExplanation: string;
    workedExample: string;
    checkQuestion: string;
    options: string[];
    correctOptionIndex: number;
    checkExplanation: string;
}

export const remediateConcept = (input: {
    planTitle: string;
    moduleTitle: string;
    question: string;
    wrongAnswer?: string;
    rightAnswer: string;
    explanation?: string;
}): Promise<RemediationLesson> =>
    apiFetch('/learning/remediate', { method: 'POST', body: JSON.stringify(input) });

export interface NeedsWork {
    kind: 'practice' | 'quiz' | 'reread';
    planId: string; planTitle: string; moduleId: string; moduleTitle: string;
    lessonId: string | null; lessonTitle: string | null;
    missed: number; questions: number; lessons: number;
}
export interface CourseAnalytics extends Pick<GraphCourse, 'id' | 'title' | 'percent' | 'modules' | 'next'> {
    quizAvg: number | null;
    lastStudied: number | null;
}
export interface LearningAnalytics {
    overview: {
        reviewsAnswered: number;
        reviewsRight: number | null; // percent; null until a review has been answered
        quizzesTaken: number;
        quizAverage: number | null;
        activeDays30d: number;
        lessonsCompleted: number;
        modulesPassed: number;
        totalModules: number;
        dueQuestions: number;
        dueFlashcards: number;
    };
    weeks: { from: string; lessons: number; quizzes: number }[]; // the last one ends today
    upcoming: { now: number; laterToday: number; days: { day: string; due: number }[] };
    needsWork: NeedsWork[]; // most missed first
    courses: CourseAnalytics[]; // most recently studied first
    quizHistory: { moduleId: string; planId: string; moduleTitle: string; planTitle: string; score: number; passed: boolean; updatedAt: number }[];
}

export const getLearningAnalytics = (): Promise<LearningAnalytics> => apiFetch('/learning/analytics');

export interface InteractiveLab {
    title: string;
    instructions: string;
    html: string;
    cached?: boolean;
}

export const getLessonInteractiveLab = (planId: string, lessonId: string, regenerate = false): Promise<InteractiveLab> =>
    apiFetch(`/plans/${encodeURIComponent(planId)}/lessons/${encodeURIComponent(lessonId)}/lab`, {
        method: 'POST',
        body: JSON.stringify({ regenerate }),
    });

export interface ExplainerScene {
    title: string;
    narration: string;
    outline: string[];
    version: number;
    cached?: boolean;
}

export const getLessonExplainer = (planId: string, lessonId: string, regenerate = false): Promise<ExplainerScene> =>
    apiFetch(`/plans/${encodeURIComponent(planId)}/lessons/${encodeURIComponent(lessonId)}/explainer`, {
        method: 'POST',
        body: JSON.stringify({ regenerate }),
    });

// The version (when the scene was made) is in the URL so a regenerated scene never plays a cached old video.
export const getLessonExplainerVideo = (planId: string, lessonId: string, version: number, signal?: AbortSignal): Promise<Blob> =>
    apiFetch(`/plans/${encodeURIComponent(planId)}/lessons/${encodeURIComponent(lessonId)}/explainer/video?v=${encodeURIComponent(String(version))}`, { signal });

export interface StudyEntry {
    kind: 'lesson' | 'quiz';
    id: string | null; // null for a lesson that isn't written yet
    title: string; planId: string; moduleId: string; moduleTitle: string;
    estimated: boolean; // its module isn't written yet
    first: boolean; // the course's next step: the only one that is open now
    minutes: number;
    spend: number; // minutes on this day
    before: number; // minutes already spent on it on earlier days
}
export interface StudyDay { day: string; minutes: number; reviews: number; entries: StudyEntry[] }
export interface StudyCourse {
    id: string; title: string;
    target: string; // YYYY-MM-DD, or '' without one
    lessonsLeft: number; quizzesLeft: number; minutesLeft: number; estimated: boolean;
    finish: string | null; // null: over three years away, or no study time
    late: number; // days past the target
    moreTime: number[] | null; // the week that would meet it
}
export interface StudyPlan {
    today: string;
    week: number[]; // minutes, Monday first
    weekSaved: boolean;
    spent: number;
    reviewedToday: number;
    reviewsReady: number; // of today's, those that can be answered now
    done: { kind: 'lesson' | 'quiz'; planId: string; planTitle: string; title: string; minutes: number }[];
    days: StudyDay[]; // today, then every day with something on it
    courses: StudyCourse[];
    available: { id: string; title: string }[];
}

export const getStudyPlan = (): Promise<StudyPlan> => apiFetch('/planner');
export const saveStudyTime = (week: number[]): Promise<StudyPlan> => apiFetch('/planner/time', { method: 'PUT', body: JSON.stringify({ week }) });
export const saveStudyCourse = (planId: string, targetDate: string): Promise<StudyPlan> =>
    apiFetch(`/planner/courses/${encodeURIComponent(planId)}`, { method: 'PUT', body: JSON.stringify({ targetDate }) });
export const dropStudyCourse = (planId: string): Promise<StudyPlan> => apiFetch(`/planner/courses/${encodeURIComponent(planId)}`, { method: 'DELETE' });

export type NotificationKind = 'dm' | 'invitation' | 'forum_reply' | 'forum_mention' | 'forum_follow' | 'forum_request' | 'review' | 'weak_spots' | 'planner';
export interface AppNotification {
    id: string;
    kind: NotificationKind;
    title: string;
    body: string;
    to: string;
    createdAt: number;
    urgent?: boolean;
}
export const getNotifications = (): Promise<AppNotification[]> => apiFetch('/notifications');

// Phase 3: "What's Next?" Post-Course Skill Path recommendations.
export interface NextPathItem {
    kind: 'next_level' | 'specialization' | 'adjacent';
    title: string;
    topic: string;
    pitch: string;
    level: 'some' | 'experienced';
    depth: 'overview' | 'standard' | 'deep';
}
export const getNextPaths = (planId: string): Promise<{ paths: NextPathItem[] }> =>
    apiFetch(`/plans/${encodeURIComponent(planId)}/next-paths`, { method: 'POST', body: '{}' });

// Phase 4: Real-World Scenario / Roleplay Simulator.
export interface RoleplayTurn {
    role: 'user' | 'assistant';
    text: string;
}
export interface RoleplayDebrief {
    overallScore: number;
    summary: string;
    rubric: { dimension: string; score: number; note: string }[];
    strengths: string[];
    improvements: string[];
    flashcardSuggestion?: { front: string; back: string };
}
export const roleplayTurn = (
    planId: string,
    payload: { scenarioTitle: string; roleName: string; goal: string; turns: RoleplayTurn[] },
): Promise<{ reply: string; coachHint: string }> =>
    apiFetch(`/plans/${encodeURIComponent(planId)}/roleplay/turn`, { method: 'POST', body: JSON.stringify(payload) });

export const roleplayDebrief = (
    planId: string,
    payload: { scenarioTitle: string; roleName: string; goal: string; turns: RoleplayTurn[] },
): Promise<RoleplayDebrief> =>
    apiFetch(`/plans/${encodeURIComponent(planId)}/roleplay/debrief`, { method: 'POST', body: JSON.stringify(payload) });

// --- Inbox ---
export type InboxView = 'inbox' | 'unread' | 'starred' | 'sent' | 'archived';
export type InboxNoticeType = 'grade' | 'invitation' | 'cohort';
export interface InboxThread {
  id: string;
  kind: 'conversation' | 'notice';
  noticeType: InboxNoticeType | null;
  subject: string;
  planId: string | null;
  planTitle: string | null;
  link: string | null;
  lastMessageAt: number;
  snippet: string;
  from: { id: string | null; name: string; avatar: UserAvatar | null };
  with: { id: string; name: string; avatar: UserAvatar | null } | null;
  starred: boolean;
  archived: boolean;
  unread: boolean;
}
export interface InboxMessage { id: string; senderId: string | null; senderName: string; senderAvatar: UserAvatar | null; body: string; createdAt: number; mine: boolean }
export type InboxRecipients =
  | { learners: { id: string; name: string }[]; cohorts: { id: string; name: string }[]; courses: { id: string; title: string }[]; canStart: true; admins?: undefined }
  | { admins: { id: string; name: string; avatar: UserAvatar | null }[]; canStart: boolean; learners?: undefined };
export interface InboxCompose { to: { userId?: string; cohortId?: string; planId?: string }; planId?: string | null; subject: string; body: string }

const inboxQuery = (o: { view?: InboxView; planId?: string; q?: string; limit?: number; offset?: number }) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v).map(([k, v]) => [k, String(v)])).toString();
export const getInboxThreads = (o: { view?: InboxView; planId?: string; q?: string; limit?: number; offset?: number } = {}): Promise<InboxThread[]> => apiFetch(`/inbox/threads?${inboxQuery(o)}`);
export const getInboxThread = (id: string): Promise<{ thread: InboxThread; messages: InboxMessage[] }> => apiFetch(`/inbox/threads/${encodeURIComponent(id)}`);
export const startInboxConversation = (c: InboxCompose): Promise<{ threadIds: string[] }> => apiFetch('/inbox/threads', { method: 'POST', body: JSON.stringify(c) });
export const replyInbox = (id: string, body: string): Promise<{ id: string; createdAt: number }> =>
  apiFetch(`/inbox/threads/${encodeURIComponent(id)}/messages`, { method: 'POST', body: JSON.stringify({ body }) });
export const setInboxFlags = (id: string, flags: { starred?: boolean; archived?: boolean; unread?: boolean }): Promise<void> =>
  apiFetch(`/inbox/threads/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(flags) });
export const getInboxUnread = (kind?: 'conversation'): Promise<{ count: number }> => apiFetch(`/inbox/unread${kind ? `?kind=${kind}` : ''}`);
export const getInboxRecipients = (): Promise<InboxRecipients> => apiFetch('/inbox/recipients');
// Tell the sidebar, top bar and open Inbox that something changed.
export const inboxChanged = () => window.dispatchEvent(new Event('lwa:inbox-changed'));

// --- Admin Debug Logs & Live Telemetry ---
export type DebugLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type DebugLogSource = 'http' | 'client' | 'console' | 'error' | 'system' | 'ai' | 'db' | 'service';

export interface DebugLogEntry {
  id: number;
  ts: number;
  level: DebugLogLevel;
  source: DebugLogSource;
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  userId?: string;
  userEmail?: string;
  ip?: string;
  stack?: string;
  meta?: Record<string, unknown>;
}

export interface DebugLogCounts {
  byLevel: Record<DebugLogLevel, number>;
  bySource: Record<DebugLogSource, number>;
  total: number;
  capacity: number;
  subscribers: number;
}

export interface DebugTrafficMetrics {
  totalRequests: number;
  requestsPerMin: number;
  status: { s2xx: number; s3xx: number; s4xx: number; s5xx: number };
  slowCount: number;
  latencyMs: { avg: number; p50: number; p95: number; max: number };
}

export interface DebugLogsResponse {
  logs: DebugLogEntry[];
  counts: DebugLogCounts;
  metrics: DebugTrafficMetrics;
}

export interface DebugServiceProbe {
  id: string;
  name: string;
  url: string | null;
  status: 'healthy' | 'degraded' | 'offline' | 'unconfigured';
  latencyMs: number | null;
  httpStatus?: number;
  detail?: string;
  version?: string;
  activeJobs?: number;
}

export interface DebugDiagnostics {
  timestamp: number;
  runtime: {
    nodeVersion: string;
    platform: string;
    pid: number;
    uptimeSeconds: number;
    startedAt: number;
    eventLoopLagMs: number;
    loadAvg: number[];
    cpuCount: number;
    memory: {
      rssBytes: number;
      heapUsedBytes: number;
      heapTotalBytes: number;
      externalBytes: number;
    };
  };
  services: DebugServiceProbe[];
  metrics: DebugTrafficMetrics;
  logs: DebugLogCounts;
  environment: {
    nodeEnv: string;
    appUrl: string;
    signupMode: string;
    demoMode: boolean;
    aiDailyLimitPerUserUsd: number;
    aiDailyLimitTotalUsd: number;
    claudeModelMain: string;
    claudeModelFast: string;
    jwtConfigured: boolean;
    envApiKeySet: boolean;
  };
}

export const getAdminDebugLogs = (params: {
  level?: string;
  source?: string;
  q?: string;
  status?: string;
  minDuration?: number;
  limit?: number;
  hidePolls?: boolean;
} = {}): Promise<DebugLogsResponse> => {
  const qs = new URLSearchParams();
  if (params.level && params.level !== 'all') qs.set('level', params.level);
  if (params.source && params.source !== 'all') qs.set('source', params.source);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.minDuration) qs.set('minDuration', String(params.minDuration));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.hidePolls) qs.set('hidePolls', '1');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/admin/debug/logs${suffix}`);
};

export const getAdminDebugDiagnostics = (): Promise<DebugDiagnostics> =>
  apiFetch('/admin/debug/diagnostics');

export const emitAdminDebugTestLog = (level: DebugLogLevel, message?: string): Promise<DebugLogEntry> =>
  apiFetch('/admin/debug/test', { method: 'POST', body: JSON.stringify({ level, message }) });

export const clearAdminDebugLogs = (): Promise<DebugLogsResponse> =>
  apiFetch('/admin/debug/logs', { method: 'DELETE' });
