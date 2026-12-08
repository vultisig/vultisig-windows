import { Chain } from '@vultisig/core-chain/Chain'
import { order } from '@vultisig/lib-utils/array/order'
import { useState } from 'react'

type UseFrozenChainOrderInput<T extends { chain: Chain }> = {
  items: T[]
  isOpen: boolean
}

/**
 * Keeps a chain picker's rows in place while it is open. The order of `items`
 * is captured on the render that opens the picker and reused until it closes,
 * so a balance or price that lands in between can't move a row under the
 * pointer. The items themselves stay live, a chain that shows up while the
 * picker is open goes to the end, and the next open takes the current order.
 */
export const useFrozenChainOrder = <T extends { chain: Chain }>({
  items,
  isOpen,
}: UseFrozenChainOrderInput<T>): T[] => {
  const [frozenOrder, setFrozenOrder] = useState<Chain[] | null>(null)

  if (isOpen && !frozenOrder) {
    setFrozenOrder(items.map(({ chain }) => chain))
  } else if (!isOpen && frozenOrder) {
    setFrozenOrder(null)
  }

  if (!isOpen || !frozenOrder) {
    return items
  }

  const positions = new Map(frozenOrder.map((chain, index) => [chain, index]))

  return order(
    items,
    ({ chain }) => positions.get(chain) ?? frozenOrder.length,
    'asc'
  )
}
