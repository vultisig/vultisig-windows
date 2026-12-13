import { WalletCore } from '@trustwallet/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { toXrplCurrencyCode } from '@vultisig/core-chain/chains/ripple/issuedCurrency'
import {
  solanaStakingConfig,
  solDecimals,
} from '@vultisig/core-chain/chains/solana/staking/config'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { isValidAddress } from '@vultisig/core-chain/utils/isValidAddress'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { attempt } from '@vultisig/lib-utils/attempt'
import { match } from '@vultisig/lib-utils/match'
import type { TFunction } from 'i18next'
import { z } from 'zod'

import { ChainAction } from '../ChainAction'
import { isBruneStakeCoin, isStakeableChain, StakeableChain } from '../config'
import { tronWithdrawExpireUnfreezeAction } from '../tron/withdrawExpireUnfreeze'
import { parseGovProposalId } from '../vote/govProposalId'
import { govVoteOptions } from '../vote/govVoteOption'
import {
  optionalNonNegativeAmountSchema,
  optionalPositiveAmountSchema,
  positiveAmountSchema,
  requiredAmountSchema,
  toOptionalNumber,
  toRequiredNumber,
} from './validationHelpers'

// Solana Stake program minimum active delegation, in whole SOL (1 SOL on
// mainnet). Derived from the SDK config so the floor tracks a single source.
const solanaMinDelegationSol =
  Number(solanaStakingConfig.minDelegationFloorLamports) / 10 ** solDecimals

export const sourceChannelByChain: Partial<
  Record<Chain, Partial<Record<Chain | string, string>>>
> = {
  [Chain.Osmosis]: {
    [Chain.Cosmos]: 'channel-0',
  },
  [Chain.Cosmos]: {
    [Chain.Osmosis]: 'channel-141',
    [Chain.Noble]: 'channel-536',
    [Chain.Akash]: 'channel-184',
  },
}

export const getIbcDropdownOptions = (srcChain: Chain) => {
  const destinations = sourceChannelByChain[srcChain]
  if (!destinations) return []

  return Object.keys(destinations).map(dst => {
    const dstChain = dst as Chain
    const ticker = chainFeeCoin[dstChain]?.ticker ?? ''
    return {
      label: `${dstChain} ${ticker}`,
      value: dstChain,
    }
  })
}

// Cosmos validator (operator) addresses use the chain's account prefix
// suffixed with `valoper` (e.g. `terravaloper1...`). We lock the regex to the
// chain's own HRP — pasting a Cosmos Hub `cosmosvaloper1...` into a LUNA
// delegate form would be silently accepted by a chain-agnostic pattern and
// surface as a late tx failure on broadcast. Both Terra v2 and TerraClassic
// share the `terra` account prefix; QBTC uses `qbtc`.
const validatorHrpByChain: Partial<Record<Chain, string>> = {
  [Chain.Terra]: 'terra',
  [Chain.TerraClassic]: 'terra',
  [Chain.QBTC]: 'qbtc',
}

const validatorAddressPattern = (chain: Chain): RegExp => {
  const hrp = shouldBePresent(
    validatorHrpByChain[chain],
    `validator HRP for ${chain}`
  )
  return new RegExp(`^${hrp}valoper1[02-9ac-hj-np-z]{38,71}$`)
}

const validatorAddressSchema = (t: TFunction, chain: Chain) =>
  z
    .string()
    .trim()
    .min(1, t('validator_address'))
    .regex(validatorAddressPattern(chain), t('invalid_validator_address'))

// The bond memo's fee segment is basis points of the node's rewards, so a
// whole number from 0 to 10000 is the only fee THORChain can apply.
const maxOperatorFeeBasisPoints = 10_000

// Unlike toOptionalNumber, a non-empty entry that is not a finite number
// ('1e309', 'abc', '1e') is kept so the schema rejects it instead of silently
// dropping the fee. Only an empty entry means "no fee". BondForm sends the
// typed text; NaN is still read as empty for callers that set a number.
const toOptionalOperatorFee = (value: unknown) => {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'number') return Number.isNaN(value) ? undefined : value
  if (typeof value === 'string') {
    return value.trim() === '' ? undefined : Number(value)
  }
  return value
}

const operatorFeeSchema = (t: TFunction) => {
  const message = t('operator_fee_range_error')

  return z.preprocess(
    toOptionalOperatorFee,
    z
      .number({ error: message })
      .int(message)
      .min(0, message)
      .max(maxOperatorFeeBasisPoints, message)
      .optional()
  )
}

