// Every sentence the scan's voice says, in one place. scripts/make-voice.py records each one
// with the open-source Kokoro voice model into assets/voice/, and src/lib/voice.ts plays the
// recording (falling back to the phone's own speech for anything not recorded yet).
// After changing a line here, run: npm run voice
import type { Advice, Issue } from './pose-measure';

export const VOICE = {
  opening: 'Opening the camera. I’ll talk you through each step.',
  setup: 'Prop your phone upright at hip height, screen facing you. I’ll start once it’s steady.',
  setupLidar: 'This is the LiDAR scan. Prop your phone upright at hip height, with the back camera facing you. I’ll start once it’s steady, and talk you through it.',
  straighter: 'Stand the phone up straighter.',
  propUp: 'Prop your phone upright, about hip height, screen facing you.',
  holdItThere: 'That’s it. Hold it there.',
  tapStart: 'When the phone is propped up, tap Start, then walk back.',
  walkBack: 'Great, leave it there. Now walk back, away from the phone, until your whole body is in the picture. Face the phone, feet apart, and hold your arms out a little, like an A. I’ll tell you when you’re in the right spot.',
  walkBackTapped: 'Walk back until your whole body is in the picture, face the phone and hold your arms out a little. I’ll tell you when you’re in the right spot.',
  steadySide: 'Phone is steady again. Turn to your right, so your side faces the phone, arms by your sides.',
  turnTapped: 'Turn to your right, arms by your sides.',
  phoneMoved: 'The phone moved. Prop it back up.',
  fallback: 'Stand so your whole body fits the outline, and hold still.',
  perfect: 'Perfect. Hold still.',
  backSmall: 'Take a small step back.',
  backTwo: 'Take two steps back.',
  closerSmall: 'Take a small step closer.',
  closerTwo: 'Take two steps closer.',
  roomTooSmall: 'If you can’t step back any further, move the phone further away from you instead.',
  didNotSave: 'That photo did not save. Trying again.',
  gotIt: 'Got it.',
  again: 'Let’s try again.',
  photoTwo: 'That one’s good. Now photo two. Turn to your right, so your side faces the phone, and let your arms hang down by your sides. Stay where you are.',
  done: 'That’s both photos. All done. You can come back to your phone now.',
  resume: 'Okay, carrying on.',
  paused: 'Paused. Tap Resume when you’re ready.',
  three: '3',
  two: '2',
  one: '1',
  poseFront: 'Feet apart, arms held out from your sides like an A.',
  poseSide: 'Side-on to the camera, arms straight down.',
} as const;

export const ADVICE: Record<Advice, string> = {
  no_person: 'I can’t see you yet. Stand in the middle of the picture.',
  more_than_one: 'I can see someone else. Make sure only you are in the picture.',
  too_dark: 'It’s too dark. Turn on a light or face a window.',
  closer: 'Take a step closer.',
  back: 'Take a step back.',
  feet: 'I can’t see your feet. Take a step back.',
  head: 'Your head is cut off. Take a step back.',
  step_left: 'Move a little to your left.',
  step_right: 'Move a little to your right.',
  arms: 'Hold your arms out from your sides, like an A.',
  face: 'Face the phone straight on.',
  turn: 'Turn to your right, so your side faces the phone.',
  ok: 'Perfect. Hold still.',
};

export const ISSUE_TEXT: Record<Issue, string> = {
  no_person: 'I could not see you. Stand in the middle of the picture.',
  arms_too_close: 'Hold your arms out from your sides, so there is a gap at your waist.',
  too_far: 'You are too far away. Take a step closer.',
  feet_cut_off: 'Your feet are cut off. Take a step back.',
  head_cut_off: 'Your head is cut off. Take a step back.',
  not_facing: 'Face the camera straight on.',
  not_side_on: 'Turn fully sideways to the camera.',
  too_dark: 'It is too dark. Turn on a light or face a window.',
  more_than_one: 'Make sure only you are in the picture.',
};

export const SCRIPT =
  'Here’s how the scan works. Wear fitted clothes, and take off anything baggy. ' +
  'Prop your phone upright at about hip height, with the screen facing you. ' +
  'Then walk back, about six to nine feet. I’ll tell you to step closer or further back until your whole body is in the picture. ' +
  'For the first photo, face the phone with your arms held out like an A. For the second, turn to your right, with your arms by your sides. ' +
  'I’ll count down before each photo, and tell you if one needs a retake. Your photos never leave your phone.';

/** Everything the voice can say, for the recording script. */
export const ALL_LINES: string[] = [...new Set([...Object.values(VOICE), ...Object.values(ADVICE), ...Object.values(ISSUE_TEXT), SCRIPT])];
