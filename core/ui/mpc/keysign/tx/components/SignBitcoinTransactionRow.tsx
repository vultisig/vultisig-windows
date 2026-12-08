import { UnstyledButton } from '@lib/ui/buttons/UnstyledButton'
import { borderRadiusPx } from '@lib/ui/css/borderRadius'
import { CollapsableStateIndicator } from '@lib/ui/layout/CollapsableStateIndicator'
import { HStack, VStack } from '@lib/ui/layout/Stack'
import { Text } from '@lib/ui/text'
import { MiddleTruncate } from '@lib/ui/truncate'
import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { formatUnits } from 'ethers'
import { ReactNode, useId, useState } from 'react'
import styled from 'styled-components'

type SignBitcoinTransactionRowProps = {
  index: number
  label: string
  amount: bigint
  children?: ReactNode
  details: ReactNode
}

const RowButton = styled(UnstyledButton)`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) max-content auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  text-align: left;
`

export const SignBitcoinTransactionRow = ({
  index,
  label,
  amount,
  children,
  details,
}: SignBitcoinTransactionRowProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const detailsId = useId()
  const { decimals, ticker } = chainFeeCoin[Chain.Bitcoin]

  return (
    <VStack
      bgColor="background"
      gap={8}
      padding={12}
      radius={borderRadiusPx.sm}
    >
      <RowButton
        aria-expanded={isOpen}
        aria-controls={detailsId}
        aria-label={`#${index} ${label}, ${formatUnits(amount, decimals)} ${ticker}`}
        onClick={() => setIsOpen(!isOpen)}
        title={label}
      >
        <Text as="span" color="shy" size={12}>
          #{index}
        </Text>
        <MiddleTruncate text={label} size={12} width="100%" />
        <Text
          as="span"
          color={amount < 0n ? 'danger' : 'regular'}
          size={14}
          weight={500}
        >
          {formatUnits(amount, decimals)} {ticker}
        </Text>
        <HStack alignItems="center">
          <CollapsableStateIndicator isOpen={isOpen} />
        </HStack>
      </RowButton>
      {children}
      {isOpen ? (
        <VStack id={detailsId} gap={8} style={{ overflowWrap: 'anywhere' }}>
          {details}
        </VStack>
      ) : null}
    </VStack>
  )
}
