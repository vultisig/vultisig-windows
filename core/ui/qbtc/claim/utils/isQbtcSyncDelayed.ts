import { QbtcClaimSnapshot } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'

// QBTC validators only process a Bitcoin block once it has 6 confirmations, so
// a healthy chain always trails the tip and briefly trails by more after each
// new block. Only a gap well past that means processing has stopped.
const qbtcConfirmationDepth = 6
const toleratedExtraBlocks = 3

type IsQbtcSyncDelayedInput = Pick<
  QbtcClaimSnapshot,
  'lastProcessedBlock' | 'bitcoinTip'
>

/**
 * Whether QBTC has fallen behind Bitcoin, which makes claim wait estimates
 * unreliable. False when the Bitcoin tip is unknown.
 */
export const isQbtcSyncDelayed = ({
  lastProcessedBlock,
  bitcoinTip,
}: IsQbtcSyncDelayedInput) =>
  bitcoinTip !== undefined &&
  bitcoinTip - Number(lastProcessedBlock) >
    qbtcConfirmationDepth + toleratedExtraBlocks
