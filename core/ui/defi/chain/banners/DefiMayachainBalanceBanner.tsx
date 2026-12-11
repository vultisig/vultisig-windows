import { getChainDisplayName } from '@core/ui/chain/metadata/getChainDisplayName'
import { Image } from '@lib/ui/image/Image'
import { Spinner } from '@lib/ui/loaders/Spinner'
import { Chain } from '@vultisig/core-chain/Chain'

import { useDefiChainPortfolio } from '../useDefiChainPortfolio'
import { DefiBannerBalance } from './DefiBannerBalance'
import {
  BannerContent,
  ChainTitle,
  MayachainBannerContainer,
  MayachainLogoWrapper,
} from './shared'

/**
 * MayaChain DeFi hero banner. Shows the fiat value of every position the
 * MayaChain page lists: selected bond, stake and liquidity pool positions.
 * The total comes from the same hook as the DeFi page rollup, so the banner
 * and the chain row always agree.
 */
export const DefiMayachainBalanceBanner = () => {
  const chain = Chain.MayaChain
  const { totalFiat, isLoading } = useDefiChainPortfolio({ chain })

  return (
    <MayachainBannerContainer>
      <MayachainLogoWrapper>
        <Image src="/core/chains/mayachain.svg" width="100%" height="100%" />
      </MayachainLogoWrapper>
      <BannerContent gap={8} style={{ alignItems: 'flex-start' }}>
        <ChainTitle>{getChainDisplayName(chain)}</ChainTitle>
        {isLoading ? (
          <Spinner size={20} />
        ) : (
          <DefiBannerBalance chain={chain} value={totalFiat} />
        )}
      </BannerContent>
    </MayachainBannerContainer>
  )
}
