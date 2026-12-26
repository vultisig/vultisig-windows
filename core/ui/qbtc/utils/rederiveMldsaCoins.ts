import { Vault } from '@vultisig/core-mpc/vault/Vault'
import { attempt } from '@vultisig/lib-utils/attempt'

import { CoinsStorage } from '../../storage/coins'
import { getStaleMldsaCoins } from './getStaleMldsaCoins'

type StaleMldsaCoin = ReturnType<typeof getStaleMldsaCoins>[number]

type RederiveMldsaCoinsInput = {
  vaultId: string
  vault: Pick<Vault, 'publicKeyMldsa'>
  getCoins: CoinsStorage['getCoins']
  createCoin: CoinsStorage['createCoin']
  deleteCoin: CoinsStorage['deleteCoin']
}

/**
 * Rewrites stored QBTC coins onto the address the vault's current ML-DSA-65
 * key derives. Each record is deleted before its replacement is written,
 * because coin identity on the extension ignores the address and would
 * otherwise drop the new record with the old one. A failed write puts the
 * deleted records back so a token is not left missing from storage.
 */
export const rederiveMldsaCoins = async ({
  vaultId,
  vault,
  getCoins,
  createCoin,
  deleteCoin,
}: RederiveMldsaCoinsInput) => {
  const storedCoins = (await getCoins())[vaultId] ?? []
  const staleCoins = getStaleMldsaCoins({ vault, coins: storedCoins })
  if (staleCoins.length === 0) return

  const rewritten: StaleMldsaCoin[] = []

  const restore = async (coins: StaleMldsaCoin[]) => {
    for (const { coin, address } of coins) {
      // Best-effort: a failing restore must not hide why the rewrite failed.
      await attempt(deleteCoin({ vaultId, coinKey: { ...coin, address } }))
      await attempt(createCoin({ vaultId, coin }))
    }
  }

  for (const stale of staleCoins) {
    const deleted = await attempt(deleteCoin({ vaultId, coinKey: stale.coin }))

    if ('error' in deleted) {
      await restore(rewritten)
      throw deleted.error
    }

    const created = await attempt(
      createCoin({
        vaultId,
        coin: { ...stale.coin, address: stale.address },
      })
    )

    if ('error' in created) {
      await restore([stale, ...rewritten])
      throw created.error
    }

    rewritten.push(stale)
  }
}
