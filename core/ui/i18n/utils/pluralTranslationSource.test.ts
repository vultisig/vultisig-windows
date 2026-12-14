import i18next from 'i18next'
import { describe, expect, it } from 'vitest'

import { en } from '../locales/en'
import { hr } from '../locales/hr'
import { ru } from '../locales/ru'
import { getPluralTranslationSource } from './pluralTranslationSource'

describe('locale-specific plural generation', () => {
  it('adds required target forms while retaining singular and nested source text', () => {
    const source = {
      nested: { count_one: '{{count}} item', count_other: '{{count}} items' },
    }
    expect(getPluralTranslationSource({ source, locale: 'ru' })).toEqual({
      nested: {
        count_one: '{{count}} item',
        count_other: '{{count}} items',
        count_few: '{{count}} items',
        count_many: '{{count}} items',
      },
    })
    expect(source).toEqual({
      nested: { count_one: '{{count}} item', count_other: '{{count}} items' },
    })
  })
  it.each([
    {
      locale: 'hr',
      copy: hr,
      expected: [
        '0 uputa',
        '1 uputa',
        '2 upute',
        '4 upute',
        '5 uputa',
        '11 uputa',
        '21 uputa',
        '22 upute',
      ],
    },
    {
      locale: 'ru',
      copy: ru,
      expected: [
        '0 инструкций',
        '1 инструкция',
        '2 инструкции',
        '4 инструкции',
        '5 инструкций',
        '11 инструкций',
        '21 инструкция',
        '22 инструкции',
      ],
    },
  ])(
    'resolves actual $locale instruction counts without English fallback',
    async ({ locale, copy, expected }) => {
      const instance = i18next.createInstance()
      await instance.init({
        lng: locale,
        fallbackLng: 'en',
        resources: { en: { translation: en }, [locale]: { translation: copy } },
      })
      expect(
        [0, 1, 2, 4, 5, 11, 21, 22].map(count =>
          instance.t('solana_review_instructions', { count })
        )
      ).toEqual(expected)
    }
  )
})
