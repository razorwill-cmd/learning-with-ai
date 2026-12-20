import { useState } from 'react';
import { Bell, BellRing, Bookmark, BookmarkCheck } from 'lucide-react';
import type { Forum } from '../hooks/useForum';
import { emptyMark, type Mark } from '../lib/communityHub';
import { Button } from './ui/button';

export function CommunityActions({ forum, id }: { forum: Forum; id: string }) {
  const [busy, setBusy] = useState(false);
  const mark = forum.hub.marks[id] || emptyMark;
  const toggle = async (key: keyof Mark) => {
    setBusy(true);
    await forum.setMark(id, key, !mark[key]);
    setBusy(false);
  };
  const disabled = busy || forum.hubError || forum.listState === 'loading';
  return <div className="flex flex-wrap items-center gap-1">
    <Button size="sm" variant={mark.saved ? 'secondary' : 'ghost'} disabled={disabled} aria-pressed={mark.saved}
      onClick={() => void toggle('saved')} title={mark.saved ? 'Remove bookmark' : 'Save this discussion'}>
      {mark.saved ? <BookmarkCheck /> : <Bookmark />}{mark.saved ? 'Saved' : 'Save'}
    </Button>
    <Button size="sm" variant={mark.following ? 'secondary' : 'ghost'} disabled={disabled} aria-pressed={mark.following}
      onClick={() => void toggle('following')} title={mark.following ? 'Stop following' : 'Get alerts for new replies'}>
      {mark.following ? <BellRing /> : <Bell />}{mark.following ? 'Following' : 'Follow'}
    </Button>
  </div>;
}
