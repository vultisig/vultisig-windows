type HasSameSingleKeygenSignersInput = {
  existingSigners: string[]
  localPartyId: string
  selectedPeers: string[]
}

export const hasSameSingleKeygenSigners = ({
  existingSigners,
  localPartyId,
  selectedPeers,
}: HasSameSingleKeygenSignersInput) => {
  const expectedSigners = new Set(existingSigners)
  const selectedSigners = new Set([localPartyId, ...selectedPeers])

  return (
    selectedSigners.size === expectedSigners.size &&
    selectedSigners.size === selectedPeers.length + 1 &&
    [...selectedSigners].every(signer => expectedSigners.has(signer))
  )
}
