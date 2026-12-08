import { CoinIcon } from '@core/ui/chain/coin/icon/CoinIcon'
import { CoinOption } from '@core/ui/chain/coin/inputs/CoinOption'
import { getChainDisplayName } from '@core/ui/chain/metadata/getChainDisplayName'
import {
  useCurrentVaultCoin,
  useCurrentVaultCoins,
} from '@core/ui/vault/state/currentVaultCoins'
import { Opener } from '@lib/ui/base/Opener'
import { ChevronDownIcon } from '@lib/ui/icons/ChevronDownIcon'
import { SelectItemModal } from '@lib/ui/inputs/SelectItemModal'
import { HStack } from '@lib/ui/layout/Stack'
import { InputProps } from '@lib/ui/props'
import { Text } from '@lib/ui/text'
import { CoinKey } from '@vultisig/core-chain/coin/Coin'
import { isFeeCoin } from '@vultisig/core-chain/coin/utils/isFeeCoin'
import { pick } from '@vultisig/lib-utils/record/pick'
import { FC } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useSortedByBalanceCoins } from '../../chain/coin/hooks/useSortedByBalanceCoins'
import { useChainSummaries } from '../../swap/form/hooks/useChainSummaries'
import { useFrozenChainOrder } from '../../swap/form/hooks/useFrozenChainOrder'
import { sortByChainBalance } from '../../swap/form/sortByChainBalance'
import { useSendFormFieldState } from '../state/formFields'
import { ChainOption } from './ChainOption'
import { SendCoinInputField } from './SendCoinInputField'

export const SendCoinInput: FC<InputProps<CoinKey>> = ({ value, onChange }) => {
  const [hasUserSelectedCoin, setHasUserSelectedCoin] = useState(false)
  const [isCoinModalOpen, setIsCoinModalOpen] = useState(false)
  const [isChainModalOpen, setIsChainModalOpen] = useState(false)

  const [, setFormFieldState] = useSendFormFieldState()
  const { t } = useTranslation()
  const coins = useCurrentVaultCoins()
  const coin = useCurrentVaultCoin(value)
  const sortedSwapCoinsForChain = useSortedByBalanceCoins(coin.chain)
  const chainSummaries = useChainSummaries()
  const chainOptions = useFrozenChainOrder({
    items: sortByChainBalance({
      items: coins.filter(isFeeCoin),
      chainSummaries: chainSummaries.data,
    }),
    isOpen: isChainModalOpen,
    isOrderReady: chainSummaries.data !== undefined,
  })

  const handleAutoAdvance = () => {
    setFormFieldState(state => ({
      ...state,
      field: 'address',
    }))
  }

  return (
    <Opener
      renderOpener={({ onOpen }) => (
        <SendCoinInputField
          value={{ ...value, ...pick(coin, ['logo', 'ticker']) }}
          onChainClick={() => {
            onOpen()
            setIsChainModalOpen(true)
          }}
          onCoinClick={() => {
            onOpen()
            setIsCoinModalOpen(true)
          }}
        />
      )}
      renderContent={() => (
        <>
          {isCoinModalOpen && (
            <SelectItemModal
              renderListHeader={() => (
                <HStack alignItems="center" gap={6}>
                  <Text color="shy" size={12} weight={500}>
                    {t('chain')}
                  </Text>
                  <HStack
                    style={{
                      cursor: 'pointer',
                    }}
                    tabIndex={0}
                    role="button"
                    onClick={() => {
                      setIsChainModalOpen(true)
                    }}
                    gap={4}
                  >
                    <CoinIcon coin={coin} style={{ fontSize: 16 }} />
                    <HStack alignItems="center">
                      <Text size={12} weight={500}>
                        {getChainDisplayName(coin.chain)}
                      </Text>
                      <ChevronDownIcon />
                    </HStack>
                  </HStack>
                </HStack>
              )}
              filterFunction={(option, query) => {
                return option.ticker
                  .toLowerCase()
                  .startsWith(query.toLowerCase())
              }}
              title={t('select_asset')}
              optionComponent={CoinOption}
              onFinish={(newValue: CoinKey | undefined) => {
                if (newValue) {
                  onChange(newValue)
                  if (!hasUserSelectedCoin) {
                    setHasUserSelectedCoin(true)
                    handleAutoAdvance()
                  }
                }
                setIsCoinModalOpen(false)
              }}
              options={sortedSwapCoinsForChain}
            />
          )}
          {isChainModalOpen && (
            <SelectItemModal
              title={t('select_chain')}
              optionComponent={props => {
                const currentItemChain = props.value.chain
                const summary = chainSummaries.data?.[currentItemChain]

                return (
                  <ChainOption
                    {...props}
                    isSelected={currentItemChain === coin.chain}
                    totalFiatAmount={summary?.totalUsd}
                  />
                )
              }}
              onFinish={(newValue: CoinKey | undefined) => {
                if (newValue) {
                  onChange(newValue)
                }
                setIsChainModalOpen(false)
              }}
              options={chainOptions}
              filterFunction={(option, query) =>
                getChainDisplayName(option.chain)
                  .toLowerCase()
                  .includes(query.toLowerCase())
              }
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
            />
          )}
        </>
      )}
    />
  )
}