type BondProviderSchemaInput = {
  t: TFunction
  chain: Chain
  walletCore: WalletCore
}

// The provider goes into the memo verbatim, so anything entered has to be an
// address on the bonding chain. Empty means "no provider".
const bondProviderSchema = ({
  t,
  chain,
  walletCore,
}: BondProviderSchemaInput) =>
  z
    .string()
    .optional()
    .refine(
      address => !address || isValidAddress({ chain, address, walletCore }),
      { message: t('invalid_provider_address') }
    )

type GetChainActionConfigParams = {
  t: TFunction
  coin: AccountCoin
  walletCore: WalletCore
  totalAmountAvailable: number
  /** Exact balance in base units when the source is bigint-native (#4496). */
  totalAmountAvailableUnits: bigint | null
  selectedChainAction: ChainAction
  /**
   * XRP an Open Trust Line costs (owner reserve + fee). `undefined` while it is
   * still unknown, which leaves the form unblocked rather than gated on a figure
   * that has not arrived.
   */
  trustLineCostXrp?: number
}

type ChainActionConfig = {
  fields: Array<{
    name: string
    // The generic renderer passes this to an <input>, so a value it cannot
    // render (a boolean, a choice) is picked in the action's own component.
    type: 'text' | 'number' | 'percentage'
    label: string
    required?: boolean
    hidden?: boolean
  }>
  schema: z.ZodTypeAny
}

