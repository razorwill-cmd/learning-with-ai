import React from 'react';
import { LearningPlan, Lesson } from '../types';

interface CurrentPlanDropdownProps {
  plan: LearningPlan;
  activeLesson: Lesson;
  onSelectLesson: (lesson: Lesson) => void;
}

export const CurrentPlanDropdown: React.FC<CurrentPlanDropdownProps> = ({ plan, activeLesson, onSelectLesson }) => {
  const handleSelectChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedLessonTitle = event.target.value;
    const allLessons = plan.modules.flatMap(m => m.lessons || []);
    const selectedLesson = allLessons.find(l => l.title === selectedLessonTitle);
    
    const lessonIndexInPlan = allLessons.findIndex(l => l.title === selectedLessonTitle);
    const isEnabled = lessonIndexInPlan === 0 || (lessonIndexInPlan > 0 && (allLessons[lessonIndexInPlan - 1]?.completed || allLessons[lessonIndexInPlan]?.completed));
    
    if (selectedLesson && isEnabled) {
      onSelectLesson(selectedLesson);
    }
  };

  return (
    <div className="min-w-0">
        <label htmlFor="lesson-select" className="sr-only">Lesson</label>
        <select id="lesson-select" value={activeLesson.title} onChange={handleSelectChange} className="w-full max-w-[220px] truncate rounded-full border border-brand-border bg-brand-surface px-4 py-2 text-sm sm:max-w-sm">
          {plan.modules.map((module, moduleIndex) => {
            const isModuleUnlocked = moduleIndex === 0 || (plan.modules[moduleIndex - 1]?.quizPassed);
            if (!isModuleUnlocked || !module.lessons) return null;

            return (
              <optgroup key={module.title} label={module.title}>
                {module.lessons.map(lesson => {
                   const allLessons = plan.modules.flatMap(m => m.lessons || []);
                   const lessonIndexInPlan = allLessons.findIndex(l => l.title === lesson.title);
                   const isEnabled = lessonIndexInPlan === 0 || (lessonIndexInPlan > 0 && (allLessons[lessonIndexInPlan - 1]?.completed || allLessons[lessonIndexInPlan]?.completed));
                   
                   return (
                     <option key={lesson.title} value={lesson.title} disabled={!isEnabled}>
                       {lesson.title}{isEnabled ? '' : ' (locked)'}
                     </option>
                   );
                })}
              </optgroup>
            );
          })}
        </select>
    </div>
  );
};