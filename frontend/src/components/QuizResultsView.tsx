import React, { useState } from 'react';
import { PageHeader } from './Page';
import { ScoreGauge } from './Gauges';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { Module } from '../types';
import { RepeatIcon } from './icons/RepeatIcon';
import { RemediationCard } from './RemediationCard';

interface QuizResultsViewProps {
  waitingFor: string; // why Continue has to wait, or empty
  module: Module;
  userAnswers: number[];
  onContinue: () => void;
  onRetakeQuiz: () => void;
  onBackToPlan: () => void;
}

type ReviewFilter = 'missed' | 'all' | 'correct';

export const QuizResultsView: React.FC<QuizResultsViewProps> = ({
  waitingFor,
  module,
  userAnswers,
  onContinue,
  onRetakeQuiz,
  onBackToPlan,
}) => {
  const quiz = module.quiz || [];
  const items = quiz.map((q, i) => {
    const userAnswerIndex = userAnswers[i];
    const isCorrect = userAnswerIndex === q.correctOptionIndex;
    return { ...q, index: i, userAnswerIndex, isCorrect };
  });

  const correctAnswersCount = items.filter(x => x.isCorrect).length;
  const incorrectQuestions = items.filter(x => !x.isCorrect);
  const passed = quiz.length > 0 && correctAnswersCount / quiz.length >= 0.7;
  const score = quiz.length ? Math.round((correctAnswersCount / quiz.length) * 100) : 0;

  const [filter, setFilter] = useState<ReviewFilter>(incorrectQuestions.length > 0 ? 'missed' : 'all');

  const visible =
    filter === 'missed'
      ? incorrectQuestions
      : filter === 'correct'
      ? items.filter(x => x.isCorrect)
      : items;

  const tabClass = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
      active
        ? 'border-brand-accent bg-brand-accent/15 text-brand-text'
        : 'border-brand-border text-brand-text-muted hover:border-brand-text/40 hover:text-brand-text'
    }`;

  return (
    <div className="page">
      <PageHeader title={passed ? 'You passed' : 'Not yet'} intro={module.title} onBack={onBackToPlan} />
      <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="card p-5 text-center lg:sticky lg:top-0">
          <ScoreGauge value={score} />
          <p className="mt-2 font-medium">{correctAnswersCount} of {quiz.length} correct</p>
          <p className="mt-1 text-sm text-brand-text-muted">
            {passed ? 'The next module is open.' : 'Review the graded answers, then try again. You need 70%.'}
          </p>
          {incorrectQuestions.length > 0 && (
            <p className="mt-3 rounded-xl bg-brand-gold/10 px-3 py-2 text-sm">
              Your next lessons will revisit {incorrectQuestions.length === 1 ? 'the question' : `the ${incorrectQuestions.length} questions`} you missed, and they come back in Review.
            </p>
          )}
          <div className="mt-5 space-y-2">
            {passed ? (
              <button onClick={onContinue} disabled={Boolean(waitingFor)} className="btn-primary w-full py-3" aria-live="polite">
                {waitingFor || 'Continue'}
              </button>
            ) : (
              <>
                <button onClick={onRetakeQuiz} className="btn-primary w-full py-3">
                  <RepeatIcon className="h-4 w-4" />
                  Try again
                </button>
                <button onClick={onBackToPlan} className="btn-quiet w-full">
                  Back to plan
                </button>
              </>
            )}
          </div>
        </aside>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-brand-text-muted">Graded exam review</h2>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter graded questions">
              <button type="button" role="tab" aria-selected={filter === 'all'} onClick={() => setFilter('all')} className={tabClass(filter === 'all')}>
                All ({items.length})
              </button>
              <button type="button" role="tab" aria-selected={filter === 'missed'} onClick={() => setFilter('missed')} className={tabClass(filter === 'missed')}>
                Missed ({incorrectQuestions.length})
              </button>
              <button type="button" role="tab" aria-selected={filter === 'correct'} onClick={() => setFilter('correct')} className={tabClass(filter === 'correct')}>
                Correct ({correctAnswersCount})
              </button>
            </div>
          </div>

          {incorrectQuestions.length === 0 && filter === 'missed' ? (
            <div className="card p-8">
              <p className="text-lg font-medium">Every answer was right.</p>
            </div>
          ) : (
            visible.map(q => {
              const answeredText =
                q.userAnswerIndex >= 0 && q.userAnswerIndex < q.options.length
                  ? q.options[q.userAnswerIndex]
                  : 'Not answered';
              return (
                <article key={q.index} className="card p-6">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium uppercase tracking-wide text-brand-text-muted">
                      Question {q.index + 1}
                    </span>
                    <span className={`inline-flex items-center gap-1 font-medium ${q.isCorrect ? 'text-brand-good' : 'text-brand-bad'}`}>
                      {q.isCorrect ? <CheckIcon className="h-4 w-4" /> : <XMarkIcon className="h-4 w-4" />}
                      {q.isCorrect ? 'Correct' : 'Missed'}
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-semibold leading-snug">{q.question}</h3>
                  {q.isCorrect ? (
                    <div className="mt-4 rounded-xl bg-brand-good/10 p-4 text-sm">
                      <p className="flex items-center gap-2 text-brand-good">
                        <CheckIcon className="h-4 w-4" />
                        Your answer
                      </p>
                      <p className="mt-1">{q.options[q.correctOptionIndex]}</p>
                    </div>
                  ) : (
                    <div className="mt-4 grid gap-3 text-sm md:grid-cols-2">
                      <div className="rounded-xl bg-brand-bad/10 p-4">
                        <p className="flex items-center gap-2 text-brand-bad">
                          <XMarkIcon className="h-4 w-4" />
                          Your answer
                        </p>
                        <p className="mt-1">{answeredText}</p>
                      </div>
                      <div className="rounded-xl bg-brand-good/10 p-4">
                        <p className="flex items-center gap-2 text-brand-good">
                          <CheckIcon className="h-4 w-4" />
                          Correct answer
                        </p>
                        <p className="mt-1">{q.options[q.correctOptionIndex]}</p>
                      </div>
                    </div>
                  )}
                  <p className="mt-4 max-w-[80ch] text-sm text-brand-text-muted">{q.explanation}</p>
                  {!q.isCorrect && (
                    <RemediationCard
                      planTitle={module.title}
                      moduleTitle={module.title}
                      question={q.question}
                      wrongAnswer={answeredText}
                      rightAnswer={q.options[q.correctOptionIndex] || ''}
                      explanation={q.explanation}
                      buttonLabel="Teach me what I missed"
                    />
                  )}
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
};
