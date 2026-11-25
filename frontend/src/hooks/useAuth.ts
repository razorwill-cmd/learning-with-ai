import { useEffect, useState } from 'react';
import { AppUser } from '../types';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';

export type AuthView = 'LANDING' | 'LOGIN' | 'REGISTER' | 'RESET';
export interface Result { success: boolean; message: string }

export const useAuth = () => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [isReady, setReady] = useState(false);
  const [authView, setAuthView] = useState<AuthView>('LANDING');
  const [notice, setNotice] = useState('');

  useEffect(() => db.onAuthStateChanged(u => { setUser(u); setReady(true); }), []);

  const login = async (email: string, password: string): Promise<Result> => {
    try {
      await db.loginUser(email, password);
      setNotice('');
      return { success: true, message: '' };
    } catch (error) {
      return { success: false, message: messageOf(error, 'Could not sign in.') };
    }
  };
  const register = async (name: string, email: string, password: string): Promise<Result> => {
    try {
      await db.registerUser(name, email, password);
      setNotice('Your account is ready. Sign in to start.');
      setAuthView('LOGIN');
      return { success: true, message: '' };
    } catch (error) {
      return { success: false, message: messageOf(error, 'Could not create the account.') };
    }
  };
  const logout = async () => {
    await db.logoutUser();
    setAuthView('LANDING');
  };
  const updateUser = async (updates: Partial<AppUser>): Promise<Result> => {
    if (!user) return { success: false, message: 'You are signed out.' };
    try {
      return await db.updateUser(user.id, updates);
    } catch (error) {
      return { success: false, message: messageOf(error, 'Could not save.') };
    }
  };
  const changeAuthView = (next: AuthView) => { setNotice(''); setAuthView(next); };

  return { user, isReady, authView, notice, login, register, logout, updateUser, changeAuthView };
};
