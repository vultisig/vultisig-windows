import { Chain } from '@vultisig/core-chain/Chain'

import { SendTransactionRecord } from '../core'

// The gasless send in issue #5318: its signed body's hash, and its trace.
export const gaslessBodyHash =
  '1426cf514e8581a22d01373c2fbc0ffdf219769cbd6d1687f6cfe36b7d7f4973'
export const gaslessTraceId =
  'aed800c9b8ab4d0f6a13969a53f6079c32cbe47868d00c1fc340767237d5ee94'

/** A confirmed gasless USDT send, still on the signed body's hash. */
export const gaslessSend = (timestamp: string): SendTransactionRecord => ({
  id: `send-${timestamp}`,
  vaultId: 'vault',
  type: 'send',
  status: 'confirmed',
  chain: Chain.Ton,
  timestamp,
  txHash: gaslessBodyHash,
  explorerUrl: `https://tonviewer.com/transaction/${gaslessBodyHash}`,
  fiatValue: '',
  data: {
    fromAddress: 'UQAY2mWGg4yn7Swg5-pCKBb4sGCRDzLu-Czxn5hI-ND6-vJ6',
    toAddress: 'UQCM1VGC',
    amount: '0.842097',
    token: 'USDT',
    tokenLogo: 'usdt',
    tokenId: 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs',
    decimals: 6,
  },
})
