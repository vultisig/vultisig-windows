import { Transaction } from '@mysten/sui/transactions'
import { normalizeSuiAddress, toBase64 } from '@mysten/sui/utils'
import { describe, expect, it } from 'vitest'

import { parseSuiTx } from './parser'

// Synthetic SIP-58 address-balance sends matching the mainnet-verified shape:
// sender 0x000…000a pays 1 SUI / 1 USDC to 0x1 from its address balance, gas
// from the SUI address balance (empty payment), ValidDuring epochs 1332–1333.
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
  it.each([
    ['SUI', suiSendBase64, suiType, '1000000000'],
    ['USDC', usdcSendBase64, usdcType, '1000000'],
  ])('decodes the SIP-58 %s address-balance send', (_, raw, type, amount) => {
    expect(parseSuiTx(raw)).toEqual(expectedSend(type, amount))
  })

  it('decodes Sponsor and SenderAllowance withdrawals and rejects unsupported FrozenAddress variant', () => {
    const sponsor = bytesOf(suiSendBase64)
    sponsor[withdrawFromOffset] = 1
    expect(parseSuiTx(sponsor.toString('base64'))?.inputs[0]).toEqual({
      kind: 'fundsWithdrawal',
      maxAmount: '1000000000',
      coinType: suiType,
      withdrawFrom: { kind: 'Sponsor' },
    })

    const raw = bytesOf(suiSendBase64)
    const funder = normalizeSuiAddress('0xaa')
    const allowance = normalizeSuiAddress('0xbb')
    const allowanceBytes = Buffer.concat([
      raw.subarray(0, withdrawFromOffset),
      Buffer.from([2]),
      Buffer.from(funder.slice(2), 'hex'),
      Buffer.from(allowance.slice(2), 'hex'),
      raw.subarray(withdrawFromOffset + 1),
    ])
    expect(parseSuiTx(allowanceBytes.toString('base64'))?.inputs[0]).toEqual({
      kind: 'fundsWithdrawal',
      maxAmount: '1000000000',
      coinType: suiType,
      withdrawFrom: { kind: 'SenderAllowance', funder, allowance },
    })

    // Tag 3 is WithdrawFrom::FrozenAddress in sui-types mainnet-v1.85.2 (known, unsupported here).
    const frozenAddress = bytesOf(suiSendBase64)
    frozenAddress[withdrawFromOffset] = 3
    expect(parseSuiTx(frozenAddress.toString('base64'))).toBeNull()
  })

  it('rejects non-canonical base64, trailing bytes, and truncated bytes', () => {
    expect(parseSuiTx(` ${suiSendBase64}`)).toBeNull()
    expect(parseSuiTx(suiSendBase64.replace(/=+$/, ''))).toBeNull()
    expect(
      parseSuiTx(
        Buffer.concat([bytesOf(suiSendBase64), Buffer.from([0])]).toString(
          'base64'
        )
      )
    ).toBeNull()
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

    const parsed = parseSuiTx(toBase64(await tx.build()))
    expect(parsed?.gasData.payment).toEqual([gasCoin])
    expect(parsed?.commands.map(c => c.kind)).toEqual([
      'SplitCoins',
      'TransferObjects',
    ])
  })
})
