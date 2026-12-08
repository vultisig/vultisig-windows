import { VStack } from '@lib/ui/layout/Stack'
import { Fragment, ReactNode } from 'react'
import { Virtuoso } from 'react-virtuoso'

type SignBitcoinTransactionListProps<T> = {
  data: T[]
  label: string
  itemContent: (index: number, item: T) => ReactNode
}

export const SignBitcoinTransactionList = <T,>({
  data,
  label,
  itemContent,
}: SignBitcoinTransactionListProps<T>) => {
  if (data.length <= 100) {
    return (
      <VStack gap={8}>
        {data.map((item, index) => (
          <Fragment key={index}>{itemContent(index, item)}</Fragment>
        ))}
      </VStack>
    )
  }

  return (
    <Virtuoso
      aria-label={label}
      role="region"
      tabIndex={0}
      style={{ height: 360 }}
      data={data}
      defaultItemHeight={64}
      increaseViewportBy={200}
      itemContent={(index, item) => (
        // Padding keeps the gap inside Virtuoso's measured item height.
        // Its ResizeObserver also measures expanded transaction details.
        <VStack padding="0 0 8px">{itemContent(index, item)}</VStack>
      )}
    />
  )
}
