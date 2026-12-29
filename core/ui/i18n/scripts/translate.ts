import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createTsFile } from '@lib/codegen/utils/createTsFile'
import { without } from '@vultisig/lib-utils/array/without'

import { Language, languages, primaryLanguage } from '../Language'
import { translations } from '../translations'
import { findI18nSyntaxIssues } from '../utils/i18nSyntax'
import { translateTexts } from '../utils/translateTexts'
import {
  flattenTranslationRecord,
  readTranslationRecordFromSource,
} from '../utils/translationRecords'

type RecursiveRecord = {
  [key: string]: string | RecursiveRecord
}

type ProcessTranslationsInput = {
  sourceCopy: RecursiveRecord
  targetCopy: RecursiveRecord
  fromLang: Language
  toLang: Language
  changedSourceKeys: Set<string>
}

type GetChangedSourceKeysInput = {
  sourceCopy: RecursiveRecord
}

const copyDirectory = '../locales'

const currentDirname = dirname(fileURLToPath(import.meta.url))
const workspaceRoot = path.resolve(currentDirname, '../../../..')
const sourceLocaleFilePath = 'core/ui/i18n/locales/en.ts'
const sourceChangeBaseRef = process.env.I18N_TRANSLATE_BASE_REF ?? 'HEAD'

const topLevelTranslationOverrides: Partial<
  Record<Language, Record<string, string>>
> = {
  ko: {
    // Machine translation said the UTXOs can no longer be used, not claimed.
    qbtc_claim_selection_changed:
      '선택한 UTXO 중 일부는 더 이상 청구할 수 없습니다. 선택 사항을 확인하고 다시 시도하세요.',
    // Google Translate renders "rebond" as reconnecting, which is misleading
    // on a transaction approval surface. Keep the THORChain operation name.
    signed_tx_you_are_rebonding: '재본딩 중이에요',
    signed_tx_rebonded: '재본딩됨',
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      '출금 준비됨 - "Withdraw"를 다시 보내 자금을 받으세요.',
    // Machine translation renders "quantum resistance" as physical or electrical
    // resistance. Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      '양자 내성을 위한 MLDSA-65 키를 생성합니다',
  },
  de: {
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      'Auszahlung bereit - sende erneut "Withdraw", um deine Mittel abzuholen.',
    // Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      'MLDSA-65-Schlüssel für Quantenresistenz generieren',
  },
  es: {
    // Machine translation leaves stray spaces before punctuation around placeholders.
    ton_gasless_description:
      'No se necesita GRAM: un relé paga el gas de la red y cobra en su lugar una pequeña comisión en {{ticker}}.',
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      'Retiro listo: envía "Withdraw" de nuevo para reclamar tus fondos.',
    // Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      'Genera una clave MLDSA-65 para resistencia cuántica',
  },
  hr: {
    // Machine translation leaves stray spaces before punctuation around placeholders.
    ton_gasless_description:
      'Nije potreban GRAM: relej plaća mrežni plin i umjesto toga naplaćuje malu proviziju u {{ticker}}.',
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      'Isplata spremna - pošaljite "Withdraw" ponovno kako biste preuzeli sredstva.',
    // Machine translation renders "quantum resistance" as physical or electrical
    // resistance. Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      'Generiraj MLDSA-65 ključ za kvantnu otpornost',
  },
  pt: {
    // Machine translation said the UTXOs can no longer be used, not claimed.
    qbtc_claim_selection_changed:
      'Alguns UTXOs selecionados não podem mais ser reivindicados. Revise sua seleção e tente novamente.',
    // Machine translation leaves stray spaces before punctuation around placeholders.
    ton_gasless_description:
      'Não é necessário GRAM: um relay paga o gás da rede e cobra, em vez disso, uma pequena comissão em {{ticker}}.',
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      'Saque pronto - envie "Withdraw" novamente para resgatar seus fundos.',
    // Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      'Gere uma chave MLDSA-65 para resistência quântica',
  },
  it: {
    // Machine translation picked "reclamare", which reads as complaining.
    qbtc_claim_ready: 'Pronto per la richiesta',
    // Machine translation leaves stray spaces before punctuation around placeholders.
    ton_gasless_description:
      'GRAM non è necessario: un relay paga il gas di rete e addebita invece una piccola commissione in {{ticker}}.',
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      'Prelievo pronto: invia di nuovo "Withdraw" per riscuotere i tuoi fondi.',
    // Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      'Genera una chiave MLDSA-65 per la resistenza quantistica',
  },
  nl: {
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      'Opname gereed - stuur opnieuw "Withdraw" om je tegoed te claimen.',
    // Machine translation renders "quantum resistance" as physical or electrical
    // resistance. Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      'Genereer een MLDSA-65-sleutel voor quantumbestendigheid',
  },
  ru: {
    // Machine translation described submitting an application and activating
    // tokens instead of claiming UTXOs.
    qbtc_claim_ready: 'Готово к получению',
    qbtc_claim_selection_changed:
      'Некоторые из выбранных UTXO больше недоступны для получения QBTC. Проверьте свой выбор и попробуйте снова.',
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready:
      'Вывод готов - отправьте "Withdraw" ещё раз, чтобы получить средства.',
    // Machine translation renders "quantum resistance" as physical or electrical
    // resistance. Keep the wording the string had before the key level changed.
    post_quantum_keygen_description:
      'Сгенерируйте ключ MLDSA-65 для квантовой устойчивости',
  },
  zh: {
    // Machine translation used the word for a compensation claim.
    qbtc_claim_claims_disabled: '申领功能已关闭',
    // Machine translation said the UTXOs can no longer be used, not claimed.
    qbtc_claim_selection_changed:
      '部分所选 UTXO 已无法申领。请检查您的选择并重试。',
    // "Withdraw" is the Whales pool memo; keep it untranslated.
    ton_withdrawal_ready: '提取已就绪--再次发送 "Withdraw" 以领取资金。',
    // Keep the wording the string had before the key level changed.
    post_quantum_keygen_description: '生成 MLDSA-65 密钥以抵御量子攻击',
  },
}

