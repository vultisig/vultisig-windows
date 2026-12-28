import { hasMldsa65Key } from '@core/ui/qbtc/utils/hasMldsa65Key'
import { useCore } from '@core/ui/state/core'
import { useCombineQueries } from '@lib/ui/query/hooks/useCombineQueries'
import { useRefetchQueries } from '@lib/ui/query/hooks/useRefetchQueries'
import { noRefetchQueryOptions } from '@lib/ui/query/utils/options'
import { setupValueProvider } from '@lib/ui/state/setupValueProvider'
import {
  useMutation,
  UseMutationOptions,
  useQuery,
} from '@tanstack/react-query'
import { Chain } from '@vultisig/core-chain/Chain'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { isFeeCoin } from '@vultisig/core-chain/coin/utils/isFeeCoin'
import { getSignatureAlgorithm } from '@vultisig/core-chain/signing/SignatureAlgorithm'
import {
  getVaultId,
  Vault,
  VaultAllKeyShares,
} from '@vultisig/core-mpc/vault/Vault'
import { withoutDuplicates } from '@vultisig/lib-utils/array/withoutDuplicates'
import { sortEntitiesWithOrder } from '@vultisig/lib-utils/entities/EntityWithOrder'
import { useMemo } from 'react'

import { withThorchainNativeCoinMetadata } from '../chain/coin/thorchain/withThorchainNativeCoinMetadata'
import { StorageKey } from './StorageKey'

export type UpdateVaultInput = {
  vaultId: string
  fields: Partial<Vault>
}

export const vaultsInitialValue: Vault[] = []

type CreateVaultFunction = (vault: Vault) => Promise<Vault>

type ReplaceVaultInput = {
  expectedVault: Vault
  vault: Vault
}

type ReplaceVaultFunction = (input: ReplaceVaultInput) => Promise<Vault>

export type UpdateVaultFunction = (input: UpdateVaultInput) => Promise<Vault>

type GetVaultsFunction = () => Promise<Vault[]>

type DeleteVaultFunction = (vaultId: string) => Promise<void>

type UpdateVaultsKeyShares = (
  value: Record<string, VaultAllKeyShares>
) => Promise<void>

export type VaultsStorage = {
  getVaults: GetVaultsFunction
  createVault: CreateVaultFunction
  replaceVault: ReplaceVaultFunction
  updateVault: UpdateVaultFunction
  deleteVault: DeleteVaultFunction
  updateVaultsKeyShares: UpdateVaultsKeyShares
}

type MergeVaultsWithCoinsInput = {
  vaults: Vault[]
  coins: Record<string, AccountCoin[]>
}

const supportedChains = new Set<string>(Object.values(Chain))

/**
 * Joins each vault with its stored coins, ordered as the user arranged them.
 * Coins of retired chains, and MLDSA-chain coins of a vault without an
 * ML-DSA-65 key, stay in storage but are left out of the wallet: a legacy
 * ML-DSA-44 address cannot sign on QBTC, so it must not be shown to receive.
 */
export const mergeVaultsWithCoins = ({
  vaults,
  coins,
}: MergeVaultsWithCoinsInput) => {
  return sortEntitiesWithOrder(vaults).map(vault => {
    const canUseMldsaChains = hasMldsa65Key(vault)
    const vaultCoins = (coins[getVaultId(vault)] ?? []).filter(
      coin =>
        supportedChains.has(coin.chain) &&
        (canUseMldsaChains || getSignatureAlgorithm(coin.chain) !== 'mldsa')
    )
    const vaultChains = vaultCoins.filter(isFeeCoin).map(coin => coin.chain)

    return {
      ...vault,
      coins: vaultCoins
        .filter(coin => vaultChains.includes(coin.chain))
        .map(withThorchainNativeCoinMetadata),
    }
  })
}

export const [VaultsProvider, useVaults] =
  setupValueProvider<(Vault & { coins: AccountCoin[] })[]>('VaultsProvider')

export const useVaultsQuery = () => {
  const { getVaults, getCoins } = useCore()

  const vaults = useQuery({
    queryKey: [StorageKey.vaults],
    queryFn: getVaults,

    ...noRefetchQueryOptions,
  })

  const coins = useQuery({
    queryKey: [StorageKey.vaultsCoins],
    queryFn: getCoins,

    ...noRefetchQueryOptions,
  })

  return useCombineQueries({
    queries: useMemo(
      () => ({
        vaults,
        coins,
      }),
      [vaults, coins]
    ),
    joinData: mergeVaultsWithCoins,
    eager: false,
  })
}

export const useFolderlessVaults = () => {
  const vaults = useVaults()

  return useMemo(() => vaults.filter(({ folderId }) => !folderId), [vaults])
}

export const useFolderVaults = (folderId: string) => {
  const vaults = useVaults()

  return useMemo(
    () => vaults.filter(vault => vault.folderId === folderId),
    [vaults, folderId]
  )
}

export const useVaultNames = () => {
  const vaults = useVaults()

  return useMemo(() => withoutDuplicates(vaults.map(v => v.name)), [vaults])
}

export const useVaultOrders = () => {
  const vaults = useVaults()

  return useMemo(() => vaults.map(v => v.order), [vaults])
}

/**
 * Deletes a vault from storage, then refreshes the vault list. The caller's
 * `onSuccess` runs before that refresh, not after it: once the list no longer
 * has the deleted vault, another vault becomes current and the tree under
 * `RootCurrentVaultProvider` is withheld until its shares are read, so a
 * screen that waited for the refreshed list to leave would be torn down
 * before it could (#4969). Leaving first also keeps the screen from ever
 * rendering without a current vault when the last one goes.
 */
export const useDeleteVaultMutation = (
  options?: Omit<UseMutationOptions<void, Error, string>, 'mutationFn'>
) => {
  const { deleteVault } = useCore()
  const refetchQueries = useRefetchQueries()

  return useMutation({
    ...options,
    mutationFn: vaultId => deleteVault(vaultId),
    onSuccess: async (...args) => {
      await options?.onSuccess?.(...args)
      await refetchQueries([StorageKey.vaults], [StorageKey.vaultsCoins])
    },
  })
}
