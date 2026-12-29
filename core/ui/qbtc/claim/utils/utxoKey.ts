import { ClaimableUtxo } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'

/** Identifies a Bitcoin output within a list as `txid:vout`. */
export const utxoKey = ({ txid, vout }: Pick<ClaimableUtxo, 'txid' | 'vout'>) =>
  `${txid}:${vout}`
