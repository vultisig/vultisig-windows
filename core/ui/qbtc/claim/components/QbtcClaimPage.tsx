import { FastVaultPasswordModal } from '@core/ui/mpc/fast/FastVaultPasswordModal'
import { useCurrentVaultSecurityType } from '@core/ui/vault/state/currentVault'
import { useCurrentVaultAddress } from '@core/ui/vault/state/currentVaultCoins'
import { MatchRecordUnion } from '@lib/ui/base/MatchRecordUnion'
import { ScreenLayout } from '@lib/ui/layout/ScreenLayout/ScreenLayout'
import { VStack } from '@lib/ui/layout/Stack'
import { Spinner } from '@lib/ui/loaders/Spinner'
import { useNavigateBack } from '@lib/ui/navigation/hooks/useNavigateBack'
import { MatchQuery } from '@lib/ui/query/components/MatchQuery'
import { WarningBlock } from '@lib/ui/status/WarningBlock'
import { Text } from '@lib/ui/text'
import { useQueryClient } from '@tanstack/react-query'
import { Chain } from '@vultisig/core-chain/Chain'
import { ClaimableUtxo } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'
import { convertDuration } from '@vultisig/lib-utils/time/convertDuration'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  getClaimableUtxosQueryKey,
  useClaimableUtxosQuery,
} from '../hooks/useClaimableUtxosQuery'
import { areUtxosClaimable } from '../utils/areUtxosClaimable'
import { isQbtcSyncDelayed } from '../utils/isQbtcSyncDelayed'
import { QbtcClaimResultData } from './ClaimBroadcastingPhase'
import { ClaimResult } from './ClaimResult'
import { ClaimRunner } from './ClaimRunner'
import { ClaimUtxoSelection } from './ClaimUtxoSelection'

const statusRefetchInterval = convertDuration(1, 'min', 'ms')

type ClaimStep =
  | { select: null }
  | { claiming: { utxos: ClaimableUtxo[]; password?: string } }
  | { result: { data: QbtcClaimResultData } }

/** Page that drives the QBTC claim flow end-to-end. */
export const QbtcClaimPage = () => {
  const goBack = useNavigateBack()
  const { t } = useTranslation()

  const btcAddress = useCurrentVaultAddress(Chain.Bitcoin)
  const securityType = useCurrentVaultSecurityType()
  const queryClient = useQueryClient()

  const [step, setStep] = useState<ClaimStep>({ select: null })
  const utxosQuery = useClaimableUtxosQuery({
    btcAddress,
    refetchInterval: 'select' in step ? statusRefetchInterval : undefined,
  })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [pendingUtxos, setPendingUtxos] = useState<ClaimableUtxo[] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [isRefreshingAfterClaim, setIsRefreshingAfterClaim] = useState(false)

  const claimExplicitlyDisabled = utxosQuery.data?.claimsDisabled === true
  // Fail closed: only a successful status response opens the CTA.
  const claimGateClosed =
    !utxosQuery.isSuccess || claimExplicitlyDisabled || isRefreshingAfterClaim

  const handleConfirm = (utxos: ClaimableUtxo[]) => {
    setError(null)
    // Fast vaults co-sign with the server and need the password up front.
    // Secure vaults co-sign with a second device, so go straight to signing.
    if (securityType === 'fast') {
      setPendingUtxos(utxos)
    } else {
      setStep({ claiming: { utxos } })
    }
  }

  const handlePasswordFinish = ({ password }: { password: string }) => {
    if (!pendingUtxos) return
    setPendingUtxos(null)

    // Statuses keep refreshing while the password dialog is open. The page
    // already explains a failed refresh.
    if (!utxosQuery.isSuccess) return

    if (
      !areUtxosClaimable({
        utxos: pendingUtxos,
        current: utxosQuery.data.utxos,
      })
    ) {
      setError(new Error(t('qbtc_claim_selection_changed')))
      return
    }

    setStep({ claiming: { utxos: pendingUtxos, password } })
  }

  const handlePasswordCancel = () => setPendingUtxos(null)

  // The cached statuses still list the outputs we just claimed as claimable,
  // so the CTA stays off until fresh ones arrive. Done on error too: a
  // polling/network failure can still happen after the tx is on-chain.
  const refreshClaimableUtxos = async () => {
    setIsRefreshingAfterClaim(true)
    await queryClient.invalidateQueries({
      queryKey: getClaimableUtxosQueryKey({ btcAddress }),
    })
    setIsRefreshingAfterClaim(false)
  }

  const handleRunnerSuccess = (data: QbtcClaimResultData) => {
    setSelected(new Set())
    void refreshClaimableUtxos()
    setStep({ result: { data } })
  }

  const handleRunnerError = (err: Error) => {
    setError(err)
    void refreshClaimableUtxos()
    setStep({ select: null })
  }

  return (
    <MatchRecordUnion
      value={step}
      handlers={{
        select: () => (
          <ScreenLayout title={t('qbtc_claim_title')} onBack={goBack}>
            <VStack gap={16}>
              {claimExplicitlyDisabled && (
                <WarningBlock>{t('qbtc_claim_disabled_notice')}</WarningBlock>
              )}
              {error && (
                <WarningBlock>
                  {error.message || t('qbtc_claim_failed')}
                </WarningBlock>
              )}

              {/* Shown above the last known statuses when a refresh fails. */}
              {utxosQuery.isError && (
                <Text color="danger">{t('qbtc_claim_failed_to_load')}</Text>
              )}

              <MatchQuery
                value={utxosQuery}
                pending={() => <Spinner />}
                success={snapshot => (
                  <ClaimUtxoSelection
                    utxos={snapshot.utxos}
                    selected={selected}
                    onSelectedChange={setSelected}
                    isSyncDelayed={isQbtcSyncDelayed(snapshot)}
                    disabled={claimGateClosed}
                    onConfirm={handleConfirm}
                  />
                )}
              />
            </VStack>

            <FastVaultPasswordModal
              showModal={pendingUtxos !== null}
              onBack={handlePasswordCancel}
              onFinish={handlePasswordFinish}
              description={t('qbtc_claim_password_description')}
              withPasswordCache
            />
          </ScreenLayout>
        ),
        claiming: ({ utxos, password }) => (
          <ClaimRunner
            utxos={utxos}
            password={password}
            onSuccess={handleRunnerSuccess}
            onError={handleRunnerError}
          />
        ),
        result: ({ data }) => (
          <ScreenLayout title={t('qbtc_claim_title')} onBack={goBack}>
            <ClaimResult
              totalAmountClaimed={data.totalAmountClaimed}
              utxosClaimed={data.utxosClaimed}
              utxosSkipped={data.utxosSkipped}
              txHash={data.txHash}
              onDone={goBack}
            />
          </ScreenLayout>
        ),
      }}
    />
  )
}
