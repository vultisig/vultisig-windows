import { Transaction } from '@mysten/sui/transactions'
import { normalizeSuiAddress, toBase64 } from '@mysten/sui/utils'
import { describe, expect, it } from 'vitest'

import { parseSuiTx } from './parser'

// Synthetic SIP-58 address-balance sends matching the mainnet-verified shape:
// sender 0x000…000a pays 1 SUI / 1 USDC to 0x1 from its address balance, gas
// from the SUI address balance (empty payment), expiration ValidDuring
// epochs 1332–1333 on mainnet, nonce 12345678.
const suiSendBase64 =
  'AAACAgAAypo7AAAAAAAHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIDc3VpA1NVSQAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIEY29pbgxyZWRlZW1fZnVuZHMBBwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACA3N1aQNTVUkAAQEAAAEBAgAAAQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAApkAAAAAAAAAMDGLQAAAAAAAgE0BQAAAAAAAAE1BQAAAAAAAAAAIDWDSorBfKSPsUrI+ZwXyYdH6V3QcpSuQaRrOCJGpEmbTmG8AA=='
const usdcSendBase64 =
  'AAACAgBAQg8AAAAAAAAH26NGcuMMsGWx+T46tVMYdo/W/vZsFZQsn3y4RuL5AOcEdXNkYwRVU0RDAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgRjb2luDHJlZGVlbV9mdW5kcwEH26NGcuMMsGWx+T46tVMYdo/W/vZsFZQsn3y4RuL5AOcEdXNkYwRVU0RDAAEBAAABAQIAAAEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKZAAAAAAAAADAxi0AAAAAAAIBNAUAAAAAAAABNQUAAAAAAAAAACA1g0qKwXykj7FKyPmcF8mHR+ld0HKUrkGkazgiRqRJm05hvAA='

const sender = normalizeSuiAddress('0xa')
const recipient = normalizeSuiAddress('0x1')
const recipientBytesBase64 = Buffer.from(recipient.slice(2), 'hex').toString(
  'base64'
)
const framework = normalizeSuiAddress('0x2')
const suiType = `${framework}::sui::SUI`
const usdcType =
  '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC'

// `ValidDuring` tail: tag, two Some(u64), two None, 32-byte digest, u32 nonce.
const validDuringLength = 1 + 9 + 9 + 1 + 1 + 33 + 4
const withdrawFromOffset = 56

const bytesOf = (base64: string) => Buffer.from(base64, 'base64')

const expectedSend = (coinType: string, maxAmount: string) => ({
  sender,
  gasData: { payment: [], owner: sender, price: '100', budget: '3000000' },
  inputs: [
    {
      kind: 'fundsWithdrawal',
      maxAmount,
      coinType,
      withdrawFrom: { kind: 'Sender' },
    },
    { kind: 'pure', bytes: recipientBytesBase64 },
  ],
  commands: [
    {
      kind: 'MoveCall',
      package: framework,
      module: 'coin',
      function: 'redeem_funds',
      typeArguments: [coinType],
      arguments: [{ kind: 'Input', index: 0 }],
    },
    {
      kind: 'TransferObjects',
      objects: [{ kind: 'Result', index: 0 }],
      address: { kind: 'Input', index: 1 },
    },
  ],
})

