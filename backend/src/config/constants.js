// Бағдарлама бойынша ортақ тұрақтылар.
export const AI_TASKS = new Set(['chat', 'coach', 'debate', 'essay', 'explain']);
export const AI_MAX_PROMPT = 5000;
export const AI_RATE_MAX = 8;            // бір минутта
export const AI_RATE_WINDOW = 60 * 1000;
export const BODY_LIMIT = 5 * 1024 * 1024;
export const DAILY_XP_CAP = 150;
export const XP_PER_CORRECT = 5;
export const DAILY_TASK_XP = 8;
export const WEEKLY_CHALLENGE_XP = 100;
export const REFERRAL_XP = 50;
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const COOKIE_NAME = 'sheshen_session';
export const MAX_CHATS = 30;
export const MAX_CHAT_MESSAGES = 100;
export const MAX_CHAT_MESSAGE_LEN = 5000;
export const MAX_COMPLETED = 200;
export const MAX_SAVED_WORDS = 200;
export const COMPLETED_RETENTION_DAYS = 90;
export const TIME_ZONE = 'Asia/Almaty';

// Spaced repetition: кезеңдер (күнмен).
export const REVIEW_INTERVALS = [1, 3, 7, 14];
export const REVIEW_MAX_STEP = 4;

// Мұғалім рөлдері.
export const ROLES = ['student', 'teacher', 'admin'];
