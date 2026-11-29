import { Cell } from '@ton/core'

const hexHashPattern = /^[0-9a-f]{64}$/i

const parseBoc = (value: string): Cell | undefined => {
  const encoding = /^[0-9a-f]+$/i.test(value) ? 'hex' : 'base64'

  try {
    return Cell.fromBoc(Buffer.from(value, encoding))[0]
  } catch {
    return undefined
  }
}

/**
 * The hash, as hex, of the external message the TonAPI relay reported for a
 * gasless send. The relay's `external` field carries the message itself (a
 * BOC), not its hash, so a BOC is hashed here; a value that already is a hex
 * hash passes through. Resolves to undefined for anything else.
 */
export const getTonRelayMessageHash = (
  external: string
): string | undefined => {
  if (hexHashPattern.test(external)) {
    return external.toLowerCase()
  }

  return parseBoc(external)?.hash().toString('hex')
}
