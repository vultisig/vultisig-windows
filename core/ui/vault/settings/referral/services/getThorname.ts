import { HttpResponseError } from '@vultisig/lib-utils/fetch/HttpResponseError'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'

import { midgardBaseUrl } from '../config'

/**
 * Resolves whether a THORName is free to register. Midgard answers 404 for a
 * free name and 200 with the owner record for a taken one; any other failure is rethrown.
 */
export const checkAvailability = async (name: string): Promise<boolean> => {
  try {
    await queryUrl(
      `${midgardBaseUrl}/thorname/lookup/${encodeURIComponent(name)}`
    )
    return false
  } catch (error) {
    if (error instanceof HttpResponseError && error.status === 404) return true
    throw error
  }
}
