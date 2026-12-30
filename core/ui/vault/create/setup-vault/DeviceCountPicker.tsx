import { ReshareAppStoreIcon } from '@core/ui/mpc/keygen/reshare/ReshareAppStoreIcon'
import { ReshareThresholdBoltIcon } from '@core/ui/mpc/keygen/reshare/ReshareThresholdBoltIcon'
import { DeviceSelectionTip } from '@core/ui/vault/create/setup-vault/DeviceSelectionTip'
import { Button } from '@lib/ui/buttons/Button'
import { borderRadius, borderRadiusPx } from '@lib/ui/css/borderRadius'
import { DevicesIcon } from '@lib/ui/icons/DevicesIcon'
import { LaptopIcon } from '@lib/ui/icons/LaptopIcon'
import { LaptopMobileIcon } from '@lib/ui/icons/LaptopMobileIcon'
import { LockClosedIcon } from '@lib/ui/icons/LockClosedIcon'
import { PlusIcon } from '@lib/ui/icons/PlusIcon'
import { ShieldCheckIcon } from '@lib/ui/icons/ShieldCheckIcon'
import { ShieldFilledIcon } from '@lib/ui/icons/ShieldFilledIcon'
import { ShieldIcon } from '@lib/ui/icons/ShieldIcon'
import { ScreenLayout } from '@lib/ui/layout/ScreenLayout/ScreenLayout'
import { HStack, VStack } from '@lib/ui/layout/Stack'
import { Text } from '@lib/ui/text'
import { getColor } from '@lib/ui/theme/getters'
import { KeyboardEvent, PointerEvent, ReactNode, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import styled from 'styled-components'

const maxDeviceSelectionIndex = 3
const recommendedDeviceIndex = 2
const thumbDiameterPx = 28
const thumbRadiusPx = thumbDiameterPx / 2

const clampDeviceIndex = (value: number) =>
  Math.min(Math.max(0, Math.round(value)), maxDeviceSelectionIndex)

const triggerHapticFeedback = () => {
  if ('vibrate' in navigator) {
    navigator.vibrate(10)
  }
}

const deviceOptions = [
  {
    countLabel: '1',
    headerIcon: LaptopIcon,
    cardIcon: ReshareThresholdBoltIcon,
    titleKey: 'deviceCountPicker.fastTitle',
    descriptionKey: 'deviceCountPicker.fastDescription',
    showPluginStoreStrip: true,
  },
  {
    countLabel: '2',
    headerIcon: LaptopMobileIcon,
    cardIcon: ShieldIcon,
    titleKey: 'deviceCountPicker.twoDevicesTitle',
    descriptionKey: 'deviceCountPicker.twoDevicesDescription',
    showPluginStoreStrip: false,
  },
  {
    countLabel: '3',
    headerIcon: DevicesIcon,
    cardIcon: ShieldCheckIcon,
    titleKey: 'deviceCountPicker.threeDevicesTitle',
    descriptionKey: 'deviceCountPicker.threeDevicesDescription',
    showPluginStoreStrip: false,
  },
  {
    countLabel: '4+',
    headerIcon: DevicesIcon,
    cardIcon: LockClosedIcon,
    titleKey: 'deviceCountPicker.fourPlusTitle',
    descriptionKey: 'deviceCountPicker.fourPlusDescription',
    showPluginStoreStrip: false,
  },
] as const

const MinusGlyph = () => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M5 10H15"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
)

const GradientWrapper = styled.div`
  position: relative;
  height: 100%;
  overflow: hidden;
`

// eslint-disable-next-line local/no-hardcoded-border-radius -- a non-square decorative element: 50% is an ellipse, the pill token would clamp it to a stadium
const TopGradient = styled.div`
  position: absolute;
  z-index: 0;
  top: -200px;
  left: 50%;
  transform: translateX(-50%);
  width: 600px;
  height: 500px;
  /* A decorative radial glow, not a surface: 600x500 means 50% is an
     ellipse and the pill token would clamp it to a stadium. */
  border-radius: 50%;
  background: radial-gradient(
    50% 50% at 50% 50%,
    rgba(72, 121, 253, 0.5) 0%,
    rgba(2, 18, 43, 0) 100%
  );
  pointer-events: none;
`

