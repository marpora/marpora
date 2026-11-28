import { describe, expect, it } from 'vitest'
import { htmlLang, isLanguage, languageList, normalizeLanguage, searchPhrasesFor, translator, type Language } from '../src/lib/i18n'
import { loadPreferences, preferencesKey } from '../src/lib/preferences'
import { welcomeFor } from '../src/lib/samples'
import { onlineStarter } from '../src/lib/web'
import { builtins } from '../src/lib/template-library'
import { localizedText } from '../src/lib/theme-pack'

const expectedCodes: Language[] = ['en', 'zh', 'zh-TW', 'ja', 'de', 'ko', 'fr', 'es', 'pt']

describe('i18n multi-language support', () => {
  it('supports all nine languages with metadata, translations, search phrases and samples', () => {
    expect(languageList.map(item => item.code)).toEqual(expectedCodes)

    for (const code of expectedCodes) {
      expect(isLanguage(code)).toBe(true)
      expect(htmlLang(code)).toBeTruthy()
      const t = translator(code)
      expect(t('save')).toBeTruthy()
      expect(t('preferences')).toBeTruthy()
      expect(t('welcomeName')).toMatch(/\.md$/)
      expect(welcomeFor(code)).toContain('Marpora')
      expect(onlineStarter(code)).toContain('marp: true')
      if (code === 'en') {
        expect(searchPhrasesFor(code)).toEqual({})
      } else {
        expect(searchPhrasesFor(code).Find).toBeTruthy()
      }
      for (const pack of builtins) {
        expect(localizedText(pack.name, code)).toBeTruthy()
        expect(localizedText(pack.description, code)).toBeTruthy()
      }
    }
  })

  it('normalizes language aliases and persists valid preferences', () => {
    expect(normalizeLanguage('zh-TW')).toBe('zh-TW')
    expect(normalizeLanguage('zh-tw')).toBe('zh-TW')
    expect(normalizeLanguage('zh-Hant')).toBe('zh-TW')
    expect(normalizeLanguage('zh-CN')).toBe('zh')
    expect(normalizeLanguage('JA')).toBe('ja')
    expect(normalizeLanguage('unknown')).toBeNull()

    localStorage.setItem(preferencesKey, JSON.stringify({ language: 'ja' }))
    expect(loadPreferences().language).toBe('ja')
    localStorage.removeItem(preferencesKey)
  })
})
