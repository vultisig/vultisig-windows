import { KeygenOperationProvider } from '@core/ui/mpc/keygen/state/currentKeygenOperationType'
import { CurrentHexEncryptionKeyProvider } from '@core/ui/mpc/state/currentHexEncryptionKey'
import { IsInitiatingDeviceProvider } from '@core/ui/mpc/state/isInitiatingDevice'
import { IsTssBatchingProvider } from '@core/ui/mpc/state/isTssBatching'
import { MpcServerTypeProvider } from '@core/ui/mpc/state/mpcServerType'
import { MpcServiceNameProvider } from '@core/ui/mpc/state/mpcServiceName'
import { MpcSessionIdProvider } from '@core/ui/mpc/state/mpcSession'
import { useCoreViewState } from '@core/ui/navigation/hooks/useCoreViewState'
import { ChildrenProp } from '@lib/ui/props'

import { KeyImportChainsProvider } from '../keyimport/state/keyImportChains'
import { DklsInboundSequenceNoProvider } from '../reshare/state/dklsInboundSequenceNo'
import { JoinKeygenVaultProvider } from './state/keygenVault'

export const JoinKeygenProviders = ({ children }: ChildrenProp) => {
  const [{ keygenOperation, keygenMsg }] = useCoreViewState<'joinKeygen'>()

  const { sessionId, useVultisigRelay, serviceName, encryptionKeyHex } =
    keygenMsg

  const serverType = useVultisigRelay ? 'relay' : 'local'

  const keyImportChains = 'chains' in keygenMsg ? keygenMsg.chains : []

  // Joiner respects the initiator's choice carried on the QR. SingleKeygenMessage
  // has no batching path, so missing field defaults to false.
  const isTssBatch = 'isTssBatch' in keygenMsg ? keygenMsg.isTssBatch : false

  return (
    <IsInitiatingDeviceProvider value={false}>
      {/* Above the keygen operation, which holds the auto-lock for as long as
      it is mounted: the hold starts once the vault's shares are read, not
      while the flow waits for unlock or shows that they cannot be. */}
      <JoinKeygenVaultProvider>
        <IsTssBatchingProvider value={isTssBatch}>
          <MpcServiceNameProvider value={serviceName}>
            <MpcServerTypeProvider initialValue={serverType}>
              <MpcSessionIdProvider value={sessionId}>
                <KeygenOperationProvider value={keygenOperation}>
                  <CurrentHexEncryptionKeyProvider value={encryptionKeyHex}>
                    <KeyImportChainsProvider value={keyImportChains}>
                      <DklsInboundSequenceNoProvider initialValue={0}>
                        {children}
                      </DklsInboundSequenceNoProvider>
                    </KeyImportChainsProvider>
                  </CurrentHexEncryptionKeyProvider>
                </KeygenOperationProvider>
              </MpcSessionIdProvider>
            </MpcServerTypeProvider>
          </MpcServiceNameProvider>
        </IsTssBatchingProvider>
      </JoinKeygenVaultProvider>
    </IsInitiatingDeviceProvider>
  )
}
