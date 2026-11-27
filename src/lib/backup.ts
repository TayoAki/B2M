import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { AppState } from './budget';

const APP = 'leftover';

/** Everything the app knows, as one JSON file the user keeps. */
export function backupJson(state: AppState) {
  return JSON.stringify({ app: APP, version: 1, exportedAt: new Date().toISOString(), data: state });
}

/** Reads a backup file's text. Throws a readable error when it is not a Leftover backup. */
export function parseBackup(text: string): { data: Partial<AppState>; exportedAt: string } {
  let parsed: { app?: string; data?: Partial<AppState>; exportedAt?: string };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Leftover backup.');
  }
  if (parsed.app !== APP || !parsed.data?.settings) throw new Error('That file is not a Leftover backup.');
  return { data: parsed.data, exportedAt: parsed.exportedAt ?? '' };
}

export async function shareBackup(state: AppState) {
  const json = backupJson(state);
  const name = `leftover-backup-${new Date().toISOString().slice(0, 10)}.json`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(json);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save your Leftover backup' });
}

/** Lets the user pick a backup file; returns its text, or null if they cancelled. */
export async function pickBackup(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (Platform.OS === 'web' && asset.file) return asset.file.text();
  return new File(asset.uri).text();
}
