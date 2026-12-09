import React, { useState } from 'react';
import type { ForumComment } from '../types';
import { Button } from '@/src/components/ui/button';

// What a learner can do with a course someone shared in the Forum: copy it (the lessons already written, no AI, and
// it starts locked like any new course), or, for older shares and while its Share link is off, have the AI build a
// course from its topic.
export const SharedCourseAction: React.FC<{
  comment: ForumComment;
  onCopy: (token: string) => Promise<void>;
  onBuild: (topic: string) => void;
  className?: string;
}> = ({ comment, onCopy, onBuild, className = '' }) => {
  const [copying, setCopying] = useState(false);
  const token = comment.sharedPlanToken;
  const topic = comment.sharedPlanTopic;

  if (token) {
    const copy = async () => {
      if (copying) return;
      setCopying(true);
      try {
        await onCopy(token);
      } finally {
        setCopying(false);
      }
    };
    return (
      <div className={className}>
        <Button className="px-4 py-1.5 text-xs" type="button" onClick={copy} disabled={copying}>
          {copying ? 'Copying…' : 'Copy this course'}
        </Button>
      </div>
    );
  }
  if (comment.sharedAsCopy) {
    return (
      <div className={className}>
        <p className="text-xs text-brand-text-muted">This course is no longer shared.</p>
        {topic && (
          <Button variant="outline" className="mt-2 px-4 py-1.5 text-xs" type="button" onClick={() => onBuild(topic)}>
            Build with AI from its topic
          </Button>
        )}
      </div>
    );
  }
  return topic ? (
    <div className={className}>
      <Button className="px-4 py-1.5 text-xs" type="button" onClick={() => onBuild(topic)}>
        Build this plan
      </Button>
    </div>
  ) : null;
};
