import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type Category = { id: string; label: string; icon: IconName; color: string };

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

export const categoryById = (id: string): Category =>
  CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
