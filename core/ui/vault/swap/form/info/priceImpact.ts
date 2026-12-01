import { SwapQuoteResult } from '@vultisig/core-chain/swap/quote/SwapQuote'
import { matchRecordUnion } from '@vultisig/lib-utils/matchRecordUnion'

const bpsPerUnit = 10_000
const percentFractionDigits = 2

// Bands mirror iOS `SwapCryptoLogic.priceImpactColor`, applied to the
// displayed percentage: better than -1% is good, better than -3% average.
const goodThresholdPercent = -1
const averageThresholdPercent = -3

export type PriceImpactLevel = 'good' | 'average' | 'high'

/** A price impact rendered for display: signed percentage plus its band. */
export type PriceImpactDisplay = {
  percent: string
  level: PriceImpactLevel
}

/**
 * Fractional price impact of a quote (`0.0133` == 1.33% of output lost), or
 * `undefined` when the provider does not report one.
 *
 * Native quotes carry it as `fees.slippage_bps` (positive == cost). General
 * quotes (SwapKit) report `priceImpactFraction` as `outUSD / inUSD - 1`
 * (negative == cost), so negate once here to match the positive-is-cost
 * convention expected by {@link formatPriceImpact}.
 */
export const getSwapPriceImpact = (
  quote: SwapQuoteResult
): number | undefined =>
  matchRecordUnion<SwapQuoteResult, number | undefined>(quote, {
    native: ({ fees: { slippage_bps: slippageBps } }) =>
      slippageBps === undefined || !Number.isFinite(slippageBps)
        ? undefined
        : slippageBps / bpsPerUnit,
    general: ({ priceImpactFraction }) =>
      priceImpactFraction === undefined || !Number.isFinite(priceImpactFraction)
        ? undefined
        : -priceImpactFraction,
  })

/**
 * Formats a fractional price impact as a signed percentage and its quality
 * tier. The provider reports impact as a cost, so the value is negated for
 * display — a swap that gains the user output reads `+0.39%`, zero reads
 * `0.00%`, and one that costs them reads `-1.33%`.
 */
export const formatPriceImpact = (
  impact: number | undefined
): PriceImpactDisplay | undefined => {
  if (impact === undefined || !Number.isFinite(impact)) return undefined

  const displayImpact = -impact
  const rounded = Number((displayImpact * 100).toFixed(percentFractionDigits))
  const percentValue = rounded === 0 ? 0 : rounded
  const sign = percentValue > 0 ? '+' : ''

  return {
    percent: `${sign}${percentValue.toFixed(percentFractionDigits)}%`,
    level:
      percentValue > goodThresholdPercent
        ? 'good'
        : percentValue > averageThresholdPercent
          ? 'average'
          : 'high',
  }
}
