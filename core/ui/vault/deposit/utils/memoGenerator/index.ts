import { toChainAmount } from '@vultisig/core-chain/amount/toChainAmount'
import { Chain } from '@vultisig/core-chain/Chain'
import { rujiraStakingConfig } from '@vultisig/core-chain/chains/cosmos/thor/rujira/config'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { Coin } from '@vultisig/core-chain/coin/Coin'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { match } from '@vultisig/lib-utils/match'
import { FieldValues } from 'react-hook-form'

import { ChainAction } from '../../ChainAction'
import { StakeableChain } from '../../config'
import {
  tronWithdrawExpireUnfreezeAction,
  tronWithdrawExpireUnfreezeMemo,
} from '../../tron/withdrawExpireUnfreeze'
import { MayaChainPool } from '../../types/mayaChain'
import { sourceChannelByChain } from '../getDepositFormConfig'
import { toOptionalNumber } from '../validationHelpers'

type MemoParams = {
  selectedChainAction: ChainAction
  depositFormData: FieldValues
  bondableAsset: MayaChainPool['asset']
  chain: Chain
  coin: AccountCoin
}

/**
 * Builds the memo a deposit-flow action signs. It runs on raw form values
 * while the user is still typing (for the fee preview) as well as on the
 * schema-parsed values after submit, so it has to tolerate both shapes.
 */
