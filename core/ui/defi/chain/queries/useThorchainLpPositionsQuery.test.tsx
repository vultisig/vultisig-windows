// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DefiPosition } from '../../../storage/defiPositions'

const storage = vi.hoisted(() => ({
  selectedPositionIds: [] as string[],
}))

vi.mock('../../../vault/state/currentVaultCoins', () => ({
  useCurrentVaultAddress: () => 'thor1me',
}))
vi.mock('../../../storage/defiPositions', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../storage/defiPositions')>()),
  useDefiPositions: () => storage.selectedPositionIds,
}))

import { useThorchainLpPositionsQuery } from './useThorchainLpPositionsQuery'

const btcLp: DefiPosition = {
  id: 'thorchain-lp-btc-btc',
  name: 'RUNE/BTC',
  ticker: 'BTC',
  type: 'lp',
  chain: Chain.THORChain,
  coin: { ...chainFeeCoin[Chain.Bitcoin], chain: Chain.Bitcoin },
  poolAsset: 'BTC.BTC',
  legacyIds: ['thor-lp-rune-btc'],
}

// Mainnet thornode record, trimmed to the fields the query reads.
const btcLpRecord = {
  asset: 'BTC.BTC',
  units: '123456789',
  rune_redeem_value: '1000000000',
  asset_redeem_value: '100000',
  rune_deposit_value: '900000000',
  asset_deposit_value: '90000',
}

const renderQuery = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )

  return renderHook(
    () => useThorchainLpPositionsQuery({ selectedPositions: [btcLp] }),
    { wrapper }
  )
}

describe('useThorchainLpPositionsQuery', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps a position selected under its legacy id', async () => {
    storage.selectedPositionIds = ['thor-lp-rune-btc']
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(btcLpRecord)))
    )

    const { result } = renderQuery()

    await waitFor(() => expect(result.current.data).toBeDefined())

    expect(result.current.data).toEqual([
      expect.objectContaining({
        position: btcLp,
        runeAmount: 10,
        assetAmount: 0.001,
        poolUnits: '123456789',
      }),
    ])
  })

  it('drops a position the user has not selected', async () => {
    storage.selectedPositionIds = ['thor-bond-rune']
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(btcLpRecord)))
    )

    const { result } = renderQuery()

    await waitFor(() => expect(result.current.data).toBeDefined())

    expect(result.current.data).toEqual([])
  })
})
