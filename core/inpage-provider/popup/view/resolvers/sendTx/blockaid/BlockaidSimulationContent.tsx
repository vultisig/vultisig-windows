import { BlockaidBalanceChanges } from '@core/inpage-provider/popup/view/resolvers/sendTx/blockaid/BlockaidBalanceChanges'
import { BlockaidSwapDisplay } from '@core/inpage-provider/popup/view/resolvers/sendTx/blockaid/BlockaidSwapDisplay'
import { BlockaidTransferDisplay } from '@core/inpage-provider/popup/view/resolvers/sendTx/blockaid/BlockaidTransferDisplay'
import {
  NetworkFeeSection,
  NetworkFeeSectionProps,
} from '@core/inpage-provider/popup/view/resolvers/sendTx/components/NetworkFeeSection'
import { Collapse } from '@core/inpage-provider/popup/view/resolvers/signMessage/components/Collapse'
import { CoinIcon } from '@core/ui/chain/coin/icon/CoinIcon'
import type {
  BlockaidEvmBalanceChange,
  BlockaidEvmSimulationView,
} from '@core/ui/chain/security/blockaid/tx/blockaidEvmSimulationView'
import { extractApprovalCounterparty } from '@core/ui/chain/tx/utils/extractApprovalCounterparty'
import { extractTokenAndAmount } from '@core/ui/chain/tx/utils/extractTokenAndAmount'
import { formatLabeledEvmAddress } from '@core/ui/chain/tx/utils/formatLabeledEvmAddress'
import { formatTokenAmount } from '@core/ui/chain/tx/utils/formatTokenAmount'
import { useEvmContractCallInfoQuery } from '@core/ui/chain/tx/utils/useEvmContractCallInfoQuery'
import { useUniversalRouterSwap } from '@core/ui/chain/tx/utils/useUniversalRouterSwap'
import { TriangleAlertIcon } from '@lib/ui/icons/TriangleAlertIcon'
import { HStack, VStack } from '@lib/ui/layout/Stack'
import { List } from '@lib/ui/list'
import { ListItem } from '@lib/ui/list/item'
import { MatchQuery } from '@lib/ui/query/components/MatchQuery'
import { useQueryDependentQuery } from '@lib/ui/query/hooks/useQueryDependentQuery'
import { Query } from '@lib/ui/query/Query'
import { Text } from '@lib/ui/text'
import { NATIVE_MINT } from '@solana/spl-token'
import { useQuery } from '@tanstack/react-query'
import { Chain, EvmChain } from '@vultisig/core-chain/Chain'
import { Coin, CoinKey } from '@vultisig/core-chain/coin/Coin'
import { BlockaidSolanaSimulationInfo } from '@vultisig/core-chain/security/blockaid/tx/simulation/core'
import { getKeysignChain } from '@vultisig/core-mpc/keysign/utils/getKeysignChain'
import { getKeysignCoin } from '@vultisig/core-mpc/keysign/utils/getKeysignCoin'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { capitalizeFirstLetter } from '@vultisig/lib-utils/capitalizeFirstLetter'
import { matchRecordUnion } from '@vultisig/lib-utils/matchRecordUnion'
import { formatUnits } from 'ethers'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

type BlockaidSimulationContentProps =
  | {
      chain: EvmChain
      blockaidSimulationQuery: Query<BlockaidEvmSimulationView, unknown>
      keysignPayload: KeysignPayload
      address: string
      networkFeeProps: NetworkFeeSectionProps
      getCoin: (coinKey: CoinKey) => Promise<Coin>
    }
  | {
      chain: typeof Chain.Solana
      blockaidSimulationQuery: Query<
        BlockaidSolanaSimulationInfo | null,
        unknown
      >
      keysignPayload: KeysignPayload
      address: string
      networkFeeProps: NetworkFeeSectionProps
      getCoin: (coinKey: CoinKey) => Promise<Coin>
    }

type EnrichedSolanaSimulationInfo =
  | {
      swap: {
        fromAmount: bigint
        fromMint: string
        toAmount: bigint
        toAssetDecimal: number
        toMint: string
        fromCoin: Coin
        toCoin: Coin
      }
    }
  | {
      transfer: {
        fromAmount: bigint
        fromMint: string
        fromCoin: Coin
      }
    }

