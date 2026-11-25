type Vote = 'up' | 'down';
interface Votable { upvotes?: number; downvotes?: number; userVotes?: { [userId: string]: Vote } }

// Same rules as the server: voting the same way twice removes the vote. Never changes its input.
export const applyVote = <T extends Votable>(item: T, userId: string, vote: Vote): T => {
  const userVotes = { ...(item.userVotes || {}) };
  let { upvotes = 0, downvotes = 0 } = item;
  const before = userVotes[userId];
  if (before === 'up') upvotes--;
  if (before === 'down') downvotes--;
  if (before === vote) delete userVotes[userId];
  else {
    userVotes[userId] = vote;
    if (vote === 'up') upvotes++; else downvotes++;
  }
  return { ...item, upvotes, downvotes, userVotes };
};
