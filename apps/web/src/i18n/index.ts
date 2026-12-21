import { tr, type TranslationDict } from './tr';
import { en } from './en';

export type Locale = 'tr' | 'en';

export const MESSAGES: Readonly<Record<Locale, TranslationDict>> = {
  tr,
  en,
};

export function isLocale(value: unknown): value is Locale {
  return value === 'tr' || value === 'en';
}
