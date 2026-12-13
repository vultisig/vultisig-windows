import { useFormatFiatAmount } from '@core/ui/chain/hooks/useFormatFiatAmount'
import { getChainLogoSrc } from '@core/ui/chain/metadata/getChainLogoSrc'
import { BalanceVisibilityAware } from '@core/ui/vault/balance/visibility/BalanceVisibilityAware'
import { Spinner } from '@lib/ui/loaders/Spinner'
import { Chain } from '@vultisig/core-chain/Chain'

import { useSolanaDefiPortfolio } from '../solana/useSolanaDefiPortfolio'
import {
  BalanceValue,
  BannerContainer,
  BannerContent,
  BannerLogoGlow,
  BannerLogoImage,
  ChainTitle,
} from './shared'

/**
 * Solana DeFi hero banner. Shows the fiat value of every position the Solana
 * page lists — native stake accounts plus enabled Kamino Earn vaults — with
 * the Solana chain logo inside a glow halo bled off the right edge, mirroring
 * iOS `DefiChainBalanceView`. The total comes from the same hook as the DeFi
 * page rollup, so the banner and the chain row always agree.
 */
export const DefiSolanaBalanceBanner = () => {
  const formatFiatAmount = useFormatFiatAmount()
  const { totalFiat, isLoading } = useSolanaDefiPortfolio()

  return (
    <BannerContainer>
      <BannerLogoGlow>
        <BannerLogoImage src={getChainLogoSrc(Chain.Solana)} />
      </BannerLogoGlow>
      <BannerContent gap={8} style={{ alignItems: 'flex-start' }}>
        <ChainTitle>{Chain.Solana}</ChainTitle>
        {isLoading ? (
          <Spinner size={20} />
        ) : (
          <BalanceValue>
            <BalanceVisibilityAware>
              {formatFiatAmount(totalFiat)}
            </BalanceVisibilityAware>
          </BalanceValue>
        )}
      </BannerContent>
    </BannerContainer>
  )
}
