import React from 'react';
import { LandingPage } from '../components/LandingPage';
import { Login } from '../components/Login';
import { PublicHeader } from '../components/PublicHeader';
import { Register } from '../components/Register';
import { useAuth } from '../hooks/useAuth';

export const AuthScreens: React.FC<{ auth: ReturnType<typeof useAuth> }> = ({ auth }) => (
  <div className="h-full w-full">
    <PublicHeader currentView={auth.authView} onNavigate={auth.changeAuthView} />
    {auth.authView === 'LOGIN' ? <Login onLogin={auth.login} successMessage={auth.notice} />
      : auth.authView === 'REGISTER' ? <Register onRegister={auth.register} />
      : <LandingPage onNavigate={auth.changeAuthView} />}
  </div>
);
