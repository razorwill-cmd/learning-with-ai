import React, { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Link } from 'react-router-dom';
import type { AppUser } from '../types';
import type { ScormPackageSummary } from '../services/db';
import { paths } from '../lib/paths';
import { orderScormCourses } from '../lib/scormCourses';
import { notifyScormChanged, useScormCourses } from '../hooks/useScormCourses';
import { PageHeader } from './Page';
import { ScormCourseCard } from './ScormCourseCard';
import { ScormPlayerModal } from './ScormPlayerModal';
import { Button } from '@/src/components/ui/button';
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';
import { Package } from 'lucide-react';

// SCORM courses, apart from the courses the AI builds: training an admin uploaded, often assigned by a class with a
// due date. What needs doing comes first.
export const ScormCoursesView: React.FC<{ user: AppUser; onBack?: () => void }> = ({ user, onBack }) => {
  const { courses, loaded, failed, reload } = useScormCourses(user.id);
  const [active, setActive] = useState<ScormPackageSummary | null>(null);
  useEffect(() => reload(), [user.id]); // eslint-disable-line react-hooks/exhaustive-deps -- fresh each time the page opens
  const ordered = useMemo(() => orderScormCourses(courses), [courses]);

  return (
    <div className="page">
      {active && (
        <ScormPlayerModal
          pkg={active}
          onClose={() => {
            setActive(null);
            notifyScormChanged();
          }}
        />
      )}
      <PageHeader title="SCORM Courses" intro="Interactive SCORM 1.2 & 2004 modules assigned by your admin" onBack={onBack}>
        {loaded && courses.length > 0 && (
          <Badge variant="secondary" className="bg-brand-well px-2.5 text-xs font-medium text-brand-text-muted">
            {courses.length} {courses.length === 1 ? 'course' : 'courses'}
          </Badge>
        )}
      </PageHeader>
      {!loaded && failed && (
        <div className="card p-8 text-center">
          <p className="font-medium">Couldn't load your SCORM courses.</p>
          <Button variant="outline" className="mt-4 px-3 py-1.5 text-sm" type="button" onClick={reload}>
            Try again
          </Button>
        </div>
      )}
      {loaded && ordered.length === 0 && (
        <Empty className="card">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Package /></EmptyMedia>
            <EmptyTitle>No SCORM courses yet.</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>{user.isAdmin && (
            <Button asChild variant="outline" className="inline-block px-3 py-1.5 text-sm"><Link to={paths.admin}>
              Upload one in Admin
            </Link></Button>
          )}</EmptyContent>
        </Empty>
      )}
      {ordered.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {ordered.map(pkg => (
            <li key={pkg.id} data-scorm-title={pkg.title}>
              <ScormCourseCard pkg={pkg} onOpen={setActive} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
