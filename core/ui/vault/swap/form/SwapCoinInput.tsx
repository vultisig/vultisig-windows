import {
  useCurrentVaultCoin,
  usePortfolioVaultCoins,
} from '@core/ui/vault/state/currentVaultCoins'
import { SelectItemModal } from '@lib/ui/inputs/SelectItemModal'
import { HStack } from '@lib/ui/layout/Stack'
import { InputProps } from '@lib/ui/props'
import { Text } from '@lib/ui/text'
import { Chain } from '@vultisig/core-chain/Chain'
import { CoinKey } from '@vultisig/core-chain/coin/Coin'
import { isFeeCoin } from '@vultisig/core-chain/coin/utils/isFeeCoin'
import { isOneOf } from '@vultisig/lib-utils/array/isOneOf'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { pick } from '@vultisig/lib-utils/record/pick'
import { FC } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useTransferDirection } from '../../../state/transferDirection'
import { ChainOption } from '../components/ChainOption'
import { SwapCoinInputField } from '../components/SwapCoinInputField'
import { useSwapFromCoin } from '../state/fromCoin'
import { useSwapToCoin } from '../state/toCoin'
import { useSwapEnabledChainsForVault } from '../state/useSwapEnabledChainsForVault'
import { useChainSummaries } from './hooks/useChainSummaries'
import { useFrozenChainOrder } from './hooks/useFrozenChainOrder'
import { sortByChainBalance } from './sortByChainBalance'
import { SwapCoinsExplorer } from './SwapCoinsExplorer'

type SwapCoinInputProps = InputProps<CoinKey> & {
  /** Extra chain restriction for both selectors; allows all when omitted. */
  chainFilter?: (chain: Chain) => boolean
}

export const SwapCoinInput: FC<SwapCoinInputProps> = ({
  value,
  onChange,
  chainFilter,
}) => {
  const [opened, setOpened] = useState<null | 'coin' | 'chain'>(null)

  const { t } = useTranslation()
  const coins = usePortfolioVaultCoins()
  const swapEnabledChainsForVault = useSwapEnabledChainsForVault()
  const coin = shouldBePresent(useCurrentVaultCoin(value))
  const [fromCoinKey] = useSwapFromCoin()
  const [currentToCoin] = useSwapToCoin()
  const side = useTransferDirection()
  const chainSummaries = useChainSummaries()

  const coinOptions = useFrozenChainOrder({
    items: sortByChainBalance({
      items: coins.filter(
        c =>
          isOneOf(c.chain, swapEnabledChainsForVault) &&
          isFeeCoin(c) &&
          (chainFilter?.(c.chain) ?? true)
      ),
      chainSummaries: chainSummaries.data,
    }),
    isOpen: opened === 'chain',
    isOrderReady: chainSummaries.data !== undefined,
  })

  return (
    <>
      <SwapCoinInputField
        value={{ ...value, ...pick(coin, ['logo', 'ticker']) }}
        onChainClick={() => setOpened('chain')}
        onCoinClick={() => setOpened('coin')}
      />
      {opened === 'coin' && (
        <SwapCoinsExplorer
          onClose={() => setOpened(null)}
          onChange={onChange}
          chainFilter={chainFilter}
        />
      )}

      {opened === 'chain' && (
        <SelectItemModal
          renderListHeader={() => (
            <HStack alignItems="center" justifyContent="space-between">
              <Text color="shy" size={12} weight={500}>
                {t('chain')}
              </Text>
              <Text color="shy" size={12} weight={500}>
                {t('balance')}
              </Text>
            </HStack>
          )}
          title={t('select_chain')}
          optionComponent={props => {
            const currentItemChain = props.value.chain
            const isSelected =
              side === 'from'
                ? currentItemChain === fromCoinKey.chain
                : currentItemChain === currentToCoin.chain

            const summary = chainSummaries.data?.[currentItemChain]

            return (
              <ChainOption
                {...props}
                isSelected={isSelected}
                totalFiatAmount={summary?.totalUsd}
              />
            )
          }}
          onFinish={(newValue: CoinKey | undefined) => {
            const currentCoinChain =
              side === 'from' ? fromCoinKey.chain : currentToCoin.chain

            if (newValue && newValue.chain !== currentCoinChain) {
              onChange(newValue)
            }
            setOpened(null)
          }}
          options={coinOptions}
          filterFunction={(option, query) => {
            const q = query.trim().toLowerCase()
            if (!q) return true
            const chain = option.chain?.toLowerCase() ?? ''
            const ticker = option.ticker?.toLowerCase() ?? ''
            return chain.startsWith(q) || ticker.startsWith(q)
          }}
        />
      )}
    </>
  )
}
