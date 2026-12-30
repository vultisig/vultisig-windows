import { BackgroundError } from '@core/inpage-provider/background/error'
import { UserRejectedRequestError } from '@core/inpage-provider/popup/error'
import { Chain } from '@vultisig/core-chain/Chain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockCallBackground = vi.hoisted(() => vi.fn())
const mockCallPopup = vi.hoisted(() => vi.fn())

vi.mock('@core/inpage-provider/background', () => ({
  callBackground: mockCallBackground,
}))

vi.mock('@core/inpage-provider/popup', () => ({
  callPopup: mockCallPopup,
}))

vi.mock('@clients/extension/src/inpage/providers/qbtcSignAndBroadcast', () => ({
  handleQbtcSignAndBroadcast: vi.fn(),
  parseSignAndBroadcastParams: vi.fn(),
}))

import { Qbtc } from '@clients/extension/src/inpage/providers/qbtc'

const requestAccounts = { method: 'request_accounts', params: [] }
const noAccount = { address: '', publicKey: '' }
const appSession = {
  vaultId: 'vault-id',
  host: 'example.com',
  url: 'https://example.com',
}

describe('QBTC account requests', () => {
  beforeEach(() => {
    mockCallBackground.mockReset()
    mockCallPopup.mockReset()
    mockCallPopup.mockResolvedValue({ appSession })
  })

  it.each(['unauthorized origin', 'authorized vault without QBTC'])(
    'explains a missing QBTC address after a grant from an %s',
    async initialState => {
      if (initialState === 'unauthorized origin') {
        mockCallBackground.mockRejectedValueOnce(BackgroundError.Unauthorized)
      } else {
        mockCallBackground.mockResolvedValueOnce(noAccount)
      }
      mockCallBackground.mockResolvedValueOnce(noAccount)
      const callback = vi.fn()
      const expected = {
        code: 4100,
        message: expect.stringContaining(
          'QBTC requires an MLDSA-enabled vault.'
        ),
      }

      await expect(
        new Qbtc().request(requestAccounts, callback)
      ).rejects.toMatchObject(expected)

      expect(callback).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining(expected)
      )
      expect(mockCallPopup).toHaveBeenCalledExactlyOnceWith({
        grantVaultAccess: { chain: Chain.QBTC, preselectFastVault: undefined },
      })
    }
  )

  it('connects when the user chooses a vault with a QBTC account', async () => {
    mockCallBackground
      .mockResolvedValueOnce(noAccount)
      .mockResolvedValueOnce({
        address: 'qbtc1fixture',
        publicKey: 'public-key',
      })

    await expect(new Qbtc().request(requestAccounts)).resolves.toEqual([
      'qbtc1fixture',
    ])
  })

  it('preserves user rejection', async () => {
    mockCallBackground.mockResolvedValueOnce(noAccount)
    mockCallPopup.mockRejectedValueOnce(new UserRejectedRequestError())

    await expect(new Qbtc().request(requestAccounts)).rejects.toMatchObject({
      code: 4001,
      message: 'User rejected the request',
    })
  })

  it('preserves generic authorization errors when the account lookup fails', async () => {
    mockCallBackground
      .mockRejectedValueOnce(BackgroundError.Unauthorized)
      .mockRejectedValueOnce(new Error('storage unavailable'))

    await expect(new Qbtc().request(requestAccounts)).rejects.toMatchObject({
      code: 4100,
      message: 'Unauthorized',
    })
  })
})
