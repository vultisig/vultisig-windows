import { Chain } from '@vultisig/core-chain/Chain'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { Vault } from '@vultisig/core-mpc/vault/Vault'
import { describe, expect, it } from 'vitest'

import { mergeVaultsWithCoins } from './vaults'

// JSON storage predates the SDK's current supported-chain union.
const retiredChainCoins: [string, string][] = [
  [
    'Kujira',
    '{"chain":"Kujira","address":"kujira1fixture","ticker":"KUJI","decimals":6}',
  ],
  [
    'Blast',
    '{"chain":"Blast","address":"0x0000000000000000000000000000000000000001","ticker":"ETH","decimals":18}',
  ],
]

describe('restored vault coin projection', () => {
  it.each(retiredChainCoins)(
    'excludes retired %s coins without changing persisted coins or key material',
    (_, retiredCoinJson) => {
      const vault: Vault = {
        name: 'Restore fixture',
        publicKeys: { ecdsa: 'fixture-id', eddsa: 'fixture-eddsa' },
        keyShares: { ecdsa: 'fixture-share', eddsa: 'fixture-share' },
        hexChainCode: 'fixture-code',
        signers: [],
        localPartyId: 'fixture-party',
        libType: 'DKLS',
        isBackedUp: true,
        order: 0,
      }
      const native: AccountCoin = {
        chain: Chain.Solana,
        address: 'fixture-address',
        ticker: 'SOL',
        decimals: 9,
      }
      const token: AccountCoin = {
        ...native,
        id: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        ticker: 'USDC',
        decimals: 6,
      }
      const retired: AccountCoin = JSON.parse(retiredCoinJson)
      const input = {
        vaults: [vault],
        coins: {
          'fixture-id': [
            retired,
            { ...retired, id: 'factory/token' },
            native,
            token,
          ],
        },
      }
      const persisted = structuredClone(input)

      const [active] = mergeVaultsWithCoins(input)

      expect(active.coins).toStrictEqual([native, token])
      expect(active.keyShares).toStrictEqual(vault.keyShares)
      expect(input).toStrictEqual(persisted)
      expect(mergeVaultsWithCoins(input)).toStrictEqual([active])
    }
  )
})
