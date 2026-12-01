import { notify } from '../components/Toast';
// Runs an action and tells the user if it fails. Returns whether it worked.
export const attempt = async (what: string, action: () => Promise<unknown>): Promise<boolean> => {
  try {
    await action();
    return true;
  } catch (error) {
    console.error(`${what} failed`, error);
    notify(messageOf(error, 'Something went wrong. Please try again.'));
    return false;
  }
};

export const messageOf = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;
