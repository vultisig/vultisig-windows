import {
  ClaimableUtxo,
  QbtcClaimUtxo,
} from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'

import { utxoKey } from './utxoKey'

type AreUtxosClaimableInput = {
  utxos: ClaimableUtxo[]
  current: QbtcClaimUtxo[]
}

/**
 * Checks a confirmed selection against the latest statuses. False when any
 * output was spent, is no longer claimable, or changed its claimable amount.
 */
export const areUtxosClaimable = ({ utxos, current }: AreUtxosClaimableInput) =>
  utxos.every(utxo =>
    current.some(
      candidate =>
        candidate.state === 'claimable' &&
        utxoKey(candidate) === utxoKey(utxo) &&
        candidate.amount === utxo.amount
    )
  )
