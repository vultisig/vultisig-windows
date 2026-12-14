import { PublicKey } from '@solana/web3.js'

/** Recognizes the wallet's single-authority, no-lockup Stake Initialize. */
export const readSolanaStakeInitializeAuthority = (
  data: Uint8Array
): PublicKey | undefined => {
  // The instruction is a u32 discriminator, two public keys, and the lockup.
  if (
    data.length !== 116 ||
    data.subarray(0, 4).some(byte => byte !== 0) ||
    data.subarray(68).some(byte => byte !== 0)
  ) {
    return undefined
  }

  const staker = new PublicKey(data.subarray(4, 36))
  const withdrawer = new PublicKey(data.subarray(36, 68))
  return staker.equals(withdrawer) ? staker : undefined
}
