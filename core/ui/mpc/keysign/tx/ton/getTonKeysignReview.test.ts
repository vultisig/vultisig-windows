import { create } from '@bufbuild/protobuf'
import { beginCell } from '@ton/core'
import { Chain } from '@vultisig/core-chain/Chain'
import { TonGaslessSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/blockchain_specific_pb'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { describe, expect, it } from 'vitest'

import { getTonKeysignReview } from './getTonKeysignReview'

const sender = `0:${'11'.repeat(32)}`
const recipient = `0:${'22'.repeat(32)}`
const boc = beginCell().storeUint(123, 32).endCell().toBoc()
const payload = () =>
  create(KeysignPayloadSchema, {
    coin: { chain: Chain.Ton, address: sender, isNativeToken: true },
    blockchainSpecific: { case: 'tonSpecific', value: {} },
    signData: {
      case: 'signTon',
      value: { tonMessages: [{ to: recipient, amount: '10000000' }] },
    },
  })

describe('TON co-signer message review', () => {
  it.each(['base64', 'hex'])(
    'accepts %s BOCs without changing the request',
    encoding => {
      const value = payload()
      if (value.signData.case !== 'signTon') throw new Error('Expected TON')
      const data =
        encoding === 'hex' ? boc.toString('hex') : boc.toString('base64')
      value.signData.value.tonMessages[0].payload = data
      value.signData.value.tonMessages[0].stateInit = data
      value.toAmount = 'not an amount'
      value.toAddress = 'untrusted summary'
      const original = structuredClone(value)

      expect(getTonKeysignReview(value)).toEqual({
        signTon: value.signData.value,
        fromAddress: sender,
      })
      expect(value).toEqual(original)
    }
  )

  it('does not change ordinary TON transfer review', () => {
    const value = payload()
    value.signData = { case: undefined }
    expect(getTonKeysignReview(value)).toBeUndefined()
  })

  it('rejects an empty list instead of reviewing the scalar fallback', () => {
    const value = payload()
    if (value.signData.case !== 'signTon') throw new Error('Expected TON')
    value.signData.value.tonMessages = []
    expect(getTonKeysignReview(value)).toEqual({ unreadable: true })
  })

  it('rejects a token coin whose signer would ignore the message list', () => {
    const value = payload()
    if (!value.coin) throw new Error('Expected coin')
    value.coin.contractAddress = recipient
    expect(getTonKeysignReview(value)).toEqual({ unreadable: true })
  })

  it('rejects a message list attached to a different chain', () => {
    const value = payload()
    if (!value.coin) throw new Error('Expected coin')
    value.coin.chain = Chain.Solana
    expect(getTonKeysignReview(value)).toEqual({ unreadable: true })
  })

  it('requires TON chain-specific data', () => {
    const value = payload()
    value.blockchainSpecific = { case: undefined }
    expect(getTonKeysignReview(value)).toEqual({ unreadable: true })
  })

  it('does not review a direct message list for a gasless signing path', () => {
    const value = payload()
    if (value.blockchainSpecific.case !== 'tonSpecific')
      throw new Error('Expected TON')
    value.blockchainSpecific.value.gasless = create(TonGaslessSchema)
    expect(getTonKeysignReview(value)).toEqual({ unreadable: true })
  })

  it.each(['', '-1', '1.5', '1e9', (1n << 120n).toString()])(
    'rejects unreadable or out-of-range amounts: %s',
    amount => {
      const value = payload()
      if (value.signData.case !== 'signTon') throw new Error('Expected TON')
      value.signData.value.tonMessages[0].amount = amount
      expect(getTonKeysignReview(value)).toEqual({ unreadable: true })
    }
  )

  it.each(['to', 'payload', 'stateInit'] as const)(
    'rejects an invalid %s on a later message',
    field => {
      const value = payload()
      if (value.signData.case !== 'signTon') throw new Error('Expected TON')
      const second = structuredClone(value.signData.value.tonMessages[0])
      second[field] = 'invalid'
      value.signData.value.tonMessages.push(second)
      expect(getTonKeysignReview(value)).toEqual({ unreadable: true })
    }
  )
})
