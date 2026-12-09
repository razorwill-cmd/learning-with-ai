import React from 'react';
import { MessageCircleDashed } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';

const IDEAS = ['Explain this more simply', 'Give me another example', 'Ask me a question about this', 'Why does this matter?'];

// The tutor before the first question: shadcn's Empty, as the shadcn chat demo opens, with a few starters when a
// lesson is open.
export const TutorIntro: React.FC<{ subject: string | null; onAsk: (text: string) => void }> = ({ subject, onAsk }) => (
  <Empty className="h-full">
    <EmptyHeader>
      <EmptyMedia variant="icon"><MessageCircleDashed /></EmptyMedia>
      <EmptyTitle className="text-base">{subject ? 'Ask about this lesson' : 'Ask about anything you are studying'}</EmptyTitle>
      <EmptyDescription>{subject ? `The tutor can see "${subject}".` : 'Open a lesson and the tutor will know what you are reading.'}</EmptyDescription>
    </EmptyHeader>
    {subject && (
      <EmptyContent className="max-w-md flex-row flex-wrap justify-center">
        {IDEAS.map(i => <Button key={i} variant="outline" size="sm" className="rounded-full" type="button" onClick={() => onAsk(i)}>{i}</Button>)}
      </EmptyContent>
    )}
  </Empty>
);
