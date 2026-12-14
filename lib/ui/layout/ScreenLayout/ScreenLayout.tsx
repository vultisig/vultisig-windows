import { IconButton } from '@lib/ui/buttons/IconButton'
import { centeredContentColumn } from '@lib/ui/css/centeredContentColumn'
import { ChevronLeftIcon } from '@lib/ui/icons/ChevronLeftIcon'
import { Text } from '@lib/ui/text'
import { ReactNode } from 'react'
import styled from 'styled-components'

const contentMaxWidth = 500
const horizontalMinPadding = 16

type ScreenLayoutProps = {
  children: ReactNode
  footer?: ReactNode
  title?: ReactNode
  onBack?: () => void
  headerRight?: ReactNode
}

export const ScreenLayout = ({
  children,
  footer,
  title,
  onBack,
  headerRight,
}: ScreenLayoutProps) => {
  const hasHeader = !!title || !!onBack || !!headerRight

  return (
    <Container>
      {hasHeader && (
        <Header>
          <HeaderContent>
            {onBack && (
              <BackButtonWrapper>
                <IconButton kind="secondary" size="lg" onClick={onBack}>
                  <ChevronLeftIcon />
                </IconButton>
              </BackButtonWrapper>
            )}
            {title && (
              <HeaderTitle as="span" size={18} weight={500} cropped>
                {title}
              </HeaderTitle>
            )}
            {headerRight && (
              <HeaderRightWrapper>{headerRight}</HeaderRightWrapper>
            )}
          </HeaderContent>
        </Header>
      )}
      <ScrollArea>
        <Content>{children}</Content>
      </ScrollArea>
      {footer && <Footer>{footer}</Footer>}
    </Container>
  )
}

const Container = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
`

const Header = styled.header`
  ${centeredContentColumn({
    contentMaxWidth: '100%',
    horizontalMinPadding,
  })};
  flex-shrink: 0;
`

const HeaderContent = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  min-height: 64px;
`

const BackButtonWrapper = styled.div`
  position: absolute;
  left: 0;
`

const HeaderRightWrapper = styled.div`
  position: absolute;
  right: 0;
`

const HeaderTitle = styled(Text)`
  max-width: 60%;
  text-align: center;
`

const ScrollArea = styled.div`
  flex: 1;
  overflow-y: auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
`

const Content = styled.div`
  width: 100%;
  max-width: ${contentMaxWidth + horizontalMinPadding * 2}px;
  margin: 0 auto;
  padding: 0 ${horizontalMinPadding}px;
  display: flex;
  flex-direction: column;
  flex: 1;

  /*
   * Without this the automatic minimum keeps the column at its content's
   * height, so a child that could scale into the space available — an
   * illustration, say — has no smaller size to take and the screen scrolls
   * instead. Content that genuinely does not fit still overflows and scrolls.
   */
  min-height: 0;

  /*
   * The bottom gap is a spacer, not padding. Once the column shrinks to the
   * scroll area, overflowing children spill past its padding box, so bottom
   * padding would sit at the viewport edge and the last child would scroll
   * flush against the bottom. A spacer stays after the last child.
   */
  &::after {
    content: '';
    flex-shrink: 0;
    height: 44px;
  }
`

const Footer = styled.footer`
  ${centeredContentColumn({
    contentMaxWidth,
    horizontalMinPadding,
  })}
  padding-top: 20px;
  padding-bottom: 44px;
  flex-shrink: 0;
`
