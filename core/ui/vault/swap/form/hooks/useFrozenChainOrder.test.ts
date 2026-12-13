// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { describe, expect, it } from 'vitest'

import { sortByChainBalance } from '../sortByChainBalance'
import { ChainSummary } from './useChainSummaries'
import { useFrozenChainOrder } from './useFrozenChainOrder'

type Item = { chain: Chain; balance: number }

const item = (chain: Chain, balance = 0): Item => ({ chain, balance })

const chainsOf = (items: Item[]) => items.map(({ chain }) => chain)

type FrozenChainOrderProps = {
  items: Item[]
  isOpen: boolean
  isOrderReady?: boolean
}

const renderFrozenChainOrder = (initialProps: FrozenChainOrderProps) =>
  renderHook(
    ({ isOrderReady = true, ...props }: FrozenChainOrderProps) =>
      useFrozenChainOrder({ ...props, isOrderReady }),
    { initialProps }
  )

const summary = (totalUsd: number): ChainSummary => ({
  feeCoinAmount: 0,
  totalUsd,
})

const pickerChains = [
  item(Chain.Bitcoin),
  item(Chain.Ethereum),
  item(Chain.Solana),
]

const openPicker = (
  chainSummaries: Partial<Record<Chain, ChainSummary>> | undefined
): FrozenChainOrderProps => ({
  items: sortByChainBalance({ items: pickerChains, chainSummaries }),
  isOpen: true,
  isOrderReady: chainSummaries !== undefined,
})

describe('useFrozenChainOrder', () => {
  it('passes the live order through while the picker is closed', () => {
    const { result, rerender } = renderFrozenChainOrder({
      items: [item(Chain.Bitcoin), item(Chain.Ethereum)],
      isOpen: false,
    })

    rerender({
      items: [item(Chain.Ethereum), item(Chain.Bitcoin)],
      isOpen: false,
    })

    expect(chainsOf(result.current)).toEqual([Chain.Ethereum, Chain.Bitcoin])
  })

  it('keeps the rows in place when a late balance re-sorts the list while open', () => {
    const { result, rerender } = renderFrozenChainOrder({
      items: [
        item(Chain.Bitcoin, 10),
        item(Chain.Ethereum),
        item(Chain.Solana),
      ],
      isOpen: true,
    })

    const lateSolana = item(Chain.Solana, 500)
    rerender({
      items: [lateSolana, item(Chain.Bitcoin, 10), item(Chain.Ethereum)],
      isOpen: true,
    })

    expect(chainsOf(result.current)).toEqual([
      Chain.Bitcoin,
      Chain.Ethereum,
      Chain.Solana,
    ])
    expect(result.current[2]).toBe(lateSolana)
  })

  it('takes the current order the next time the picker opens', () => {
    const { result, rerender } = renderFrozenChainOrder({
      items: [item(Chain.Bitcoin), item(Chain.Ethereum)],
      isOpen: true,
    })

    const resorted = [item(Chain.Ethereum, 5), item(Chain.Bitcoin)]
    rerender({ items: resorted, isOpen: true })
    rerender({ items: resorted, isOpen: false })
    rerender({ items: resorted, isOpen: true })

    expect(chainsOf(result.current)).toEqual([Chain.Ethereum, Chain.Bitcoin])
  })

  it('sorts a picker opened before any summaries once they arrive, then holds that order', () => {
    const { result, rerender } = renderFrozenChainOrder(openPicker(undefined))

    expect(chainsOf(result.current)).toEqual([
      Chain.Bitcoin,
      Chain.Ethereum,
      Chain.Solana,
    ])

    rerender(
      openPicker({ [Chain.Solana]: summary(500), [Chain.Bitcoin]: summary(10) })
    )

    expect(chainsOf(result.current)).toEqual([
      Chain.Solana,
      Chain.Bitcoin,
      Chain.Ethereum,
    ])

    rerender(
      openPicker({
        [Chain.Solana]: summary(500),
        [Chain.Bitcoin]: summary(10),
        [Chain.Ethereum]: summary(900),
      })
    )

    expect(chainsOf(result.current)).toEqual([
      Chain.Solana,
      Chain.Bitcoin,
      Chain.Ethereum,
    ])
  })

  it('keeps a captured order if the summaries go missing while open', () => {
    const { result, rerender } = renderFrozenChainOrder({
      items: [item(Chain.Ethereum, 5), item(Chain.Bitcoin)],
      isOpen: true,
    })

    rerender({
      items: [item(Chain.Bitcoin), item(Chain.Ethereum)],
      isOpen: true,
      isOrderReady: false,
    })

    expect(chainsOf(result.current)).toEqual([Chain.Ethereum, Chain.Bitcoin])
  })

  it('puts a chain added while open at the end and drops a removed one', () => {
    const { result, rerender } = renderFrozenChainOrder({
      items: [item(Chain.Bitcoin), item(Chain.Ethereum), item(Chain.Solana)],
      isOpen: true,
    })

    rerender({
      items: [
        item(Chain.THORChain, 99),
        item(Chain.Solana),
        item(Chain.Bitcoin),
      ],
      isOpen: true,
    })

    expect(chainsOf(result.current)).toEqual([
      Chain.Bitcoin,
      Chain.Solana,
      Chain.THORChain,
    ])
  })
})
