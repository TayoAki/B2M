// The scan's spoken guide.
//
// Every line is recorded ahead of time with an open-source voice model (see voice-lines.ts
// and scripts/make-voice.py) and played as ordinary audio, so it sounds the same on every
// phone and doesn't depend on the phone having a text-to-speech voice. Anything without a
// recording falls back to the phone's own speech.
//
// Phone browsers only allow sound that starts from a tap: the Prep screen's "Agree and open
// camera" tap calls unlockVoice(), which starts playback on the one audio element used for
// every line, and that unlocks it for the rest of the visit. In the app, recordings play even
// with the iPhone's silent switch on.
import { Asset } from 'expo-asset';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { CLIPS } from './voice-clips';

type Line = string | readonly string[];

let last = '';
let busy = false;
let run = 0; // bumps on every stop, so callbacks from an older line are ignored
let parts: string[] = [];
let queued: string[] | null = null;
let poll: ReturnType<typeof setTimeout> | null = null;

// One player for everything (one element on the web, so a single tap unlocks it).
let webEl: HTMLAudioElement | null = null;
let native: AudioPlayer | null = null;

function web() {
  if (!webEl && typeof Audio !== 'undefined') {
    webEl = new Audio();
    webEl.preload = 'auto';
  }
  return webEl;
}

function nativePlayer() {
  if (!native) {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    native = createAudioPlayer(null);
    native.addListener('playbackStatusUpdate', (st) => {
      if (st.didJustFinish) next(nativeRun);
    });
  }
  return native;
}
let nativeRun = 0;

function speakFallback(text: string, mine: number) {
  try {
    Speech.speak(text, { rate: 1.0, onDone: () => next(mine), onStopped: () => next(mine), onError: () => next(mine) });
  } catch {
    next(mine);
  }
}

function playPart(text: string, mine: number) {
  const clip = CLIPS[text];
  if (clip == null) return speakFallback(text, mine);
  try {
    if (Platform.OS === 'web') {
      const el = web();
      if (!el) return speakFallback(text, mine);
      el.onended = () => next(mine);
      el.src = Asset.fromModule(clip).uri;
      // play() must start inside the tap that unlocks sound, so nothing above may await.
      el.play().catch(() => speakFallback(text, mine));
    } else {
      const p = nativePlayer();
      nativeRun = mine;
      p.replace(clip);
      p.play();
    }
  } catch {
    speakFallback(text, mine);
  }
}

function next(mine: number) {
  if (mine !== run) return;
  const t = parts.shift();
  if (t) return playPart(t, mine);
  busy = false;
}

function stopSound() {
  run++;
  parts = [];
  busy = false;
  try {
    Speech.stop();
  } catch {}
  try {
    webEl?.pause();
  } catch {}
  try {
    native?.pause();
  } catch {}
}

const asParts = (line: Line) => (typeof line === 'string' ? [line] : [...line]).filter(Boolean);

/** Speak now, cutting off whatever is being said. Skips an exact repeat unless `again`. */
export function say(line: Line, again = false) {
  const p = asParts(line);
  const key = p.join(' ');
  if (!key || (key === last && !again)) return;
  queued = null;
  stopSound();
  last = key;
  busy = true;
  parts = p;
  next(run);
}

/**
 * Speak as soon as the current line has finished, so instructions aren't cut off half-way.
 * If several are waiting, only the newest is said.
 */
export function sayNext(line: Line) {
  queued = asParts(line);
  if (poll) return;
  const tick = () => {
    if (busy) {
      poll = setTimeout(tick, 150);
      return;
    }
    poll = null;
    const t = queued;
    queued = null;
    if (t?.length) say(t, true);
  };
  tick();
}

/** Call from inside a tap, before any await: lets mobile browsers play sound for the rest of the visit. */
export function unlockVoice(line: Line) {
  say(line, true);
}

/** Whether a line is still being said, so a new one doesn't cut it off. */
export async function speaking(): Promise<boolean> {
  return busy;
}

/** The last thing said, for the Repeat button. */
export const lastLine = () => last;

export function hush() {
  last = '';
  queued = null;
  if (poll) clearTimeout(poll);
  poll = null;
  stopSound();
}
