import React from 'react';
import { Dropdown } from './Dropdown';
import { LearningPlan, Lesson, Module } from '../types';
import { isUnlocked } from '../lib/progress';

interface CurrentPlanDropdownProps {
  plan: LearningPlan;
  activeLesson: Lesson;
  onSelectLesson: (lesson: Lesson) => void;
}

export const CurrentPlanDropdown: React.FC<CurrentPlanDropdownProps> = ({ plan, activeLesson, onSelectLesson }) => {
  const lessons = plan.modules.flatMap(m => m.lessons || []);
  const canOpen = (module: Module, i: number) => i === 0 || Boolean(module.lessons[i - 1]?.completed) || Boolean(module.lessons[i]?.completed);
  const handleSelectChange = (event: { target: { value: string } }) => {
    const lesson = lessons.find(l => l.id === event.target.value);
    if (lesson) onSelectLesson(lesson);
  };

  return (
    <div className="min-w-0">
        <label htmlFor="lesson-select" className="sr-only">Lesson</label>
        <Dropdown id="lesson-select" value={activeLesson.id} onChange={handleSelectChange} className="h-9 w-full min-w-0 max-w-[260px] truncate rounded-lg border border-brand-border bg-brand-surface px-2 py-1.5 text-sm sm:max-w-sm sm:px-3">
          {plan.modules.map((module, mi) => isUnlocked(plan, mi) && module.lessons.length > 0 && (
            <optgroup key={module.id} label={module.title}>
              {module.lessons.map((lesson, i) => <option key={lesson.id} value={lesson.id} disabled={!canOpen(module, i)}>{lesson.title}{canOpen(module, i) ? '' : ' (locked)'}</option>)}
            </optgroup>
          ))}
        </Dropdown>
    </div>
  );
};