const enrichSolanaSimulationInfo = async ({
  simulationInfo,
  getCoin,
}: {
  simulationInfo: BlockaidSolanaSimulationInfo
  getCoin: (coinKey: CoinKey) => Promise<Coin>
}): Promise<EnrichedSolanaSimulationInfo> => {
  return matchRecordUnion(simulationInfo, {
    swap: async ({
      fromAmount,
      fromMint,
      toAmount,
      toAssetDecimal,
      toMint,
    }) => {
      const [fromCoin, toCoin] = await Promise.all(
        [fromMint, toMint].map(mint => {
          const id = mint === NATIVE_MINT.toBase58() ? undefined : mint
          return getCoin({ chain: Chain.Solana, id })
        })
      )

      return {
        swap: {
          fromAmount,
          fromMint,
          toAmount,
          toAssetDecimal,
          toMint,
          fromCoin,
          toCoin,
        },
      }
    },
    transfer: async ({ fromAmount, fromMint }) => {
      const id = fromMint === NATIVE_MINT.toBase58() ? undefined : fromMint
      const fromCoin = await getCoin({ chain: Chain.Solana, id })

      return {
        transfer: {
          fromAmount,
          fromMint,
          fromCoin,
        },
      }
    },
  })
}

export const BlockaidSimulationContent = (
  props: BlockaidSimulationContentProps
) => {
  if (props.chain === Chain.Solana) {
    return <BlockaidSolanaSimulationContent {...props} />
  }
  return <BlockaidEvmSimulationContent {...props} />
}

const BlockaidSolanaSimulationContent = ({
  blockaidSimulationQuery,
  keysignPayload,
  address,
  chain,
  networkFeeProps,
  getCoin,
}: Extract<BlockaidSimulationContentProps, { chain: typeof Chain.Solana }>) => {
  const { t } = useTranslation()
  const enrichedSolanaSimulationQuery = useQueryDependentQuery(
    blockaidSimulationQuery,
    useCallback(
      (simulationInfo: BlockaidSolanaSimulationInfo | null) => {
        return {
          queryKey: ['blockaid-solana-simulation-enriched', simulationInfo],
          queryFn: async () => {
            if (!simulationInfo) return null
            return enrichSolanaSimulationInfo({
              simulationInfo,
              getCoin,
            })
          },
        }
      },
      [getCoin]
    )
  )

  // The payload carries the transfer the instruction decoder found. It is all
  // there is to show when the simulation is unavailable or reports no net
  // movement, as it does for a transfer back to the sender's own address.
  const fallback = keysignPayload.toAddress ? (
    <BlockaidTransferDisplay
      transfer={{
        fromAmount: BigInt(keysignPayload.toAmount),
        fromCoin: getKeysignCoin(keysignPayload),
      }}
      fromAddress={address}
      toAddress={keysignPayload.toAddress}
      memo={keysignPayload.memo}
      chain={chain}
      networkFeeProps={networkFeeProps}
    />
  ) : (
    <>
      <List>
        <ListItem
          title={t('from')}
          description={
            <Text size={13} style={{ overflowWrap: 'anywhere' }}>
              {address}
            </Text>
          }
        />
        <ListItem title={t('network')} description={chain} />
      </List>
      <NetworkFeeSection {...networkFeeProps} />
    </>
  )

  return (
    <MatchQuery
      value={blockaidSimulationQuery}
      success={(
        _blockaidSimulationInfo: BlockaidSolanaSimulationInfo | null
      ) => {
        return (
          <MatchQuery
            value={enrichedSolanaSimulationQuery}
            success={enrichedInfo => {
              if (!enrichedInfo) {
                return fallback
              }

              return matchRecordUnion(enrichedInfo, {
                swap: swap => (
                  <BlockaidSwapDisplay
                    swap={{
                      fromAmount: swap.fromAmount,
                      fromCoin: swap.fromCoin,
                      toAmount: swap.toAmount,
                      toCoin: swap.toCoin,
                    }}
                    memo={keysignPayload.memo}
                    chain={chain}
                    networkFeeProps={networkFeeProps}
                  />
                ),
                transfer: transfer => (
                  <BlockaidTransferDisplay
                    transfer={{
                      fromAmount: transfer.fromAmount,
                      fromCoin: transfer.fromCoin,
                    }}
                    fromAddress={address}
                    toAddress={keysignPayload.toAddress}
                    memo={keysignPayload.memo}
                    chain={chain}
                    networkFeeProps={networkFeeProps}
                  />
                ),
              })
            }}
            pending={() => fallback}
            error={() => fallback}
            inactive={() => fallback}
          />
        )
      }}
      error={() => fallback}
      pending={() => fallback}
      inactive={() => fallback}
    />
  )
}

