/**
 * QBTC chain constants used when building Cosmos transactions for the
 * `sign_and_broadcast` dApp method. Values mirror the SDK's QBTCHelper.ts.
 */

/**
 * Cosmos SDK chain ID used in the SignDoc and the claim message. Must equal
 * the SDK's `qbtcChainID`, which signs plain sends; the bech32 prefix and the
 * fee denom stay `qbtc`.
 */
export const qbtcChainId = 'qbtc-1'

/** Chain ID of the network `qbtc-1` replaced. Nothing may sign for it. */
export const retiredQbtcChainId = 'qbtc'

/** Bech32 prefix of QBTC account addresses. */
export const qbtcBech32Prefix = 'qbtc'

/** Native fee denom for QBTC. */
export const qbtcFeeDenom = 'qbtc'

/** Type URL for the QBTC MLDSA public-key Any. */
export const qbtcMldsaPubKeyTypeUrl = '/cosmos.crypto.mldsa65.PubKey'

/** QBTC custom sign mode: ML-DSA over SHA256(SignDoc). */
export const qbtcSignMode = 1000n

/**
 * Default fee for QBTC transactions when the dApp does not supply one.
 * QBTC enforces a flat `min_tx_fee` of 800 uqbtc; gas_limit is informational
 * but kept at the SDK helper's default of 300_000 for parity.
 */
export const qbtcDefaultFeeAmount = '800'
export const qbtcDefaultGasLimit = 300000n
