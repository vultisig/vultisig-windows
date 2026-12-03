import {
  SerializedTransactionRecord,
  TransactionRecord,
} from '@core/ui/transaction-history/core'
import { normalizeTransactionRecord } from '@core/ui/transaction-history/record/normalizeTransactionRecord'
import { useCurrentVault } from '@core/ui/vault/state/currentVault'
import { useRefetchQueries } from '@lib/ui/query/hooks/useRefetchQueries'
import { noRefetchQueryOptions } from '@lib/ui/query/utils/options'
import { useMutation, useQuery } from '@tanstack/react-query'
import { getVaultId } from '@vultisig/core-mpc/vault/Vault'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { attempt } from '@vultisig/lib-utils/attempt'

import { useCore } from '../state/core'
import { StorageKey } from './StorageKey'

export const initialTransactionRecords: SerializedTransactionRecord[] = []

type GetTransactionRecordsFunction = (
  vaultId: string
) => Promise<SerializedTransactionRecord[]>

type SaveTransactionRecordFunction = (
  record: SerializedTransactionRecord
) => Promise<void>

type UpdateTransactionRecordFunction = (
  record: SerializedTransactionRecord
) => Promise<void>

export type TransactionHistoryStorage = {
  getTransactionRecords: GetTransactionRecordsFunction
  saveTransactionRecord: SaveTransactionRecordFunction
  updateTransactionRecord: UpdateTransactionRecordFunction
}

const deserializeRecord = (
  record: SerializedTransactionRecord
): TransactionRecord => {
  const { data: parsedData, error } = attempt(() => JSON.parse(record.data))
  if (error) {
    throw new Error(`Failed to parse transaction data for record ${record.id}`)
  }

  return normalizeTransactionRecord({
    ...record,
    data: parsedData,
  } as TransactionRecord)
}

const serializeRecord = (
  record: TransactionRecord
): SerializedTransactionRecord => ({
  ...record,
  data: JSON.stringify(record.data),
})

export const useTransactionRecordsQuery = () => {
  const { getTransactionRecords } = useCore()
  const vault = useCurrentVault()
  const vaultId = getVaultId(vault)

  return useQuery({
    queryKey: [StorageKey.transactionHistory, vaultId],
    queryFn: async () => {
      const records = await getTransactionRecords(vaultId)
      return records.map(deserializeRecord)
    },
    ...noRefetchQueryOptions,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  })
}

export const useTransactionRecords = () => {
  const { data } = useTransactionRecordsQuery()

  return shouldBePresent(data, 'transaction records')
}

/**
 * Reads one record straight from storage, past the query cache, so a caller
 * that computed an update from an older snapshot can see what is stored now
 * before writing over it. Resolves to undefined when no record has that id.
 */
export const useGetStoredTransactionRecord = () => {
  const { getTransactionRecords } = useCore()
  const vaultId = getVaultId(useCurrentVault())

  return async (id: string): Promise<TransactionRecord | undefined> => {
    const records = await getTransactionRecords(vaultId)
    const record = records.find(stored => stored.id === id)

    return record ? deserializeRecord(record) : undefined
  }
}

export const useSaveTransactionRecordMutation = () => {
  const { saveTransactionRecord } = useCore()
  const vault = useCurrentVault()
  const vaultId = getVaultId(vault)
  const refetchQueries = useRefetchQueries()

  return useMutation({
    mutationFn: async (record: TransactionRecord) => {
      await saveTransactionRecord(serializeRecord(record))
      await refetchQueries([StorageKey.transactionHistory, vaultId])
    },
  })
}

export const useUpdateTransactionRecordMutation = () => {
  const { updateTransactionRecord } = useCore()
  const vault = useCurrentVault()
  const vaultId = getVaultId(vault)
  const refetchQueries = useRefetchQueries()

  return useMutation({
    mutationFn: async (record: TransactionRecord) => {
      await updateTransactionRecord(serializeRecord(record))
      await refetchQueries([StorageKey.transactionHistory, vaultId])
    },
  })
}
