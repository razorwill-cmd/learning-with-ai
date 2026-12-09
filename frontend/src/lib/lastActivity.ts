interface LastActivity { planId?: string; lessonId?: string; legacy?: boolean }

export function lastActivity(userId: string): LastActivity {
  try {
    const current = localStorage.getItem(`lwa:last-activity:${userId}`);
    const record = JSON.parse(current ?? localStorage.getItem('lwa:last-activity') ?? '{}');
    if (typeof record?.planId === 'string') {
      return { planId: record.planId, lessonId: record.lessonId, legacy: current === null };
    }
  } catch { /* Storage is optional. */ }
  return {};
}

export function rememberActivity(userId: string, planId: string, lessonId?: string) {
  try {
    const previous = lastActivity(userId);
    const lesson = lessonId ?? (previous.planId === planId ? previous.lessonId : undefined);
    localStorage.setItem(`lwa:last-activity:${userId}`, JSON.stringify({ planId, lessonId: lesson }));
  } catch { /* The lesson can still be opened without storage. */ }
}
