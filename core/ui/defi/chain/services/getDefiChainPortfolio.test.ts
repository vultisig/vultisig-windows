import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { coinKeyToString } from '@vultisig/core-chain/coin/Coin'
import { describe, expect, it } from 'vitest'

import { DefiPosition } from '../../../storage/defiPositions'
import { DefiChainPositions } from '../queries/types'
import {
  getDefiChainPortfolio,
  LpPositionAmounts,
} from './getDefiChainPortfolio'

const btcCoin = { ...chainFeeCoin[Chain.Bitcoin], chain: Chain.Bitcoin }
const ethCoin = { ...chainFeeCoin[Chain.Ethereum], chain: Chain.Ethereum }

const runeKey = coinKeyToString({ chain: Chain.THORChain })
const cacaoKey = coinKeyToString({ chain: Chain.MayaChain })
const btcKey = coinKeyToString(btcCoin)
const ethKey = coinKeyToString(ethCoin)

const prices = {
  [runeKey]: 2,
  [cacaoKey]: 0.5,
  [btcKey]: 60_000,
  [ethKey]: 3_000,
}

const btcLp: DefiPosition = {
  id: 'thorchain-lp-btc-btc',
  name: 'RUNE/BTC',
  ticker: 'BTC',
  type: 'lp',
  chain: Chain.THORChain,
  coin: btcCoin,
  poolAsset: 'BTC.BTC',
  legacyIds: ['thor-lp-rune-btc'],
}

const ethLp: DefiPosition = {
  id: 'thorchain-lp-eth-eth',
  name: 'RUNE/ETH',
  ticker: 'ETH',
  type: 'lp',
  chain: Chain.THORChain,
  coin: ethCoin,
  poolAsset: 'ETH.ETH',
  legacyIds: ['thor-lp-rune-eth'],
}

// 10 RUNE × $2 + 0.001 BTC × $60,000 = $80
const btcLpAmounts: LpPositionAmounts = {
  position: btcLp,
  runeAmount: 10,
  assetAmount: 0.001,
}

// 5 RUNE × $2 + 0.01 ETH × $3,000 = $40
const ethLpAmounts: LpPositionAmounts = {
  position: ethLp,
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
  lpPositions: [btcLpAmounts, ethLpAmounts],
  prices,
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

  it('values the RUNE leg alone when the pool asset has no price yet', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpPositions: [btcLpAmounts],
        prices: { [runeKey]: 2 },
      })
    ).toEqual({
      totalFiat: expect.closeTo(20),
      positionsWithBalanceCount: 1,
    })
  })

  it('ignores a selected pool the vault holds nothing in', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpPositions: [{ position: btcLp, runeAmount: 0, assetAmount: 0 }],
      })
    ).toEqual({ totalFiat: 0, positionsWithBalanceCount: 0 })
  })

  it('prices MayaChain LP positions in CACAO', () => {
    const mayaBtcLp: DefiPosition = {
      ...btcLp,
      id: 'mayachain-lp-btc-btc',
      name: 'CACAO/BTC',
      chain: Chain.MayaChain,
      legacyIds: [],
    }

    expect(
      getDefiChainPortfolio({
        chain: Chain.MayaChain,
        selectedPositionIds: ['mayachain-lp-btc-btc'],
        positions: undefined,
        // 100 CACAO × $0.50 + 0.001 BTC × $60,000 = $110
        lpPositions: [
          { position: mayaBtcLp, runeAmount: 100, assetAmount: 0.001 },
        ],
        prices,
      })
    ).toEqual({
      totalFiat: expect.closeTo(110),
      positionsWithBalanceCount: 1,
    })
  })

  it('reports nothing before any source has loaded', () => {
    expect(
      getDefiChainPortfolio({
        ...thorchainVault,
        positions: undefined,
        lpPositions: undefined,
        prices: undefined,
      })
    ).toEqual({ totalFiat: 0, positionsWithBalanceCount: 0 })
  })
})
