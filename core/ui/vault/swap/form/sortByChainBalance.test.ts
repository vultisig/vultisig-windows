import { Chain } from '@vultisig/core-chain/Chain'
import { describe, expect, it } from 'vitest'

import { sortByChainBalance } from './sortByChainBalance'

const items = [
  { chain: Chain.Bitcoin },
  { chain: Chain.Ethereum },
  { chain: Chain.Solana },
  { chain: Chain.THORChain },
]

const summary = (totalUsd: number) => ({ feeCoinAmount: 0, totalUsd })

describe('sortByChainBalance', () => {
  it('puts the chains holding the most fiat value first', () => {
    const sorted = sortByChainBalance({
      items,
      chainSummaries: {
        [Chain.Bitcoin]: summary(10),
        [Chain.Ethereum]: summary(500),
        [Chain.Solana]: summary(0),
        [Chain.THORChain]: summary(75),
      },
    })

    expect(sorted.map(({ chain }) => chain)).toEqual([
      Chain.Ethereum,
      Chain.THORChain,
      Chain.Bitcoin,
      Chain.Solana,
    ])
  })

  it('keeps the incoming order for chains with equal balances', () => {
    const sorted = sortByChainBalance({
      items,
      chainSummaries: {
        [Chain.Bitcoin]: summary(0),
        [Chain.Ethereum]: summary(0),
        [Chain.Solana]: summary(20),
        [Chain.THORChain]: summary(0),
      },
    })

    expect(sorted.map(({ chain }) => chain)).toEqual([
      Chain.Solana,
      Chain.Bitcoin,
      Chain.Ethereum,
      Chain.THORChain,
    ])
  })

  it('treats a chain without a summary as empty', () => {
    const sorted = sortByChainBalance({
      items,
      chainSummaries: { [Chain.Solana]: summary(1) },
    })

    expect(sorted.map(({ chain }) => chain)).toEqual([
      Chain.Solana,
      Chain.Bitcoin,
      Chain.Ethereum,
      Chain.THORChain,
    ])
  })

  it('leaves the order untouched while summaries are loading', () => {
    expect(sortByChainBalance({ items, chainSummaries: undefined })).toBe(items)
  })

  it('does not mutate the input', () => {
    const input = [...items]

    sortByChainBalance({
      items: input,
      chainSummaries: { [Chain.THORChain]: summary(1) },
    })

    expect(input).toEqual(items)
  })
})
