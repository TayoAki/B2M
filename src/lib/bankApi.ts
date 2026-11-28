import { Platform } from 'react-native';
import { call } from './account';
import type { BankTxn } from './bank';

/** The server side of bank connections. Every call needs the person to be signed in. */
export type BankAccount = { id: string; name: string; mask: string | null; type: string | null; subtype: string | null; current: number | null; available: number | null; currency: string | null };
export type BankItem = { id: string; institution: string; status: 'ok' | 'login' | 'error'; error: string | null; syncedAt: string | null; accounts: BankAccount[] };
export type BankState = { configured: boolean; items: BankItem[]; inbox: BankTxn[] };

export const getBank = () => call<BankState>('/api/bank');
export const syncBank = () => call<BankState>('/api/bank/sync', { method: 'POST', body: '{}' });
export const linkToken = () => call<{ linkToken: string }>('/api/bank/link-token', { method: 'POST', body: JSON.stringify({ platform: Platform.OS }) }).then((r) => r.linkToken);
export const exchange = (publicToken: string, institution: string | null) => call<BankState>('/api/bank/exchange', { method: 'POST', body: JSON.stringify({ publicToken, institution }) });
export const markHandled = (ids: string[]) => call('/api/bank/handled', { method: 'POST', body: JSON.stringify({ ids }) });
export const removeBank = (id: string) => call<BankState>(`/api/bank/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
