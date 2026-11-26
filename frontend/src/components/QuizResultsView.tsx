
import React from 'react';
import { PageHeader } from './Page';
import { ScoreGauge } from './Gauges';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { Module } from '../types';
import { RepeatIcon } from './icons/RepeatIcon';

interface QuizResultsViewProps {
  waitingFor: string; // why Continue has to wait, or empty
  module: Module;
  userAnswers: number[];
  onContinue: () => void;
  onRetakeQuiz: () => void;
  onBackToPlan: () => void;
}

export const QuizResultsView: React.FC<QuizResultsViewProps> = ({ waitingFor, module, userAnswers, onContinue, onRetakeQuiz, onBackToPlan }) => {
    const quiz = module.quiz || [];
    const correctAnswersCount = userAnswers.reduce((acc, answer, index) => {
        return answer === quiz[index]?.correctOptionIndex ? acc + 1 : acc;
    }, 0);

    const passed = quiz.length > 0 && correctAnswersCount / quiz.length >= 0.7;

    const incorrectQuestions = quiz
        .map((q, i) => ({...q, userAnswerIndex: userAnswers[i]}))
        .filter((_, i) => userAnswers[i] !== quiz[i].correctOptionIndex);

    const score = quiz.length ? Math.round((correctAnswersCount / quiz.length) * 100) : 0;

    return (
      <div className="page">
        <PageHeader title={passed ? 'You passed' : 'Not yet'} intro={module.title} onBack={onBackToPlan} />
        <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="card p-5 text-center lg:sticky lg:top-0">
            <ScoreGauge value={score} />
            <p className="mt-2">{correctAnswersCount} of {quiz.length} correct</p>
            <p className="mt-1 text-sm text-brand-text-muted">{passed ? 'The next module is open.' : 'Review the answers, then try again. You need 70%.'}</p>
            {incorrectQuestions.length > 0 && <p className="mt-3 rounded-xl bg-brand-gold/10 px-3 py-2 text-sm">Your next lessons will revisit {incorrectQuestions.length === 1 ? 'the question' : `the ${incorrectQuestions.length} questions`} you missed, and they come back in Review.</p>}
            <div className="mt-5 space-y-2">{passed ? <button onClick={onContinue} disabled={Boolean(waitingFor)} className="btn-primary w-full py-3" aria-live="polite">{waitingFor || 'Continue'}</button> : <><button onClick={onRetakeQuiz} className="btn-primary w-full py-3"><RepeatIcon className="h-4 w-4" />Try again</button><button onClick={onBackToPlan} className="btn-quiet w-full">Back to plan</button></>}</div>
          </aside>
          <section className="space-y-4">
            {incorrectQuestions.length === 0 ? <div className="card p-8"><p className="text-lg font-medium">Every answer was right.</p></div> : incorrectQuestions.map((q, i) => (
              <article key={i} className="card p-6">
                <h2 className="text-lg font-medium leading-snug">{q.question}</h2>
                <div className="mt-4 grid gap-3 text-sm md:grid-cols-2"><div className="rounded-2xl bg-brand-bad/10 p-4"><p className="flex items-center gap-2 text-brand-bad"><XMarkIcon className="h-4 w-4" />Your answer</p><p className="mt-1">{q.options[q.userAnswerIndex]}</p></div><div className="rounded-2xl bg-brand-good/10 p-4"><p className="flex items-center gap-2 text-brand-good"><CheckIcon className="h-4 w-4" />Correct answer</p><p className="mt-1">{q.options[q.correctOptionIndex]}</p></div></div>
                <p className="mt-4 max-w-[80ch] text-brand-text-muted">{q.explanation}</p>
              </article>
            ))}
          </section>
        </div>
      </div>
    );
};
