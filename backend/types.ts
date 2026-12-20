

export type UserAvatar = 'avatar01' | 'avatar02' | 'avatar03' | 'avatar04' | 'avatar05' | 'avatar06' | 'avatar07' | 'avatar08' | 'avatar09' | 'avatar10' | 'avatar11' | 'avatar12';
export type DefaultTheme = 'light' | 'dark' | 'mixed' | 'system'; // 'system': not chosen yet
export interface Privacy { nameSearch: 'everyone' | 'nobody'; emailSearch: 'everyone' | 'nobody'; invites: 'everyone' | 'nobody'; emailHint: boolean }
export type Accent = 'blue' | 'indigo' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'graphite'; // keep in step with frontend/src/lib/theme.ts
export type Theme = 'light' | 'dark';

export interface AppUser {
  id: string;
  email: string;
  name: string;
  username?: string | null;
  avatar: UserAvatar;
  defaultTheme: DefaultTheme;
  accent?: Accent | null; // null: not chosen yet
  model: string;
  password_plaintext?: string;
  currentPassword?: string;
  passwordHash?: string;
  isAdmin?: boolean;
  privacy?: Privacy;
  tokenVersion?: number;
}

export interface Session {
    user: AppUser;
    token: string; 
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
}

export interface Source { title: string; url: string }

export interface Lesson {
  id: string;
  sources?: Source[];
  checkedAt?: number; // when the sources were looked up
  canRestore?: boolean; // an earlier version is kept
  referencesChecked?: boolean; // its page references were compared with the learner's own book
  title: string;
  description: string;
  concepts: string[];
  completed: boolean;
  contentParts?: FormattedCodePart[];
  exercises?: FormattedCodePart[];
  hasContent?: boolean; // present on summary plan payloads where contentParts is omitted
}

export interface Module {
  id: string;
  title:string;
  description: string;
  lessons: Lesson[];
  quiz?: QuizQuestion[];
  quizCount?: number; // present on summary plan payloads where quiz is omitted
  project?: any;
  quizPassed?: boolean;
  quizScore?: number;
}

export interface PlanPreferences {
  level: 'new' | 'some' | 'experienced';
  minutes: 10 | 20 | 40;
  depth: 'overview' | 'standard' | 'deep';
  goal: string;
}

export interface PlanCohortInfo {
  id: string;
  name: string;
  dueAt: number | null;
  addedAt: number;
  assignedByName: string;
  memberCount: number;
}

export interface LearningPlan {
  id: string;
  ownerId: string;
  topic: string;
  title: string;
  modules: Module[];
  chatPersona?: string;
  preferences?: PlanPreferences;
  useSources: boolean;
  autoWrite: boolean; // write one lesson ahead in the background
  isCollaborative: boolean;
  collaborators: string[]; // Array of user IDs
  summary?: boolean; // true when lesson bodies and quizzes were omitted
  cohort?: PlanCohortInfo;
}

export interface Invitation {
  id: string;
  planId: string;
  inviterId: string;
  inviteeEmail: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
  // Joined data
  planTitle?: string;
  inviterName?: string;
}


export interface Note {
  id: string;
  userId: string;
  title: string;
  content: string;
  createdAt: number;
}

export interface ForumPost {
  id: string;
  userId: string;
  userName: string;
  userAvatar: UserAvatar;
  title: string;
  content: string;
  createdAt: number;
  commentCount: number;
  upvotes: number;
  downvotes: number;
  userVotes: { [userId: string]: 'up' | 'down' };
}

export type RequestKind = 'module' | 'feature' | 'improvement';
export type RequestStatus = 'open' | 'planned' | 'in-progress' | 'released' | 'not-planned';
export interface RequestInfo {
  kind?: RequestKind;
  title?: string;
  parentId?: string;
  status?: RequestStatus;
  response?: string;
  updatedAt?: number;
}

export interface ForumComment {
  requestInfo?: RequestInfo;
  id: string;
  postId: string;
  userId: string;
  userName: string;
  userAvatar: UserAvatar;
  content: string;
  createdAt: number;
  upvotes: number;
  downvotes: number;
  userVotes: { [userId: string]: 'up' | 'down' };
  sharedPlanTitle?: string;
  sharedPlanDescription?: string;
  sharedPlanTopic?: string;
  sharedAsCopy?: boolean; // shared as a copy of the course (not only its topic)
  sharedPlanToken?: string | null; // that course's Share link now; null while it is off
  isPlanOfTheWeek?: boolean;
}

export interface FormattedCodePart {
  sources?: number[]; // 1-based, into the lesson's sources
  type: 'explanation' | 'code' | 'exercise' | 'diagram' | 'image' | 'video';
  caption?: string; // diagrams
  image?: { src: string; caption: string; article: string; page: string }; // src: a Wikipedia picture URL (upload. or thumb.wikimedia.org)
  video?: { id: string; title: string; channel: string }; // a YouTube video id
  content?: string;
  header?: string;
  language?: string;
  exerciseType?: 'multiple-choice' | 'fill-in-the-blank';
  question?: string;
  options?: string[];
}

export interface ExportData {
    exportedAt: string;
    user: Omit<AppUser, 'id' | 'email' | 'model' | 'isAdmin' | 'passwordHash'>;
    plans: LearningPlan[];
}

export interface LiveChatMessage {
  id: string;
  channel?: string;
  userId: string;
  userName: string;
  userAvatar: UserAvatar;
  content: string;
  createdAt: number;
}

export interface ChatMember {
  id: string;
  displayName: string;
  avatar: UserAvatar;
  isAdmin: boolean;
  unreadCount: number;
  lastMessageAt: number | null;
  lastMessagePreview: string | null;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  senderName: string;
  senderAvatar: UserAvatar;
  content: string;
  createdAt: number;
  readAt: number | null;
}