type EvmDisplayShape =
  | { kind: 'transfer'; change: BlockaidEvmBalanceChange }
  | {
      kind: 'swap'
      from: BlockaidEvmBalanceChange
      to: BlockaidEvmBalanceChange
    }
  | { kind: 'complex'; changes: BlockaidEvmBalanceChange[] }

const classifyEvmChanges = (
  changes: BlockaidEvmBalanceChange[]
): EvmDisplayShape => {
  if (changes.length === 1 && changes[0].direction === 'send') {
    return { kind: 'transfer', change: changes[0] }
  }
  if (changes.length === 2) {
    const [first, second] = changes
    const send = first.direction === 'send' ? first : second
    const receive = first.direction === 'receive' ? first : second
    if (send.direction === 'send' && receive.direction === 'receive') {
      const sendId = send.coin.id?.toLowerCase()
      const receiveId = receive.coin.id?.toLowerCase()
      if (sendId !== receiveId) {
        return { kind: 'swap', from: send, to: receive }
      }
    }
  }
  return { kind: 'complex', changes }
}

const BlockaidEvmSimulationContent = ({
  blockaidSimulationQuery,
  keysignPayload,
  address,
  chain,
  networkFeeProps,
  getCoin,
}: Extract<BlockaidSimulationContentProps, { chain: EvmChain }>) => {
  const fallback = (
    <EvmCalldataFallback
      keysignPayload={keysignPayload}
      address={address}
      chain={chain}
      networkFeeProps={networkFeeProps}
      getCoin={getCoin}
    />
  )

  return (
    <MatchQuery
      value={blockaidSimulationQuery}
      success={(blockaidSimulationInfo: BlockaidEvmSimulationView) => {
        if (!blockaidSimulationInfo) {
          return fallback
        }
        if ('changes' in blockaidSimulationInfo) {
          if (blockaidSimulationInfo.changes.length === 0) {
            return fallback
          }
          const shape = classifyEvmChanges(blockaidSimulationInfo.changes)
          if (shape.kind === 'transfer') {
            return (
              <BlockaidTransferDisplay
                transfer={{
                  fromCoin: shape.change.coin,
                  fromAmount: shape.change.amount,
                }}
                fromAddress={address}
                toAddress={keysignPayload.toAddress}
                memo={keysignPayload.memo}
                chain={chain}
                networkFeeProps={networkFeeProps}
              />
            )
          }
          if (shape.kind === 'swap') {
            return (
              <BlockaidSwapDisplay
                swap={{
                  fromCoin: shape.from.coin,
                  fromAmount: shape.from.amount,
                  toCoin: shape.to.coin,
                  toAmount: shape.to.amount,
                }}
                memo={keysignPayload.memo}
                chain={chain}
                networkFeeProps={networkFeeProps}
              />
            )
          }
          return (
            <BlockaidBalanceChanges
              changes={shape.changes}
              memo={keysignPayload.memo}
              chain={chain}
              networkFeeProps={networkFeeProps}
            />
          )
        }
        if ('swap' in blockaidSimulationInfo) {
          return (
            <BlockaidSwapDisplay
              swap={blockaidSimulationInfo.swap}
              memo={keysignPayload.memo}
              chain={chain}
              networkFeeProps={networkFeeProps}
            />
          )
        }
        if ('transfer' in blockaidSimulationInfo) {
          return (
            <BlockaidTransferDisplay
              transfer={blockaidSimulationInfo.transfer}
              fromAddress={address}
              toAddress={keysignPayload.toAddress}
              memo={keysignPayload.memo}
              chain={chain}
              networkFeeProps={networkFeeProps}
            />
          )
        }
        return fallback
      }}
      error={() => fallback}
      pending={() => fallback}
      // Blockaid does not simulate every EVM chain (e.g. CronosChain), so the
      // simulation query never activates there. Fall back to calldata decoding
      // instead of hiding the transaction details.
      inactive={() => fallback}
    />
  )
}

type EvmCalldataFallbackProps = {
  keysignPayload: KeysignPayload
  address: string
  chain: EvmChain
  networkFeeProps: NetworkFeeSectionProps
  getCoin: (coinKey: CoinKey) => Promise<Coin>
}

