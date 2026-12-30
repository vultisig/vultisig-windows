// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { ChildrenProp } from '@lib/ui/props'
import { queryKeyHashFn } from '@lib/ui/query/utils/queryKeyHashFn'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { SignDirectSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/wasm_execute_contract_payload_pb'
import { describe, expect, it, vi } from 'vitest'

import { buildQBTCDirectPayload } from '../../../qbtc/dapp/buildQBTCDirectPayload'
import { useKeysignFee } from './useKeysignFee'

vi.mock('../../../chain/providers/WalletCoreProvider', () => ({
  useAssertWalletCore: () => ({}),
}))

vi.mock('../../../vault/state/currentVault', () => ({
  useCurrentVaultNullablePublicKey: () => null,
}))

const makeQbtcPayload = (amount?: string) => {
  const payload = create(KeysignPayloadSchema, {
    coin: {
      chain: Chain.QBTC,
      ticker: 'QBTC',
      decimals: 8,
      isNativeToken: true,
    },
    blockchainSpecific: {
      case: 'cosmosSpecific',
      value: { gas: 7500n },
    },
  })
  if (amount !== undefined) {
    const bytes = buildQBTCDirectPayload({
      messages: [
        {
          typeUrl: '/cosmos.staking.v1beta1.MsgDelegate',
          value: {
            delegatorAddress: 'qbtc1delegator',
            validatorAddress: 'qbtcvaloper1validator',
            amount: { denom: 'qbtc', amount: '1000' },
          },
        },
      ],
      fee: { amount: [{ denom: 'qbtc', amount }], gas: '500000' },
      hexPublicKey: '00'.repeat(1952),
      sequence: 1n,
    })
    payload.signData = {
      case: 'signDirect',
      value: create(SignDirectSchema, {
        ...bytes,
        chainId: 'qbtc-1',
        accountNumber: '1',
      }),
    }
  }
  return payload
}

const renderFee = (amount?: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, queryKeyHashFn } },
  })
  const payload = makeQbtcPayload(amount)
  return renderHook(() => useKeysignFee(payload), {
    wrapper: ({ children }: ChildrenProp) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })
}

describe('QBTC keysign fee review', () => {
  it.each(['1500', '12500', '0'])(
    'uses the signed fee of %s base units',
    async amount => {
      const { result } = renderFee(amount)
      await waitFor(() => expect(result.current.data).toBe(BigInt(amount)))
    }
  )

  it('uses the chain-specific fee for a native send without signDirect', async () => {
    const { result } = renderFee()
    await waitFor(() => expect(result.current.data).toBe(7500n))
  })
})
