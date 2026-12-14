import { BlockaidTxScan } from '@core/ui/chain/security/blockaid/tx/BlockaidTxScan'
import { DecodedContractCallItem } from '@core/ui/chain/tx/DecodedContractCallItem'
import { getRippleKeysignDisplay } from '@core/ui/chain/tx/getRippleKeysignDisplay'
import {
  getTronStakingDisplay,
  tronStakingTitleKey,
} from '@core/ui/chain/tx/getTronStakingDisplay'
import { TxOverviewEvmMemo } from '@core/ui/chain/tx/TxOverviewEvmMemo'
import { TxOverviewMemo } from '@core/ui/chain/tx/TxOverviewMemo'
import { getTronContractCall } from '@core/ui/chain/tx/utils/getTronContractCall'
import { toTronContractCallInfo } from '@core/ui/chain/tx/utils/toTronContractCallInfo'
import { useDecodedContractCall } from '@core/ui/chain/tx/utils/useDecodedContractCall'
import { useThorchainInboundAddresses } from '@core/ui/mpc/keysign/transaction-decoding/useThorchainInboundAddresses'
import { VerifyTransactionOverview } from '@core/ui/mpc/keysign/verify/VerifyTransactionOverview'
import { readSubstrateDappCall } from '@core/ui/polkadot/dapp/decodeTransferCall'
import { useAddressBookNameForAddress } from '@core/ui/vault/hooks/useAddressBookNameForAddress'
import { useVaultNameForAddress } from '@core/ui/vault/hooks/useVaultNameForAddress'
import { useCurrentVault } from '@core/ui/vault/state/currentVault'
import { FuelIcon } from '@lib/ui/icons/FuelIcon'
import { IconWrapper } from '@lib/ui/icons/IconWrapper'
import { List } from '@lib/ui/list'
import { ListItem } from '@lib/ui/list/item'
import { ValueProp } from '@lib/ui/props'
import { getResolvedQuery } from '@lib/ui/query/Query'
import { WarningBlock } from '@lib/ui/status/WarningBlock'
import { isChainOfKind } from '@vultisig/core-chain/ChainKind'
import { feeSettingsChains } from '@vultisig/core-mpc/keysign/chainSpecific/FeeSettings'
import { fromCommCoin } from '@vultisig/core-mpc/types/utils/commCoin'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { isOneOf } from '@vultisig/lib-utils/array/isOneOf'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { assertField } from '@vultisig/lib-utils/record/assertField'
import { useTranslation } from 'react-i18next'

import { SignAminoDisplay } from '../../tx/components/SignAminoDisplay'
import { SignDirectDisplay } from '../../tx/components/SignDirectDisplay'
import { getCosmosSignDataReview } from '../../tx/cosmos/getCosmosSignDataReview'
import { KeysignFeeAmount } from '../../tx/FeeAmount'
import { getWasmExecuteTxDisplay } from '../../tx/getWasmExecuteTxDisplay'
import { SignRippleDisplay } from '../../tx/ripple/SignRippleDisplay'
import { SolanaStakingReviewSummary } from '../../tx/solana/SolanaStakingReviewSummary'
import { parseSuiTx } from '../../tx/sui/parser'
import { SignSuiDisplay } from '../../tx/sui/SignSuiDisplay'
import { getJoinCosmosSignDataView } from './getJoinCosmosSignDataView'
import { JoinKeysignCosmosSignDataOverview } from './JoinKeysignCosmosSignDataOverview'

/**
 * Joiner verify view for a regular transfer. Renders the same card-based
 * "Send Overview" design the initiator shows (`VerifyTransactionOverview`) so
 * both devices in a keysign session display matching transaction details.
 *
 * The keysign payload is already resolved on the joiner, so it is wrapped with
 * `getResolvedQuery` to satisfy the shared overview's query-driven API. EVM
 * contract-call decoding (e.g. `Approve / amount TICKER`) and Cosmos sign
 * displays are preserved as extra rows below the standard fields.
 */
