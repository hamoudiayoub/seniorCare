import type { IntroAudio, Locale } from '@seniorcare/shared';
import * as Speech from 'expo-speech';

/**
 * Soothing introductions requested during user tests (finding R1). They are spoken in Arabic
 * whatever the UI language, as they are commonly recited in Morocco.
 */
export const INTRO_TEXT: Record<Exclude<IntroAudio, 'NONE'>, string> = {
  BASMALA: 'بسم الله الرحمن الرحيم',
  INVOCATION: 'اللهم رب الناس، أذهب البأس، اشف أنت الشافي',
};

const LANG: Record<Locale, string> = { fr: 'fr-FR', ar: 'ar' };

export interface SpeakOptions {
  enabled: boolean;
  locale: Locale;
  intro?: IntroAudio;
}

/** Voice assistant (finding R2): slow, clear speech; optional intro first. */
export function speak(text: string, options: SpeakOptions): void {
  if (!options.enabled || !text.trim()) return;
  void Speech.stop();
  if (options.intro && options.intro !== 'NONE') {
    Speech.speak(INTRO_TEXT[options.intro], { language: 'ar', rate: 0.8 });
  }
  Speech.speak(text, { language: LANG[options.locale], rate: options.locale === 'ar' ? 0.85 : 0.9 });
}

export function stopSpeaking(): void {
  void Speech.stop();
}
