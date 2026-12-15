import { useCreateCoinMutation } from '@core/ui/storage/coins'
import { useCurrentVaultChains } from '@core/ui/vault/state/currentVaultCoins'
import { useAvailableChains } from '@core/ui/vault/state/useAvailableChains'
import { useRefetchQueries } from '@lib/ui/query/hooks/useRefetchQueries'
import { noRefetchQueryOptions } from '@lib/ui/query/utils/options'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { useMemo } from 'react'

import { featureFlags } from '../featureFlags'
import { currentProductBrand, ProductBrand } from '../product/brand'
import { useCore } from '../state/core'
import { getDefaultDefiPositionIds } from './defiPositions'
import { StorageKey } from './StorageKey'

export const supportedDefiChains = [
  Chain.THORChain,
  ...(featureFlags.mayaChain ? [Chain.MayaChain] : []),
  Chain.Tron,
  Chain.Terra,
  Chain.TerraClassic,
  ...(featureFlags.qbtcDefi ? [Chain.QBTC] : []),
  Chain.Ton,
  Chain.Solana,
] as const satisfies readonly Chain[]

export type SupportedDefiChain = (typeof supportedDefiChains)[number]

export const isSupportedDefiChain = (
  chain: Chain
): chain is SupportedDefiChain =>
  supportedDefiChains.includes(chain as SupportedDefiChain)

export const getInitialDefiChains = (productBrand: ProductBrand): Chain[] =>
  productBrand === 'station' ? [Chain.Terra, Chain.TerraClassic] : []

type ResolveDefiChainsInput = {
  storedChains?: Chain[]
  productBrand: ProductBrand
}

export const resolveDefiChains = ({
  storedChains,
  productBrand,
}: ResolveDefiChainsInput): Chain[] =>
  storedChains ?? getInitialDefiChains(productBrand)

export const initialDefiChains: Chain[] =
  getInitialDefiChains(currentProductBrand)

type GetDefiChainsFunction = () => Promise<Chain[]>
type SetDefiChainsFunction = (chains: Chain[]) => Promise<void>

export type DefiChainsStorage = {
  getDefiChains: GetDefiChainsFunction
  setDefiChains: SetDefiChainsFunction
}

/** The stored DeFi chain selection, before filtering to the current vault. */
export const useDefiChainsQuery = () => {
  const { getDefiChains } = useCore()

  return useQuery({
    queryKey: [StorageKey.defiChains],
    queryFn: getDefiChains,
    ...noRefetchQueryOptions,
  })
}

export const useDefiChains = () => {
  const allowedDefiChains = useSupportedDefiChainsForVault()
  const { data } = useDefiChainsQuery()

  const resolved = resolveDefiChains({
    storedChains: data,
    productBrand: currentProductBrand,
  }).filter(isSupportedDefiChain)
  return resolved.filter(chain => allowedDefiChains.includes(chain))
}

export const useSetDefiChainsMutation = () => {
  const { setDefiChains } = useCore()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: setDefiChains,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [StorageKey.defiChains] })
    },
  })
}

const useSupportedDefiChainsForVault = () => {
  const vaultChains = useCurrentVaultChains()

  return useMemo(
    () => supportedDefiChains.filter(chain => vaultChains.includes(chain)),
    [vaultChains]
  )
}

type DefiChainAvailability = {
  chain: SupportedDefiChain
  isInVault: boolean
  canEnable: boolean
}

export const useDefiChainAvailability = (): DefiChainAvailability[] => {
  const vaultChains = useCurrentVaultChains()
  const availableChains = useAvailableChains()

  return useMemo(
    () =>
      supportedDefiChains.map(chain => ({
        chain,
        isInVault: vaultChains.includes(chain),
        canEnable: availableChains.includes(chain),
      })),
    [vaultChains, availableChains]
  )
}

export const useToggleDefiChainWithAutoEnable = () => {
  const defiChains = useDefiChains()
  const vaultChains = useCurrentVaultChains()
  const availableChains = useAvailableChains()
  const { mutate: setDefiChains, isPending: isSettingDefiChains } =
    useSetDefiChainsMutation()
  const createCoinMutation = useCreateCoinMutation()
  const queryClient = useQueryClient()
  const { getDefiPositions, setDefiPositions } = useCore()
  const refetchQueries = useRefetchQueries()

  const autoEnableDefaultPositions = async (chain: Chain) => {
    const allPositions = (await getDefiPositions()) ?? {}
    const existing = allPositions[chain] ?? []
    if (existing.length > 0) return

    const defaultIds = getDefaultDefiPositionIds(chain)
    if (defaultIds.length === 0) return

    await setDefiPositions({ ...allPositions, [chain]: defaultIds })
    await refetchQueries([StorageKey.defiPositions])
  }

  const toggleChain = async (chain: Chain) => {
    if (!isSupportedDefiChain(chain)) return

    const isSelected = defiChains.includes(chain)

    if (isSelected) {
      setDefiChains(defiChains.filter(c => c !== chain))
      return
    }

    // Selecting
    const isInVault = vaultChains.includes(chain)
    if (!isInVault) {
      const canEnable = availableChains.includes(chain)
      if (!canEnable) return

      try {
        await createCoinMutation.mutateAsync(chainFeeCoin[chain])
      } catch {
        return
      }
    }

    // Read fresh defiChains from cache to avoid stale closure after await
    // and drop chains no longer offered (e.g. a QBTC saved before the flag)
    const currentDefiChains = (
      queryClient.getQueryData<Chain[]>([StorageKey.defiChains]) ??
      initialDefiChains
    ).filter(isSupportedDefiChain)
    if (!currentDefiChains.includes(chain)) {
      setDefiChains([...currentDefiChains, chain])
    }

    await autoEnableDefaultPositions(chain)
  }

  return {
    toggleChain,
    isPending: isSettingDefiChains || createCoinMutation.isPending,
  }
}
