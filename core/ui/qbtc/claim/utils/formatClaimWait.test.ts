import { describe, expect, it } from 'vitest'

import { formatClaimWait } from './formatClaimWait'

const blocks = (count: number) => count * 600

describe('formatClaimWait', () => {
  it.each([
    ['a full 4,320-block wait', blocks(4320), '30 days'],
    ['days and hours', blocks(4320 - 9), '29 days 23 hr'],
    ['exactly one day', blocks(144), '1 day'],
    ['just under one day', blocks(143), '23 hr 50 min'],
    ['hours and minutes', blocks(44), '7 hr 20 min'],
    ['whole hours', blocks(6), '1 hr'],
    ['one block', blocks(1), '10 min'],
  ])('formats %s', (_, seconds, expected) => {
    expect(formatClaimWait({ seconds, locale: 'en' })).toBe(expected)
  })

  it('uses the units of the given language', () => {
    expect(formatClaimWait({ seconds: blocks(4320), locale: 'de' })).toBe(
      '30 Tg.'
    )
  })
})
