// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { buildSignBitcoinFromPsbt } from '@vultisig/core-chain/chains/utxo/tx/buildSignBitcoinFromPsbt'
import { getPsbtTransferInfo } from '@vultisig/core-chain/chains/utxo/tx/getPsbtTransferInfo'
import {
  BitcoinOutputSchema,
  SignBitcoin,
  SignBitcoinSchema,
} from '@vultisig/core-mpc/types/vultisig/keysign/v1/wasm_execute_contract_payload_pb'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { payments, Psbt } from 'bitcoinjs-lib'
import { VirtuosoMockContext } from 'react-virtuoso'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SignBitcoinDisplay } from './SignBitcoinDisplay'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const merchant = 'bc1qzyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3h8ffkz'
const second = 'bc1qyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zc6v074'
const merchantScript = `0014${'11'.repeat(20)}`
const secondScript = `0014${'22'.repeat(20)}`
const output = (scriptPubKey: string, amount: bigint) =>
  create(BitcoinOutputSchema, { scriptPubKey, amount })

const show = (signBitcoin: SignBitcoin) =>
  render(
    <ThemeProvider theme={darkTheme}>
      <VirtuosoMockContext.Provider
        value={{ viewportHeight: 360, itemHeight: 64 }}
      >
        <SignBitcoinDisplay signBitcoin={signBitcoin} />
      </VirtuosoMockContext.Provider>
    </ThemeProvider>
  )

afterEach(cleanup)

