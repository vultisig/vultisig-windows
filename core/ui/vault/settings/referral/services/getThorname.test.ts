import { HttpResponseError } from '@vultisig/lib-utils/fetch/HttpResponseError'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { midgardBaseUrl } from '../config'
import { checkAvailability } from './getThorname'

vi.mock('@vultisig/lib-utils/query/queryUrl', () => ({
  queryUrl: vi.fn(),
}))

const httpError = (status: number) =>
  new HttpResponseError({
    message: `HTTP ${status}`,
    status,
    statusText: '',
    url: '',
    body: null,
  })

describe('checkAvailability', () => {
  beforeEach(() => {
    vi.mocked(queryUrl).mockReset()
  })

  it('returns false when Midgard finds the THORName', async () => {
    vi.mocked(queryUrl).mockResolvedValue({
      owner: 'thor1owner',
      expire: '30000000',
      entries: [],
    })

    await expect(checkAvailability('vult')).resolves.toBe(false)
    expect(queryUrl).toHaveBeenCalledWith(
      `${midgardBaseUrl}/thorname/lookup/vult`
    )
  })

  it('returns true when Midgard answers 404', async () => {
    vi.mocked(queryUrl).mockRejectedValue(httpError(404))

    await expect(checkAvailability('zq9x')).resolves.toBe(true)
  })

  it('rejects non-404 failures instead of reporting the THORName available', async () => {
    const error = httpError(500)
    vi.mocked(queryUrl).mockRejectedValue(error)

    await expect(checkAvailability('down')).rejects.toBe(error)
  })
})
