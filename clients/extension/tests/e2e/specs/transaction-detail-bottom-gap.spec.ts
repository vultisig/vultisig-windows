/**
 * Guards the bottom gap of a scrolled ScreenLayout screen (#5350).
 *
 * The layout's content column shrinks to its scroll area, so once a screen
 * is taller than the popup its children overflow the column. Bottom padding
 * on the column then sat at the viewport edge instead of under the last
 * child, and Transaction Details scrolled to an end with View on Explorer
 * flush against the bottom. This test seeds a record tall enough to scroll,
 * scrolls to the end and asserts the layout's gap is still under the button.
 */

import type { BrowserContext, Page } from '@playwright/test'

import { expect, test } from '../fixtures/extension-loader'
import {
  writeChromeSessionStorage,
  writeChromeStorageMultiple,
} from '../helpers/chrome-storage'
import { createSeededVault } from '../helpers/seeded-vault'

const recordId = 'bottom-gap-record'

const screenLayoutBottomGap = 44

const viewports = [
  { width: 360, height: 600 }, // popup
  { width: 480, height: 600 }, // side panel
]

const seed = async (context: BrowserContext) => {
  const { vaultId, vault } = await createSeededVault({ name: 'Bottom Gap' })
  const address = '0x000000000000000000000000000000000000dEaD'

  await writeChromeStorageMultiple(context, {
    currentVaultId: vaultId,
    hasFinishedOnboarding: true,
    vaults: [vault],
    vaultsCoins: { [vaultId]: [] },
    // Confirmed with its fee already read, so the page polls nothing. The
    // long memo makes the screen taller than the popup.
    [`transactionHistory:${vaultId}`]: [
      {
        id: recordId,
        vaultId,
        type: 'send',
        status: 'confirmed',
        chain: 'Ethereum',
        timestamp: new Date().toISOString(),
        txHash: `0x${'ab'.repeat(32)}`,
        explorerUrl: '',
        fiatValue: '0',
        data: JSON.stringify({
          fromAddress: address,
          toAddress: address,
          amount: '0',
          token: 'ETH',
          tokenLogo: 'eth',
          decimals: 18,
          networkFee: { amount: '21000', decimals: 18, ticker: 'ETH' },
          memo: `0x095ea7b3${'0'.repeat(24)}${'ff'.repeat(80)}`,
        }),
      },
    ],
  })
  await writeChromeSessionStorage(context, 'initialView', {
    id: 'transactionDetail',
    state: { id: recordId },
  })
}

/**
 * Scrolls the button's scroll area to its end and reports how far the
 * button's bottom edge sits above the area's bottom edge.
 */
const measureGapBelowButton = (page: Page) =>
  page.getByRole('button', { name: 'View on Explorer' }).evaluate(button => {
    let area = button.parentElement
    while (area && getComputedStyle(area).overflowY !== 'auto') {
      area = area.parentElement
    }
    if (!area) return null

    area.scrollTop = area.scrollHeight

    return {
      scrolls: area.scrollHeight > area.clientHeight,
      gap: Math.round(
        area.getBoundingClientRect().bottom -
          button.getBoundingClientRect().bottom
      ),
    }
  })

for (const viewport of viewports) {
  test(`View on Explorer keeps the bottom gap when scrolled at ${viewport.width}px`, async ({
    context,
    extensionId,
  }) => {
    await seed(context)

    const page = await context.newPage()
    await page.setViewportSize(viewport)
    await page.goto(`chrome-extension://${extensionId}/index.html`)
    await expect(
      page.getByRole('button', { name: 'View on Explorer' })
    ).toBeVisible({ timeout: 30_000 })

    const measurement = await measureGapBelowButton(page)
    expect(measurement?.scrolls).toBe(true)
    expect(measurement?.gap).toBeGreaterThanOrEqual(screenLayoutBottomGap)

    await page.close()
  })
}
