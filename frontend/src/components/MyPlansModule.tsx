import { BookOpen, Check, ChevronsUpDown, Library, Plus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppUser, LearningPlan } from '../types';
import { planPercent } from '../lib/progress';
import { paths } from '../lib/paths';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface MyPlansModuleProps {
  user: AppUser;
  learningPlans: LearningPlan[];
  current: LearningPlan;
  selected: boolean;
  iconsOnly: boolean;
  onSelectPlan: (plan: LearningPlan) => void;
  onCloseSidebar: () => void;
}

export function MyPlansModule({ user, learningPlans, current, selected, iconsOnly, onSelectPlan, onCloseSidebar }: MyPlansModuleProps) {
  const percent = planPercent(current);
  const SwitchIcon = iconsOnly ? Library : ChevronsUpDown;
  return (
    <div className="nav-plan" data-current={selected}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link to={paths.plan(current.id)} onClick={onCloseSidebar} aria-label="Current plan" aria-current={selected ? 'page' : undefined}>
            <span className="nav-plan-label"><BookOpen className="size-4" />{!iconsOnly && 'Current plan'}</span>
            {!iconsOnly && <>
              <span className="mt-2 flex items-center gap-2 text-sm font-semibold">
                <span className="flex-1 truncate">{current.title}</span>
                <span className="text-xs tabular-nums">{percent}%</span>
              </span>
              <span className="mt-2 block h-1 overflow-hidden rounded-full bg-primary/20">
                <span className="block h-full rounded-full bg-primary" style={{ width: percent + '%' }} />
              </span>
            </>}
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right" className="max-w-64 break-words">{current.title} · {percent}%</TooltipContent>
      </Tooltip>
      <DropdownMenu modal={false}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger className="nav-switch" aria-label="Switch plan"><SwitchIcon className="size-4" /></DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">Switch plan</TooltipContent>
        </Tooltip>
        <DropdownMenuContent data-shell="menu" side={iconsOnly ? 'right' : 'bottom'} align={iconsOnly ? 'start' : 'end'}
          collisionPadding={10} className="w-[min(20rem,calc(100vw-1.5rem))] rounded-xl">
          <DropdownMenuLabel className="flex items-center justify-between">Your plans<span className="text-xs text-muted-foreground">{learningPlans.length}</span></DropdownMenuLabel>
          <DropdownMenuSeparator />
          {learningPlans.map(plan => (
            <DropdownMenuItem key={plan.id} textValue={plan.title} className="cursor-pointer rounded-lg py-2.5"
              onSelect={() => { onSelectPlan(plan); onCloseSidebar(); }}>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  {plan.id === current.id && <Check className="size-4 shrink-0 text-brand-gold-text" aria-label="Current" />}
                  {(plan.isCollaborative || plan.ownerId !== user.id) && <Users className="size-4 shrink-0" aria-label="Shared" />}
                  <span className="break-words">{plan.title}</span>
                </span>
                {plan.cohort && <span className="mt-1 block break-words text-xs text-muted-foreground">
                  {plan.cohort.name}{plan.cohort.dueAt && ' · Due ' + new Date(plan.cohort.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">{planPercent(plan)}%</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild><Link to={paths.start()} onClick={onCloseSidebar} className="py-2"><Plus />New plan</Link></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
