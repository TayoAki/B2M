import type { Settings } from './budget';
import type { Category } from './categories';

/**
 * The one-tap questions at the start. Every answer changes something real: which bills are
 * suggested first, how pay is handled, which extra tools are on, a category you will need.
 * Nothing here is used to sell anything, and every question can be skipped.
 */
export type Pays = 'rent' | 'mortgage' | 'car' | 'transit' | 'phone' | 'subscriptions' | 'gym' | 'pets' | 'kids' | 'travel';
export type QuizAnswers = {
  aim?: 'payday' | 'save' | 'debt' | 'track';
  pays?: Pays[];
  debts?: ('card' | 'student' | 'car' | 'other')[];
};

type Choice = { value: string; label: string; icon: string };
export type Question =
  | { id: 'aim'; multi: false; ask: string; help?: string; choices: Choice[] }
  | { id: 'pays' | 'debts'; multi: true; ask: string; help?: string; choices: Choice[]; none: string };

export const QUESTIONS: Question[] = [
  {
    id: 'aim',
    multi: false,
    ask: 'What would help you most?',
    choices: [
      { value: 'payday', label: 'Stop running out before payday', icon: 'calendar-outline' },
      { value: 'save', label: 'Save up for something', icon: 'leaf-outline' },
      { value: 'debt', label: 'Pay off debt', icon: 'trending-down-outline' },
      { value: 'track', label: 'See where my money goes', icon: 'pie-chart-outline' },
    ],
  },
  {
    id: 'pays',
    multi: true,
    ask: 'What do you pay for?',
    help: 'Tap all that apply.',
    none: 'None of these',
    choices: [
      { value: 'rent', label: 'Rent', icon: 'key-outline' },
      { value: 'mortgage', label: 'A mortgage', icon: 'home-outline' },
      { value: 'car', label: 'A car', icon: 'car-outline' },
      { value: 'transit', label: 'A transit pass', icon: 'bus-outline' },
      { value: 'phone', label: 'A phone plan', icon: 'phone-portrait-outline' },
      { value: 'subscriptions', label: 'Streaming or music', icon: 'tv-outline' },
      { value: 'gym', label: 'A gym', icon: 'barbell-outline' },
      { value: 'pets', label: 'A pet', icon: 'paw-outline' },
      { value: 'kids', label: 'Kids or childcare', icon: 'happy-outline' },
      { value: 'travel', label: 'Trips', icon: 'airplane-outline' },
    ],
  },
  {
    id: 'debts',
    multi: true,
    ask: 'Do you owe on any of these?',
    none: 'No debt',
    choices: [
      { value: 'card', label: 'A credit card', icon: 'card-outline' },
      { value: 'student', label: 'Student loan', icon: 'school-outline' },
      { value: 'car', label: 'Car loan', icon: 'car-sport-outline' },
      { value: 'other', label: 'Something else', icon: 'document-text-outline' },
    ],
  },
];

const PETS: Category = { id: 'pets', label: 'Pets', icon: 'paw', color: '#B7791F', custom: true };

/** Bill names to offer first, most likely first, from the answers. */
export function suggestedBills(a: QuizAnswers | undefined): string[] {
  if (!a) return [];
  const has = (x: Pays) => !!a.pays?.includes(x);
  const out: string[] = [];
  if (has('rent')) out.push('Rent', 'Renters insurance');
  if (has('mortgage')) out.push('Mortgage', 'Home insurance');
  if (has('phone')) out.push('Phone');
  if (has('rent') || has('mortgage')) out.push('Internet', 'Electricity');
  if (has('car')) out.push('Car insurance', 'Car registration');
  if (has('car') && a.debts?.includes('car')) out.push('Car payment');
  if (has('transit')) out.push('Transit pass');
  if (a.debts?.includes('student')) out.push('Student loan');
  if (has('kids')) out.push('Childcare');
  if (has('subscriptions')) out.push('Streaming', 'Music');
  if (has('gym')) out.push('Gym');
  if (has('pets')) out.push('Pet insurance');
  return [...new Set(out)];
}

/** What the answers change in settings. Applied once, when the quiz is done. */
export function settingsFrom(a: QuizAnswers, s: Settings): Partial<Settings> {
  const patch: Partial<Settings> = { quiz: a };
  // Extras start off; trips turn on if you take them. Pay that changes is asked on the next screen.
  patch.features = { business: false, investing: false, travel: !!a.pays?.includes('travel'), together: false };
  if (a.pays?.includes('pets') && !(s.customCategories ?? []).some((c) => c.id === PETS.id)) {
    patch.customCategories = [...(s.customCategories ?? []), PETS];
  }
  return patch;
}

/** Plain sentences for "What I set up for you", only for things that really changed. */
export function setUpLines(a: QuizAnswers | undefined): string[] {
  if (!a) return [];
  const out: string[] = [];
  if (a.pays?.includes('travel')) out.push('Trips are on, so you can save up for one.');
  if (a.pays?.includes('pets')) out.push('A Pets category for food, vet and toys.');
  if (a.debts?.length) out.push('Your debts are next on your list, with a payoff plan.');
  return out;
}

/** The bills you said you pay, in the order to ask for them: each opens in turn, so only the amount is left to type. */
export function pickedBills(a: QuizAnswers | undefined): string[] {
  if (!a) return [];
  const has = (x: Pays) => !!a.pays?.includes(x);
  const out: string[] = [];
  if (has('rent')) out.push('Rent');
  if (has('mortgage')) out.push('Mortgage');
  if (has('phone')) out.push('Phone');
  if (has('car')) out.push('Car insurance');
  if (has('car') && a.debts?.includes('car')) out.push('Car payment');
  if (has('transit')) out.push('Transit pass');
  if (a.debts?.includes('student')) out.push('Student loan');
  if (has('kids')) out.push('Childcare');
  if (has('subscriptions')) out.push('Streaming');
  if (has('gym')) out.push('Gym');
  return out;
}
