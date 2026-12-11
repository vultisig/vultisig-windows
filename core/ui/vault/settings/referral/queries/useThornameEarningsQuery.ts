import { noRefetchQueryOptions } from '@lib/ui/query/utils/options'
import { useQuery } from '@tanstack/react-query'

import { getThornameEarnings } from '../services/getThornameEarnings'
import { NameDetails } from '../services/getUserThorchainNameDetails'

export const useThornameEarningsQuery = ({
  name,
  preferred_asset,
}: Pick<NameDetails, 'name' | 'preferred_asset'>) =>
  useQuery({
    queryKey: ['thorname-earnings', name, preferred_asset],
    enabled: !!name,
    queryFn: () => getThornameEarnings({ name, preferred_asset }),
    retry: false,
    ...noRefetchQueryOptions,
  })