export const generateMemo = ({
  selectedChainAction,
  depositFormData,
  bondableAsset,
  chain,
  coin,
}: MemoParams) => {
  const {
    nodeAddress,
    amount,
    lpUnits,
    customMemo,
    provider,
    operatorFee,
    destinationChain,
  } = extractFormValues(depositFormData)

  return match(selectedChainAction, {
    withdraw_ruji_rewards: () => `claim:${rujiraStakingConfig.bondDenom}`,
    mint: () => {
      const token = shouldBePresent(coin, 'Selected coin')
      const amountInUnits = toChainAmount(
        shouldBePresent(amount),
        token.decimals
      ).toString()
      const base = token.ticker.toLowerCase()
      if (base !== 'rune' && base !== 'tcy')
        throw new Error('Mint supports RUNE/TCY only')
      return `receive:${base}:${amountInUnits}`
    },
    redeem: () => {
      const token = shouldBePresent(coin, 'Selected coin')
      const amountInUnits = toChainAmount(
        shouldBePresent(amount),
        token.decimals
      ).toString()
      const denom = shouldBePresent(token.id)
      return `sell:${denom}:${amountInUnits}`
    },
    stake: () =>
      match(chain as StakeableChain, {
        THORChain: () => {
          if (coin.ticker === 'TCY') {
            return 'tcy+'
          }

          if (coin.ticker === 'RUJI') {
            const chainAmount = toChainAmount(
              shouldBePresent(amount),
              coin.decimals
            ).toString()
            return `bond:${rujiraStakingConfig.bondDenom}:${chainAmount}`
          }

          // bRUNE stakes via a wasm `liquid.bond` execute, not a memo — the
          // keysign builder discards this value, so return the canonical
          // no-memo string instead of throwing.
          if (coin.ticker.toUpperCase() === 'BRUNE') {
            return ''
          }

          throw new Error(
            `Unsupported chain and token for staking memo: ${chain}`
          )
        },
      }),
    unstake: () =>
      match(chain as StakeableChain, {
        THORChain: () => {
          if (coin.ticker === 'TCY') {
            if (depositFormData.autoCompound) return ''

            const raw = (depositFormData as any).percentage

            const pct = Number(raw)
            if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
              throw new Error('Percentage must be 0-100')
            }
            const basisPoints = Math.floor(pct * 100)
            return `tcy-:${basisPoints}`
          }

          if (coin.ticker === 'RUJI') {
            const amt = shouldBePresent(amount, 'Amount')
            if (!Number.isFinite(Number(amt)) || Number(amt) <= 0) {
              throw new Error('Amount is required for RUJI unstake')
            }
            const chainAmount = toChainAmount(amt, coin.decimals).toString()
            return `withdraw:${rujiraStakingConfig.bondDenom}:${chainAmount}`
          }

          // bRUNE unstakes via a wasm `liquid.unbond` execute, not a memo.
          if (coin.ticker.toUpperCase() === 'BRUNE') {
            return ''
          }

          throw new Error(
            `Unsupported chain and token for staking memo: ${chain}`
          )
        },
      }),
    bond_with_lp: () => `BOND:${bondableAsset}:${lpUnits}:${nodeAddress}`,
    bond: () => {
      // The form hands over a number, a digit string or NaN depending on the
      // input that produced it, so normalize before deciding.
      const fee = toOptionalNumber(operatorFee)
      // iOS and Android leave a zero fee out of the memo; match them.
      const hasFee = fee !== undefined && fee !== 0

      // THORChain reads BOND:<node>:<provider>:<fee> by position, so a fee
      // without a provider keeps the provider slot open rather than letting
      // the fee slide into it.
      if (hasFee) {
        return `BOND:${nodeAddress}:${provider ?? ''}:${fee}`
      }

      return provider
        ? `BOND:${nodeAddress}:${provider}`
        : `BOND:${nodeAddress}`
    },
    unbond_with_lp: () => `UNBOND:${bondableAsset}:${lpUnits}:${nodeAddress}`,
    unbond: () => {
      const runeDecimals = chainFeeCoin[Chain.THORChain].decimals
      const amountInUnits = amount
        ? toChainAmount(amount, runeDecimals).toString()
        : 0
      return provider
        ? `UNBOND:${nodeAddress}:${amountInUnits}:${provider}`
        : `UNBOND:${nodeAddress}:${amountInUnits}`
    },
    // The payout always targets the vault itself: with a non-zero share and no
    // target, THORChain keeps paying whatever target was stored before.
    bond_yield: () => {
      const node = shouldBePresent(nodeAddress, 'Node address')
      const percentage = depositFormData.payoutPercentage
      if (
        !node ||
        typeof percentage !== 'number' ||
        !Number.isInteger(percentage) ||
        percentage < 0 ||
        percentage > 100
      ) {
        throw new Error('Invalid Rewards Payout input')
      }
      return percentage === 0
        ? `BONDYIELD:${node}:0`
        : `BONDYIELD:${node}:${percentage * 100}:${coin.address}`
    },
    custom: () => shouldBePresent(customMemo, 'Custom memo'),
    leave: () => `LEAVE:${nodeAddress}`,
    // A governance vote is a typed MsgVote carried in signDirect bytes (see
    // `applyGovVoteSignData`), not a memo.
    vote: () => '',
    ibc_transfer: () => {
      if (!destinationChain || !nodeAddress) {
        throw new Error('Invalid IBC transfer parameters')
      }

      const sourceMap = sourceChannelByChain[chain]
      const sourceChannel = sourceMap?.[destinationChain]

      if (!sourceChannel) {
        throw new Error(
          `Missing source channel for ${chain} -> ${destinationChain}`
        )
      }

      return `${destinationChain}:${sourceChannel}:${nodeAddress}`
    },
    freeze: () =>
      `FREEZE:${shouldBePresent(depositFormData.resourceType, 'Resource type')}`,
    unfreeze: () =>
      `UNFREEZE:${shouldBePresent(depositFormData.resourceType, 'Resource type')}`,
    [tronWithdrawExpireUnfreezeAction]: () => tronWithdrawExpireUnfreezeMemo,
    add_cacao_pool: () => 'pool+',
    remove_cacao_pool: () => {
      const { percentage } = extractFormValues(depositFormData)
      const pct = shouldBePresent(percentage, 'Percentage')
      const basisPoints = Math.floor(pct * 100)
      return `POOL-:${basisPoints}`
    },
    add_thor_lp: () => {
      const pool = shouldBePresent(depositFormData.pool as string, 'Pool name')
      const pairedAddress = depositFormData.pairedAddress as string | undefined
      if (pairedAddress) {
        return `+:${pool}:${pairedAddress}`
      }
      return `+:${pool}`
    },
    remove_thor_lp: () => {
      const pool = shouldBePresent(depositFormData.pool as string, 'Pool name')
      const { percentage } = extractFormValues(depositFormData)
      const pct = shouldBePresent(percentage, 'Percentage')
      const basisPoints = Math.floor(pct * 100)
      return `-:${pool}:${basisPoints}`
    },
    add_maya_lp: () => {
      const pool = shouldBePresent(depositFormData.pool as string, 'Pool name')
      const pairedAddress = depositFormData.pairedAddress as string | undefined
      if (pairedAddress) {
        return `+:${pool}:${pairedAddress}`
      }
      // An asset-side add without the CACAO address would land as an
      // asymmetric asset deposit the vault never meant to make.
      if (chain !== Chain.MayaChain) {
        throw new Error(
          'A MayaChain asset-side LP add must name a CACAO address'
        )
      }
      return `+:${pool}`
    },
    // A TrustSet carries no memo — the trust line is encoded as the signed
    // OperationTrustSet, not a memo string.
    open_trust_line: () => '',
    // Cosmos SDK native staking actions are encoded as typed proto messages,
    // not memos. The keysign payload builder routes these through the
    // `cosmos-msg` resolver kind, so this generator never needs to produce
    // anything for them — empty string is the canonical "no memo" value.
    delegate: () => '',
    undelegate: () => '',
    redelegate: () => '',
    claim_rewards: () => '',
    // Solana staking carries no memo — the op is encoded in the relayed
    // unsigned transaction (signSolana.rawTransactions), not a memo string.
    solana_delegate: () => '',
    solana_unstake: () => '',
    solana_withdraw: () => '',
    solana_move_stake: () => '',
    solana_finish_move: () => '',
  })
}

function extractFormValues(formData: FieldValues) {
  return {
    nodeAddress: formData.nodeAddress as string | null,
    amount: formData.amount as string | null,
    lpUnits: formData.lpUnits as number | null,
    customMemo: formData.customMemo as string | undefined,
    percentage: formData.percentage as number | null,
    affiliateFee: formData.affiliateFee as number | null,
    provider: formData.provider as string | null,
    operatorFee: formData.operatorFee as number | string | undefined,
    destinationChain: formData.destinationChain as string | null,
    destinationChannel: formData.destinationChannel as string | null,
    coin: formData.coin as Coin | null,
    autoCompound: Boolean(formData.autoCompound),
  }
}
