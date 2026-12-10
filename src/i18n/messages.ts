export type Locale = 'en' | 'zh'

export const LOCALES: Locale[] = ['en', 'zh']

export const LOCALE_STORAGE_KEY = 'swiftmesh.locale'

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'zh'
}

export function readStoredLocale(): Locale {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isLocale(raw)) return raw
  } catch {
    /* ignore */
  }
  return 'en'
}

export function writeStoredLocale(locale: Locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    /* ignore */
  }
}

/** English is the source of truth for keys. */

import { en, type MessageKey } from './en'
import { zh } from './zh'

export { en, zh, type MessageKey }

const catalogs: Record<Locale, Record<MessageKey, string>> = { en, zh }

export type TranslateVars = Record<string, string | number>

export function translate(locale: Locale, key: MessageKey, vars?: TranslateVars): string {
  const template = catalogs[locale][key] ?? en[key] ?? String(key)
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    vars[name] !== undefined ? String(vars[name]) : `{${name}}`
  )
}
