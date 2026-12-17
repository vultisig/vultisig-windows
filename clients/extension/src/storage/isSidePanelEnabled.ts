import { getStorageValue } from '@lib/extension/storage/get'
import { setStorageValue } from '@lib/extension/storage/set'
import { useRefetchQueries } from '@lib/ui/query/hooks/useRefetchQueries'
import { useMutation, useQuery } from '@tanstack/react-query'

export const isSidePanelEnabledStorageKey = 'isSidePanelEnabled'
const queryKey = [isSidePanelEnabledStorageKey]

const setIsSidePanelEnabled = async (
  isSidePanelEnabled: boolean
): Promise<void> => {
  await setStorageValue<boolean>(
    isSidePanelEnabledStorageKey,
    isSidePanelEnabled
  )
}

export const getIsSidePanelEnabled = async (): Promise<boolean> => {
  return getStorageValue<boolean>(isSidePanelEnabledStorageKey, false)
}

export const useIsSidePanelEnabledQuery = () => {
  return useQuery({
    queryKey,
    queryFn: getIsSidePanelEnabled,
  })
}

export const useSetIsSidePanelEnabledMutation = () => {
  const refetch = useRefetchQueries()

  return useMutation({
    mutationFn: async (enabled: boolean) => {
      await setIsSidePanelEnabled(enabled)
      return enabled
    },
    onSuccess: async () => {
      await refetch(queryKey)
    },
  })
}
