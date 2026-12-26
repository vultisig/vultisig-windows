import { accountCoinKeyToString } from '@vultisig/core-chain/coin/AccountCoin'
import { Vault } from '@vultisig/core-mpc/vault/Vault'

import { CoinsStorage } from '../../storage/coins'
import { getStaleMldsaCoins } from './getStaleMldsaCoins'

type RederiveMldsaCoinsInput = {
  vaultId: string
  vault: Pick<Vault, 'publicKeyMldsa'>
  getCoins: CoinsStorage['getCoins']
  createCoins: CoinsStorage['createCoins']
  deleteCoin: CoinsStorage['deleteCoin']
}

/**
 * Rewrites stored QBTC coins onto the address the vault's current ML-DSA-65
 * key derives. The replacements are stored before any old record is deleted,
 * so a storage failure at any point can leave an old record behind but never
 * lose a token.
 */
export const rederiveMldsaCoins = async ({
  vaultId,
  vault,
  getCoins,
  createCoins,
  deleteCoin,
}: RederiveMldsaCoinsInput) => {
  const getVaultCoins = async () => (await getCoins())[vaultId] ?? []

  const staleCoins = getStaleMldsaCoins({ vault, coins: await getVaultCoins() })
  if (staleCoins.length === 0) return

  await createCoins({
    vaultId,
    coins: staleCoins.map(({ coin, address }) => ({ ...coin, address })),
  })

  // Coin identity on the extension ignores the address: the write above already
  // replaced the old records there, and deleting them by key would remove the
  // new ones. Only desktop still holds the old records at this point.
  const storedKeys = new Set(
    (await getVaultCoins()).map(accountCoinKeyToString)
  )

  for (const { coin } of staleCoins) {
    if (storedKeys.has(accountCoinKeyToString(coin))) {
      await deleteCoin({ vaultId, coinKey: coin })
    }
  }
}
