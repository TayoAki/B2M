import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useCallback, useRef, useState } from 'react';
import { categoryById } from '../lib/categories';
import { spokenToDigits } from '../lib/spoken';

/**
 * Talk instead of typing: tap the mic, say "spent 12 on lunch", and the words come back as text
 * once you stop. Works in the phone app and in Chrome and Safari on the web.
 */
export function useVoice(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState('');
  const heard = useRef('');
  const active = useRef(false);

  useSpeechRecognitionEvent('start', () => {
    if (active.current) setListening(true);
  });
  useSpeechRecognitionEvent('result', (e) => {
    if (!active.current) return;
    const t = e.results[0]?.transcript ?? '';
    heard.current = t;
    setPartial(t);
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (!active.current) return;
    setError(
      e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'Leftover needs the microphone. Turn it on in your phone settings.'
        : e.error === 'no-speech' || e.error === 'speech-timeout'
          ? 'I did not catch that. Tap the mic and try again.'
          : e.error === 'aborted'
            ? ''
            : 'Voice is not available right now. You can type instead.',
    );
  });
  useSpeechRecognitionEvent('end', () => {
    if (!active.current) return;
    active.current = false;
    setListening(false);
    setPartial('');
    const t = heard.current.trim();
    heard.current = '';
    if (t) onFinal(spokenToDigits(t));
  });

  const available = (() => {
    try {
      return ExpoSpeechRecognitionModule.isRecognitionAvailable();
    } catch {
      return false;
    }
  })();

  const start = useCallback(async () => {
    setError('');
    try {
      const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!p.granted) {
        setError('Leftover needs the microphone. Turn it on in your phone settings.');
        return;
      }
      heard.current = '';
      active.current = true;
      ExpoSpeechRecognitionModule.start({
        lang: Intl.DateTimeFormat().resolvedOptions().locale || 'en-US',
        interimResults: true,
        continuous: false,
        addsPunctuation: false,
        iosTaskHint: 'dictation',
        // Words people say when logging, so the recognizer expects them.
        contextualStrings: ['spent', 'dollars', 'bucks', 'paid', ...['food', 'groceries', 'coffee', 'transport', 'shopping', 'fun', 'health', 'home'].map((c) => categoryById(c).label)],
      });
    } catch {
      active.current = false;
      setError('Voice is not available right now. You can type instead.');
    }
  }, []);

  const stop = useCallback(() => {
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Not started.
    }
  }, []);

  return { available, listening, partial, error, start, stop };
}
