import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type Category = { id: string; label: string; icon: IconName; color: string; custom?: boolean };

/** The built-in categories. Users can hide these (except Other) and add their own. */
export const CATEGORIES: Category[] = [
  { id: 'food', label: 'Eating out', icon: 'fast-food', color: '#E8843E' },
  { id: 'groceries', label: 'Groceries', icon: 'cart', color: '#2F6B4F' },
  { id: 'transport', label: 'Transport', icon: 'bus', color: '#3E7BE8' },
  { id: 'coffee', label: 'Coffee', icon: 'cafe', color: '#8A5A3C' },
  { id: 'shopping', label: 'Shopping', icon: 'bag-handle', color: '#C2498F' },
  { id: 'fun', label: 'Fun', icon: 'ticket', color: '#7A54D8' },
  { id: 'health', label: 'Health', icon: 'medkit', color: '#D8544F' },
  { id: 'home', label: 'Home', icon: 'home', color: '#3C8A8A' },
  { id: 'giving', label: 'Giving', icon: 'gift', color: '#B7791F' },
  { id: 'other', label: 'Other', icon: 'sparkles', color: '#77756C' },
];

/** Icons and colours offered when making a category. */
export const CATEGORY_ICONS: IconName[] = [
  'paw', 'happy', 'school', 'shirt', 'cut', 'car', 'airplane', 'barbell', 'game-controller', 'book',
  'musical-notes', 'beer', 'wine', 'pizza', 'ice-cream', 'flower', 'construct', 'laptop', 'phone-portrait', 'bicycle',
  'baby', 'heart', 'briefcase', 'color-palette', 'football', 'leaf', 'water', 'flash',
] as IconName[];
export const CATEGORY_COLORS = ['#E8843E', '#2F6B4F', '#3E7BE8', '#8A5A3C', '#C2498F', '#7A54D8', '#D8544F', '#3C8A8A', '#B7791F', '#5B8C2A', '#C0392B', '#1F7A9E'];

// The user's own categories and hidden built-ins, kept in step with the store.
let custom: Category[] = [];
let hidden = new Set<string>();
export function registerCategories(list: Category[] | undefined, hide: string[] | undefined) {
  custom = list ?? [];
  hidden = new Set(hide ?? []);
}

/** Every category, hidden ones included, so old expenses still show correctly. */
export const allCategories = (): Category[] => [...CATEGORIES.filter((c) => c.id !== 'other'), ...custom, CATEGORIES[CATEGORIES.length - 1]];
/** The categories to pick from when adding spending: your own and the built-ins you have not hidden. Other is always last. */
export const activeCategories = (): Category[] => allCategories().filter((c) => c.id === 'other' || !hidden.has(c.id));
export const isHidden = (id: string) => hidden.has(id);

export const categoryById = (id: string): Category =>
  CATEGORIES.find((c) => c.id === id) ?? custom.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
