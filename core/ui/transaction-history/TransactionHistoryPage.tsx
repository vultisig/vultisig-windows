import { CoreView } from '@core/ui/navigation/CoreView'
import { useTransactionRecordsQuery } from '@core/ui/storage/transactionHistory'
import { SearchInput } from '@core/ui/vault/chain/manage/shared/SearchInput'
import { Tab, Tabs } from '@lib/ui/base/Tabs'
import { ScreenLayout } from '@lib/ui/layout/ScreenLayout/ScreenLayout'
import { hStack, VStack } from '@lib/ui/layout/Stack'
import { Spinner } from '@lib/ui/loaders/Spinner'
import { useNavigateBack } from '@lib/ui/navigation/hooks/useNavigateBack'
import { useViewState } from '@lib/ui/navigation/hooks/useViewState'
import { ChildrenProp, IsActiveProp } from '@lib/ui/props'
import { MatchQuery } from '@lib/ui/query/components/MatchQuery'
import { Text } from '@lib/ui/text'
import { Chain } from '@vultisig/core-chain/Chain'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import styled, { css } from 'styled-components'

import { useLimitOrderTracking } from '../vault/swap/limit/tracking/useLimitOrderTracking'
import { TransactionRecord } from './core'
import { TransactionHistoryList } from './list/TransactionHistoryList'
import { useHealFailedTransactions } from './status/useHealFailedTransactions'
import { useResolveSwapFailureReasons } from './status/useResolveSwapFailureReasons'
import { useResolveTonGaslessTraces } from './status/useResolveTonGaslessTraces'
import { filterTransactionsBySearch } from './utils/filterTransactionsBySearch'
import { isRecordOnChain } from './utils/isRecordOnChain'

const transactionHistoryTabs = [
  'overview',
  'swaps',
  'limitOrders',
  'sends',
] as const
type TransactionHistoryTab = (typeof transactionHistoryTabs)[number]

const tabFilter: Record<
  TransactionHistoryTab,
  ((record: TransactionRecord) => boolean) | undefined
> = {
  overview: undefined,
  swaps: record => record.type === 'swap',
  sends: record => record.type === 'send',
  limitOrders: record => record.type === 'limitSwap',
}

const tabLabelKey = {
  overview: 'overview',
  swaps: 'swaps',
  sends: 'sends',
  limitOrders: 'swap_limit_orders_title',
} as const satisfies Record<TransactionHistoryTab, string>

const FilteredTransactionList = ({
  records,
  tab,
}: {
  records: TransactionRecord[]
  tab: TransactionHistoryTab
}) => {
  const filterFn = tabFilter[tab]
  const tabFiltered = filterFn ? records.filter(filterFn) : records

  return <TransactionHistoryList records={tabFiltered} />
}

type TransactionHistoryContentProps = {
  records: TransactionRecord[]
  chain?: Chain
}

const TransactionHistoryContent = ({
  records,
  chain,
}: TransactionHistoryContentProps) => {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState<TransactionHistoryTab>('overview')
  const [search, setSearch] = useState('')

  // Heals sends an older client wrongly failed. Pending records need no sweep
  // here: `TransactionStatusWatcher` polls them app-wide, this page included.
  useHealFailedTransactions(records)
  // Swaps a gasless TON send's body hash, which explorers don't index, for
  // its trace, when the check at confirmation couldn't reach the indexer.
  useResolveTonGaslessTraces(records)
  // Reads back why recently failed swaps reverted, so a slippage failure says
  // so instead of reading as a generic one.
  useResolveSwapFailureReasons(records)
  // Keeps limit-order records in step with THORChain's queue while the page
  // is open — the same page-mounted pattern as the healer above.
  useLimitOrderTracking()

  // Scoped after the sweeps above, which keep covering the whole vault.
  const chainRecords = chain
    ? records.filter(record => isRecordOnChain({ record, chain }))
    : records

  const searchFiltered = filterTransactionsBySearch({
    records: chainRecords,
    query: search,
  })

  const tabs: Tab<TransactionHistoryTab>[] = transactionHistoryTabs.map(
    value => ({
      value,
      label: t(tabLabelKey[value]),
      renderContent: () => (
        <FilteredTransactionList records={searchFiltered} tab={value} />
      ),
    })
  )

  return (
    <VStack gap={16}>
      <SearchInput value={search} onChange={setSearch} />
      <Tabs
        tabs={tabs}
        value={activeTab}
        onValueChange={setActiveTab}
        contentContainer={TabContentContainer}
        triggerSlot={({ tab: { label }, isActive, ...triggerProps }) => (
          <TabTrigger isActive={isActive} {...triggerProps}>
            <Text
              size={14}
              as="span"
              color={isActive ? 'contrast' : 'supporting'}
            >
              {label}
            </Text>
          </TabTrigger>
        )}
      />
    </VStack>
  )
}

/**
 * The current vault's transaction history. Opened from a chain's page, it
 * lists only that chain's records, a swap included when either of its coins is
 * on that chain; opened without a chain, it lists every record once.
 */
export const TransactionHistoryPage = () => {
  const goBack = useNavigateBack()
  const { t } = useTranslation()
  const query = useTransactionRecordsQuery()
  const [viewState] =
    useViewState<Extract<CoreView, { id: 'transactionHistory' }>['state']>()

  return (
    <ScreenLayout title={t('transaction_history')} onBack={goBack}>
      <MatchQuery
        value={query}
        pending={() => <Spinner />}
        error={() => (
          <Text color="danger">{t('failed_to_load_transactions')}</Text>
        )}
        success={records => (
          <TransactionHistoryContent
            records={records}
            chain={viewState?.chain}
          />
        )}
      />
    </ScreenLayout>
  )
}

const TabContentContainer = ({ children }: ChildrenProp) => (
  <VStack style={{ paddingTop: 16 }}>{children}</VStack>
)

const TabTrigger = styled.button<IsActiveProp>`
  all: unset;
  width: fit-content;
  padding-bottom: 6px;
  cursor: pointer;

  ${hStack({
    alignItems: 'center',
    gap: 6,
  })};

  ${({ isActive, theme }) =>
    isActive &&
    css`
      border-bottom: 1.5px solid ${theme.colors.buttonPrimary.toCssValue()};
    `};
`