export const getDepositFormConfig = ({
  t,
  coin,
  walletCore,
  totalAmountAvailable,
  totalAmountAvailableUnits,
  selectedChainAction,
  trustLineCostXrp,
}: GetChainActionConfigParams) => {
  const chain = coin.chain
  const amountMax =
    totalAmountAvailableUnits !== null
      ? { units: totalAmountAvailableUnits, decimals: coin.decimals }
      : undefined

  return match<ChainAction, ChainActionConfig>(selectedChainAction, {
    [tronWithdrawExpireUnfreezeAction]: () => ({
      fields: [],
      // Supplied by the claimable dashboard row and intentionally hidden: the
      // amount is display-only because the native contract sweeps all matured
      // entries. Requiring it prevents a private action route from fabricating
      // a zero-value claim presentation.
      schema: z.object({ amount: requiredAmountSchema(t) }),
    }),
    withdraw_ruji_rewards: () => ({
      fields: [],
      schema: z.object({}).superRefine((_val, ctx) => {
        if (totalAmountAvailable <= 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Nothing to withdraw (balance is 0).',
            path: ['_form'],
          })
        }
      }),
    }),
    mint: () => ({
      fields: [
        { name: 'amount', type: 'number', label: t('amount'), required: true },
      ],
      schema: z.object({
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
      }),
    }),
    redeem: () => ({
      fields: [
        { name: 'amount', type: 'number', label: t('amount'), required: true },
        {
          name: 'slippage',
          type: 'percentage',
          label: t('slippage'),
          required: true,
          default: 1,
        },
      ],
      schema: z.object({
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
        slippage: z.preprocess(toRequiredNumber, z.number().min(0.1).max(7.5)),
      }),
    }),
    ibc_transfer: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
      ],
      schema: z
        .object({
          destinationChain: z.custom<Chain>(
            (val): val is Chain => Object.values(Chain).includes(val as Chain),
            { message: 'Destination Chain is required' }
          ),
          nodeAddress: z.string().min(1, 'Destination Address is required'),
          amount: positiveAmountSchema({
            maxValue: totalAmountAvailable,
            t,
            maxMessage: t('chainFunctions.amountExceeded'),
            chainAmountMax: amountMax,
          }),
        })
        .superRefine((data, ctx) => {
          const { destinationChain, nodeAddress } = data
          if (
            !isValidAddress({
              chain: destinationChain as Chain,
              address: nodeAddress,
              walletCore,
            })
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('send_invalid_receiver_address'),
              path: ['nodeAddress'],
            })
          }
        }),
    }),
    bond: () => ({
      fields: [
        {
          name: 'nodeAddress',
          type: 'text',
          label: t('node_address'),
          required: true,
        },
        {
          name: 'provider',
          type: 'text',
          label: t('provider'),
          required: false,
        },
        {
          name: 'operatorFee',
          type: 'number',
          label: t('operator_fee'),
          required: false,
        },
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
      ],
      schema: z.object({
        nodeAddress: z
          .string()
          .refine(address => address.length > 0, {
            message: t('required_node_address'),
          })
          .refine(
            address => {
              return isValidAddress({
                chain: chain as Chain,
                address,
                walletCore,
              })
            },
            {
              message: t('invalid_node_address'),
            }
          ),
        provider: bondProviderSchema({ t, chain, walletCore }),
        operatorFee: operatorFeeSchema(t),
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
      }),
    }),
    bond_with_lp: () => ({
      fields: [
        {
          name: 'nodeAddress',
          type: 'text',
          label: t('node_address'),
          required: true,
        },
        {
          name: 'lpUnits',
          type: 'number',
          label: t('lp_units'),
          required: true,
        },
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: false,
        },
      ],
      schema: z.object({
        nodeAddress: z
          .string()
          .refine(address => address.length > 0, {
            message: t('required_node_address'),
          })
          .refine(
            address => {
              return isValidAddress({
                chain: chain as Chain,
                address,
                walletCore,
              })
            },
            {
              message: t('invalid_node_address'),
            }
          ),
        bondableAsset: z.string().min(1, t('asset')),
        // TODO: need to find out how to find the max amount of LP tokens
        lpUnits: z.preprocess(
          toRequiredNumber,
          z.number().gt(0, t('lp_units'))
          // .max(totalAmountAvailable, t('chainFunctions.amountExceeded'))
        ),
        amount: optionalPositiveAmountSchema(totalAmountAvailable, t),
      }),
    }),
    unbond: () => ({
      fields: [
        {
          name: 'nodeAddress',
          type: 'text',
          label: t('node_address'),
          required: true,
        },
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
        {
          name: 'provider',
          type: 'text',
          label: t('provider'),
          required: false,
        },
      ],
      schema: z.object({
        nodeAddress: z
          .string()
          .refine(address => address.length > 0, {
            message: t('required_node_address'),
          })
          .refine(
            address => {
              return isValidAddress({
                chain: chain as Chain,
                address,
                walletCore,
              })
            },
            {
              message: t('invalid_node_address'),
            }
          ),
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
        provider: bondProviderSchema({ t, chain, walletCore }),
      }),
    }),
    unbond_with_lp: () => ({
      fields: [
        {
          name: 'nodeAddress',
          type: 'text',
          label: t('node_address'),
          required: true,
        },
        {
          name: 'lpUnits',
          type: 'number',
          label: t('lp_units'),
          required: true,
        },
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: false,
        },
      ],
      schema: z.object({
        nodeAddress: z
          .string()
          .refine(address => address.length > 0, {
            message: t('required_node_address'),
          })
          .refine(
            address => {
              return isValidAddress({
                chain: chain as Chain,
                address,
                walletCore,
              })
            },
            {
              message: t('invalid_node_address'),
            }
          ),
        // TODO: need to find out how to find the max amount of LP tokens
        lpUnits: z.preprocess(
          toRequiredNumber,
          z.number().gt(0, t('lp_units'))
          // .max(totalAmountAvailable, t('chainFunctions.amountExceeded'))
        ),
        bondableAsset: z.string().min(1, t('asset')),
        amount: optionalPositiveAmountSchema(totalAmountAvailable, t),
      }),
    }),
    leave: () => ({
      fields: [
        {
          name: 'nodeAddress',
          type: 'text',
          label: t('node_address'),
          required: true,
        },
      ],
      schema: z.object({
        nodeAddress: z
          .string()
          .refine(address => address.length > 0, {
            message: t('required_node_address'),
          })
          .refine(
            address => {
              return isValidAddress({
                chain: chain as Chain,
                address,
                walletCore,
              })
            },
            {
              message: t('invalid_node_address'),
            }
          ),
      }),
    }),
    bond_yield: () => ({
      fields: [
        {
          name: 'nodeAddress',
          type: 'text',
          label: t('node_address'),
          required: true,
        },
        {
          name: 'payoutPercentage',
          type: 'number',
          label: t('payout_percentage'),
          required: true,
        },
      ],
      schema: z.object({
        nodeAddress: z.string().min(1, t('required_node_address')),
        payoutPercentage: z.number().int().min(0).max(100),
      }),
    }),
    custom: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: false,
        },
        {
          name: 'customMemo',
          type: 'text',
          label: t('chainFunctions.custom.labels.customMemo'),
          required: true,
        },
      ],
      schema: z.object({
        amount: optionalNonNegativeAmountSchema(totalAmountAvailable, t),
        customMemo: z
          .string()
          .min(1, t('chainFunctions.custom.validations.customMemo')),
      }),
    }),
    vote: () => ({
      fields: [
        {
          name: 'proposalId',
          type: 'text',
          label: t('chainFunctions.vote.labels.proposalId'),
          required: true,
        },
        // Picked in VoteSpecific; listed so the review sheet shows it.
        {
          name: 'option',
          type: 'text',
          label: t('chainFunctions.vote.labels.option'),
          required: true,
          hidden: true,
        },
      ],
      schema: z.object({
        proposalId: z
          .string()
          .trim()
          .refine(
            value => 'data' in attempt(() => parseGovProposalId(value)),
            t('chainFunctions.vote.validations.proposalId')
          ),
        option: z.enum(govVoteOptions),
      }),
    }),
    stake: () => ({
      fields: isStakeableChain(chain)
        ? match(chain as StakeableChain, {
            [Chain.THORChain]: () => [
              {
                name: 'amount',
                type: 'number',
                label: t('amount'),
                required: true,
              },
            ],
          })
        : [],
      schema: !isStakeableChain(chain)
        ? z.never()
        : match(chain, {
            THORChain: () =>
              coin.ticker === 'RUJI' || isBruneStakeCoin(coin)
                ? z.object({
                    amount: positiveAmountSchema({
                      maxValue: totalAmountAvailable,
                      t,
                      chainAmountMax: amountMax,
                    }),
                  })
                : coin.ticker === 'TCY'
                  ? z.object({
                      amount: positiveAmountSchema({
                        maxValue: totalAmountAvailable,
                        t,
                        chainAmountMax: amountMax,
                      }),
                      autoCompound: z.boolean().optional(),
                    })
                  : z.never(),
          }),
    }),
    unstake: () => ({
      fields: isStakeableChain(chain)
        ? match(chain as StakeableChain, {
            [Chain.THORChain]: () =>
              coin.ticker === 'RUJI' || isBruneStakeCoin(coin)
                ? [
                    {
                      name: 'amount',
                      type: 'number',
                      label: t('amount'),
                      required: true,
                    },
                  ]
                : coin.ticker === 'TCY'
                  ? [
                      {
                        hidden: true,
                        name: 'percentage',
                        type: 'number',
                        label: t('percentage'),
                        required: true,
                      },
                    ]
                  : [],
          })
        : [],
      schema: !isStakeableChain(chain)
        ? z.never()
        : match(chain, {
            THORChain: () =>
              coin.ticker === 'RUJI' || isBruneStakeCoin(coin)
                ? z.object({
                    amount: positiveAmountSchema({
                      maxValue: totalAmountAvailable,
                      t,
                      chainAmountMax: amountMax,
                    }),
                  })
                : coin.ticker === 'TCY'
                  ? z.discriminatedUnion('autoCompound', [
                      z.object({
                        autoCompound: z.literal(true),
                        amount: positiveAmountSchema({
                          maxValue: totalAmountAvailable,
                          t,
                          chainAmountMax: amountMax,
                        }),
                        percentage: z.preprocess(
                          toOptionalNumber,
                          z
                            .number()
                            .gt(0, t('percentage_limit'))
                            .max(100, t('percentage_limit'))
                            .optional()
                        ),
                      }),
                      z.object({
                        autoCompound: z.literal(false),
                        percentage: z.preprocess(
                          toRequiredNumber,
                          z
                            .number()
                            .gt(0, t('percentage_limit'))
                            .max(100, t('percentage_limit'))
                        ),
                      }),
                    ])
                  : z.never(),
          }),
    }),
    freeze: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
      ],
      schema: z.object({
        resourceType: z.enum(['BANDWIDTH', 'ENERGY']),
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
      }),
    }),
    unfreeze: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
      ],
      schema: z.object({
        resourceType: z.enum(['BANDWIDTH', 'ENERGY']),
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
      }),
    }),
    add_cacao_pool: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
      ],
      schema: z.object({
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
      }),
    }),
    remove_cacao_pool: () => ({
      fields: [
        {
          name: 'percentage',
          type: 'number',
          label: t('percentage'),
          required: true,
        },
      ],
      schema: z.object({
        percentage: z.preprocess(
          toRequiredNumber,
          z
            .number()
            .gt(0, t('amount_must_be_positive'))
            .max(100, t('percentage_limit'))
        ),
      }),
    }),
    add_thor_lp: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
      ],
      schema: z.object({
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
        pool: z.string().min(1),
        pairedAddress: z.string().optional(),
      }),
    }),
    add_maya_lp: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('amount'),
          required: true,
        },
      ],
      schema: z.object({
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
        pool: z.string().min(1),
        // Set by MayaLpSpecific once it has read the vault's LP record; empty
        // means a CACAO-only add. Unset blocks the form while it loads or
        // when MayaChain would refund the add.
        pairedAddress: z.string(),
      }),
    }),
    // The trust-line limit is a token-denominated cap, unrelated to the wallet's
    // XRP balance, so it is NOT bounded by `totalAmountAvailable`. issuer +
    // currency are set by the OpenTrustLineSpecific picker.
    open_trust_line: () => ({
      fields: [
        {
          name: 'amount',
          type: 'number',
          label: t('trust_line_limit'),
          required: true,
        },
      ],
      schema: z
        .object({
          issuer: z
            .string()
            .trim()
            .min(1, t('trust_line_issuer'))
            .refine(
              address =>
                isValidAddress({ chain: Chain.Ripple, address, walletCore }),
              { message: t('send_invalid_receiver_address') }
            ),
          // Accepts a human ticker (e.g. `RLUSD`, normalised to the 160-bit hex),
          // a 3-char standard code, or a 40-char hex code. Rejects `XRP` (the
          // native asset can't be an issued-currency trust line) and anything
          // `toXrplCurrencyCode` can't encode (>20 ASCII bytes), so invalid input
          // is caught inline rather than throwing at build time.
          currency: z
            .string()
            .trim()
            .min(1, t('trust_line_currency'))
            .refine(value => value.toUpperCase() !== 'XRP', {
              message: t('trust_line_currency_reserved'),
            })
            .refine(
              value => 'data' in attempt(() => toXrplCurrencyCode(value)),
              {
                message: t('trust_line_currency_invalid'),
              }
            ),
          amount: requiredAmountSchema(t),
        })
        // The limit itself is token-denominated, but the line still costs XRP: one
        // owner-reserve increment locked up plus the fee. Below that the TrustSet
        // fails on-ledger with `tecINSUFFICIENT_RESERVE` after the ceremony, fee
        // already burned, so block before signing rather than after.
        .superRefine((_val, ctx) => {
          if (
            trustLineCostXrp !== undefined &&
            totalAmountAvailable < trustLineCostXrp
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('trust_line_insufficient_xrp', {
                amount: trustLineCostXrp,
                ticker: chainFeeCoin[Chain.Ripple].ticker,
              }),
              path: ['_form'],
            })
          }
        }),
    }),
    delegate: () => ({
      fields: [
        { name: 'amount', type: 'number', label: t('amount'), required: true },
        {
          name: 'validatorAddress',
          type: 'text',
          label: t('validator_address'),
          required: true,
        },
      ],
      schema: z.object({
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
        validatorAddress: validatorAddressSchema(t, chain),
      }),
    }),
    undelegate: () => ({
      fields: [
        { name: 'amount', type: 'number', label: t('amount'), required: true },
        {
          name: 'validatorAddress',
          type: 'text',
          label: t('validator_address'),
          required: true,
        },
      ],
      schema: z.object({
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }),
        validatorAddress: validatorAddressSchema(t, chain),
      }),
    }),
    redelegate: () => ({
      fields: [
        { name: 'amount', type: 'number', label: t('amount'), required: true },
        {
          name: 'srcValidatorAddress',
          type: 'text',
          label: t('source_validator'),
          required: true,
        },
        {
          name: 'validatorAddress',
          type: 'text',
          label: t('destination_validator'),
          required: true,
        },
      ],
      schema: z
        .object({
          amount: positiveAmountSchema({
            maxValue: totalAmountAvailable,
            t,
            chainAmountMax: amountMax,
          }),
          srcValidatorAddress: validatorAddressSchema(t, chain),
          validatorAddress: validatorAddressSchema(t, chain),
        })
        .superRefine((data, ctx) => {
          if (data.srcValidatorAddress === data.validatorAddress) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('redelegate_same_validator'),
              path: ['validatorAddress'],
            })
          }
        }),
    }),
    claim_rewards: () => ({
      // Array shape covers both per-validator claim (one entry) and bulk claim
      // (multiple MsgWithdrawDelegatorReward in one multi-msg tx). The UI
      // populates this from active delegations; users don't type validator
      // addresses for claim, they pick from the existing list.
      fields: [],
      schema: z.object({
        validatorAddresses: z
          .array(validatorAddressSchema(t, chain))
          .min(1, t('validator_address')),
      }),
    }),
    remove_thor_lp: () => ({
      fields: [
        {
          name: 'percentage',
          type: 'number',
          label: t('percentage'),
          required: true,
        },
      ],
      schema: z.object({
        percentage: z.preprocess(
          toRequiredNumber,
          z
            .number()
            .gt(0, t('amount_must_be_positive'))
            .max(100, t('percentage_limit'))
        ),
        pool: z.string().min(1),
      }),
    }),
    // Solana delegate: stake an amount from the wallet's liquid SOL to a chosen
    // validator (create + delegate a new stake account). The amount IS bounded
    // by the liquid balance here, so the standard positive-amount schema fits.
    solana_delegate: () => ({
      fields: [
        { name: 'amount', type: 'number', label: t('amount'), required: true },
        {
          name: 'validatorAddress',
          type: 'text',
          label: t('validator'),
          required: true,
        },
      ],
      schema: z.object({
        // Solana's Stake program enforces a 1 SOL minimum active delegation;
        // a DelegateStake below it reverts on-chain with
        // StakeError.InsufficientDelegation (custom error 0xc). The entered
        // amount IS the active stake (funding = amount + rent), so gate the
        // amount directly on the 1 SOL floor.
        amount: positiveAmountSchema({
          maxValue: totalAmountAvailable,
          t,
          chainAmountMax: amountMax,
        }).refine(value => Number(value) >= solanaMinDelegationSol, {
          message: t('solana_staking_min_delegation', {
            amount: solanaMinDelegationSol,
            ticker: chainFeeCoin[Chain.Solana].ticker,
          }),
        }),
        validatorAddress: z.string().trim().min(1, t('validator_address')),
      }),
    }),
    // Solana deactivate / withdraw operate on a stake account prefilled from
    // the DeFi tab, so their fields are hidden. Withdraw also carries the
    // (prefilled) withdrawable amount for the verify/Done display.
    solana_unstake: () => ({
      fields: [
        { name: 'stakeAccount', type: 'text', label: t('stake'), hidden: true },
      ],
      schema: z.object({ stakeAccount: z.string().trim().min(1) }),
    }),
    solana_withdraw: () => ({
      fields: [
        { name: 'stakeAccount', type: 'text', label: t('stake'), hidden: true },
        { name: 'amount', type: 'number', label: t('amount'), hidden: true },
      ],
      schema: z.object({
        stakeAccount: z.string().trim().min(1),
        // The withdraw amount is the stake account's withdrawable lamports
        // (prefilled, not editable) — it is unrelated to the wallet's liquid
        // SOL balance and routinely exceeds it (you're withdrawing FROM the
        // stake account). Require only a positive value; capping at the liquid
        // `totalAmountAvailable` would wrongly disable Continue.
        amount: requiredAmountSchema(t),
      }),
    }),
    // Move-stake step 1 (deactivate): operates on a prefilled stake account and
    // no amount (the whole account moves). The destination validator is picked
    // here — deactivating starts an irreversible cooldown, so the user commits
    // to a target up front — and is only spent at finish-move, days later.
    solana_move_stake: () => ({
      fields: [
        { name: 'stakeAccount', type: 'text', label: t('stake'), hidden: true },
        {
          name: 'validatorAddress',
          type: 'text',
          label: t('validator'),
          required: true,
        },
      ],
      schema: z.object({
        stakeAccount: z.string().trim().min(1),
        validatorAddress: z.string().trim().min(1, t('validator_address')),
      }),
    }),
    // Move-stake step 2 (re-delegate): prefilled stake account + re-delegatable
    // amount (unrelated to liquid SOL, so require only > 0) + a destination
    // validator picked inline on the screen.
    solana_finish_move: () => ({
      fields: [
        { name: 'stakeAccount', type: 'text', label: t('stake'), hidden: true },
        {
          name: 'validatorAddress',
          type: 'text',
          label: t('validator'),
          required: true,
        },
        { name: 'amount', type: 'number', label: t('amount'), hidden: true },
      ],
      schema: z.object({
        stakeAccount: z.string().trim().min(1),
        validatorAddress: z.string().trim().min(1, t('validator_address')),
        amount: requiredAmountSchema(t),
      }),
    }),
  })
}
