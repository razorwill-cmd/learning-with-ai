import type { UpdateProgress } from '../services/db';

// How to solve the problems an update can run into. The codes come from problem_of() in scripts/updater.py and from
// the update routes in backend/routes/admin.ts; a code without an entry here just shows its message.
export interface UpdateHelp { why: string; steps: { text: string; command?: string }[] }

export const updateHelp = ({ problem, host }: Pick<UpdateProgress, 'problem' | 'host'>): UpdateHelp | null => {
  const user = host?.user || '$USER';
  const app = host?.appDir || 'the app’s folder';
  const src = host?.srcDir || 'the folder you installed from GitHub';
  const inApp = (rest: string) => (host?.appDir ? `docker compose --project-directory '${app}' ${rest}` : `docker compose ${rest}`);
  const inSrc = (rest: string) => (host?.srcDir ? `git -C '${src}' ${rest}` : `git ${rest}`);
  const again = { text: 'Then try the update again.' };

  switch (problem) {
    case 'docker_stale_login':
      return {
        why: `The account ${user} may use Docker, but the updater was started from a login that is older than that permission.`,
        steps: [{ text: 'Restart the server, so the updater starts with the new permission. The app comes back by itself.', command: 'sudo reboot' }, again],
      };
    case 'docker_permission':
      return {
        why: `The updater runs as ${user}, and that account isn’t allowed to use Docker.`,
        steps: [
          { text: 'Give the account access. Only do this for an account you trust: Docker access is as powerful as administrator access.', command: `sudo usermod -aG docker ${user}` },
          { text: 'Restart the server, so the permission takes effect.', command: 'sudo reboot' },
          again,
        ],
      };
    case 'docker_down':
      return { why: 'Docker isn’t running on the server, or the updater can’t find it.', steps: [{ text: 'Start Docker (on a Mac or Windows, open Docker Desktop).', command: 'sudo systemctl start docker' }, again] };
    case 'docker_missing':
      return { why: 'The updater can’t find the docker command.', steps: [{ text: 'Check that Docker is installed, and that the updater’s service has its folder in PATH.', command: 'command -v docker' }, again] };
    case 'app_stopped':
      return {
        why: `The updater didn’t find the app running from ${app}.`,
        steps: [
          { text: 'See what is running, and from which folder.', command: 'docker compose ls' },
          { text: 'If that is another folder, set UPDATER_APP_DIR to it in the updater’s service. Otherwise start the app.', command: inApp('up -d') },
          again,
        ],
      };
    case 'local_changes':
      return {
        why: `The code in ${src} was changed on the server, so the new version can’t be put on top of it.`,
        steps: [
          { text: 'See what is different.', command: inSrc('status') },
          { text: 'Set your changes aside. They are kept, and “git stash pop” brings them back.', command: inSrc('stash') },
          { text: 'If it says you are on another branch, go back to the main one.', command: inSrc('switch main') },
          again,
        ],
      };
    case 'github_unreachable':
      return { why: 'The server couldn’t reach GitHub.', steps: [{ text: 'Check the server’s internet connection, and that GitHub answers.', command: inSrc('ls-remote origin main') }, again] };
    case 'github_access':
      return { why: 'GitHub didn’t let the server download the code.', steps: [{ text: 'Run this as the same account as the updater. It shows what GitHub answers.', command: inSrc('fetch') }, again] };
    case 'already_running':
      return { why: 'Another update or rollback is running, perhaps from a terminal.', steps: [{ text: 'Wait a few minutes for it to finish, then try again.' }] };
    case 'disk_full':
      return {
        why: 'The server’s disk is full.',
        steps: [
          { text: 'See how much room is left.', command: 'df -h' },
          { text: 'Remove Docker’s leftovers from earlier builds. The app and its data stay.', command: 'docker builder prune' },
          again,
        ],
      };
    case 'backup_failed':
      return { why: 'The database couldn’t be backed up, so the update didn’t go on.', steps: [{ text: 'See what the database says.', command: inApp('logs --tail 50 db') }, again] };
    case 'build_failed':
      return { why: 'The new version couldn’t be built. Often a download failed along the way.', steps: [{ text: 'Try again in a few minutes.' }, { text: 'If it fails again, open Show details: the last lines say what went wrong.' }] };
    case 'unhealthy':
      return { why: 'The new version didn’t work here, so the old one runs again. Your data is kept.', steps: [{ text: 'Open Show details: the failed version’s last lines say why.' }, { text: 'If compose.yaml or .env.example changed in this version, bring your own files up to date, then try again.' }] };
    case 'switch_back_failed':
      return {
        why: 'Neither the new nor the old version came up.',
        steps: [
          { text: 'See what the app says.', command: inApp('logs --tail 50 backend') },
          { text: 'Try to start it again.', command: inApp('up -d') },
          { text: 'The database was backed up before the update. Show details says where.' },
        ],
      };
    case 'updater_unreachable':
      return {
        why: 'The app couldn’t reach the updater on the server.',
        steps: [
          { text: 'Check that the updater is running.', command: 'systemctl --user status lwa-updater' },
          { text: 'If it isn’t, start it.', command: 'systemctl --user restart lwa-updater' },
          { text: 'If it is, check that UPDATE_WEBHOOK_URL in .env has its address and port, and that a firewall doesn’t block it.' },
          again,
        ],
      };
    case 'updater_token':
      return {
        why: 'The app and the updater have different tokens.',
        steps: [
          { text: 'Put the same UPDATE_WEBHOOK_TOKEN in the app’s .env and in the updater’s service.' },
          { text: 'Restart the updater.', command: 'systemctl --user restart lwa-updater' },
          { text: 'Load the .env into the app, from the app’s folder.', command: 'docker compose up -d backend' },
          again,
        ],
      };
    default:
      return null;
  }
};