const PickerContainer = styled(VStack)`
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 360px;
  padding-top: clamp(0px, calc(10vh - 60px), 48px);
  align-items: center;
  gap: 14px;
`

const HeaderIconBadge = styled.div`
  color: ${getColor('primary')};
  font-size: 32px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
`

const StepperRow = styled(HStack)`
  width: 100%;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
`

const StepperButton = styled.button`
  width: 52px;
  height: 36px;
  ${borderRadius.pill};
  border: 1px solid ${getColor('mistExtra')};
  background: ${getColor('foregroundExtra')};
  color: ${getColor('contrast')};
  font-size: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid ${getColor('primary')};
    outline-offset: 2px;
  }
`

const SliderSection = styled(VStack)`
  width: 100%;
  gap: 6px;
`

const SliderTrackHitArea = styled.div`
  position: relative;
  width: 100%;
  height: ${thumbDiameterPx}px;
  display: flex;
  align-items: center;
  touch-action: none;
  cursor: pointer;
  user-select: none;

  &:focus-visible {
    outline: 2px solid ${getColor('primary')};
    outline-offset: 4px;
    ${borderRadius.pill};
  }
`

const SliderRail = styled.div`
  position: relative;
  width: 100%;
  height: 8px;
  ${borderRadius.pill};
  background: linear-gradient(90deg, #33e6bf 0%, #2155df 100%);
`

const RecommendedDot = styled.span`
  position: absolute;
  top: 50%;
  left: calc(
    ${thumbRadiusPx}px + (100% - ${thumbDiameterPx}px) *
      ${recommendedDeviceIndex / maxDeviceSelectionIndex}
  );
  transform: translate(-50%, -50%);
  width: 5px;
  height: 5px;
  ${borderRadius.pill};
  background: ${getColor('contrast')};
  pointer-events: none;
`

const SliderThumb = styled.div<{ $ratio: number }>`
  position: absolute;
  top: 50%;
  left: calc(
    ${thumbRadiusPx}px + (100% - ${thumbDiameterPx}px) *
      ${({ $ratio }) => $ratio}
  );
  transform: translate(-50%, -50%);
  width: ${thumbDiameterPx}px;
  height: ${thumbDiameterPx}px;
  ${borderRadius.pill};
  background: ${getColor('contrast')};
  color: ${getColor('background')};
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
`

const RecommendedLabelRow = styled.div`
  position: relative;
  width: 100%;
  height: 18px;
`

const RecommendedLabel = styled(Text)`
  position: absolute;
  top: 0;
  left: calc(
    ${thumbRadiusPx}px + (100% - ${thumbDiameterPx}px) *
      ${recommendedDeviceIndex / maxDeviceSelectionIndex}
  );
  transform: translateX(-50%);
  white-space: nowrap;
`

const DescriptionWrapper = styled.div`
  position: relative;
  width: 100%;
`

const DescriptionCard = styled.div`
  position: relative;
  z-index: 1;
  background: ${getColor('background')};
  border: 1px solid ${getColor('foregroundExtra')};
  ${borderRadius.xl};
  padding: 16px 20px;
`

const CardIconBadge = styled.div`
  align-items: center;
  background: ${getColor('background')};
  border: 1px solid ${getColor('mistExtra')};
  ${borderRadius.pill};
  color: ${getColor('info')};
  display: flex;
  flex-shrink: 0;
  height: 28px;
  justify-content: center;
  width: 28px;
`

const StoreStrip = styled(HStack)`
  position: relative;
  z-index: 0;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: -18px;
  padding: 26px 20px 10px;
  background: ${getColor('foreground')};
  border-radius: 0 0 ${borderRadiusPx.xl}px ${borderRadiusPx.xl}px;
`

