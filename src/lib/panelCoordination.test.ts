import { describe, expect, it } from 'vitest'
import {
  isNarrowPaneWidth,
  NARROW_PANE_BREAKPOINT_PX,
  resolveInspectPanelSelection,
  resolveViewportToolToggle,
} from './panelCoordination'

describe('panelCoordination', () => {
  it('detects narrow panes below breakpoint', () => {
    expect(isNarrowPaneWidth(0)).toBe(false)
    expect(isNarrowPaneWidth(900)).toBe(true)
    expect(isNarrowPaneWidth(NARROW_PANE_BREAKPOINT_PX - 1)).toBe(true)
    expect(isNarrowPaneWidth(NARROW_PANE_BREAKPOINT_PX)).toBe(false)
    expect(isNarrowPaneWidth(1440)).toBe(false)
  })

  it('collapses open inspect panel when enabling annotate or measure', () => {
    expect(resolveViewportToolToggle(null, 'decimate', 'annotate')).toEqual({
      nextTool: 'annotate',
      nextInspect: null,
      openedSurfaceTool: true,
    })
    expect(resolveViewportToolToggle('annotate', 'hierarchy', 'measure')).toEqual({
      nextTool: 'measure',
      nextInspect: null,
      openedSurfaceTool: true,
    })
  })

  it('keeps inspect panel open for transform tools or when toggling surface tool off', () => {
    expect(resolveViewportToolToggle(null, 'hierarchy', 'translate')).toEqual({
      nextTool: 'translate',
      nextInspect: 'hierarchy',
      openedSurfaceTool: false,
    })
    expect(resolveViewportToolToggle('annotate', null, 'annotate')).toEqual({
      nextTool: null,
      nextInspect: null,
      openedSurfaceTool: false,
    })
  })

  it('deactivates active surface tool when opening an inspect panel', () => {
    expect(resolveInspectPanelSelection('annotate', 'decimate')).toEqual({
      nextTool: null,
      nextInspect: 'decimate',
      openedInspect: true,
    })
    expect(resolveInspectPanelSelection('measure', 'hierarchy')).toEqual({
      nextTool: null,
      nextInspect: 'hierarchy',
      openedInspect: true,
    })
  })

  it('preserves transform tool when opening or closing an inspect panel', () => {
    expect(resolveInspectPanelSelection('translate', 'materials')).toEqual({
      nextTool: 'translate',
      nextInspect: 'materials',
      openedInspect: true,
    })
    expect(resolveInspectPanelSelection('annotate', null)).toEqual({
      nextTool: 'annotate',
      nextInspect: null,
      openedInspect: false,
    })
  })
})
