
import React, { useState } from 'react';
import { FormattedCodePart, ExerciseFeedback } from '../types';
import { checkExerciseAnswer } from '../services/aiService';
import { LoadingSpinner } from './LoadingSpinner';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';

interface InteractiveExerciseProps {
  part: FormattedCodePart;
  model: string;
}

export const InteractiveExercise: React.FC<InteractiveExerciseProps> = ({ part, model }) => {
  const [userAnswer, setUserAnswer] = useState('');
  const [feedback, setFeedback] = useState<ExerciseFeedback | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(false);

  const handleCheckAnswer = async () => {
    if (!userAnswer.trim()) return;
    setIsChecking(true);
    setFeedback(null);
    setError('');
    const result = await checkExerciseAnswer(part, userAnswer, model);
    setIsChecking(false);
    if (!result) { setError('Your answer could not be checked. Please try again.'); return; }
    setFeedback(result);
    setIsAnswered(true);
  };

  const getOptionClasses = (option: string) => {
    const baseClasses = 'w-full rounded-lg border p-3.5 text-left text-[15px] transition';
    
    if (!isAnswered) {
        if (userAnswer === option) {
            return `${baseClasses} bg-brand-gold/20 border-brand-gold`;
        }
        return `${baseClasses} bg-brand-text/[.04] border-brand-border hover:border-brand-text/40 hover:bg-brand-text/[.07]`;
    }
    
    if (option === userAnswer) {
       return feedback?.isCorrect 
        ? `${baseClasses} bg-brand-good/20 border-brand-good text-brand-good`
        : `${baseClasses} bg-brand-bad/20 border-brand-bad text-brand-bad`;
    }
    
    return `${baseClasses} bg-brand-text/[.04] border-brand-border opacity-60`;
  }


  const renderInput = () => {
    if (part.exerciseType === 'multiple-choice' && part.options && part.options.length > 1) {
      return (
        <div className="space-y-3 mt-4">
          {part.options?.map((option, index) => (
            <button
              key={index}
              onClick={() => !isAnswered && setUserAnswer(option)}
              className={getOptionClasses(option)}
              disabled={isAnswered || isChecking}
            >
              <span className="font-medium">{option}</span>
            </button>
          ))}
        </div>
      );
    }
      return (
        <Input className="mt-4"
          type="text"
          value={userAnswer}
          onChange={(e) => setUserAnswer(e.target.value)}
          placeholder="Type your answer here..."
          disabled={isAnswered}
        />
      );
  };

  return (
    <div className="my-4 rounded-xl border border-brand-border bg-brand-well p-6">
      <p className="text-lg font-semibold">{part.question}</p>

      {renderInput()}
      
      <div className="mt-4 flex flex-col items-end">
        {error && <Alert variant="destructive" className="mb-3 w-full"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
        {!isAnswered && (
            <Button variant="outline"
                onClick={handleCheckAnswer}
                disabled={!userAnswer.trim() || isChecking}
            >
            {isChecking ? 'Checking...' : 'Check answer'}
            </Button>
        )}

        {isChecking && (
            <div className="w-full flex justify-center mt-4">
                 <LoadingSpinner />
            </div>
        )}

        {isAnswered && feedback && !feedback.isCorrect && <Button variant="outline" onClick={() => { setIsAnswered(false); setFeedback(null); setUserAnswer(''); }}>Try again</Button>}
        {feedback && isAnswered && (
          <div className="mt-4 w-full inset-card">
            <div className="flex items-center mb-2">
              {feedback.isCorrect ? (
                <CheckIcon className="w-5 h-5 text-brand-good mr-2" />
              ) : (
                <XMarkIcon className="w-5 h-5 text-brand-bad mr-2" />
              )}
              <h3 className="font-semibold text-brand-text">{feedback.isCorrect ? 'Correct!' : 'Not quite...'}</h3>
            </div>
            <p className="text-brand-text-muted text-sm">{feedback.explanation}</p>
          </div>
        )}
      </div>
    </div>
  );
};
