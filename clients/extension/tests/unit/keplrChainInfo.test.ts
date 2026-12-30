import { CosmosChain, OtherChain } from '@vultisig/core-chain/Chain'
import { cosmosRpcUrl } from '@vultisig/core-chain/chains/cosmos/cosmosRpcUrl'
import {
  qbtcRestUrl,
  qbtcTendermintRpcUrl,
} from '@vultisig/core-chain/chains/cosmos/qbtc/tendermintRpcUrl'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@core/inpage-provider/background', () => ({
  callBackground: vi.fn(async () => ({})),
}))

import {
  getKeplrCosmosChainInfos,
  getKeplrSupportedChainByChainId,
} from '../../src/inpage/providers/keplrChainInfo'

describe('getKeplrSupportedChainByChainId', () => {
  it('resolves QBTC even though it is not an SDK CosmosChain', () => {
    expect(getKeplrSupportedChainByChainId('qbtc-1')).toBe(OtherChain.QBTC)
  })

  it('no longer resolves the retired QBTC chain ID', () => {
    expect(getKeplrSupportedChainByChainId('qbtc')).toBeUndefined()
  })

  it('keeps native Cosmos chain resolution intact', () => {
    expect(getKeplrSupportedChainByChainId('cosmoshub-4')).toBe(
      CosmosChain.Cosmos
    )
  })

  it('rejects unsupported chain IDs', () => {
    expect(getKeplrSupportedChainByChainId('unknown-1')).toBeUndefined()
  })
})

describe('getKeplrCosmosChainInfos', () => {
  it('gives QBTC its CometBFT RPC as rpc and its REST API as rest', async () => {
    const infos = await getKeplrCosmosChainInfos()
    const qbtc = infos.find(info => info.chainId === 'qbtc-1')

    expect(qbtc).toMatchObject({
      rpc: qbtcTendermintRpcUrl,
      rest: qbtcRestUrl,
    })
  })

  it('keeps reporting one URL for both endpoints on the other chains', async () => {
    const infos = await getKeplrCosmosChainInfos()
    const cosmos = infos.find(info => info.chainId === 'cosmoshub-4')

    expect(cosmos).toMatchObject({
      rpc: cosmosRpcUrl[CosmosChain.Cosmos],
      rest: cosmosRpcUrl[CosmosChain.Cosmos],
    })
  })
})
