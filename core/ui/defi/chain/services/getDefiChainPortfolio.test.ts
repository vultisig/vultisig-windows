import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { describe, expect, it } from 'vitest'

import { DefiPosition } from '../../../storage/defiPositions'
import { DefiChainPositions } from '../queries/types'
import {
  getDefiChainPortfolio,
  LpPositionAmounts,
} from './getDefiChainPortfolio'

const runePrice = 2

const btcLp: DefiPosition = {
  id: 'thorchain-lp-btc-btc',
  name: 'RUNE/BTC',
  ticker: 'BTC',
  type: 'lp',
  chain: Chain.THORChain,
  coin: { ...chainFeeCoin[Chain.Bitcoin], chain: Chain.Bitcoin },
  poolAsset: 'BTC.BTC',
  legacyIds: ['thor-lp-rune-btc'],
  // 1 BTC = 30,000 RUNE
  poolAssetPrice: 30_000,
}

const ethLp: DefiPosition = {
  id: 'thorchain-lp-eth-eth',
  name: 'RUNE/ETH',
  ticker: 'ETH',
  type: 'lp',
  chain: Chain.THORChain,
  coin: { ...chainFeeCoin[Chain.Ethereum], chain: Chain.Ethereum },
  poolAsset: 'ETH.ETH',
  legacyIds: ['thor-lp-rune-eth'],
  // 1 ETH = 1,500 RUNE
  poolAssetPrice: 1_500,
}

// (10 RUNE + 0.001 BTC × 30,000) × $2 = $80
const btcLpAmounts: LpPositionAmounts = {
  position: { id: btcLp.id },
  runeAmount: 10,
  assetAmount: 0.001,
}

// (5 RUNE + 0.01 ETH × 1,500) × $2 = $40
const ethLpAmounts: LpPositionAmounts = {
  position: { id: ethLp.id },
  runeAmount: 5,
  assetAmount: 0.01,
}

const bondAndStake: DefiChainPositions = {
  bond: {
    totalBonded: 50_00000000n,
    positions: [
      {
        id: 'thor-bond-rune',
        nodeAddress: 'thor1node',
        amount: 50_00000000n,
        apy: 0,
        nextReward: 0,
        status: 'Active',
        canUnbond: false,
        fiatValue: 100,
      },
    ],
    availableNodes: [],
    recentChurns: [],
  },
  stake: {
    positions: [
      {
        id: 'thor-stake-tcy',
        ticker: 'TCY',
        amount: 25_00000000n,
        fiatValue: 50,
      },
    ],
  },
}

const allSelected = [
  'thor-bond-rune',
  'thor-stake-tcy',
  'thorchain-lp-btc-btc',
  'thorchain-lp-eth-eth',
]

const thorchainVault = {
  chain: Chain.THORChain,
  selectedPositionIds: allSelected,
  positions: bondAndStake,
  lpPositions: [btcLp, ethLp],
  lpAmounts: [btcLpAmounts, ethLpAmounts],
  basePrice: runePrice,
}

