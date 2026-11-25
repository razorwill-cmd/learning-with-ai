import React from 'react';

const IDEAS = ['Explain this more simply', 'Give me another example', 'Ask me a question about this', 'Why does this matter?'];

export const TutorIntro: React.FC<{ subject: string | null; onAsk: (text: string) => void }> = ({ subject, onAsk }) => (
  <div className="px-4 py-10 text-center">
    <p className="text-xl font-medium">{subject ? 'Ask about this lesson' : 'Ask about anything you are studying'}</p>
    <p className="mt-2 text-brand-text-muted">{subject ? `The tutor can see "${subject}".` : 'Open a lesson and the tutor will know what you are reading.'}</p>
    {subject && <div className="mt-5 flex flex-wrap justify-center gap-2">{IDEAS.map(i => <button key={i} type="button" onClick={() => onAsk(i)} className="btn-quiet px-4 py-2">{i}</button>)}</div>}
  </div>
);
