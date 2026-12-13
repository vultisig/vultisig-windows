import { WalletCore } from '@trustwallet/wallet-core'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'

type DeriveEcdsaPublicKeyFromMnemonicInput = {
  mnemonic: string
  walletCore: WalletCore
}

/** Derives the compressed ECDSA public key hex from a mnemonic seed phrase. */
export const deriveEcdsaPublicKeyFromMnemonic = ({
  mnemonic,
  walletCore,
}: DeriveEcdsaPublicKeyFromMnemonicInput): string => {
  const hdWallet = shouldBePresent(
    walletCore.HDWallet.createWithMnemonic(mnemonic, ''),
    'HD wallet'
  )
  try {
    const masterKey = shouldBePresent(
      hdWallet.getMasterKey(walletCore.Curve.secp256k1),
      'ECDSA master key'
    )
    try {
      const privateKeyData = new Uint8Array(masterKey.data())
      const privateKey = shouldBePresent(
        walletCore.PrivateKey.createWithData(privateKeyData),
        'ECDSA private key'
      )
      try {
        const publicKey = privateKey.getPublicKeySecp256k1(true)
        try {
          return Buffer.from(publicKey.data()).toString('hex')
        } finally {
          publicKey.delete()
        }
      } finally {
        privateKey.delete()
      }
    } finally {
      masterKey.delete()
    }
  } finally {
    hdWallet.delete()
  }
}
