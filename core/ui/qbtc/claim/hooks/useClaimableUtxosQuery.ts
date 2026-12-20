import { useQuery, useQueryClient } from '@tanstack/react-query'
import { QbtcClaimSnapshot } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'
import { getQbtcClaimUtxos } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/getClaimableUtxos'

type ClaimableUtxosQueryKeyInput = {
  btcAddress: string
}

export const getClaimableUtxosQueryKey = ({
  btcAddress,
}: ClaimableUtxosQueryKeyInput) => ['qbtcClaimableUtxos', btcAddress] as const

type UseClaimableUtxosQueryInput = {
  btcAddress: string
}

type ClaimQueryData = QbtcClaimSnapshot & { syncDelayed: boolean }

type IsQbtcSyncDelayedInput = {
  current: Pick<QbtcClaimSnapshot, 'lastProcessedBlock' | 'bitcoinTip'>
  previous?: Pick<
    ClaimQueryData,
    'lastProcessedBlock' | 'bitcoinTip' | 'syncDelayed'
  >
}

export const isQbtcSyncDelayed = ({
  current,
  previous,
}: IsQbtcSyncDelayedInput) =>
  Boolean(
    previous &&
    BigInt(current.lastProcessedBlock) <= BigInt(previous.lastProcessedBlock) &&
    (previous.syncDelayed ||
      (current.bitcoinTip !== undefined &&
        previous.bitcoinTip !== undefined &&
        current.bitcoinTip > previous.bitcoinTip))
  )

/** Fetches current Bitcoin outputs and their QBTC claim availability. */
export const useClaimableUtxosQuery = ({
  btcAddress,
}: UseClaimableUtxosQueryInput) => {
  const queryClient = useQueryClient()
  const queryKey = getClaimableUtxosQueryKey({ btcAddress })

  return useQuery({
    queryKey,
    queryFn: async (): Promise<ClaimQueryData> => {
      const current = await getQbtcClaimUtxos({ btcAddress })
      const previous = queryClient.getQueryData<ClaimQueryData>(queryKey)
      return {
        ...current,
        syncDelayed: isQbtcSyncDelayed({ current, previous }),
      }
    },
    enabled: btcAddress.length > 0,
    refetchInterval: 30_000,
  })
}
