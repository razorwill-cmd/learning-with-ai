
import React, { useState } from 'react';
import { PageHeader } from './Page';
import { Module } from '../types';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';

interface QuizViewProps {
  module: Module;
  onQuizComplete: (score: number, passed: boolean, answers: number[]) => void | Promise<void>;
  onBackToPlan: () => void;
}

const PASS_THRESHOLD = 0.7; // 70% to pass (7 out of 10 correct)

export const QuizView: React.FC<QuizViewProps> = ({ module, onQuizComplete, onBackToPlan }) => {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [userAnswers, setUserAnswers] = useState<number[]>([]);
  
  const quiz = module.quiz || [];
  const currentQuestion = quiz[currentQuestionIndex];
  if (!currentQuestion) return <div className="page"><p className="notice-bad">This quiz has no questions.</p><button className="btn-quiet mt-4" onClick={onBackToPlan}>Back to plan</button></div>;
  const isCorrect = selectedOption === currentQuestion.correctOptionIndex;

  const handleOptionSelect = (optionIndex: number) => {
    if (isAnswered) return;
    setSelectedOption(optionIndex);
    setIsAnswered(true);
  };

  const handleNext = () => {
    if (selectedOption === null || submitting) return;
    const updatedAnswers = [...userAnswers, selectedOption];
    
    if (currentQuestionIndex < quiz.length - 1) {
      setUserAnswers(updatedAnswers);
      setIsAnswered(false);
      setSelectedOption(null);
      setCurrentQuestionIndex(prev => prev + 1);
    } else {
      let correctCount = 0;
      updatedAnswers.forEach((answer, index) => {
          if (answer === quiz[index].correctOptionIndex) {
              correctCount++;
          }
      });
      setSubmitting(true);
      const finalScore = (correctCount / quiz.length) * 100;
      const passed = (correctCount / quiz.length) >= PASS_THRESHOLD;
      Promise.resolve(onQuizComplete(Math.round(finalScore), passed, updatedAnswers)).finally(() => setSubmitting(false));
    }
  };
  
  const getOptionClasses = (optionIndex: number) => {
    const baseClasses = 'w-full rounded-lg border p-4 text-left transition';
    if (!isAnswered) {
        return `${baseClasses} bg-brand-text/[.04] border-brand-border hover:border-brand-text/40 hover:bg-brand-text/[.07]`;
    }
    if (optionIndex === currentQuestion.correctOptionIndex) {
        return `${baseClasses} bg-brand-good/20 border-brand-good text-brand-good`;
    }
    if (optionIndex === selectedOption) { // Incorrectly selected
        return `${baseClasses} bg-brand-bad/20 border-brand-bad text-brand-bad`;
    }
    return `${baseClasses} bg-brand-text/[.04] border-brand-border opacity-60`;
  }
  
  // Each question's answer so far (null: not answered yet), for the progress tiles and the phone row.
  const answers = quiz.map((_, i) => i < userAnswers.length ? userAnswers[i] : i === currentQuestionIndex && isAnswered ? selectedOption : null);
  const label = (i: number) => `Question ${i + 1}${answers[i] === null ? '' : answers[i] === quiz[i].correctOptionIndex ? ', correct' : ', incorrect'}`;
  const right = answers.filter((a, i) => a !== null && a === quiz[i].correctOptionIndex).length;
  const wrong = answers.filter((a, i) => a !== null && a !== quiz[i].correctOptionIndex).length;
  const need = Math.ceil(quiz.length * PASS_THRESHOLD);

  return (
    <div className="page">
      <PageHeader title={module.title} intro={`Question ${currentQuestionIndex + 1} of ${quiz.length}`} onBack={onBackToPlan} />
      {/* Below 1024 px the side panel would sit under the question, out of sight: a compact row above it instead. */}
      <div className="mb-4 lg:hidden">
        <ol aria-label="Your answers" className="flex gap-1">{quiz.map((q, i) => {
          const a = answers[i];
          return <li key={i} className={`h-2 flex-1 rounded-full ${a !== null ? (a === q.correctOptionIndex ? 'bg-brand-good' : 'bg-brand-bad') : i === currentQuestionIndex ? 'bg-brand-text/40' : 'bg-brand-text/10'}`}><span className="sr-only">{label(i)}</span></li>;
        })}</ol>
        {/* The counts say in words what the colours show. */}
        <p className="mt-2 text-sm text-brand-text-muted">{right} right{wrong > 0 && ` · ${wrong} wrong`} · need {need} to pass</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="card p-6 sm:p-9">
          <h2 className="max-w-[60ch] text-2xl font-semibold leading-snug">{currentQuestion.question}</h2>
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {currentQuestion.options.map((option, index) => <button key={index} onClick={() => handleOptionSelect(index)} className={getOptionClasses(index)} disabled={isAnswered}><span className="mr-3 inline-grid h-7 w-7 place-items-center rounded-full bg-brand-text/10 text-sm">{String.fromCharCode(65 + index)}</span>{option}</button>)}
          </div>
          {isAnswered && <div className={`mt-5 rounded-xl p-5 ${isCorrect ? 'bg-brand-good/10' : 'bg-brand-bad/10'}`} aria-live="polite"><p className={`flex items-center gap-2 font-medium ${isCorrect ? 'text-brand-good' : 'text-brand-bad'}`}>{isCorrect ? <CheckIcon className="h-5 w-5" /> : <XMarkIcon className="h-5 w-5" />}{isCorrect ? 'Correct' : 'Not quite'}</p><p className="mt-2 max-w-[75ch]">{currentQuestion.explanation}</p></div>}
          <div className="mt-7 flex justify-end"><button onClick={handleNext} disabled={!isAnswered || submitting} className="btn-primary px-7 py-3">{currentQuestionIndex < quiz.length - 1 ? 'Next question' : 'Finish quiz'}</button></div>
        </div>
        <aside className="card hidden p-5 lg:block">
          <h2 className="text-sm text-brand-text-muted">Progress</h2>
          <ol className="mt-3 grid grid-cols-5 gap-2">{quiz.map((q, i) => {
            const answer = answers[i], ok = answer === q.correctOptionIndex;
            return <li key={i} aria-label={label(i)} className={`grid h-10 place-items-center rounded-xl text-sm ${answer !== null ? (ok ? 'bg-brand-good/20 text-brand-good' : 'bg-brand-bad/20 text-brand-bad') : i === currentQuestionIndex ? 'bg-brand-text text-brand-bg' : 'bg-brand-text/[.07] text-brand-text-muted'}`}>{answer === null ? i + 1 : ok ? <CheckIcon className="h-4 w-4" /> : <XMarkIcon className="h-4 w-4" />}</li>;
          })}</ol>
          <p className="mt-4 text-sm text-brand-text-muted">You need {need} correct answers to pass.</p>
        </aside>
      </div>
    </div>
  );
};
