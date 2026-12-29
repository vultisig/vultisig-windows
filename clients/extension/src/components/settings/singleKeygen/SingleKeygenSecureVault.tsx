import { KeygenFlow } from '@core/ui/mpc/keygen/flow/KeygenFlow'
import { KeygenPeerDiscoveryStep } from '@core/ui/mpc/keygen/peers/KeygenPeerDiscoveryStep'
import { ReshareVaultFlowProviders } from '@core/ui/mpc/keygen/reshare/ReshareVaultFlowProviders'
import { SingleKeygenActionProvider } from '@core/ui/mpc/keygen/singleKeygen/SingleKeygenActionProvider'
import { KeygenOperationProvider } from '@core/ui/mpc/keygen/state/currentKeygenOperationType'
import { StartMpcSessionFlow } from '@core/ui/mpc/session/StartMpcSessionFlow'
import { useCore } from '@core/ui/state/core'
import { StepTransition } from '@lib/ui/base/StepTransition'

/**
 * Secure-vault post-quantum keygen. Matches desktop: skip the reshare device-
 * count picker (committee size does not change) and go straight to peer
 * discovery so the existing vault signers can join the ML-DSA ceremony.
 */
export const SingleKeygenSecureVault = () => {
  const { goBack } = useCore()

  return (
    <ReshareVaultFlowProviders>
      <KeygenOperationProvider value={{ singleKeygen: true }}>
        <SingleKeygenActionProvider>
          <StepTransition
            from={({ onFinish }) => (
              <KeygenPeerDiscoveryStep onFinish={onFinish} onBack={goBack} />
            )}
            to={({ onBack }) => (
              <StartMpcSessionFlow
                value="keygen"
                render={() => <KeygenFlow onBack={onBack} />}
              />
            )}
          />
        </SingleKeygenActionProvider>
      </KeygenOperationProvider>
    </ReshareVaultFlowProviders>
  )
}
