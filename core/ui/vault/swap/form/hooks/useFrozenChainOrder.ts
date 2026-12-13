import { Chain } from '@vultisig/core-chain/Chain'
import { order } from '@vultisig/lib-utils/array/order'
import { useState } from 'react'

type UseFrozenChainOrderInput<T extends { chain: Chain }> = {
  items: T[]
  isOpen: boolean
  /**
   * Whether `items` is in its balance order yet. Until it is, the order isn't
   * captured, so a picker opened before any balance data arrives still gets
   * sorted once that data lands. Once captured, the order holds until the
   * picker closes.
   */
  isOrderReady: boolean
}

/**
 * Keeps a chain picker's rows in place while it is open. The order of `items`
 * is captured on the first render that has the picker open and the order
 * ready, and reused until the picker closes, so a balance or price that lands
 * in between can't move a row under the pointer. The items themselves stay
 * live, a chain that shows up while the picker is open goes to the end, and
 * the next open takes the current order.
 */
export const useFrozenChainOrder = <T extends { chain: Chain }>({
  items,
  isOpen,
  isOrderReady,
}: UseFrozenChainOrderInput<T>): T[] => {
  const [frozenOrder, setFrozenOrder] = useState<Chain[] | null>(null)

  if (isOpen && isOrderReady && !frozenOrder) {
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
