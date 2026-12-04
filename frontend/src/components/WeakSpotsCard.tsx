import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';

// Dashboard: how many weak spots are waiting, only when there are any.
export const WeakSpotsCard: React.FC<{ labelClass: string }> = ({ labelClass }) => {
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    db.getWeakSpots().then(r => { if (live) setN(r.items.length); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!n) return null;
  return (
    <section className="card flex flex-1 flex-col justify-between gap-4 p-6" aria-label="Weak spots">
      <div>
        <h2 className={labelClass}>Weak spots</h2>
        <p className="mt-2 text-lg font-medium leading-snug">{n === 1 ? '1 question' : `${n} questions`} you’ve missed</p>
        <p className={`mt-1 ${labelClass}`}>Go over them until they stick</p>
      </div>
      <Link to={paths.weakSpots} className="btn-quiet self-start">See them</Link>
    </section>
  );
};
