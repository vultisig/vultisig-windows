import { useQuery } from '@tanstack/react-query'
import {
  getTonNominatorPools,
  getTonStakingPoolInfo,
} from '@vultisig/core-chain/chains/ton/staking'

import {
  resolveTonStakePositions,
  TonStakePoolInfo,
  TonStakePosition,
  tonStakePositionBalance,
} from './resolveTonStakePositions'

const fetchTonStakePositions = async (
  address: string
): Promise<TonStakePosition[]> => {
  const positions = await getTonNominatorPools(address)
  const funded = positions.filter(
    position => tonStakePositionBalance(position) > 0n
  )

  const poolInfoEntries = await Promise.all(
    funded.map(
      async (position): Promise<[string, TonStakePoolInfo | undefined]> => {
        const poolInfo = await getTonStakingPoolInfo(position.pool)
        if (!poolInfo) return [position.pool, undefined]

        return [
          position.pool,
          {
            implementation: poolInfo.implementation,
            name: poolInfo.name,
            apy: poolInfo.apy,
            cycleEnd: poolInfo.cycleEnd,
          },
        ]
      }
    )
  )

  return resolveTonStakePositions({
    positions: funded,
    poolInfoByAddress: Object.fromEntries(poolInfoEntries),
  })
}

/**
 * Fetches the vault's funded TON nominator-pool staking positions. Disabled
 * until the TON address is known; cached for 30s. Returns every funded pool,
 * including ready-only withdrawals that still need a second Withdraw send.
 */
export const useTonStakePositionQuery = (address: string | undefined) =>
  useQuery({
    queryKey: ['tonStakePosition', address] as const,
    queryFn: () => fetchTonStakePositions(address ?? ''),
    enabled: !!address,
    staleTime: 30_000,
  })
