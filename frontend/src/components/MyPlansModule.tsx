
import React, { useState } from 'react';
import { LearningPlan, AppUser } from '../types';
import { planPercent, shortTitle } from '../lib/progress';
import { ChevronDownIcon } from './icons/ChevronDownIcon';
import { PlusIcon } from './icons/PlusIcon';
import { UserGroupIcon } from './icons/UserGroupIcon';

interface MyPlansModuleProps {
  user: AppUser;
  learningPlans: LearningPlan[];
  activePlan: LearningPlan | null;
  onSelectPlan: (plan: LearningPlan) => void;
  onStartNewPlan: () => void;
  onCloseSidebar: () => void;
}

export const MyPlansModule: React.FC<MyPlansModuleProps> = ({ 
  user,
  learningPlans, 
  activePlan, 
  onSelectPlan, 
  onStartNewPlan, 
  onCloseSidebar 
}) => {
  const [isPlansExpanded, setIsPlansExpanded] = useState(true);

  const handlePlanClick = (plan: LearningPlan) => {
    onSelectPlan(plan);
    onCloseSidebar();
  };
  
  const handleCreatePlanClick = () => {
    onStartNewPlan();
    onCloseSidebar();
  };

  return (
    <section>
      <button onClick={() => setIsPlansExpanded(!isPlansExpanded)} aria-expanded={isPlansExpanded} className="flex w-full items-center justify-between px-3 pb-2 text-sm font-semibold text-brand-text">
        <span>Your plans</span><ChevronDownIcon className={`h-4 w-4 text-brand-text-muted transition-transform ${isPlansExpanded ? 'rotate-180' : ''}`} />
      </button>
      {isPlansExpanded && (learningPlans.length === 0
        ? <button onClick={handleCreatePlanClick} className="btn-quiet w-full"><PlusIcon className="h-4 w-4" />Create a plan</button>
        : <div className="space-y-1">{learningPlans.map(plan => {
            const selected = activePlan?.id === plan.id;
            const percent = planPercent(plan);
            return (
              <button key={plan.id} onClick={() => handlePlanClick(plan)} title={plan.title} className={`block w-full rounded-xl px-3 py-2.5 text-left transition ${selected ? 'bg-brand-surface-light' : 'hover:bg-brand-surface-light'}`}>
                <span className="flex items-center gap-2 text-sm font-medium">
                  {(plan.isCollaborative || plan.ownerId !== user.id) && <UserGroupIcon className="h-4 w-4 flex-shrink-0 text-brand-text-muted" />}
                  <span className="flex-1 truncate">{shortTitle(plan.title)}</span><span className="text-xs text-brand-text-muted">{percent}%</span>
                </span>
                {plan.cohort && (
                  <span className="mt-1 flex items-center justify-between gap-1 text-[10px] text-brand-text-muted">
                    <span className="truncate font-medium text-brand-gold-text">Cohort: {plan.cohort.name}</span>
                    {plan.cohort.dueAt && (
                      <span className="flex-shrink-0">
                        Due {new Date(plan.cohort.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </span>
                    )}
                  </span>
                )}
                <span className="mt-2 block h-1 overflow-hidden rounded-full bg-brand-border"><span className={`block h-full rounded-full bg-brand-gold`} style={{ width: `${percent}%` }} /></span>
              </button>
            );
          })}</div>)}
    </section>
  );
};