const isRecursiveRecord = (value: unknown): value is RecursiveRecord =>
  typeof value === 'object' && value !== null

const readGitFile = (filePath: string): string | undefined => {
  try {
    return execFileSync('git', ['show', `${sourceChangeBaseRef}:${filePath}`], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return undefined
  }
}

const getChangedSourceKeys = ({
  sourceCopy,
}: GetChangedSourceKeysInput): Set<string> => {
  const previousSource = readGitFile(sourceLocaleFilePath)
  const changedKeys = new Set<string>()

  if (!previousSource) {
    return changedKeys
  }

  const previousCopy = readTranslationRecordFromSource({
    source: previousSource,
    exportName: primaryLanguage,
    fileName: sourceLocaleFilePath,
  })
  const previousValues = flattenTranslationRecord({ record: previousCopy })
  const currentValues = flattenTranslationRecord({ record: sourceCopy })

  currentValues.forEach((value, key) => {
    if (previousValues.get(key) !== value) {
      changedKeys.add(key)
    }
  })

  return changedKeys
}

const processTranslations = async ({
  sourceCopy,
  targetCopy,
  fromLang,
  toLang,
  changedSourceKeys,
}: ProcessTranslationsInput): Promise<RecursiveRecord> => {
  const result: RecursiveRecord = { ...targetCopy }
  const pendingTexts: string[] = []
  const pendingPaths: { key: string; path: string[] }[] = []

  const traverse = (
    source: RecursiveRecord,
    target: RecursiveRecord,
    currentPath: string[] = []
  ): void => {
    Object.keys(target).forEach(key => {
      if (!(key in source)) {
        delete target[key]
      }
    })

    Object.entries(source).forEach(([key, value]) => {
      const targetValue = target[key]
      const keyPath = [...currentPath, key].join('.')

      if (typeof value === 'string') {
        if (
          changedSourceKeys.has(keyPath) ||
          typeof targetValue !== 'string' ||
          findI18nSyntaxIssues({
            key: keyPath,
            locale: toLang,
            source: value,
            target: targetValue,
          }).length > 0
        ) {
          pendingTexts.push(value)
          pendingPaths.push({ key, path: currentPath })
        }

        return
      }

      if (!isRecursiveRecord(targetValue)) {
        target[key] = {}
      }

      const nestedTarget = target[key]

      if (isRecursiveRecord(nestedTarget)) {
        traverse(value, nestedTarget, [...currentPath, key])
      }
    })
  }

  traverse(sourceCopy, result)

  if (pendingTexts.length > 0) {
    console.log(
      `Found ${pendingTexts.length} missing, invalid, or outdated translations for ${toLang}`
    )
    const translatedTexts = await translateTexts({
      texts: pendingTexts,
      from: fromLang,
      to: toLang,
    })

    pendingPaths.forEach((item, index) => {
      let current = result

      for (const pathPart of item.path) {
        if (!isRecursiveRecord(current[pathPart])) {
          current[pathPart] = {}
        }

        const next = current[pathPart]

        if (isRecursiveRecord(next)) {
          current = next
        }
      }

      current[item.key] = translatedTexts[index]
    })
  }

  Object.entries(topLevelTranslationOverrides[toLang] ?? {}).forEach(
    ([key, value]) => {
      if (typeof sourceCopy[key] !== 'string') {
        throw new Error(
          `Translation override ${toLang}.${key} has no top-level source string`
        )
      }

      result[key] = value
    }
  )

  return result
}

const sync = async () => {
  if (!process.env.GOOGLE_TRANSLATE_PROJECT_ID) {
    console.log(
      'i18n:sync skipped — GOOGLE_TRANSLATE_PROJECT_ID env var is not set'
    )
    return
  }

  const credentialsEnv = process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (!credentialsEnv) {
    console.log(
      'i18n:sync skipped — GOOGLE_APPLICATION_CREDENTIALS env var is not set'
    )
    return
  }

  const credentialsPath = path.isAbsolute(credentialsEnv)
    ? credentialsEnv
    : path.resolve(workspaceRoot, credentialsEnv)

  if (!fs.existsSync(credentialsPath)) {
    console.log(
      `i18n:sync skipped — credentials file not found at ${credentialsPath}`
    )
    return
  }

  process.env.GOOGLE_APPLICATION_CREDENTIALS = credentialsPath

  const sourceCopy = translations[primaryLanguage]
  const changedSourceKeys = getChangedSourceKeys({ sourceCopy })

  if (changedSourceKeys.size > 0) {
    console.log(
      `Found ${changedSourceKeys.size} changed English source string(s) since ${sourceChangeBaseRef}`
    )
  }

  await Promise.all(
    without(languages, primaryLanguage).map(async language => {
      const oldCopy = translations[language]
      const oldSerialized = JSON.stringify(oldCopy, null, 2)

      const result = await processTranslations({
        sourceCopy,
        targetCopy: oldCopy,
        fromLang: primaryLanguage,
        toLang: language,
        changedSourceKeys,
      })

      const newSerialized = JSON.stringify(result, null, 2)

      if (oldSerialized === newSerialized) {
        return
      }

      console.log(`Synced ${language} translations`)

      const content = `export const ${language} = ${newSerialized}`

      await createTsFile({
        directory: path.resolve(currentDirname, copyDirectory),
        fileName: language,
        content,
      })
    })
  )
}

sync().catch(error => {
  console.log(`i18n:sync failed: ${error.message}`)
  process.exitCode = 1
})
