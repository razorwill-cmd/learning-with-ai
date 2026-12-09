import React, { Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LandingPage } from '../components/LandingPage';
import { PublicHeader } from '../components/PublicHeader';
import { useAuth } from '../hooks/useAuth';
import { paths } from '../lib/paths';

const Login = React.lazy(() => import('../components/Login').then(m => ({ default: m.Login })));
const Register = React.lazy(() => import('../components/Register').then(m => ({ default: m.Register })));
const ResetPassword = React.lazy(() => import('../components/ResetPassword').then(m => ({ default: m.ResetPassword })));

const PATH = { LANDING: paths.home, LOGIN: paths.login, REGISTER: paths.register } as const;

// Signed out. Any other address shows the sign-in page and is kept, so you land there afterwards.
export const AuthScreens: React.FC<{ auth: ReturnType<typeof useAuth> }> = ({ auth }) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const resetMatch = pathname.match(/^\/reset\/([\w-]+)$/);
  const screen = pathname === paths.home ? 'LANDING' : pathname === paths.register ? 'REGISTER' : 'LOGIN';
  const go = (to: keyof typeof PATH) => { auth.clearNotice(); navigate(PATH[to]); };
  if (resetMatch) {
    return (
      <div className="h-full w-full">
        <PublicHeader currentView="LOGIN" onNavigate={go} />
        <Suspense fallback={null}>
          <ResetPassword code={resetMatch[1]} onDone={() => navigate(paths.login, { replace: true })} />
        </Suspense>
      </div>
    );
  }
  return (
    <div className="h-full w-full">
      <PublicHeader currentView={screen} onNavigate={go} />
      <Suspense fallback={null}>
        {screen === 'LOGIN' ? <Login onLogin={auth.login} onRegister={() => go('REGISTER')} successMessage={auth.notice} />
          : screen === 'REGISTER' ? <Register invite={new URLSearchParams(search).get('invite') ?? ''} onSignIn={() => go('LOGIN')} onRegister={async (...a) => { const r = await auth.register(...a); if (r.success) navigate(paths.login, { replace: true }); return r; }} />
          : <LandingPage onNavigate={go} />}
      </Suspense>
    </div>
  );
};
