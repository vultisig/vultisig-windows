import { HStack, VStack } from '@lib/ui/layout/Stack'
import { Panel } from '@lib/ui/panel/Panel'
import { WarningBlock } from '@lib/ui/status/WarningBlock'
import { Text } from '@lib/ui/text'
import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { SignBitcoin } from '@vultisig/core-mpc/types/vultisig/keysign/v1/wasm_execute_contract_payload_pb'
import { hexToBytes } from '@vultisig/lib-utils/hexToBytes'
import { address, networks } from 'bitcoinjs-lib'
import { formatUnits } from 'ethers'
import { useTranslation } from 'react-i18next'

import { SignBitcoinTransactionList } from './SignBitcoinTransactionList'
import { SignBitcoinTransactionRow } from './SignBitcoinTransactionRow'

const readOutputAddress = (scriptPubKey: string): string | undefined => {
  if (!/^(?:[0-9a-f]{2})+$/i.test(scriptPubKey)) return undefined
  try {
    const script = hexToBytes(scriptPubKey)
    // Displaying an existing P2TR witness program needs only Bech32m encoding,
    // not the ECC initialization bitcoinjs uses when constructing Taproot keys.
    if (script.length === 34 && script[0] === 0x51 && script[1] === 0x20) {
      return address.toBech32(script.subarray(2), 1, networks.bitcoin.bech32)
    }
    return address.fromOutputScript(script, networks.bitcoin)
  } catch {
    return undefined
  }
}

/** Review every signed output, including change, duplicates and data outputs. */
export const SignBitcoinDisplay = ({
  signBitcoin,
}: {
  signBitcoin: SignBitcoin
}) => {
  const { t } = useTranslation()
  const { decimals, ticker } = chainFeeCoin[Chain.Bitcoin]
  const outputs = signBitcoin.outputs.map(output => ({
    ...output,
    // The address and isChange fields are display metadata. The script is
    // what the signature commits to, so derive the destination from it and
    // never use a change flag to hide an output.
    destination: readOutputAddress(output.scriptPubKey),
  }))
  const fee =
    signBitcoin.inputs.length > 0
      ? signBitcoin.inputs.reduce((total, input) => total + input.amount, 0n) -
        outputs.reduce((total, output) => total + output.amount, 0n)
      : undefined

  return (
    <VStack gap={12}>
      <Text color="shy" size={14} weight={500}>
        {t('transaction_details')} (PSBT)
      </Text>
      {outputs.length === 0 ||
      outputs.some(output => !output.destination) ||
      (fee !== undefined && fee < 0n) ? (
        <WarningBlock>{t('transaction_not_fully_summarized')}</WarningBlock>
      ) : null}
      <Panel>
        <VStack gap={20}>
          <VStack gap={8}>
            <Text size={14} weight={500}>
              {t('transaction_inputs')} ({signBitcoin.inputs.length})
            </Text>
            <SignBitcoinTransactionList
              data={signBitcoin.inputs}
              label={t('transaction_inputs')}
              itemContent={(index, input) => (
                <SignBitcoinTransactionRow
                  key={index}
                  index={index}
                  label={`${input.hash}:${input.index}`}
                  amount={input.amount}
                  details={
                    <Text family="mono" size={12}>
                      {input.hash}:{input.index}
                    </Text>
                  }
                >
                  <HStack gap={8} wrap="wrap">
                    <Text as="span" color="shy" size={10}>
                      {input.scriptType.toUpperCase()}
                    </Text>
                    {input.isOurs ? (
                      <Text as="span" color="success" size={10}>
                        {t('bitcoin_input_signing')}
                      </Text>
                    ) : null}
                  </HStack>
                </SignBitcoinTransactionRow>
              )}
            />
          </VStack>
          <VStack gap={8}>
            <Text size={14} weight={500}>
              {t('transaction_outputs')} ({outputs.length})
            </Text>
            <SignBitcoinTransactionList
              data={outputs}
              label={t('transaction_outputs')}
              itemContent={(index, output) => (
                <SignBitcoinTransactionRow
                  key={index}
                  index={index}
                  label={
                    output.destination ?? (output.scriptPubKey || t('unknown'))
                  }
                  amount={output.amount}
                  details={
                    <>
                      {output.destination ? (
                        <VStack gap={4}>
                          <Text color="shy" size={12}>
                            {t('destination_address')}
                          </Text>
                          <Text size={12}>{output.destination}</Text>
                        </VStack>
                      ) : null}
                      <VStack gap={4}>
                        <Text color="shy" size={12}>
                          {t('output_script')}
                        </Text>
                        <Text family="mono" size={12}>
                          {output.scriptPubKey || t('unknown')}
                        </Text>
                      </VStack>
                    </>
                  }
                />
              )}
            />
          </VStack>
          <HStack justifyContent="space-between" alignItems="center" gap={8}>
            <Text color="shy" size={14}>
              {t('network_fee')}
            </Text>
            <Text
              color={fee !== undefined && fee < 0n ? 'danger' : 'regular'}
              size={14}
            >
              {fee === undefined
                ? t('unknown')
                : `${formatUnits(fee, decimals)} ${ticker}`}
            </Text>
          </HStack>
        </VStack>
      </Panel>
    </VStack>
  )
}
