/**
 * Onboarding E2E Tests
 *
 * Tests for the initial onboarding experience on a fresh extension.
 *
 * Actual UI flow:
 * 1. Loading/splash screen (shows just logo)
 * 2. OnboardingPage - Shows "vultisig" logo/text, onboarding slides, Next/Skip buttons
 *    OR
 * 2. NewVaultPage - Shows "vultisig" logo, Scan QR, Import, Create new Vault buttons (if onboarding completed)
 * 3. SetupVaultPage - Shows device count picker, Get Started button
 */

import { expect, test } from '../fixtures/extension-loader'
import { OnboardingPage } from '../page-objects/OnboardingPage.po'

// Helper to wait for extension UI to fully load (past splash screen)
async function waitForExtensionReady(
  page: import('@playwright/test').Page,
  timeout = 15_000
): Promise<void> {
  // Wait for either:
  // - A button to appear (Next, Skip, Import, Scan QR)
  // - Text content like "Vultisig" with buttons
  await page.waitForFunction(
    () => {
      const buttons = document.querySelectorAll('button')
      // Extension is ready when we have at least one button visible
      return (
        buttons.length > 0 &&
        Array.from(buttons).some(b => b.offsetParent !== null)
      )
    },
    { timeout }
  )
}

test.describe('Onboarding Flow', () => {
  test('fresh extension shows onboarding or new vault page', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage()
    const onboardingPage = new OnboardingPage(page, extensionId)

    await onboardingPage.goto()

    // Wait for extension to fully load past splash screen
    await waitForExtensionReady(page)

    // Should show vultisig branding
    const vultisigText = page.getByText(/vultisig/i).first()
    await expect(vultisigText).toBeVisible({ timeout: 10_000 })

    await page.close()
  })

  test('can navigate through onboarding with Next or Skip', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage()
    const onboardingPage = new OnboardingPage(page, extensionId)

    await onboardingPage.goto()

    // Wait for extension to fully load
    await waitForExtensionReady(page)

    // Look for navigation buttons (Next or Skip or Import)
    const nextButton = page.getByRole('button', { name: /next/i }).first()
    const skipButton = page.getByRole('button', { name: /skip/i }).first()
    const importButton = page.getByRole('button', { name: /import/i }).first()

    // Should have at least one navigation option
    const hasNext = await nextButton.isVisible().catch(() => false)
    const hasSkip = await skipButton.isVisible().catch(() => false)
    const hasImport = await importButton.isVisible().catch(() => false)

    expect(hasNext || hasSkip || hasImport).toBe(true)

    await page.close()
  })

  test('NewVaultPage shows vault creation options', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage()
    const onboardingPage = new OnboardingPage(page, extensionId)

    await onboardingPage.goto()

    // Wait for extension to fully load
    await waitForExtensionReady(page)

    // Skip onboarding if we're on onboarding page (has Skip button)
    const skipButton = page.getByRole('button', { name: /skip/i })
    if (await skipButton.isVisible().catch(() => false)) {
      await skipButton.click()
      await page.waitForTimeout(500)
      await waitForExtensionReady(page)
    }

    // Now should be on NewVaultPage with these options:
    // - "Scan QR" button
    // - "Import" button
    // - "Create new Vault" button

    const options = await onboardingPage.getVaultTypeOptions()

    // Should have at least one option available
    expect(options.length).toBeGreaterThanOrEqual(1)

    await page.close()
  })

  test('device count plus and minus controls select a two-device vault', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage()
    await page.setViewportSize({ width: 360, height: 600 })
    const onboardingPage = new OnboardingPage(page, extensionId)

    await onboardingPage.goto()
    await waitForExtensionReady(page)
    await onboardingPage.completeOnboarding()
    await onboardingPage.navigateToSetupVault()

    const picker = page.getByTestId('device-count-picker')
    const minus = page.getByTestId('device-count-minus')
    const plus = page.getByTestId('device-count-plus')

    await expect(picker).toHaveAttribute('data-selection-ready', 'true')
    await expect(picker).toHaveAttribute('data-selection-index', '0')
    await expect(minus).toBeDisabled()

    await plus.click()
    await expect(picker).toHaveAttribute('data-selection-index', '1')

    await minus.click()
    await expect(picker).toHaveAttribute('data-selection-index', '0')

    await plus.click()
    await expect(picker).toHaveAttribute('data-selection-index', '1')

    await page
      .getByRole('button', { name: /get.*started/i })
      .first()
      .click()
    const overview = page.getByTestId('vault-setup-overview-content')
    await expect(overview).toContainText('Secure Vault')
    await expect(overview).toContainText(/2-device vault/i)

    await page.close()
  })

  for (const viewport of [
    { width: 400, height: 600 },
    { width: 320, height: 480 },
  ]) {
    test(`device count slider drag selects a four-device vault at ${viewport.width}x${viewport.height}`, async ({
      context,
      extensionId,
    }) => {
      const page = await context.newPage()
      await page.setViewportSize(viewport)
      const onboardingPage = new OnboardingPage(page, extensionId)

      await onboardingPage.goto()
      await waitForExtensionReady(page)
      await onboardingPage.completeOnboarding()
      await onboardingPage.navigateToSetupVault()

      const picker = page.getByTestId('device-count-picker')
      const slider = page.getByTestId('device-count-slider')
      const thumb = page.getByTestId('device-count-slider-thumb')

      await expect(picker).toHaveAttribute('data-selection-ready', 'true')
      await expect(picker).toHaveAttribute('data-selection-index', '0')

      const sliderBounds = await slider.boundingBox()
      const thumbBounds = await thumb.boundingBox()
      expect(sliderBounds).not.toBeNull()
      expect(thumbBounds).not.toBeNull()

      if (!sliderBounds || !thumbBounds) {
        throw new Error('Device-count slider or thumb is unavailable')
      }

      const startX = thumbBounds.x + thumbBounds.width / 2
      const startY = thumbBounds.y + thumbBounds.height / 2
      const endX = sliderBounds.x + sliderBounds.width - thumbBounds.width / 2

      await page.mouse.move(startX, startY)
      await page.mouse.down()
      await page.mouse.move(
        endX,
        Math.min(viewport.height - 20, startY + 120),
        { steps: 6 }
      )
      await page.mouse.up()

      await expect(picker).toHaveAttribute('data-selection-index', '3')

      const afterThumbBounds = await thumb.boundingBox()
      expect(afterThumbBounds).not.toBeNull()
      if (!afterThumbBounds) {
        throw new Error('Device-count slider thumb missing after drag')
      }
      expect(afterThumbBounds.x).toBeGreaterThan(thumbBounds.x)
      expect(Math.abs(afterThumbBounds.y - thumbBounds.y)).toBeLessThanOrEqual(
        1
      )
      await expect(picker.getByText(/maximum security/i)).toBeVisible()

      if (viewport.height >= 600) {
        const pickerBounds = await picker.boundingBox()
        const footerBounds = await page.locator('footer').boundingBox()
        expect(pickerBounds).not.toBeNull()
        expect(footerBounds).not.toBeNull()
        if (pickerBounds && footerBounds) {
          expect(pickerBounds.y + pickerBounds.height).toBeLessThanOrEqual(
            footerBounds.y
          )
        }
      }

      await page
        .getByRole('button', { name: /get.*started/i })
        .first()
        .click()
      await expect(
        page.getByTestId('vault-setup-overview-content')
      ).toContainText(/4\+-device vault/i)

      await page.close()
    })
  }
})