type DeviceCountPickerProps = {
  onBack: () => void
  onSubmit: (selectedDeviceCount: number) => void
  /** Initial slider index (0 = 1 device, 3 = 4+ devices). */
  initialIndex?: number
  /** Lowest slider index that may be submitted; below it the CTA is disabled. */
  minSelectableIndex?: number
  submitText?: ReactNode
  /** CTA label shown (disabled) while the selection is below `minSelectableIndex`. */
  belowMinSubmitText?: ReactNode
  /**
   * Rendered below the slider while the selection is below
   * `minSelectableIndex` (receives the current slider index) for the
   * "Threshold not met" card.
   */
  renderBelowMin?: (selectedDeviceCount: number) => ReactNode
}

type DeviceCountSliderProps = {
  selectedDeviceCount: number
  countLabel: string
  showRecommendedDot: boolean
  showRecommendedLabel: boolean
  onSelect: (next: number) => void
}

const DeviceCountSlider = ({
  selectedDeviceCount,
  countLabel,
  showRecommendedDot,
  showRecommendedLabel,
  onSelect,
}: DeviceCountSliderProps) => {
  const { t } = useTranslation()
  const trackRef = useRef<HTMLDivElement>(null)
  const activePointerIdRef = useRef<number | null>(null)

  const indexFromPointer = (clientX: number) => {
    const bounds = trackRef.current?.getBoundingClientRect()
    if (!bounds) return selectedDeviceCount
    const usableWidth = Math.max(1, bounds.width - thumbDiameterPx)
    const ratio = (clientX - (bounds.left + thumbRadiusPx)) / usableWidth
    return clampDeviceIndex(ratio * maxDeviceSelectionIndex)
  }

  const clearActivePointer = (pointerId: number) => {
    if (activePointerIdRef.current === pointerId) {
      activePointerIdRef.current = null
    }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null || event.button !== 0) return
    activePointerIdRef.current = event.pointerId
    onSelect(indexFromPointer(event.clientX))
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return
    onSelect(indexFromPointer(event.clientX))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      onSelect(selectedDeviceCount - 1)
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      onSelect(selectedDeviceCount + 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      onSelect(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      onSelect(maxDeviceSelectionIndex)
    }
  }

  return (
    <SliderSection>
      <SliderTrackHitArea
        ref={trackRef}
        role="slider"
        tabIndex={0}
        data-testid="device-count-slider"
        aria-label={t('deviceCountPicker.title')}
        aria-valuemin={0}
        aria-valuemax={maxDeviceSelectionIndex}
        aria-valuenow={selectedDeviceCount}
        aria-valuetext={countLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={event => clearActivePointer(event.pointerId)}
        onPointerCancel={event => clearActivePointer(event.pointerId)}
        onLostPointerCapture={event => clearActivePointer(event.pointerId)}
        onKeyDown={handleKeyDown}
      >
        <SliderRail>
          {showRecommendedDot ? (
            <RecommendedDot data-testid="device-count-recommended-dot" />
          ) : null}
        </SliderRail>
        <SliderThumb
          data-testid="device-count-slider-thumb"
          $ratio={selectedDeviceCount / maxDeviceSelectionIndex}
        >
          <ShieldFilledIcon style={{ fontSize: 14 }} />
        </SliderThumb>
      </SliderTrackHitArea>
      {showRecommendedLabel && (
        <RecommendedLabelRow>
          <RecommendedLabel size={11} weight={500} color="shy">
            {t('deviceCountPicker.recommended')}
          </RecommendedLabel>
        </RecommendedLabelRow>
      )}
    </SliderSection>
  )
}

type DeviceOptionCardProps = {
  option: (typeof deviceOptions)[number]
}

const DeviceOptionCard = ({ option }: DeviceOptionCardProps) => {
  const { t } = useTranslation()
  const CardIcon = option.cardIcon

  return (
    <DescriptionWrapper>
      <DescriptionCard>
        <HStack gap={12} alignItems="flex-start">
          <CardIconBadge>
            <CardIcon style={{ fontSize: 14 }} />
          </CardIconBadge>
          <VStack gap={4}>
            <Text color="contrast" size={15} weight={500}>
              {t(option.titleKey)}
            </Text>
            <Text color="shy" size={13} weight={500}>
              <Trans
                i18nKey={option.descriptionKey}
                components={{
                  w: <Text as="span" color="contrast" />,
                }}
              />
            </Text>
          </VStack>
        </HStack>
      </DescriptionCard>
      {option.showPluginStoreStrip ? (
        <StoreStrip>
          <ReshareAppStoreIcon style={{ fontSize: 16 }} />
          <Text color="contrast" size={13} weight={500}>
            {t('plugin_store_compatible')}
          </Text>
        </StoreStrip>
      ) : null}
    </DescriptionWrapper>
  )
}

/**
 * Interactive vault device-count selector shared by Create Vault and Reshare.
 */
export const DeviceCountPicker = ({
  onBack,
  onSubmit,
  initialIndex = 0,
  minSelectableIndex = 0,
  submitText,
  belowMinSubmitText,
  renderBelowMin,
}: DeviceCountPickerProps) => {
  const { t } = useTranslation()
  const [selectedDeviceCount, setSelectedDeviceCount] = useState(() =>
    clampDeviceIndex(initialIndex)
  )
  const selectedIndexRef = useRef(selectedDeviceCount)

  const selectIndex = (next: number) => {
    const clamped = clampDeviceIndex(next)
    if (selectedIndexRef.current !== clamped) {
      selectedIndexRef.current = clamped
      triggerHapticFeedback()
      setSelectedDeviceCount(clamped)
    }
  }

  const option = deviceOptions[selectedDeviceCount]
  const HeaderIcon = option.headerIcon
  const isBelowMin = selectedDeviceCount < minSelectableIndex
  const canRecommendThreeDevices = minSelectableIndex <= recommendedDeviceIndex

  return (
    <GradientWrapper>
      <TopGradient />
      <ScreenLayout
        onBack={onBack}
        footer={
          <VStack gap={16} fullWidth alignItems="center">
            <DeviceSelectionTip />
            <Button
              onClick={() => onSubmit(selectedDeviceCount)}
              disabled={isBelowMin}
              style={{ width: '100%' }}
            >
              {isBelowMin && belowMinSubmitText
                ? belowMinSubmitText
                : (submitText ?? t('get_started'))}
            </Button>
          </VStack>
        }
      >
        <VStack flexGrow alignItems="center">
          <PickerContainer
            data-testid="device-count-picker"
            data-selection-ready="true"
            data-selection-index={selectedDeviceCount}
          >
            <VStack alignItems="center" gap={12}>
              <HeaderIconBadge>
                <HeaderIcon />
              </HeaderIconBadge>
              <Text
                as="h1"
                size={22}
                weight={500}
                color="contrast"
                centerHorizontally
                style={{ maxWidth: 240 }}
              >
                {t('deviceCountPicker.title')}
              </Text>
            </VStack>

            <StepperRow>
              <StepperButton
                type="button"
                data-testid="device-count-minus"
                aria-label={t('deviceCountPicker.decrease')}
                disabled={selectedDeviceCount === 0}
                onClick={() => selectIndex(selectedDeviceCount - 1)}
              >
                <MinusGlyph />
              </StepperButton>
              <Text
                size={36}
                weight={600}
                color="contrast"
                role="status"
                aria-live="polite"
                aria-atomic="true"
                data-testid="device-count-value"
              >
                {option.countLabel}
              </Text>
              <StepperButton
                type="button"
                data-testid="device-count-plus"
                aria-label={t('deviceCountPicker.increase')}
                disabled={selectedDeviceCount === maxDeviceSelectionIndex}
                onClick={() => selectIndex(selectedDeviceCount + 1)}
              >
                <PlusIcon />
              </StepperButton>
            </StepperRow>

            <DeviceCountSlider
              selectedDeviceCount={selectedDeviceCount}
              countLabel={option.countLabel}
              showRecommendedDot={canRecommendThreeDevices}
              showRecommendedLabel={canRecommendThreeDevices && !isBelowMin}
              onSelect={selectIndex}
            />

            {isBelowMin && renderBelowMin ? (
              renderBelowMin(selectedDeviceCount)
            ) : (
              <DeviceOptionCard option={option} />
            )}
          </PickerContainer>
        </VStack>
      </ScreenLayout>
    </GradientWrapper>
  )
}
