// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { getResolvedQuery } from '@lib/ui/query/Query'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { ReactNode } from 'react'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { StartKeysignPromptProps } from '../prompt/StartKeysignPromptProps'
import { KeysignReviewSheet } from './KeysignReviewSheet'

const sign = vi.hoisted(() => vi.fn())

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock(
  '../../../chain/security/blockaid/tx/queries/useBlockaidTxScanQuery',
  () => ({
    useBlockaidTxScanQuery: () => ({ data: null, isScanning: false }),
  })
)
vi.mock('../../../chain/security/blockaid/tx/BlockaidRiskReview', () => ({
  BlockaidRiskReview: () => null,
  BlockaidRiskReviewActions: () => null,
}))
vi.mock('../../../chain/security/blockaid/tx/BlockaidTxScan', () => ({
  BlockaidTxScan: () => null,
}))
vi.mock('../tx/sui/useSuiPtbMetadata', () => ({
  useSuiPtbMetadataQuery: () => ({}),
}))
vi.mock('./ReviewSheet', () => ({
  ReviewSheet: ({
    children,
    footer,
  }: {
    children: ReactNode
    footer: ReactNode
  }) => (
    <>
      {children}
      {footer}
    </>
  ),
}))
vi.mock('../prompt/StartKeysignPrompt', () => ({
  StartKeysignPrompt: ({
    keysignPayload,
    disabledMessage,
    onBeforeStart,
  }: StartKeysignPromptProps) => (
    <button
      disabled={!keysignPayload || !!disabledMessage}
      onClick={async () => {
        const current = await onBeforeStart?.()
        if (current) sign(current)
      }}
    >
      sign
    </button>
  ),
}))

const unsignedTxMsg =
  'AAACAgAAypo7AAAAAAAHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIDc3VpA1NVSQAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIEY29pbgxyZWRlZW1fZnVuZHMBBwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACA3N1aQNTVUkAAQEAAAEBAgAAAQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAApkAAAAAAAAAMDGLQAAAAAAAgE0BQAAAAAAAAE1BQAAAAAAAAAAIDWDSorBfKSPsUrI+ZwXyYdH6V3QcpSuQaRrOCJGpEmbTmG8AA=='
const changedTxMsg =
  'AAACAgBAQg8AAAAAAAAH26NGcuMMsGWx+T46tVMYdo/W/vZsFZQsn3y4RuL5AOcEdXNkYwRVU0RDAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgRjb2luDHJlZGVlbV9mdW5kcwEH26NGcuMMsGWx+T46tVMYdo/W/vZsFZQsn3y4RuL5AOcEdXNkYwRVU0RDAAEBAAABAQIAAAEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKZAAAAAAAAADAxi0AAAAAAAIBNAUAAAAAAAABNQUAAAAAAAAAACA1g0qKwXykj7FKyPmcF8mHR+ld0HKUrkGkazgiRqRJm05hvAA='
const sender = `0x${'a'.padStart(64, '0')}`
const recipient = `0x${'1'.padStart(64, '0')}`

const payload = (bytes = unsignedTxMsg) => {
  const coin = {
    chain: Chain.Sui,
    address: sender,
    ticker: 'SUI',
    decimals: 9,
    isNativeToken: true,
  }
  return create(KeysignPayloadSchema, {
    coin,
    swapPayload: {
      case: 'swapkitSwapPayload',
      value: {
        fromCoin: coin,
        fromAmount: '1000000000',
        txPayload: Buffer.from(bytes, 'base64'),
      },
    },
    signData: { case: 'signSui', value: { unsignedTxMsg: bytes } },
  })
}

const show = (rebuilt = payload()) => {
  const original = payload()
  const refetch = vi.fn(async () => ({ data: rebuilt }))
  render(
    <ThemeProvider theme={darkTheme}>
      <KeysignReviewSheet
        title="swap"
        onClose={vi.fn()}
        keysignPayloadQuery={{ ...getResolvedQuery(original), refetch }}
      >
        <div>swap summary</div>
      </KeysignReviewSheet>
    </ThemeProvider>
  )
  return { original, refetch }
}

afterEach(() => {
  cleanup()
  sign.mockClear()
})

describe('Sui initiating swap approval', () => {
  it('reviews all commands after the quote and requires acknowledgement before signing', async () => {
    const { original, refetch } = show()
    expect(screen.getByText('0. sui_call_coin_redeem_funds')).toBeDefined()
    expect(screen.getByText('1. sui_transfer_objects')).toBeDefined()
    expect(
      screen
        .getByText('swap summary')
        .compareDocumentPosition(screen.getByText(recipient))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(
      screen.getByRole('button', { name: 'sign' }).hasAttribute('disabled')
    ).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    const button = screen.getByRole('button', { name: 'sign' })
    expect(button.hasAttribute('disabled')).toBe(false)
    fireEvent.click(button)
    await waitFor(() =>
      expect(sign).toHaveBeenCalledWith({ keysign: original })
    )
    expect(refetch).toHaveBeenCalledOnce()
  })

  it('requires a new review if the rebuilt transaction has different valid bytes', async () => {
    const { refetch } = show(payload(changedTxMsg))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'sign' }))
    expect(await screen.findByText('sui_review_changed')).toBeDefined()
    expect(refetch).toHaveBeenCalledOnce()
    expect(sign).not.toHaveBeenCalled()
  })
})
