/**
 * The QBTC address rewrite through the real extension coin storage, whose
 * coin identity ignores the address: deleting an old record by key there would
 * take its replacement with it.
 */
import { rederiveMldsaCoins } from '@core/ui/qbtc/utils/rederiveMldsaCoins'
import { StorageKey } from '@core/ui/storage/StorageKey'
import { Chain } from '@vultisig/core-chain/Chain'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { deriveQbtcAddress } from '@vultisig/core-chain/publicKey/address/deriveQbtcAddress'
import { attempt } from '@vultisig/lib-utils/attempt'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { coinsStorage } from './coins'

const vaultId = 'vault-1'
const publicKeyMldsa = 'ab'.repeat(1952)
const legacyAddress = deriveQbtcAddress('cd'.repeat(1312))
const currentAddress = deriveQbtcAddress(publicKeyMldsa)

const staleCoins: AccountCoin[] = [
  { ...chainFeeCoin[Chain.QBTC], address: legacyAddress },
  {
    ...chainFeeCoin[Chain.QBTC],
    id: 'qbtc-token',
    ticker: 'TOKEN',
    address: legacyAddress,
  },
]

let writesLeft: number

beforeEach(async () => {
  writesLeft = Infinity
  const store: Record<string, unknown> = {}
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (items: Record<string, unknown>) => {
          if (writesLeft === 0) throw new Error('storage is full')
          writesLeft -= 1
          Object.assign(store, items)
        },
      },
    },
  })
  await chrome.storage.local.set({
    [StorageKey.vaultsCoins]: { [vaultId]: staleCoins },
  })
})

const rederive = () =>
  rederiveMldsaCoins({ vaultId, vault: { publicKeyMldsa }, ...coinsStorage })

const getStoredCoins = async () => (await coinsStorage.getCoins())[vaultId]

describe('rederiveMldsaCoins on extension storage', () => {
  it('moves every QBTC coin to the current address', async () => {
    await rederive()

    expect(await getStoredCoins()).toEqual(
      staleCoins.map(coin => ({ ...coin, address: currentAddress }))
    )
  })

  it.each([0, 1, 2, 3])(
    'keeps every coin when storage stops accepting writes after %i',
    async writes => {
      writesLeft = writes

      await attempt(rederive())

      expect((await getStoredCoins()).map(({ id }) => id)).toEqual(
        staleCoins.map(({ id }) => id)
      )
    }
  )
})