const EvmCalldataFallback = ({
  keysignPayload,
  address,
  chain,
  networkFeeProps,
  getCoin,
}: EvmCalldataFallbackProps) => {
  const { t } = useTranslation()
  const memo = keysignPayload.memo

  const { data: universalRouterSwap, isPending: isUniversalRouterPending } =
    useUniversalRouterSwap({ memo, chain })

  const contractCallQuery = useEvmContractCallInfoQuery({
    memo,
    enabled: !isUniversalRouterPending && !universalRouterSwap,
  })

  const tokenPair = contractCallQuery.data
    ? extractTokenAndAmount(
        contractCallQuery.data.functionSignature,
        contractCallQuery.data.functionArguments,
        keysignPayload.toAddress
      )
    : null

  const tokenQuery = useQuery({
    queryKey: ['resolveToken', tokenPair?.tokenAddress, chain],
    queryFn: () => getCoin({ id: tokenPair!.tokenAddress, chain }),
    enabled: !!tokenPair,
    staleTime: Infinity,
  })

  const rawFunctionName =
    contractCallQuery.data?.functionSignature.split('(')[0]
  const functionName = rawFunctionName
    ? capitalizeFirstLetter(rawFunctionName)
    : undefined

  const approvalCounterparty = contractCallQuery.data
    ? extractApprovalCounterparty(contractCallQuery.data)
    : null

  const amountItem =
    keysignPayload.toAmount && keysignPayload.coin ? (
      <ListItem
        description={`${formatUnits(
          keysignPayload.toAmount,
          keysignPayload.coin.decimals
        )} ${keysignPayload.coin.ticker}`}
        title={t('amount')}
      />
    ) : null

  if (universalRouterSwap) {
    return (
      <BlockaidSwapDisplay
        swap={{
          fromCoin: universalRouterSwap.fromCoin,
          fromAmount: universalRouterSwap.fromAmount,
          toCoin: universalRouterSwap.toCoin,
          toAmount: universalRouterSwap.toAmount,
        }}
        memo={memo}
        chain={chain}
        networkFeeProps={networkFeeProps}
      />
    )
  }

  return (
    <>
      <List>
        <ListItem description={address} title={t('from')} />
        {keysignPayload.toAddress && (
          <ListItem
            description={formatLabeledEvmAddress({
              address: keysignPayload.toAddress,
              chain,
            })}
            title={t('to')}
          />
        )}
        {approvalCounterparty && (
          <ListItem
            description={formatLabeledEvmAddress({
              address: approvalCounterparty.address,
              chain,
            })}
            title={t(approvalCounterparty.labelKey)}
          />
        )}
        {tokenQuery.data && tokenPair ? (
          (() => {
            const fmt = formatTokenAmount({
              rawAmount: BigInt(tokenPair.rawAmount),
              decimals: tokenQuery.data.decimals,
              functionName: rawFunctionName,
            })
            const ticker = tokenQuery.data.ticker
            const isUnlimited = fmt.isSentinel && !!fmt.display
            const amountLabel = isUnlimited ? t('unlimited') : fmt.display
            return (
              <ListItem
                icon={
                  <CoinIcon coin={tokenQuery.data} style={{ fontSize: 24 }} />
                }
                title={functionName || t('contract_execution')}
                status={isUnlimited ? 'warning' : 'default'}
                description={
                  isUnlimited ? (
                    <HStack alignItems="center" gap={6}>
                      <Text as={TriangleAlertIcon} color="warning" size={14} />
                      <Text color="warning" size={12} weight={500}>
                        {`${amountLabel} ${ticker}`}
                      </Text>
                    </HStack>
                  ) : amountLabel ? (
                    `${amountLabel} ${ticker}`
                  ) : (
                    ticker
                  )
                }
              />
            )
          })()
        ) : contractCallQuery.data ? (
          <ListItem
            title={functionName || t('contract_execution')}
            description={keysignPayload.toAddress}
          />
        ) : (
          amountItem
        )}
        <ListItem
          description={getKeysignChain(keysignPayload)}
          title={t('network')}
        />
      </List>
      <MatchQuery
        value={contractCallQuery}
        success={info =>
          info ? (
            <Collapse title={t('transaction_details')} transparent>
              <VStack gap={4}>
                <Text color="shy" size={12}>
                  {t('function_signature')}
                </Text>
                <Text color="primary" family="mono" size={14} weight="700">
                  {info.functionSignature}
                </Text>
              </VStack>
              <VStack gap={4}>
                <Text color="shy" size={12}>
                  {t('function_arguments')}
                </Text>
                <Text
                  color="primary"
                  family="mono"
                  size={14}
                  weight="700"
                  style={{ wordBreak: 'break-all' }}
                >
                  {info.functionArguments}
                </Text>
              </VStack>
            </Collapse>
          ) : null
        }
        error={() => null}
        pending={() => null}
        inactive={() => null}
      />
      <NetworkFeeSection {...networkFeeProps} />
    </>
  )
}
