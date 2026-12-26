import {
  addKeplrSuggestedChainForHost,
  getKeplrSuggestedChainsForHost,
  KeplrSuggestedChainsRecord,
} from '@core/extension/storage/keplrSuggestedChains'
import { BackgroundResolver } from '@core/inpage-provider/background/resolver'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { getUrlBaseDomain } from '@vultisig/lib-utils/url/baseDomain'

import { isUnsupportedQbtcChain } from '../../keplr/isUnsupportedQbtcChain'
import { validateSuggestedChainInfo } from '../../keplr/validateSuggestedChainInfo'
import { callPopupFromBackground } from '../../popup/resolvers/background'
import { getSiteVaultId } from '../core/appSession'

const emptyRecord: KeplrSuggestedChainsRecord = {}

const getRequiredSiteVaultId = async (requestOrigin: string) =>
  shouldBePresent(await getSiteVaultId(requestOrigin), 'siteVaultId')

/**
 * Suggested chains the user approved for the requesting site. Leaves out QBTC
 * entries stored before `validateSuggestedChainInfo` refused them.
 */
export const getKeplrSuggestedChains: BackgroundResolver<
  'getKeplrSuggestedChains'
> = async ({ context: { requestOrigin } }) => {
  const vaultId = await getSiteVaultId(requestOrigin)
  if (!vaultId) return emptyRecord
  const chains = await getKeplrSuggestedChainsForHost({
    vaultId,
    host: getUrlBaseDomain(requestOrigin),
  })
  return Object.fromEntries(
    Object.entries(chains).filter(
      ([, chainInfo]) => !isUnsupportedQbtcChain(chainInfo)
    )
  )
}

/**
 * Registers a chain a site suggested, but only after the user approves the
 * `suggestKeplrChain` popup this resolver opens itself. The approval can't be
 * left to the inpage provider: a page can post bridge messages directly and
 * skip it. A chain the site already registered resolves without a popup.
 * The chain is stored under the vault serving the site once the user approves
 * (the current vault while the site isn't connected), which is the one the
 * site's follow-up `enable` reads.
 */
export const suggestKeplrChain: BackgroundResolver<
  'suggestKeplrChain'
> = async ({ input: { chainInfo }, context }) => {
  validateSuggestedChainInfo(chainInfo)

  const host = getUrlBaseDomain(context.requestOrigin)
  const existing = await getKeplrSuggestedChainsForHost({
    vaultId: await getRequiredSiteVaultId(context.requestOrigin),
    host,
  })
  if (Object.prototype.hasOwnProperty.call(existing, chainInfo.chainId)) return

  await callPopupFromBackground({
    call: { suggestKeplrChain: { chainInfo } },
    options: {},
    context,
  })

  // The vault serving the site can change while the popup waits in the
  // queue — an earlier connection popup selects one — or while it's open, so
  // read it again rather than reuse the one from before the wait.
  await addKeplrSuggestedChainForHost({
    vaultId: await getRequiredSiteVaultId(context.requestOrigin),
    host,
    chainInfo,
  })
}
