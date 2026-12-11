import { AuthorityType } from '@solana/spl-token'
import { getRecordKeys } from '@vultisig/lib-utils/record/getRecordKeys'

const permissions = {
  mintTokens: AuthorityType.MintTokens,
  freezeAccount: AuthorityType.FreezeAccount,
  accountOwner: AuthorityType.AccountOwner,
  closeAccount: AuthorityType.CloseAccount,
  transferFeeConfig: AuthorityType.TransferFeeConfig,
  withheldWithdraw: AuthorityType.WithheldWithdraw,
  closeMint: AuthorityType.CloseMint,
  interestRate: AuthorityType.InterestRate,
  permanentDelegate: AuthorityType.PermanentDelegate,
  confidentialTransferMint: AuthorityType.ConfidentialTransferMint,
  transferHookProgramId: AuthorityType.TransferHookProgramId,
  confidentialTransferFeeConfig: AuthorityType.ConfidentialTransferFeeConfig,
  metadataPointer: AuthorityType.MetadataPointer,
  groupPointer: AuthorityType.GroupPointer,
  groupMemberPointer: AuthorityType.GroupMemberPointer,
  scaledUiAmountConfig: AuthorityType.ScaledUiAmountConfig,
  pausableConfig: AuthorityType.PausableConfig,
  permissionedBurn: AuthorityType.PermissionedBurn,
}

export type SolanaAuthorityPermission = keyof typeof permissions

export const getSolanaAuthorityPermission = (value: AuthorityType) =>
  getRecordKeys(permissions).find(key => permissions[key] === value)
