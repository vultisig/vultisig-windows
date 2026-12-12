import { fromBase64 } from '@cosmjs/encoding'
import { PublicKey } from '@trustwallet/wallet-core/dist/src/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { TERRA_CLASSIC_STAKING_ULUNA_FEE_BASE_UNITS } from '@vultisig/core-chain/chains/cosmos/gas'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { AuthInfo } from 'cosmjs-types/cosmos/tx/v1beta1/tx'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildDepositKeysignPayload } from './build'

const { getChainSpecific } = vi.hoisted(() => ({
  getChainSpecific: vi.fn(),
}))

vi.mock('@vultisig/core-mpc/keysign/chainSpecific', () => ({
  getChainSpecific,
}))

vi.mock('@vultisig/core-mpc/keysign/utxo/getKeysignUtxoInfo', () => ({
  getKeysignUtxoInfo: vi.fn(async () => []),
}))

const sendFee = 8_497_500n
const validator = 'terravaloper1validator'
const publicKey = {
  data: () => Uint8Array.from([2, ...new Array(32).fill(1)]),
} as unknown as PublicKey

const build = ({
  chain,
  action,
  depositData,
}: {
  chain: Chain
  action: string
  depositData: Record<string, unknown>
}) =>
  buildDepositKeysignPayload({
    coin: {
      chain,
      ticker: 'LUNC',
      decimals: 6,
      address: 'terra1delegator',
    } as AccountCoin,
    action,
    depositData,
    amount: '1',
    memo: '',
    vaultId: 'vault-id',
    localPartyId: 'party-id',
    publicKey,
    hexPublicKeyOverride: undefined,
    libType: 'DKLS',
    walletCore: {} as never,
  } as never)

const decodeFee = (payload: Awaited<ReturnType<typeof build>>) => {
  if (payload.signData.case !== 'signDirect') throw new Error('no signDirect')
  const { fee } = AuthInfo.decode(
    fromBase64(payload.signData.value.authInfoBytes)
  )
  return { amount: fee?.amount[0], gasLimit: fee?.gasLimit }
}

describe('buildDepositKeysignPayload cosmos staking fee', () => {
  beforeEach(() => {
    getChainSpecific.mockReset()
    getChainSpecific.mockResolvedValue({
      case: 'cosmosSpecific',
      value: { accountNumber: 1n, sequence: 2n, gas: sendFee },
    })
  })

  it.each([
    ['delegate', { validatorAddress: validator }],
    ['undelegate', { validatorAddress: validator }],
    [
      'redelegate',
      {
        srcValidatorAddress: validator,
        validatorAddress: 'terravaloper1dst',
      },
    ],
    ['claim_rewards', { validatorAddresses: [validator] }],
    ['claim_rewards', { validatorAddresses: [validator, 'b', 'c'] }],
  ])('Terra Classic %s signs the staking fee', async (action, depositData) => {
    const payload = await build({
      chain: Chain.TerraClassic,
      action,
      depositData,
    })

    const { amount, gasLimit } = decodeFee(payload)
    expect(amount).toEqual({
      denom: 'uluna',
      amount: TERRA_CLASSIC_STAKING_ULUNA_FEE_BASE_UNITS.toString(),
    })
    expect(gasLimit).toBe(4_000_000n)
    expect(TERRA_CLASSIC_STAKING_ULUNA_FEE_BASE_UNITS).toBe(113_300_000n)
    expect(payload.blockchainSpecific).toMatchObject({
      case: 'cosmosSpecific',
      value: { gas: 113_300_000n },
    })
  })

  it('Terra (LUNA) delegate still signs the chainSpecific fee', async () => {
    const payload = await build({
      chain: Chain.Terra,
      action: 'delegate',
      depositData: { validatorAddress: validator },
    })

    expect(decodeFee(payload).amount?.amount).toBe(sendFee.toString())
    expect(payload.blockchainSpecific).toMatchObject({
      value: { gas: sendFee },
    })
  })
})
