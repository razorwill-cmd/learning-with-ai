import { useEffect, useSyncExternalStore } from 'react';
import * as db from '../services/db';

// The signed-in person's SCORM courses, shared by the SCORM Courses page, the sidebar and the dashboard: one fetch
// at a time, every user of it updated together, and nothing kept from someone who signed in before them.
const CHANGED = 'lwa:scorm-changed';

type State = { userId: string; courses: db.ScormPackageSummary[]; loaded: boolean };
let state: State = { userId: '', courses: [], loaded: false };
let inFlight = false;
let again = false;
let generation = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

/** Fetches the list for `userId` unless it is already there (`fresh`: fetch anyway, after any fetch in flight). A
 *  failed fetch keeps the list it had; either way the list counts as loaded once tried. */
const load = (userId: string, fresh = false) => {
  if (!userId) return;
  if (state.userId !== userId) {
    state = { userId, courses: [], loaded: false };
    generation++;
    inFlight = again = false;
    emit();
  }
  if (inFlight) {
    again ||= fresh;
    return;
  }
  if (state.loaded && !fresh) return;
  inFlight = true;
  const gen = generation;
  const done = (courses?: db.ScormPackageSummary[]) => {
    if (gen !== generation) return;
    state = { ...state, courses: courses ?? state.courses, loaded: true };
    inFlight = false;
    emit();
    if (again) {
      again = false;
      load(userId, true);
    }
  };
  db.getScormPackages().then(done, () => done());
};

const onWindowChange = () => load(state.userId, true);
const subscribe = (listener: () => void) => {
  if (!listeners.size) {
    window.addEventListener('lwa:features-changed', onWindowChange);
    window.addEventListener(CHANGED, onWindowChange);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener('lwa:features-changed', onWindowChange);
      window.removeEventListener(CHANGED, onWindowChange);
    }
  };
};

/** Tells every user of the list that SCORM progress or courses changed (it is fetched again). */
export const notifyScormChanged = (): void => {
  window.dispatchEvent(new Event(CHANGED));
};

export const useScormCourses = (userId: string): { courses: db.ScormPackageSummary[]; loaded: boolean; reload: () => void } => {
  const snap = useSyncExternalStore(subscribe, () => state);
  useEffect(() => load(userId), [userId]);
  const mine = snap.userId === userId;
  return { courses: mine ? snap.courses : [], loaded: mine && snap.loaded, reload: () => load(userId, true) };
};
