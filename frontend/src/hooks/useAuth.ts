import { useEffect, useState } from 'react';
import { AppUser } from '../types';
import * as db from '../services/db';
import { messageOf } from '../lib/attempt';

export interface Result { success: boolean; message: string }

export const useAuth = () => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [isReady, setReady] = useState(false);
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
  const register = async (name: string, email: string, password: string, invite?: string, setupCode?: string, username?: string): Promise<Result> => {
    try {
      const made = await db.registerUser(name, email, password, invite, setupCode, username);
      setNotice(made.isAdmin ? 'Your admin account is ready. Sign in to finish setting up.' : 'Your account is ready. Sign in to start.');
      return { success: true, message: '' };
    } catch (error) {
      return { success: false, message: messageOf(error, 'Could not create the account.') };
    }
  };
  const logout = () => db.logoutUser();
  const updateUser = async (updates: Partial<AppUser>): Promise<Result> => {
    if (!user) return { success: false, message: 'You are signed out.' };
    try {
      return await db.updateUser(user.id, updates);
    } catch (error) {
      return { success: false, message: messageOf(error, 'Could not save.') };
    }
  };

  return { user, isReady, notice, clearNotice: () => setNotice(''), login, register, logout, updateUser };
};
