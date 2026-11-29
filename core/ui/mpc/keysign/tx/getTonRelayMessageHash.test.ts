import { describe, expect, it } from 'vitest'

import { getTonRelayMessageHash } from './getTonRelayMessageHash'

// The external message TonAPI's relay reported for a mainnet gasless USDT
// send (issue #5324), and its hash: the in_msg of wallet-relay tx 6382e128….
const externalBocHex =
  'b5ee9c7201020c0100023100014588011201342db5513545f32d37414d9314f4d25d28e63a69f96a61f84b8b0af4baf60c01019955c60013804eced8c561be3a864a164abf7ae5a437b1ed3b2055a73985a9cbb2ae19038372decb21ba858e5f97117e708226316eaaf8e576e1339557b7e3850f0000002f6b0bcd8bdb096505c0020104d0110301686200466aa8c1412d82ff3af6cc8e23bc0b402f4d485c699e905bba231d4328e015552028e47ce8000000000000000000000000010401a173696e747fffff116b0bce22000000079c56eb01d79281c628ffe22e40cefd696e57c09b16af24a515f198665be35b1f8d26aabe68dd3c55da9d22d06e77c9690bcc230d9c5169dc893dbb4601ddf7816005020a0ec3c86d030607020a0ec3c86d0308090166620055980177b5116e5dfa8ab6edadad983f94b03e88dbb473b3b30eca78b7c15cf69a625a00000000000000000000000000010b00000168620055980177b5116e5dfa8ab6edadad983f94b03e88dbb473b3b30eca78b7c15cf6a02625a000000000000000000000000000010a00a80f8a7ea5000000000000000030cd97180119aaa30504b60bfcebdb32388ef02d00bd352171a67a416ee88c750ca3805555001eb9415b0ff6501be6eef9f1c227353102007641d521b2fb6df384b7c467ab3c420200a40f8a7ea518ec71db7aa0628e20f6f800f5ca0ad87fb280df3777cf8e1139a9881003b20ea90d97db6f9c25be233d59e3001eb9415b0ff6501be6eef9f1c227353102007641d521b2fb6df384b7c467ab3c40'
const externalMessageHash =
  '8ce95dd1b8d4022ce5dc22950549dbe8022e644bd2a3ea809b91157b2d2335d6'

describe('getTonRelayMessageHash', () => {
  it('hashes the external message BOC the relay reports, as hex', () => {
    expect(getTonRelayMessageHash(externalBocHex)).toBe(externalMessageHash)
  })

  it('hashes the BOC when it comes base64-encoded', () => {
    const base64 = Buffer.from(externalBocHex, 'hex').toString('base64')

    expect(getTonRelayMessageHash(base64)).toBe(externalMessageHash)
  })

  it('passes a hex hash through', () => {
    expect(getTonRelayMessageHash(externalMessageHash.toUpperCase())).toBe(
      externalMessageHash
    )
  })

  it('resolves to undefined for anything else', () => {
    expect(getTonRelayMessageHash('not-a-boc')).toBeUndefined()
  })
})