describe('parseSuiTx', () => {
  it('decodes the SIP-58 SUI address-balance send', () => {
    expect(parseSuiTx(suiSendBase64)).toEqual(
      expectedSend(suiType, '1000000000')
    )
  })

  it('decodes the SIP-58 USDC address-balance send', () => {
    expect(parseSuiTx(usdcSendBase64)).toEqual(
      expectedSend(usdcType, '1000000')
    )
  })

  it('decodes a withdrawal from the sponsor', () => {
    const bytes = bytesOf(suiSendBase64)
    bytes[withdrawFromOffset] = 1
    expect(parseSuiTx(bytes.toString('base64'))?.inputs[0]).toEqual({
      kind: 'fundsWithdrawal',
      maxAmount: '1000000000',
      coinType: suiType,
      withdrawFrom: { kind: 'Sponsor' },
    })
  })

  it('decodes a withdrawal from a sender allowance', () => {
    const raw = bytesOf(suiSendBase64)
    const funder = normalizeSuiAddress('0xaa')
    const allowance = normalizeSuiAddress('0xbb')
    const funderBytes = Buffer.from(funder.slice(2), 'hex')
    const allowanceBytes = Buffer.from(allowance.slice(2), 'hex')
    const bytes = Buffer.concat([
      raw.subarray(0, withdrawFromOffset),
      Buffer.from([2]),
      funderBytes,
      allowanceBytes,
      raw.subarray(withdrawFromOffset + 1),
    ])
    expect(parseSuiTx(bytes.toString('base64'))?.inputs[0]).toEqual({
      kind: 'fundsWithdrawal',
      maxAmount: '1000000000',
      coinType: suiType,
      withdrawFrom: { kind: 'SenderAllowance', funder, allowance },
    })
  })

  it('falls back on unknown WithdrawFrom variants', () => {
    const bytes = bytesOf(suiSendBase64)
    bytes[withdrawFromOffset] = 3
    expect(parseSuiTx(bytes.toString('base64'))).toBeNull()
  })

  describe('TransactionExpiration::Validity', () => {
    const validDuring = bytesOf(suiSendBase64)
    const body = validDuring.subarray(0, -validDuringLength)
    const window = validDuring.subarray(-validDuringLength + 1)

    it('locates the ValidDuring tail of the golden vector', () => {
      expect(validDuring[validDuring.length - validDuringLength]).toBe(2)
    })

    it('decodes without allowed proposers', () => {
      const bytes = Buffer.concat([
        body,
        Buffer.from([3]),
        window,
        Buffer.from([0]),
      ])
      expect(parseSuiTx(bytes.toString('base64'))).toEqual(
        expectedSend(suiType, '1000000000')
      )
    })

    it('decodes with allowed proposers', () => {
      const allowedProposers = Buffer.from([
        1, // Some
        ...[0x34, 0x05, 0, 0, 0, 0, 0, 0], // epoch 1332
        2, // two proposers
        ...[0, 0, 0, 0],
        ...[3, 0, 0, 0],
      ])
      const bytes = Buffer.concat([
        body,
        Buffer.from([3]),
        window,
        allowedProposers,
      ])
      expect(parseSuiTx(bytes.toString('base64'))).toEqual(
        expectedSend(suiType, '1000000000')
      )
    })

    it('rejects empty allowed proposers', () => {
      const emptyProposers = Buffer.from([
        1,
        ...[0x34, 0x05, 0, 0, 0, 0, 0, 0],
        0,
      ])
      const bytes = Buffer.concat([
        body,
        Buffer.from([3]),
        window,
        emptyProposers,
      ])
      expect(parseSuiTx(bytes.toString('base64'))).toBeNull()
    })

    it('rejects unsorted allowed proposers', () => {
      const unsortedProposers = Buffer.from([
        1,
        ...[0x34, 0x05, 0, 0, 0, 0, 0, 0],
        2,
        ...[3, 0, 0, 0],
        ...[1, 0, 0, 0],
      ])
      const bytes = Buffer.concat([
        body,
        Buffer.from([3]),
        window,
        unsortedProposers,
      ])
      expect(parseSuiTx(bytes.toString('base64'))).toBeNull()
    })
  })

  it('rejects non-canonical base64 input', () => {
    expect(parseSuiTx(` ${suiSendBase64}`)).toBeNull()
    expect(parseSuiTx(suiSendBase64.replace(/=+$/, ''))).toBeNull()
  })

  it('decodes under browser Buffer shims whose Buffer.equals rejects Uint8Array', () => {
    const originalEquals = Buffer.prototype.equals
    Buffer.prototype.equals = function (other: Uint8Array) {
      if (!Buffer.isBuffer(other)) {
        throw new TypeError('Argument must be a Buffer')
      }
      return originalEquals.call(this, other)
    }
    try {
      expect(parseSuiTx(suiSendBase64)).toEqual(
        expectedSend(suiType, '1000000000')
      )
    } finally {
      Buffer.prototype.equals = originalEquals
    }
  })

  it('falls back on trailing bytes', () => {
    const bytes = Buffer.concat([bytesOf(suiSendBase64), Buffer.from([0])])
    expect(parseSuiTx(bytes.toString('base64'))).toBeNull()
  })

  it('falls back on truncated bytes', () => {
    expect(
      parseSuiTx(bytesOf(suiSendBase64).subarray(0, -1).toString('base64'))
    ).toBeNull()
  })

  it('still decodes a legacy coin-object transfer with an epoch expiration', async () => {
    const gasCoin = {
      objectId: normalizeSuiAddress('0xa'),
      version: '7',
      digest: '4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S',
    }
    const tx = new Transaction()
    tx.setSender(sender)
    tx.setGasPrice(750)
    tx.setGasBudget(2_000_000)
    tx.setGasPayment([gasCoin])
    tx.setExpiration({ Epoch: 1332 })
    const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(5)])
    tx.transferObjects([coin], tx.pure.address(recipient))

    expect(parseSuiTx(toBase64(await tx.build()))).toEqual({
      sender,
      gasData: {
        payment: [gasCoin],
        owner: sender,
        price: '750',
        budget: '2000000',
      },
      inputs: [
        {
          kind: 'pure',
          bytes: Buffer.from([5, 0, 0, 0, 0, 0, 0, 0]).toString('base64'),
        },
        { kind: 'pure', bytes: recipientBytesBase64 },
      ],
      commands: [
        {
          kind: 'SplitCoins',
          coin: { kind: 'GasCoin' },
          amounts: [{ kind: 'Input', index: 0 }],
        },
        {
          kind: 'TransferObjects',
          objects: [{ kind: 'NestedResult', commandIndex: 0, resultIndex: 0 }],
          address: { kind: 'Input', index: 1 },
        },
      ],
    })
  })
})
