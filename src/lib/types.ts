export type Fit = 'slim' | 'regular' | 'relaxed';
export type Units = 'imperial' | 'metric';

/** All lengths in centimetres. */
export type Measurements = {
  chest: number;
  waist: number;
  hips: number;
  shoulders: number;
  sleeve: number;
  neck: number;
  inseam: number;
};

export const MEASUREMENT_KEYS: (keyof Measurements)[] = [
  'chest',
  'waist',
  'hips',
  'shoulders',
  'sleeve',
  'neck',
  'inseam',
];

export const MEASUREMENT_LABELS: Record<keyof Measurements, string> = {
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  shoulders: 'Shoulder width',
  sleeve: 'Sleeve',
  neck: 'Neck',
  inseam: 'Inseam',
};

export const MEASUREMENT_HELP: Record<keyof Measurements, string> = {
  chest: 'Around the fullest part, tape under the armpits.',
  waist: 'Around the natural waist, at navel height.',
  hips: 'Around the widest part of the seat.',
  shoulders: 'Across the back, shoulder point to shoulder point.',
  sleeve: 'Shoulder point down to the wrist bone.',
  neck: 'Around the neck, where a shirt collar sits.',
  inseam: 'Crotch seam down to the ankle bone.',
};

export type Source = 'scan' | 'estimate' | 'manual';

export type ScanMethod = 'ai' | 'geometry' | 'combined' | 'lidar';

/** Both readings from the last photo scan, kept so a tailor can compare them with a tape. No photos. */
export type ScanRecord = {
  at: number;
  method: ScanMethod;
  shown: Measurements;
  raw: {
    /** Older scans used an AI model; on-device scans have none. */
    ai: Measurements | null;
    /** readings: what the photos measured (widths, depths, joint lengths, cm), for calibration. */
    geometry: { measurements: Measurements; uncalibrated: Measurements; calibration: string; readings?: Record<string, number | null>; model?: string; source?: 'photo' | 'lidar'; lidarHeight?: number | null } | null;
    config: string;
  };
  heightCm: number;
  weightKg: number;
  fit: Fit;
};

export type Profile = {
  heightCm: number;
  weightKg: number;
  fit: Fit;
  measurements: Measurements | null;
  source: Source | null;
  /** Things the scan noticed about posture or build. */
  observations: string[];
  updatedAt: number | null;
  lastScan?: ScanRecord | null;
  /** Pattern lengths from the scan (cm). Older profiles don't have them; see patternLengths(). */
  lengths?: { backLength?: number; outseam?: number } | null;
  /** The jacket size they usually buy (chest in inches, e.g. 44), if they said: helps the scan. */
  usualJacket?: number | null;
  /** Posture read from the scan, for the factory's posture corrections. */
  posture?: Posture | null;
};

export type Posture = {
  shoulders: 'normal' | 'sloped' | 'square';
  stance: 'normal' | 'forward' | 'backward';
  stomach: 'flat' | 'slight' | 'prominent';
  head: 'normal' | 'forward';
  seat: 'normal' | 'prominent';
};

/** A factory fabric from the custom-suit shortlist, as saved with a design. */
export type DesignFabric = { id: string; name: string; code: string; kind: string; look: 'suit' | 'tuxedo' | 'dinner'; color: string; cloth: string };

export type SuitDesign = {
  id: string;
  name: string;
  /** The factory fabric. Older designs only have a colour. */
  fabric?: DesignFabric | null;
  color: string;
  pattern: 'solid' | 'pinstripe' | 'windowpane';
  cloth: 'wool' | 'flannel' | 'linen';
  closure: 'one' | 'two' | 'three' | 'double';
  lapel: 'notch' | 'peak' | 'shawl';
  pockets: 'flap' | 'jetted' | 'patch';
  vents: 'center' | 'side' | 'none';
  front: 'flat' | 'single' | 'double';
  hem: 'plain' | 'cuffed';
  leg: 'slim' | 'tapered' | 'straight';
  waistband: 'loops' | 'adjusters';
  vest: boolean;
  lining: 'full' | 'half' | 'unlined';
  buttons: 'dark' | 'light' | 'brass';
  /** Factory button, lining and buttonhole thread (ids in server/catalog/trims.json). */
  buttonId?: string;
  liningId?: string;
  threadId?: string;
  lapelWidth?: 'slim' | 'classic' | 'wide';
  ticket?: 'none' | 'flap' | 'besom';
  sleeveButtons?: 'three' | 'four' | 'five';
  cuffs?: 'working' | 'decorative';
  kissing?: boolean;
  /** Choices from "All factory options", by garment: factory item id -> factory choice id. */
  extras?: Partial<Record<'jacket' | 'trousers' | 'waistcoat', Record<string, number>>>;
  /** Monogram embroidery: factory position, thread colour and font ids. */
  monogramPosition?: number;
  monogramColor?: number;
  monogramFont?: number;
  monogram: string;
  /** How the customer gets the suit: pickup at a store, or shipped (state and ZIP). */
  fulfilment?: import('./charges').Fulfilment | null;
  /** Saved AI photo (a file on the phone) and the look it was made for. */
  photo?: string;
  photoKey?: string;
  updatedAt: number;
};
