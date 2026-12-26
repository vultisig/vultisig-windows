import { Chain } from '@vultisig/core-chain/Chain'
import {
  AccountCoin,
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

/** Desktop-style storage: a coin key includes its address. */
const createDesktopCoinsStorage = (initial: AccountCoin[]) => {
  let stored = [...initial]

  const storage: Pick<CoinsStorage, 'getCoins' | 'createCoin' | 'deleteCoin'> =
    {
      getCoins: async () => ({ [vaultId]: stored }),
      createCoin: async ({ coin }) => {
        stored = [
          ...stored.filter(
            existing =>
              accountCoinKeyToString(existing) !== accountCoinKeyToString(coin)
          ),
          coin,
        ]
      },
      deleteCoin: async ({ coinKey }) => {
        stored = stored.filter(
          coin =>
            accountCoinKeyToString(coin) !== accountCoinKeyToString(coinKey)
        )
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

  it('puts deleted QBTC records back when a replacement write fails', async () => {
    let shouldFailTokenRewrite = true
    const createCoin: CoinsStorage['createCoin'] = async input => {
      if (
        shouldFailTokenRewrite &&
        input.coin.id === staleToken.id &&
        input.coin.address === currentAddress
      ) {
        shouldFailTokenRewrite = false
        throw new Error('storage is full')
      }
      await memory.storage.createCoin(input)
    }

    await expect(
      rederiveMldsaCoins({
        vaultId,
        vault: { publicKeyMldsa: mldsa65PublicKey },
        getCoins: memory.storage.getCoins,
        deleteCoin: memory.storage.deleteCoin,
        createCoin,
      })
    ).rejects.toThrow('storage is full')

    expect(memory.coins()).toHaveLength(3)
    expect(memory.coins()).toEqual(
      expect.arrayContaining([solanaCoin, staleNative, staleToken])
    )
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
