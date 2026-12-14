import { VStack } from '@lib/ui/layout/Stack'
import { Fragment, ReactNode } from 'react'
import { Virtuoso } from 'react-virtuoso'

export const SolanaReviewList = <T,>({
  data,
  renderItem,
}: {
  data: T[]
  renderItem: (item: T, index: number) => ReactNode
}) =>
  data.length <= 100 ? (
    <VStack gap={12}>
      {data.map((item, index) => (
        <Fragment key={index}>{renderItem(item, index)}</Fragment>
      ))}
    </VStack>
  ) : (
    <Virtuoso
      style={{ height: 480 }}
      data={data}
      increaseViewportBy={200}
      itemContent={(index, item) => (
        <VStack padding="0 0 12px">{renderItem(item, index)}</VStack>
      )}
    />
  )
