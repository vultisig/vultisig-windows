import { Chain } from '@vultisig/core-chain/Chain'
import {
  AccountCoin,
  AccountCoinKey,
  accountCoinKeyToString,
} from '@vultisig/core-chain/coin/AccountCoin'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { deriveQbtcAddress } from '@vultisig/core-chain/publicKey/address/deriveQbtcAddress'
import { beforeEach, describe, expect, it } from 'vitest'

import { CoinsStorage } from '../../storage/coins'
import { rederiveMldsaCoins } from './rederiveMldsaCoins'

const mldsa65PublicKey = 'ab'.repeat(1952)
const mldsa44PublicKey = 'cd'.repeat(1312)
const vaultId = 'vault-1'
const legacyAddress = deriveQbtcAddress(mldsa44PublicKey)
const currentAddress = deriveQbtcAddress(mldsa65PublicKey)

const qbtcCoin = (address: string, id?: string): AccountCoin => ({
  ...chainFeeCoin[Chain.QBTC],
  address,
  ...(id ? { id, ticker: 'TOKEN' } : {}),
})

const solanaCoin: AccountCoin = {
  ...chainFeeCoin[Chain.Solana],
  address: 'solana-address',
}

const staleNative = qbtcCoin(legacyAddress)
const staleToken = qbtcCoin(legacyAddress, 'qbtc-token')

type Storage = Pick<CoinsStorage, 'getCoins' | 'createCoins' | 'deleteCoin'>

/** Desktop-style storage: a coin key includes its address. */
const createDesktopCoinsStorage = (initial: AccountCoin[]) => {
  let stored = [...initial]

  const without = (coins: AccountCoinKey[]) => {
    const keys = coins.map(accountCoinKeyToString)
    return stored.filter(coin => !keys.includes(accountCoinKeyToString(coin)))
  }

  const storage: Storage = {
    getCoins: async () => ({ [vaultId]: stored }),
    createCoins: async ({ coins }) => {
      stored = [...without(coins), ...coins]
    },
    deleteCoin: async ({ coinKey }) => {
      stored = without([coinKey])
    },
  }

  return {
    storage,
    coins: () => stored,
  }
}

describe('rederiveMldsaCoins', () => {
  let memory: ReturnType<typeof createDesktopCoinsStorage>

  beforeEach(() => {
    memory = createDesktopCoinsStorage([solanaCoin, staleNative, staleToken])
  })

  it('rewrites stale QBTC coins and leaves other chains alone', async () => {
    await rederiveMldsaCoins({
      vaultId,
      vault: { publicKeyMldsa: mldsa65PublicKey },
      ...memory.storage,
    })

    expect(memory.coins()).toEqual([
      solanaCoin,
      { ...staleNative, address: currentAddress },
      { ...staleToken, address: currentAddress },
    ])
  })

  it('changes nothing when storage rejects the replacements', async () => {
    await expect(
      rederiveMldsaCoins({
        vaultId,
        vault: { publicKeyMldsa: mldsa65PublicKey },
        ...memory.storage,
        createCoins: async () => {
          throw new Error('storage is full')
        },
      })
    ).rejects.toThrow('storage is full')

    expect(memory.coins()).toEqual([solanaCoin, staleNative, staleToken])
  })

  it('keeps every token when deleting the old records fails, and cleans up on the next run', async () => {
    const input = {
      vaultId,
      vault: { publicKeyMldsa: mldsa65PublicKey },
      ...memory.storage,
    }
    const rewritten = [
      solanaCoin,
      { ...staleNative, address: currentAddress },
      { ...staleToken, address: currentAddress },
    ]

    await expect(
      rederiveMldsaCoins({
        ...input,
        deleteCoin: async () => {
          throw new Error('storage is locked')
        },
      })
    ).rejects.toThrow('storage is locked')

    expect(memory.coins()).toEqual(expect.arrayContaining(rewritten))

    await rederiveMldsaCoins(input)

    expect(memory.coins()).toEqual(rewritten)
  })

  it('rewrites nothing when every QBTC coin already uses the current key', async () => {
    memory = createDesktopCoinsStorage([
      qbtcCoin(currentAddress),
      qbtcCoin(currentAddress, 'qbtc-token'),
    ])

    await rederiveMldsaCoins({
      vaultId,
      vault: { publicKeyMldsa: mldsa65PublicKey },
      ...memory.storage,
    })

    expect(memory.coins()).toEqual([
      qbtcCoin(currentAddress),
      qbtcCoin(currentAddress, 'qbtc-token'),
    ])
  })
})
