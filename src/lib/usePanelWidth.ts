import {
  useCallback,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { type InspectPanelId } from './inspectPanelIds'

/** Session-only remembered widths (survives panel close/reopen, not page refresh). */
const sessionWidths = new Map<InspectPanelId, number>()

export const PANEL_WIDTH_DEFAULTS: Record<InspectPanelId, number> = {
  hierarchy: 280,
  textures: 340,
  materials: 340,
  geometries: 560,
  info: 280,
  decimate: 340,
}

export const PANEL_WIDTH_MIN = 220
export const PANEL_WIDTH_MAX = 720

export function usePanelWidth(panelId: InspectPanelId) {
  const [width, setWidth] = useState(
    () => sessionWidths.get(panelId) ?? PANEL_WIDTH_DEFAULTS[panelId]
  )

  const commitWidth = useCallback(
    (next: number) => {
      const clamped = Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, next))
      sessionWidths.set(panelId, clamped)
      setWidth(clamped)
    },
    [panelId]
  )

  const onResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()

      const startX = event.clientX
      const startWidth = width
      const target = event.currentTarget
      target.setPointerCapture(event.pointerId)

      const onMove = (ev: PointerEvent) => {
        commitWidth(startWidth + (ev.clientX - startX))
      }

      const onUp = (ev: PointerEvent) => {
        target.releasePointerCapture(ev.pointerId)
        target.removeEventListener('pointermove', onMove)
        target.removeEventListener('pointerup', onUp)
        target.removeEventListener('pointercancel', onUp)
      }

      target.addEventListener('pointermove', onMove)
      target.addEventListener('pointerup', onUp)
      target.addEventListener('pointercancel', onUp)
    },
    [commitWidth, width]
  )

  const onResizeKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      const step = event.shiftKey ? 48 : 16
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        commitWidth(width + step)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        commitWidth(width - step)
      } else if (event.key === 'Home') {
        event.preventDefault()
        commitWidth(PANEL_WIDTH_DEFAULTS[panelId])
      }
    },
    [commitWidth, panelId, width]
  )

  return { width, onResizePointerDown, onResizeKeyDown }
}
