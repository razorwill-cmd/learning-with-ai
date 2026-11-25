import { ExportData } from '../types';
import * as db from '../services/db';
import { attempt, messageOf } from './attempt';

export const exportBackup = (userId: string) => attempt('Exporting', () => db.exportUserData(userId));

export const importBackup = async (userId: string, file: File): Promise<{ success: boolean; message: string }> => {
  let data: ExportData;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return { success: false, message: 'That file is not a valid backup.' };
  }
  try {
    const result = await db.importUserData(userId, data);
    if (result.success) window.location.reload();
    return result;
  } catch (error) {
    return { success: false, message: messageOf(error, 'The backup could not be imported.') };
  }
};
