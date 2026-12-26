import { Chain } from '@vultisig/core-chain/Chain'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { deriveQbtcAddress } from '@vultisig/core-chain/publicKey/address/deriveQbtcAddress'
import { describe, expect, it } from 'vitest'

import { getStaleMldsaCoins } from './getStaleMldsaCoins'
import { hasMldsa65Key } from './hasMldsa65Key'

const mldsa65PublicKey = 'ab'.repeat(1952)
const mldsa44PublicKey = 'cd'.repeat(1312)

const qbtcCoin = (address: string): AccountCoin => ({
  ...chainFeeCoin[Chain.QBTC],
  address,
})

const solanaCoin: AccountCoin = {
  ...chainFeeCoin[Chain.Solana],
  address: 'solana-address',
}

describe('hasMldsa65Key', () => {
  it('accepts a 1952-byte ML-DSA-65 key', () => {
    expect(hasMldsa65Key({ publicKeyMldsa: mldsa65PublicKey })).toBe(true)
  })

  it('rejects a legacy ML-DSA-44 key', () => {
    expect(hasMldsa65Key({ publicKeyMldsa: mldsa44PublicKey })).toBe(false)
  })

  it('rejects a vault without a post-quantum key', () => {
    expect(hasMldsa65Key({})).toBe(false)
  })
})

describe('getStaleMldsaCoins', () => {
  it('pairs QBTC coins stored under an old address with the new key address', () => {
    const legacyCoin = qbtcCoin(deriveQbtcAddress(mldsa44PublicKey))

    expect(
      getStaleMldsaCoins({
        vault: { publicKeyMldsa: mldsa65PublicKey },
        coins: [solanaCoin, legacyCoin],
      })
    ).toEqual([
      { coin: legacyCoin, address: deriveQbtcAddress(mldsa65PublicKey) },
    ])
  })

  it('leaves coins that already use the new key address alone', () => {
    expect(
      getStaleMldsaCoins({
        vault: { publicKeyMldsa: mldsa65PublicKey },
        coins: [qbtcCoin(deriveQbtcAddress(mldsa65PublicKey)), solanaCoin],
      })
    ).toEqual([])
  })

  it('rewrites nothing for a vault that still has only an ML-DSA-44 key', () => {
    expect(
      getStaleMldsaCoins({
        vault: { publicKeyMldsa: mldsa44PublicKey },
        coins: [qbtcCoin('qbtc1legacy')],
      })
    ).toEqual([])
  })
})
