import { useQuery } from '@tanstack/react-query'
import { getQbtcClaimUtxos } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/getClaimableUtxos'

type ClaimableUtxosQueryKeyInput = {
  btcAddress: string
}

/** Query key for the QBTC claim status of a Bitcoin address's outputs. */
export const getClaimableUtxosQueryKey = ({
  btcAddress,
}: ClaimableUtxosQueryKeyInput) => ['qbtcClaimableUtxos', btcAddress] as const

type UseClaimableUtxosQueryInput = {
  btcAddress: string
  /** Set to keep the statuses live. Each refresh makes one request per output. */
  refetchInterval?: number
}

/**
 * Fetches every current output of the given Bitcoin address with its QBTC
 * claim status, not only the ones that can be claimed now.
 */
export const useClaimableUtxosQuery = ({
  btcAddress,
  refetchInterval,
}: UseClaimableUtxosQueryInput) => {
  return useQuery({
    queryKey: getClaimableUtxosQueryKey({ btcAddress }),
    queryFn: () => getQbtcClaimUtxos({ btcAddress }),
    enabled: btcAddress.length > 0,
    refetchInterval,
  })
}
