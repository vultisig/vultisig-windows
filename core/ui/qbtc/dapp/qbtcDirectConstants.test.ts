import { qbtcChainID } from '@vultisig/core-mpc/chains/cosmos/qbtc/QBTCTx'
import { describe, expect, it } from 'vitest'

import { qbtcChainId } from './qbtcDirectConstants'

describe('qbtcChainId', () => {
  it('matches the chain ID the SDK signs plain QBTC sends for', () => {
    expect(qbtcChainId).toBe(qbtcChainID)
  })
})