export const JoinKeysignTxOverview = ({ value }: ValueProp<KeysignPayload>) => {
  const { t } = useTranslation()
  const { toAddress, memo } = value
  const { destinationTag, memo: displayMemo } = getRippleKeysignDisplay(value)
  // A Substrate transfer signed as transfer_allow_death may reap the sender if
  // it leaves less than the existential deposit; the initiator chose that
  // explicitly, and the co-signer must see it too.
  const allowsReaping =
    value.blockchainSpecific.case === 'polkadotSpecific' &&
    value.blockchainSpecific.value.allowDeath

  const coin = shouldBePresent(fromCommCoin(assertField(value, 'coin')))

  const { name } = useCurrentVault()

  // A wasm contract execute (e.g. stake/unstake) is signed purely from
  // `contractPayload`, so derive the amount / asset / destination the co-signer
  // verifies from it rather than the (empty, spoofable) toAmount/toAddress.
  const wasmDisplay = getWasmExecuteTxDisplay(value)
  // Cosmos sign data is signed as given, so the card's receiver and amount
  // are read from the signed data (a vote has neither, so its card has no
  // "To" row); anything a single amount can't describe gets the per-transfer
  // overview instead.
  const cosmosSignDataReview = getCosmosSignDataReview(value)
  const cosmosSignDataView = cosmosSignDataReview
    ? getJoinCosmosSignDataView({
        keysignPayload: value,
        review: cosmosSignDataReview,
        coin,
      })
    : undefined
  const cosmosCard =
    cosmosSignDataView && 'card' in cosmosSignDataView
      ? cosmosSignDataView.card
      : undefined
  const cosmosCardAmount = cosmosCard?.amount
  const displayCoin = wasmDisplay?.coin ?? coin
  // A Substrate dApp call is signed from the signer payload in `memo`, so the
  // amount and recipient come from it, never from toAmount/toAddress.
  const substrateCall = readSubstrateDappCall(value)
  const substrateTransfer =
    substrateCall && 'transfer' in substrateCall
      ? substrateCall.transfer
      : undefined
  const isOpaqueSubstrateCall = !!substrateCall && !substrateTransfer
  const hasMessageReview =
    value.signData.case === 'signSolana' ||
    value.signData.case === 'signBitcoin' ||
    value.signData.case === 'signTon'
  const displayAmount = hasMessageReview
    ? 0n
    : substrateCall
      ? (substrateTransfer?.amount ?? 0n)
      : cosmosCard
        ? (cosmosCardAmount ?? 0n)
        : wasmDisplay
          ? BigInt(wasmDisplay.fundAmount)
          : BigInt(value.toAmount)
  const displayReceiver = substrateCall
    ? substrateTransfer?.recipient
    : cosmosCard
      ? cosmosCard.receiver
      : (wasmDisplay?.receiver ?? toAddress)

  const receiverVaultName = useVaultNameForAddress({
    address: displayReceiver,
    chain: coin.chain,
  })
  const receiverAddressBookName = useAddressBookNameForAddress({
    address: displayReceiver,
    chain: coin.chain,
  })

  // Match the initiator's fee row, which shows a fuel icon on fee-settings
  // chains (EVM/UTXO). On the joiner the fee is fixed by the initiator's
  // payload, so the icon is a non-interactive indicator rather than the
  // editable ManageFee control.
  const showFeeIcon = isOneOf(coin.chain, feeSettingsChains)

  // Decode the EVM calldata so the joiner sees the same `[icon] Approve / amount TICKER`
  // (and the unlimited-approval warning) the initiator shows on its pre-sign popup.
  // A Tron dApp contract call is signed from the contract's data, not the memo,
  // and targets the contract rather than the reviewed recipient (a TRC-20
  // transfer names its recipient in the data), so that call is decoded instead.
  const tronContractCall = getTronContractCall(value)
  const decodedCall = useDecodedContractCall({
    calldata: tronContractCall?.data ?? memo,
    callTarget: tronContractCall?.contractAddress ?? toAddress,
    chain: coin.chain,
    enabled: isChainOfKind(coin.chain, 'evm') || !!tronContractCall,
    formatInfo: tronContractCall ? toTronContractCallInfo : undefined,
  })

  // A TRON freeze/unfreeze is signed as a staking contract, not a transfer, and
  // carries its operation as an internal memo marker. Name the operation and
  // show only the resource being staked, matching what the initiator displays.
  const tronStaking = getTronStakingDisplay({ chain: coin.chain, memo })
  const amountLabel = isOpaqueSubstrateCall
    ? t('sign_transaction')
    : tronStaking
      ? t(tronStakingTitleKey[tronStaking.operation])
      : undefined
  const memoValue = tronStaking
    ? tronStaking.resource
    : cosmosSignDataReview
      ? cosmosSignDataReview.memo
      : displayMemo

  const keysignPayloadQuery = getResolvedQuery(value)
  const thorchainInboundAddresses = useThorchainInboundAddresses(value)

  // The parent renders the complete review for raw transaction requests.
  if (hasMessageReview) {
    return (
      <>
        <BlockaidTxScan keysignPayloadQuery={keysignPayloadQuery} />
        <List>
          <ListItem title={t('from')} description={coin.address} />
          <ListItem title={t('network')} description={coin.chain} />
          <ListItem
            title={t('est_network_fee')}
            description={<KeysignFeeAmount keysignPayload={value} />}
          />
        </List>
        {value.signData.case === 'signSolana' && (
          <SolanaStakingReviewSummary value={value} />
        )}
      </>
    )
  }

  // Sui dApp signing carries a pre-built PTB with no transfer amount/recipient,
  // so the standard "You're sending" card would read an empty 0-SUI transfer.
  // Decode the bytes and show the actual command/input breakdown instead, so
  // the joiner sees exactly what it is co-signing.
  if (value.signData.case === 'signSui') {
    const suiTxData = parseSuiTx(value.signData.value.unsignedTxMsg)
    return (
      <>
        <BlockaidTxScan keysignPayloadQuery={keysignPayloadQuery} />
        {suiTxData ? <SignSuiDisplay data={suiTxData} /> : null}
      </>
    )
  }

  if (cosmosSignDataView && 'overview' in cosmosSignDataView) {
    return <JoinKeysignCosmosSignDataOverview value={value} />
  }

  // A dApp XRPL transaction (offer, payment, trust line) has no single
  // amount/recipient either — decode it so the co-signer approves the real
  // terms rather than an empty 0-XRP card.
  if (value.signData.case === 'signRipple') {
    return (
      <>
        <BlockaidTxScan keysignPayloadQuery={keysignPayloadQuery} />
        <SignRippleDisplay rawJson={value.signData.value.rawJson} />
      </>
    )
  }

  return (
    <>
      <BlockaidTxScan keysignPayloadQuery={keysignPayloadQuery} />
      <VerifyTransactionOverview
        coin={displayCoin}
        amount={displayAmount}
        senderName={name}
        senderAddress={coin.address}
        receiver={displayReceiver}
        receiverVaultName={receiverVaultName ?? undefined}
        receiverAddressBookName={receiverAddressBookName ?? undefined}
        chain={coin.chain}
        amountLabel={amountLabel}
        keysignPayloadQuery={keysignPayloadQuery}
        decoderContext={{ thorchainInboundAddresses }}
        getPayloadAmount={
          substrateTransfer
            ? () => substrateTransfer.amount
            : cosmosCardAmount !== undefined
              ? () => cosmosCardAmount
              : wasmDisplay
                ? () => wasmDisplay.fundAmount
                : undefined
        }
        hideAmount={
          isOpaqueSubstrateCall ||
          (!!cosmosCard && cosmosCardAmount === undefined)
        }
        renderFeeExtra={
          showFeeIcon
            ? () => (
                <IconWrapper style={{ fontSize: 16 }}>
                  <FuelIcon />
                </IconWrapper>
              )
            : undefined
        }
      >
        {decodedCall && <DecodedContractCallItem value={decodedCall} />}
        {tronContractCall && (
          <ListItem
            title={
              <TxOverviewEvmMemo
                value={tronContractCall.data}
                formatInfo={toTronContractCallInfo}
              />
            }
          />
        )}
        {memoValue && (
          <ListItem
            title={<TxOverviewMemo value={memoValue} chain={coin.chain} />}
          />
        )}
        {destinationTag !== undefined && (
          <ListItem
            description={destinationTag.toString()}
            title={t('ripple_field_destination_tag')}
          />
        )}
      </VerifyTransactionOverview>
      {allowsReaping && (
        <WarningBlock>{t('substrate_account_may_be_reaped')}</WarningBlock>
      )}
      {value.signData.case === 'signAmino' && (
        <SignAminoDisplay signAmino={value.signData.value} />
      )}
      {value.signData.case === 'signDirect' && (
        <SignDirectDisplay signDirect={value.signData.value} />
      )}
    </>
  )
}
