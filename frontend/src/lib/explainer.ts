// Availability check for the optional explainer video renderer (explainer/, compose profile "explainer").
// Cached per page session so LessonView only shows the Explainer button when the renderer is running.
let cachedStatus: Promise<boolean> | null = null;

export const explainerAvailable = (): Promise<boolean> => {
  if (!cachedStatus) {
    cachedStatus = fetch('/api/explainer/status', { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => Boolean(j?.available))
      .catch(() => false);
  }
  return cachedStatus;
};
