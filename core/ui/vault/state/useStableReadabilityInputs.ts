import { useRef } from 'react'

import {
  hasSameReadabilityInputs,
  VaultReadabilityInputs,
} from './vaultReadability'

/**
 * Holds on to the previous snapshot for as long as `hasSameReadabilityInputs`
 * still accepts it, so the read effect can take a single dependency that
 * changes exactly when a re-read is owed — including share material replaced
 * under a vault object that kept its identity, which observing the vault by
 * reference alone would miss. One predicate then drives both the re-read and
 * whether a settled result still applies, so an input added to
 * {@link VaultReadabilityInputs} is honoured by both without being listed in
 * either.
 */
export const useStableReadabilityInputs = (
  inputs: VaultReadabilityInputs | null
) => {
  const stable = useRef<VaultReadabilityInputs | null>(null)

  if (
    !inputs ||
    !stable.current ||
    !hasSameReadabilityInputs({ resolved: stable.current, current: inputs })
  ) {
    stable.current = inputs
  }

  return stable.current
}
