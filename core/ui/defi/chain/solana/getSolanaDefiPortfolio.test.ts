import { Chain } from '@vultisig/core-chain/Chain'
import {
  kaminoShareAmount,
  kaminoTokenAmount,
} from '@vultisig/core-chain/chains/solana/kamino/amount'
import { KaminoVaultInfo } from '@vultisig/core-chain/chains/solana/kamino/models'
import {
  KaminoVaultDescriptor,
  kaminoVaultRegistry,
} from '@vultisig/core-chain/chains/solana/kamino/registry'
import { SolanaStakeAccount } from '@vultisig/core-chain/chains/solana/staking/models/stakeAccount'
import { coinKeyToString } from '@vultisig/core-chain/coin/Coin'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { describe, expect, it } from 'vitest'

import { getSolanaDefiPortfolio } from './getSolanaDefiPortfolio'
import { kaminoEarnPositionId } from './kamino/positionId'
import { kaminoUnderlyingCoin } from './kamino/underlyingCoin'

const descriptorNamed = (name: string) =>
  shouldBePresent(
    kaminoVaultRegistry.find(({ fallbackName }) => fallbackName === name),
    name
  )

const rwaUsdc = descriptorNamed('RWA USDC')
const allezSol = descriptorNamed('Allez SOL')
const steakhouseUsdc = descriptorNamed('Steakhouse USDC')

// One underlying token per share keeps the fixtures readable: a share balance
// of 1.3 is worth 1.3 tokens.
const vaultInfo = (descriptor: KaminoVaultDescriptor): KaminoVaultInfo => ({
  descriptor,
  name: descriptor.fallbackName,
  minDeposit: kaminoTokenAmount(0n, descriptor.tokenDecimals),
  minWithdraw: kaminoShareAmount(0n, descriptor.sharesDecimals),
  lookupTable: '',
  apy30d: 0,
  tokensPerShare: { numerator: 1n, scale: 0 },
  tokenPriceUsd: 0,
})

const sharesOf = (descriptor: KaminoVaultDescriptor, baseUnits: bigint) => {
  const amount = kaminoShareAmount(baseUnits, descriptor.sharesDecimals)
  return {
    shares: {
      staked: amount,
      unstaked: kaminoShareAmount(0n, descriptor.sharesDecimals),
      total: amount,
      spendable: amount,
      accountsForItsTotal: true,
      isPlausible: true,
    },
  }
}

const stakeAccount = (stakeLamports: bigint): SolanaStakeAccount => ({
  pubkey: 'stake',
  lamports: stakeLamports + 2_282_880n,
  rentExemptReserve: 2_282_880n,
  staker: 'owner',
  withdrawer: 'owner',
  delegation: {
    votePubkey: 'validator',
    activationEpoch: 1n,
    deactivationEpoch: 2n,
    stake: stakeLamports,
  },
})

const solKey = coinKeyToString({ chain: Chain.Solana })
const usdcKey = coinKeyToString({
  chain: Chain.Solana,
  id: kaminoUnderlyingCoin(rwaUsdc).id,
})

const prices = { [solKey]: 60, [usdcKey]: 1 }

const vaults = [steakhouseUsdc, rwaUsdc, allezSol].map(vaultInfo)

const allVaultsSelected = [
  'solana-stake-sol',
  ...[steakhouseUsdc, rwaUsdc, allezSol].map(({ address }) =>
    kaminoEarnPositionId(address)
  ),
]

// The issue's vault: 1 SOL natively staked, 1.3 USDC in RWA USDC and 0.2 SOL
// in Allez SOL; nothing in Steakhouse USDC.
const issueVault = {
  stakeAccounts: [stakeAccount(1_000_000_000n)],
  kaminoVaults: vaults,
  kaminoPositions: {
    [rwaUsdc.address]: sharesOf(rwaUsdc, 1_300_000n),
    [allezSol.address]: sharesOf(allezSol, 200_000n),
  },
  prices,
  selectedPositionIds: allVaultsSelected,
}

describe('getSolanaDefiPortfolio', () => {
  it('adds Kamino Earn positions to native stake', () => {
    const { totalFiat, positionsWithBalanceCount } =
      getSolanaDefiPortfolio(issueVault)

    // 1 SOL × $60 + 1.3 USDC × $1 + 0.2 SOL × $60
    expect(totalFiat).toBeCloseTo(60 + 1.3 + 12)
    expect(positionsWithBalanceCount).toBe(3)
  })

  it('counts a Kamino-only vault, which the stake-only total reported as $0', () => {
    expect(
      getSolanaDefiPortfolio({ ...issueVault, stakeAccounts: [] })
    ).toEqual({
      totalFiat: expect.closeTo(13.3),
      positionsWithBalanceCount: 2,
    })
  })

  it('leaves out vaults the user has not enabled, as the Earn tab does', () => {
    const { totalFiat, positionsWithBalanceCount } = getSolanaDefiPortfolio({
      ...issueVault,
      selectedPositionIds: [
        'solana-stake-sol',
        kaminoEarnPositionId(rwaUsdc.address),
      ],
    })

    expect(totalFiat).toBeCloseTo(61.3)
    expect(positionsWithBalanceCount).toBe(2)
  })

  it('ignores stake accounts without a delegation', () => {
    const undelegated: SolanaStakeAccount = {
      ...stakeAccount(0n),
      delegation: undefined,
    }

    expect(
      getSolanaDefiPortfolio({
        ...issueVault,
        stakeAccounts: [undelegated],
        kaminoPositions: {},
      })
    ).toEqual({ totalFiat: 0, positionsWithBalanceCount: 0 })
  })

  it('still counts positions whose coin has no price yet', () => {
    expect(
      getSolanaDefiPortfolio({ ...issueVault, prices: { [solKey]: 60 } })
    ).toEqual({
      totalFiat: expect.closeTo(72),
      positionsWithBalanceCount: 3,
    })
  })

  it('reports nothing before any source has loaded', () => {
    expect(
      getSolanaDefiPortfolio({
        stakeAccounts: undefined,
        kaminoVaults: undefined,
        kaminoPositions: undefined,
        prices: undefined,
        selectedPositionIds: allVaultsSelected,
      })
    ).toEqual({ totalFiat: 0, positionsWithBalanceCount: 0 })
  })
})