describe('Bitcoin approval output visibility', () => {
  it.each([
    [`76a914${'11'.repeat(20)}88ac`, '12ZEw5Hcv1hTb6YUQJ69y1V7uhcoDz92PH'],
    [`a914${'22'.repeat(20)}87`, '34oVnh4gNviJGMnNvgquMeLAxvXJuaRVMZ'],
    [
      `0020${'33'.repeat(32)}`,
      'bc1qxvenxvenxvenxvenxvenxvenxvenxvenxvenxvenxvenxvenxvescr79jt',
    ],
    [
      '512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
      'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0',
    ],
  ])(
    'shows a standard destination from script %s without an ECC provider',
    (script, destination) => {
      show(create(SignBitcoinSchema, { outputs: [output(script, 1000n)] }))
      expect(screen.getByText(destination)).toBeDefined()
      expect(screen.queryByText('transaction_not_fully_summarized')).toBeNull()
    }
  )

  it('shows both recipients and their individual amounts for the confirmed PSBT case', () => {
    const sender = payments.p2wpkh({ hash: new Uint8Array(20).fill(0x33) })
    const senderAddress = shouldBePresent(sender.address)
    const psbt = new Psbt()
      .addInput({
        hash: 'aa'.repeat(32),
        index: 0,
        witnessUtxo: { script: shouldBePresent(sender.output), value: 15000n },
      })
      .addOutput({ address: merchant, value: 1000n })
      .addOutput({ address: second, value: 9000n })
    // The old scalar summary attributes the combined amount to the first recipient.
    expect(getPsbtTransferInfo(psbt, senderAddress)).toMatchObject({
      recipient: merchant,
      sendAmount: 10000n,
    })
    show(buildSignBitcoinFromPsbt({ psbt, senderAddress }))

    expect(screen.getByText(merchant)).toBeDefined()
    expect(screen.getByText(second)).toBeDefined()
    expect(screen.getByText('0.00001 BTC')).toBeDefined()
    expect(screen.getByText('0.00009 BTC')).toBeDefined()
    expect(screen.queryByText('0.0001 BTC')).toBeNull()
    expect(screen.getByText('transaction_inputs (1)')).toBeDefined()
    expect(screen.getByText('transaction_outputs (2)')).toBeDefined()
    expect(screen.getByText('P2WPKH')).toBeDefined()
    expect(screen.getByText('bitcoin_input_signing')).toBeDefined()
    expect(screen.getByText('0.00005 BTC')).toBeDefined()
    const recipientRow = screen.getByRole('button', {
      name: `#1 ${second}, 0.00009 BTC`,
    })
    expect(recipientRow.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(recipientRow)
    expect(recipientRow.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(secondScript)).toBeDefined()
    expect(screen.getByText('destination_address')).toBeDefined()
  })

  it('derives destinations from signed scripts, ignoring forged address and change metadata', () => {
    show(
      create(SignBitcoinSchema, {
        outputs: [
          create(BitcoinOutputSchema, {
            scriptPubKey: secondScript,
            address: merchant,
            isChange: true,
            amount: 9000n,
          }),
        ],
      })
    )
    expect(screen.getByText(second)).toBeDefined()
    expect(screen.queryByText(merchant)).toBeNull()
    expect(screen.getByText('0.00009 BTC')).toBeDefined()
  })

  it('keeps duplicate, small and zero-valued outputs separate', () => {
    show(
      create(SignBitcoinSchema, {
        outputs: [
          output(merchantScript, 1n),
          output(merchantScript, 1n),
          output(secondScript, 0n),
        ],
      })
    )
    expect(screen.getAllByText(merchant)).toHaveLength(2)
    expect(screen.getAllByText('0.00000001 BTC')).toHaveLength(2)
    expect(screen.getByText(second)).toBeDefined()
    expect(screen.getByText('0.0 BTC')).toBeDefined()
  })

  it('shows data and unknown scripts with their exact amount rather than dropping them', () => {
    show(
      create(SignBitcoinSchema, {
        outputs: [
          output(merchantScript, 1000n),
          output('6a026869', 0n),
          output('51', 5000n),
        ],
      })
    )
    expect(screen.getByText('6a026869')).toBeDefined()
    expect(screen.getByText('51')).toBeDefined()
    expect(screen.getByText('0.00005 BTC')).toBeDefined()
    expect(screen.getByText('0.0 BTC')).toBeDefined()
    expect(screen.getByText('transaction_not_fully_summarized')).toBeDefined()
  })

  it('does not silently reinterpret malformed script bytes as an address', () => {
    const malformed = `0014${'zz'.repeat(20)}`
    show(create(SignBitcoinSchema, { outputs: [output(malformed, 9000n)] }))
    expect(screen.getByText(malformed)).toBeDefined()
    expect(screen.getByText('0.00009 BTC')).toBeDefined()
    expect(screen.getByText('transaction_not_fully_summarized')).toBeDefined()
  })

  it('formats the full satoshi value without rounding through a number', () => {
    show(
      create(SignBitcoinSchema, {
        outputs: [output(merchantScript, 2099999999999999n)],
      })
    )
    expect(screen.getByText('20999999.99999999 BTC')).toBeDefined()
  })

  it('warns when a request has no outputs instead of inventing a transfer', () => {
    show(create(SignBitcoinSchema))
    expect(screen.getByText('transaction_not_fully_summarized')).toBeDefined()
    expect(screen.queryByText('amount')).toBeNull()
  })

  it('shows a negative computed fee rather than clamping it to zero', () => {
    show(
      create(SignBitcoinSchema, {
        inputs: [{ hash: 'aa'.repeat(32), amount: 1000n }],
        outputs: [output(merchantScript, 2000n)],
      })
    )
    expect(screen.getByText('-0.00001 BTC')).toBeDefined()
    expect(screen.getByText('transaction_not_fully_summarized')).toBeDefined()
  })

  it('keeps all 100 outputs mounted below the virtualization threshold', () => {
    show(
      create(SignBitcoinSchema, {
        outputs: Array.from({ length: 100 }, () => output(merchantScript, 1n)),
      })
    )
    expect(screen.getAllByRole('button')).toHaveLength(100)
  })

  it('bounds mounted rows for large input and output lists without changing totals', async () => {
    show(
      create(SignBitcoinSchema, {
        inputs: Array.from({ length: 101 }, (_, index) => ({
          hash: 'aa'.repeat(32),
          index,
          amount: 2000n,
        })),
        outputs: Array.from({ length: 101 }, () =>
          output(merchantScript, 1000n)
        ),
      })
    )
    const rows = await screen.findAllByRole('button')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThan(202)
    expect(screen.getByText('transaction_inputs (101)')).toBeDefined()
    expect(screen.getByText('transaction_outputs (101)')).toBeDefined()
    expect(screen.getByText('0.00101 BTC')).toBeDefined()
  })
})
