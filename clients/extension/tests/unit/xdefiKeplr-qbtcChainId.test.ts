import { ChainInfo } from '@keplr-wallet/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRequestAccount = vi.hoisted(() => vi.fn())
const mockCallBackground = vi.hoisted(() => vi.fn())

vi.mock('@clients/extension/src/inpage/providers/core/requestAccount', () => ({
  requestAccount: (...args: unknown[]) => mockRequestAccount(...args),
}))

vi.mock('@core/inpage-provider/popup', () => ({ callPopup: vi.fn() }))

vi.mock('@core/inpage-provider/background', () => ({
  callBackground: (...args: unknown[]) => mockCallBackground(...args),
}))

vi.mock('@core/inpage-provider/background/events/inpage', () => ({
  addBackgroundEventListener: vi.fn(),
}))

import { XDEFIKeplrProvider } from '@clients/extension/src/inpage/providers/xdefiKeplr'

const createProvider = () =>
  Reflect.construct(XDEFIKeplrProvider, [
    '0.0.1',
    'extension',
    { sendMessage: vi.fn() },
    {},
  ])

const makeQbtcChainInfo = (chainId: string): ChainInfo => ({
  chainId,
  chainName: 'QBTC',
  rpc: 'https://rpc.example.com',
  rest: 'https://rest.example.com',
  bip44: { coinType: 118 },
  bech32Config: {
    bech32PrefixAccAddr: 'qbtc',
    bech32PrefixAccPub: 'qbtcpub',
    bech32PrefixValAddr: 'qbtcvaloper',
    bech32PrefixValPub: 'qbtcvaloperpub',
    bech32PrefixConsAddr: 'qbtcvalcons',
    bech32PrefixConsPub: 'qbtcvalconspub',
  },
  currencies: [
    { coinDenom: 'QBTC', coinMinimalDenom: 'qbtc', coinDecimals: 8 },
  ],
  feeCurrencies: [
    { coinDenom: 'QBTC', coinMinimalDenom: 'qbtc', coinDecimals: 8 },
  ],
})

describe('XDEFIKeplrProvider QBTC chain ID', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCallBackground.mockResolvedValue({})
  })

  it('refuses a dApp suggesting the retired qbtc chain ID', async () => {
    await expect(
      createProvider().experimentalSuggestChain(makeQbtcChainInfo('qbtc'))
    ).rejects.toThrow('Chain qbtc is not supported. Use qbtc-1 for QBTC')

    expect(mockCallBackground).not.toHaveBeenCalled()
  })

  it('returns no key or address for the retired qbtc chain ID', async () => {
    await expect(createProvider().getKey('qbtc')).rejects.toThrow(
      'There is no chain info for qbtc'
    )

    expect(mockRequestAccount).not.toHaveBeenCalled()
  })

  it('still accepts a dApp suggesting qbtc-1, which is native', async () => {
    await expect(
      createProvider().experimentalSuggestChain(makeQbtcChainInfo('qbtc-1'))
    ).resolves.toBeUndefined()

    expect(mockCallBackground).not.toHaveBeenCalled()
  })
})
