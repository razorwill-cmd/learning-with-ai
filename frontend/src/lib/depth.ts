// Availability check for the optional 3D Depth Explorer (depth/, compose profile "depth").
// Cached per page session so LessonImage can show/hide the "View in 3D" button without extra requests.
let cachedStatus: Promise<boolean> | null = null;

export const depthAvailable = (): Promise<boolean> => {
  if (!cachedStatus) {
    cachedStatus = fetch('/api/depth/status', { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => Boolean(j?.available))
      .catch(() => false);
  }
  return cachedStatus;
};

export const webglSupported = (): boolean => {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch {
    return false;
  }
};