describe('getDefiChainPortfolio', () => {
  it('adds liquidity pool positions to bond and stake', () => {
    expect(getDefiChainPortfolio(thorchainVault)).toEqual({
      totalFiat: expect.closeTo(100 + 50 + 80 + 40),
      positionsWithBalanceCount: 4,
    })
  })

  it('counts an LP-only vault, which the bond and stake total reported as $0', () => {
    expect(
      getDefiChainPortfolio({ ...thorchainVault, positions: undefined })
    ).toEqual({
      totalFiat: expect.closeTo(120),
      positionsWithBalanceCount: 2,
    })
  })

  it('leaves out LP positions the user has not selected, as the LPs tab does', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        selectedPositionIds: [
          'thor-bond-rune',
          'thor-stake-tcy',
          'thorchain-lp-btc-btc',
        ],
      })
    ).toEqual({
      totalFiat: expect.closeTo(230),
      positionsWithBalanceCount: 3,
    })
  })

  it('honours a legacy LP position id', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        selectedPositionIds: ['thor-lp-rune-btc'],
      })
    ).toEqual({
      totalFiat: expect.closeTo(80),
      positionsWithBalanceCount: 1,
    })
  })

  it('prices with the current pool list, not a price cached with the amounts', () => {
    // The pool list refreshes on its own; the amounts read does not. A BTC
    // quote that moved from 30,000 to 40,000 RUNE must show in the total.
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpPositions: [{ ...btcLp, poolAssetPrice: 40_000 }],
        lpAmounts: [btcLpAmounts],
      })
    ).toEqual({
      totalFiat: expect.closeTo(100),
      positionsWithBalanceCount: 1,
    })
  })

  it('ignores amounts for a pool the list no longer carries', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpPositions: [ethLp],
        lpAmounts: [btcLpAmounts, ethLpAmounts],
      })
    ).toEqual({
      totalFiat: expect.closeTo(40),
      positionsWithBalanceCount: 1,
    })
  })

  it('prices the pool asset through its pool, not a token price feed', () => {
    // An obscure token the price feeds do not know: 3,000 of it is worth
    // 2 RUNE in its pool, so the position is 4 RUNE × $2, not millions.
    const gldLp: DefiPosition = {
      ...ethLp,
      id: 'thorchain-lp-arb-gld',
      name: 'RUNE/GLD',
      ticker: 'GLD',
      poolAsset: 'ARB.GLD-0XAFD0',
      legacyIds: [],
      poolAssetPrice: 2 / 3_000,
    }

    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        selectedPositionIds: ['thorchain-lp-arb-gld'],
        lpPositions: [gldLp],
        lpAmounts: [
          { position: { id: gldLp.id }, runeAmount: 2, assetAmount: 3_000 },
        ],
      })
    ).toEqual({
      totalFiat: expect.closeTo(8),
      positionsWithBalanceCount: 1,
    })
  })

  it('values the RUNE leg alone when the pool has no asset price yet', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpPositions: [{ ...btcLp, poolAssetPrice: undefined }],
        lpAmounts: [btcLpAmounts],
      })
    ).toEqual({
      totalFiat: expect.closeTo(20),
      positionsWithBalanceCount: 1,
    })
  })

  it('still counts an LP position while the RUNE price is missing', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpAmounts: [btcLpAmounts],
        basePrice: undefined,
      })
    ).toEqual({ totalFiat: 0, positionsWithBalanceCount: 1 })
  })

  it('ignores a selected pool the vault holds nothing in', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpAmounts: [
          { position: { id: btcLp.id }, runeAmount: 0, assetAmount: 0 },
        ],
      })
    ).toEqual({ totalFiat: 0, positionsWithBalanceCount: 0 })
  })

  it('prices MayaChain LP positions in CACAO', () => {
    const mayaEthLp: DefiPosition = {
      ...ethLp,
      id: 'mayachain-lp-eth-eth',
      name: 'CACAO/ETH',
      chain: Chain.MayaChain,
      legacyIds: [],
      // 1 ETH = 16,780 CACAO
      poolAssetPrice: 16_780,
    }

    expect(
      getDefiChainPortfolio({
        chain: Chain.MayaChain,
        selectedPositionIds: ['mayachain-lp-eth-eth'],
        positions: undefined,
        // (13.2265 CACAO + 0.0008 ETH × 16,780) × $0.123
        lpPositions: [mayaEthLp],
        lpAmounts: [
          {
            position: { id: mayaEthLp.id },
            runeAmount: 13.2265,
            assetAmount: 0.0008,
          },
        ],
        basePrice: 0.123,
      })
    ).toEqual({
      totalFiat: expect.closeTo((13.2265 + 0.0008 * 16_780) * 0.123),
      positionsWithBalanceCount: 1,
    })
  })

  it('reports nothing before any source has loaded', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpAmounts: undefined,
        basePrice: undefined,
      })
    ).toEqual({ totalFiat: 0, positionsWithBalanceCount: 0 })
  })
})
