type TranslationRecord = { [key: string]: string | TranslationRecord }
type GetPluralTranslationSourceInput = {
  source: TranslationRecord
  locale: string
}

/** Preserve and generate the target locale's plural forms beside English one/other. */
export const getPluralTranslationSource = ({
  source,
  locale,
}: GetPluralTranslationSourceInput): TranslationRecord => {
  const result: TranslationRecord = {}
  const categories = new Intl.PluralRules(locale).resolvedOptions()
    .pluralCategories
  Object.entries(source).forEach(([key, value]) => {
    result[key] =
      typeof value === 'string'
        ? value
        : getPluralTranslationSource({ source: value, locale })
    if (typeof value !== 'string' || !key.endsWith('_other')) return
    categories.forEach(category => {
      const variant = `${key.slice(0, -6)}_${category}`
      if (!(variant in source)) result[variant] = value
    })
  })
  return result
}
