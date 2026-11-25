
import React, { useMemo } from 'react';
import { LearningPlan } from '../types';

interface ProgressModuleProps {
  learningPlans: LearningPlan[];
}

export const ProgressModule: React.FC<ProgressModuleProps> = ({ learningPlans }) => {
    const stats = useMemo(() => {
        const plansCompleted = learningPlans.filter(p => p.modules.length > 0 && p.modules[p.modules.length - 1].quizPassed).length;
        
        const lessonsFinished = learningPlans.reduce((acc, plan) => {
            return acc + (plan.modules.reduce((modAcc, mod) => {
                return modAcc + (mod.lessons ? mod.lessons.filter(l => l.completed).length : 0);
            }, 0));
        }, 0);
        
        const allScores = learningPlans.flatMap(p => p.modules.filter(m => m.quizPassed).map(m => m.quizScore).filter((s): s is number => typeof s === 'number'));
        const averageScore = allScores.length > 0 ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null;
        
        return { plansCompleted, lessonsFinished, averageScore };
    }, [learningPlans]);

    return (
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-brand-well p-3 text-center">
            {[[stats.plansCompleted, 'plans done'], [stats.lessonsFinished, 'lessons'], [stats.averageScore === null ? '–' : `${stats.averageScore}%`, 'quiz avg']].map(([v, l]) => (
                <div key={String(l)}><div className="font-display text-lg font-semibold">{v}</div><div className="text-xs text-brand-text-muted">{l}</div></div>
            ))}
        </div>
    );
};
