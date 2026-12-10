import type { InspectPanelId } from './inspectPanelIds'
import { isSurfaceToolId, type ViewportInteractionToolId } from './viewportTools'

/** Pane width below which left and right floating panels become mutually exclusive. */
export const NARROW_PANE_BREAKPOINT_PX = 960

export type ScenePanelId = 'lighting' | 'camera' | null

export function isNarrowPaneWidth(widthPx: number): boolean {
  return widthPx > 0 && widthPx < NARROW_PANE_BREAKPOINT_PX
}

/**
 * When activating a surface tool (annotate/measure), collapse any open left inspect
 * panel so the top surface-tool bar never obscures the panel header.
 */
export function resolveViewportToolToggle(
  currentTool: ViewportInteractionToolId | null,
  currentInspect: InspectPanelId | null,
  toggledTool: ViewportInteractionToolId
): {
  nextTool: ViewportInteractionToolId | null
  nextInspect: InspectPanelId | null
  openedSurfaceTool: boolean
} {
  const nextTool = currentTool === toggledTool ? null : toggledTool
  const openedSurfaceTool = nextTool !== null && isSurfaceToolId(nextTool)
  return {
    nextTool,
    nextInspect: openedSurfaceTool ? null : currentInspect,
    openedSurfaceTool,
  }
}

/**
 * When opening a left inspect panel, deactivate any active surface tool so
 * the surface-tool bar does not overlap the inspect panel.
 */
export function resolveInspectPanelSelection(
  currentTool: ViewportInteractionToolId | null,
  nextInspect: InspectPanelId | null
): {
  nextTool: ViewportInteractionToolId | null
  nextInspect: InspectPanelId | null
  openedInspect: boolean
} {
  const openedInspect = nextInspect !== null
  return {
    nextTool: openedInspect && isSurfaceToolId(currentTool) ? null : currentTool,
    nextInspect,
    openedInspect,
  }
}
