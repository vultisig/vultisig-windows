import { Checkbox } from '@lib/ui/inputs/checkbox/Checkbox'
import { HStack, VStack } from '@lib/ui/layout/Stack'
import { Panel } from '@lib/ui/panel/Panel'
import { Text } from '@lib/ui/text'
import { QbtcClaimUtxo } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'
import { formatAmount } from '@vultisig/lib-utils/formatAmount'
import { match } from '@vultisig/lib-utils/match'
import { useTranslation } from 'react-i18next'

import { formatClaimWait } from '../utils/formatClaimWait'

const btcDecimals = 8

const formatSats = (sats: number) =>
  formatAmount(sats / 10 ** btcDecimals, { precision: 'high' })

type ClaimableUtxoItemProps = {
  value: QbtcClaimUtxo
  isSelected?: boolean
  /** Omitted for outputs that can't be claimed, which hides the checkbox. */
  onToggle?: (next: boolean) => void
  /** Replaces the wait estimate when QBTC has fallen behind Bitcoin. */
  isSyncDelayed: boolean
}

/** Bitcoin output row showing its QBTC claim status.
 *
 * Layout: leading checkbox when claimable, two-line left column (truncated
 * txid:vout + claim status), two-line right column (QBTC amount primary, BTC
 * amount secondary). */
export const ClaimableUtxoItem = ({
  value,
  isSelected,
  onToggle,
  isSyncDelayed,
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

  const getWaitStatus = () => {
    if (isSyncDelayed) {
      return t('qbtc_claim_sync_delayed')
    }

    if (blocksRemaining === undefined || etaSeconds === undefined) {
      return t('qbtc_claim_waiting_index')
    }

    const wait = t('qbtc_claim_estimated_wait', {
      time: formatClaimWait({ seconds: etaSeconds, locale: i18n.language }),
    })
    const blocks = t('qbtc_claim_blocks_remaining', { count: blocksRemaining })

    return `${wait} · ${blocks}`
  }

  const status = match(state, {
    claimable: () => t('qbtc_claim_ready'),
    waiting: getWaitStatus,
    'not-indexed': () =>
      blockHeight > 0 ? getWaitStatus() : t('qbtc_claim_pending_confirmation'),
    'not-entitled': () => t('qbtc_claim_not_entitled'),
    'invalid-address': () => t('qbtc_claim_invalid_address'),
    'claims-disabled': () => t('qbtc_claim_claims_disabled'),
    'snapshot-loading': () => t('qbtc_claim_waiting_index'),
  })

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
            {status}
          </Text>
        </VStack>
        <VStack alignItems="flex-end" gap={2}>
          <Text color="contrast" size={14} weight="600">
            {formatSats(amount)} QBTC
          </Text>
          <Text color="shy" size={12}>
            {formatSats(bitcoinAmount)} BTC
          </Text>
        </VStack>
      </HStack>
    </Panel>
  )
}
