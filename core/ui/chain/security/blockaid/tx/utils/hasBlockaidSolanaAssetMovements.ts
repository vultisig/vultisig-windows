/**
 * Reports whether a Blockaid Solana simulation moved any of the account's
 * assets. Blockaid answers a transaction it cannot simulate with
 * `{ status: 'Error', error }` and no `account_summary`, unlike its declared
 * type, so the response is checked as untrusted data. A failed simulation
 * reports no movement, which leaves the review to the decoded instructions
 * instead of crashing it.
 */
export const hasBlockaidSolanaAssetMovements = (simulation: object) => {
  if (!('account_summary' in simulation)) return false

  const { account_summary } = simulation
  if (typeof account_summary !== 'object' || account_summary === null) {
    return false
  }

  if (!('account_assets_diff' in account_summary)) return false

  const { account_assets_diff } = account_summary
  return Array.isArray(account_assets_diff) && account_assets_diff.length > 0
}
