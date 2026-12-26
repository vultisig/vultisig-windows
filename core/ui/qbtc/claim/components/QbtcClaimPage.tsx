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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  getClaimableUtxosQueryKey,
  useClaimableUtxosQuery,
} from '../hooks/useClaimableUtxosQuery'
import { QbtcClaimResultData } from './ClaimBroadcastingPhase'
import { ClaimResult } from './ClaimResult'
import { ClaimRunner } from './ClaimRunner'
import { ClaimUtxoSelection } from './ClaimUtxoSelection'

type ClaimStep =
  | { select: null }
  | { claiming: { utxos: ClaimableUtxo[]; password?: string } }
  | { result: { data: QbtcClaimResultData } }

/** Page that drives the QBTC claim flow end-to-end. */
export const QbtcClaimPage = () => {
  const goBack = useNavigateBack()
  const { t } = useTranslation()

  const btcAddress = useCurrentVaultAddress(Chain.Bitcoin)
  const utxosQuery = useClaimableUtxosQuery({ btcAddress })
  const securityType = useCurrentVaultSecurityType()
  const queryClient = useQueryClient()

  const [step, setStep] = useState<ClaimStep>({ select: null })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [pendingUtxos, setPendingUtxos] = useState<ClaimableUtxo[] | null>(null)
  const [error, setError] = useState<Error | null>(null)

  const claimExplicitlyDisabled = utxosQuery.data?.claimsDisabled === true
  // Fail closed — keep the CTA off until the kill-switch query resolves.
  const claimGateClosed =
    !utxosQuery.data ||
    claimExplicitlyDisabled ||
    !utxosQuery.data.snapshotLoaded ||
    utxosQuery.isError ||
    utxosQuery.isFetching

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
    if (
      utxosQuery.isError ||
      !pendingUtxos.every(({ txid, vout, amount }) =>
        utxosQuery.data?.utxos.some(
          utxo =>
            utxo.state === 'claimable' &&
            utxo.txid === txid &&
            utxo.vout === vout &&
            utxo.amount === amount
        )
      )
    ) {
      setPendingUtxos(null)
      setSelected(new Set())
      return
    }
    setStep({ claiming: { utxos: pendingUtxos, password } })
    setPendingUtxos(null)
  }

  const handlePasswordCancel = () => setPendingUtxos(null)

  // Drop the cached UTXO list so the next visit shows fresh data —
  // the SDK filters UTXOs by on-chain entitled_amount, but the cached
  // copy still includes the one we just claimed. Done on error too:
  // a polling/network failure can still happen after the tx is on-chain.
  const invalidateClaimableUtxos = () =>
    queryClient.invalidateQueries({
      queryKey: getClaimableUtxosQueryKey({ btcAddress }),
    })

  const handleRunnerSuccess = (data: QbtcClaimResultData) => {
    setSelected(new Set())
    void invalidateClaimableUtxos()
    setStep({ result: { data } })
  }

  const handleRunnerError = (err: Error) => {
    setError(err)
    void invalidateClaimableUtxos()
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

              {utxosQuery.isError ? (
                <Text color="danger">{t('qbtc_claim_failed_to_load')}</Text>
              ) : (
                <MatchQuery
                  value={utxosQuery}
                  pending={() => <Spinner />}
                  success={({ utxos, syncDelayed }) => (
                    <ClaimUtxoSelection
                      utxos={utxos}
                      selected={selected}
                      onSelectedChange={setSelected}
                      syncDelayed={syncDelayed}
                      disabled={claimGateClosed}
                      onConfirm={handleConfirm}
                    />
                  )}
                />
              )}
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
