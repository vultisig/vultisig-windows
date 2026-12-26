import { Checkbox } from '@lib/ui/inputs/checkbox/Checkbox'
import { HStack, VStack } from '@lib/ui/layout/Stack'
import { Panel } from '@lib/ui/panel/Panel'
import { Text } from '@lib/ui/text'
import { QbtcClaimUtxo } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'
import { formatAmount } from '@vultisig/lib-utils/formatAmount'
import { useTranslation } from 'react-i18next'

const btcDecimals = 8
const formatBtc = (sats: number) =>
  formatAmount(sats / 10 ** btcDecimals, { precision: 'high' })

const formatWait = (seconds: number, locale: string) => {
  const totalMinutes = Math.ceil(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  const formatUnit = (value: number, unit: 'hour' | 'minute') =>
    new Intl.NumberFormat(locale, {
      style: 'unit',
      unit,
      unitDisplay: 'short',
    }).format(value)
  return [
    hours > 0 ? formatUnit(hours, 'hour') : '',
    minutes > 0 ? formatUnit(minutes, 'minute') : '',
  ]
    .filter(Boolean)
    .join(' ')
}

type ClaimableUtxoItemProps = {
  value: QbtcClaimUtxo
  isSelected?: boolean
  onToggle?: (next: boolean) => void
  syncDelayed?: boolean
}

/** A current Bitcoin output and its claim status reported by QBTC. */
export const ClaimableUtxoItem = ({
  value,
  isSelected,
  onToggle,
  syncDelayed,
}: ClaimableUtxoItemProps) => {
  const { t, i18n } = useTranslation()
  const {
    txid,
    vout,
    amount,
    bitcoinAmount,
    state,
    blockHeight,
    blocksRemaining,
    etaSeconds,
  } = value
  const truncatedTxid = `${txid.slice(0, 4)}...${txid.slice(-4)}:${vout}`

  const getSubtitle = () => {
    switch (state) {
      case 'claimable':
        return t('qbtc_claim_ready')
      case 'claims-disabled':
        return t('qbtc_claim_disabled_notice')
      case 'snapshot-loading':
        return t('qbtc_claim_snapshot_loading')
      case 'not-entitled':
        return t('qbtc_claim_not_entitled')
      case 'invalid-address':
        return t('qbtc_claim_invalid_address')
      case 'not-indexed':
      case 'waiting':
        if (state === 'not-indexed' && blockHeight <= 0)
          return t('qbtc_claim_pending_confirmation')
        if (syncDelayed) return t('qbtc_claim_sync_delayed')
        if (blocksRemaining !== undefined && etaSeconds !== undefined) {
          return `${t('qbtc_claim_waiting', {
            eta: formatWait(etaSeconds, i18n.language),
          })} · ${t('qbtc_claim_blocks_remaining', { count: blocksRemaining })}`
        }
        return t('qbtc_claim_waiting_index')
    }
  }

  return (
    <Panel>
      <HStack fullWidth alignItems="center" gap={12}>
        {onToggle && (
          <Checkbox value={isSelected ?? false} onChange={onToggle} />
        )}
        <VStack gap={2} flexGrow>
          <Text color="contrast" size={14} weight="600">
            {truncatedTxid}
          </Text>
          <Text color="shy" size={12}>
            {getSubtitle()}
          </Text>
        </VStack>
        <VStack alignItems="flex-end" gap={2}>
          <Text color="contrast" size={14} weight="600">
            {formatBtc(amount)} QBTC
          </Text>
          <Text color="shy" size={12}>
            {formatBtc(bitcoinAmount)} BTC
          </Text>
        </VStack>
      </HStack>
    </Panel>
  )
}
