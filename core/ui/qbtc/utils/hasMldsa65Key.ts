import { isMldsa65PublicKeyHex } from '@vultisig/core-mpc/mldsa/mldsaLevel'
import { Vault } from '@vultisig/core-mpc/vault/Vault'

/**
 * True when the vault holds an ML-DSA-65 key, the only post-quantum key QBTC
 * accepts. A vault whose key is a legacy ML-DSA-44 key gets no QBTC address:
 * nothing it signs is valid on the chain, so funds sent there would be stuck.
 * It is offered post-quantum key generation instead.
 */
export const hasMldsa65Key = ({
  publicKeyMldsa,
}: Pick<Vault, 'publicKeyMldsa'>): boolean =>
  publicKeyMldsa !== undefined && isMldsa65PublicKeyHex(publicKeyMldsa)
