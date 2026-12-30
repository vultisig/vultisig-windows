import { Chain } from '@vultisig/core-chain/Chain'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { deriveQbtcAddress } from '@vultisig/core-chain/publicKey/address/deriveQbtcAddress'
import { Vault } from '@vultisig/core-mpc/vault/Vault'

import { hasMldsa65Key } from './hasMldsa65Key'

type GetStaleMldsaCoinsInput = {
  vault: Pick<Vault, 'publicKeyMldsa'>
  coins: AccountCoin[]
}

// A stored coin and the address its vault's current key gives it.
type StaleMldsaCoin = {
  coin: AccountCoin
  address: string
}

/**
 * QBTC coins whose stored address does not match the vault's ML-DSA-65 key,
 * with the address derived from that key. A vault that replaced its legacy
 * ML-DSA-44 key still has coins stored under the old address until they are
 * rewritten. Empty when the vault has no ML-DSA-65 key.
 */
export const getStaleMldsaCoins = ({
  vault,
  coins,
}: GetStaleMldsaCoinsInput): StaleMldsaCoin[] => {
  const { publicKeyMldsa } = vault
  if (!publicKeyMldsa || !hasMldsa65Key(vault)) return []

  const address = deriveQbtcAddress(publicKeyMldsa)

  return coins
    .filter(coin => coin.chain === Chain.QBTC && coin.address !== address)
    .map(coin => ({ coin, address }))
}
