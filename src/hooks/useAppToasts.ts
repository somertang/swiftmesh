import { useCallback, useState } from 'react'
import {
  createToastId,
  pushAppToast,
  type AppToastItem,
  type FileSavedTitleKey,
} from '../components/AppToastStack'

export function useAppToasts() {
  const [appToasts, setAppToasts] = useState<AppToastItem[]>([])

  const dismissAppToast = useCallback((id: string) => {
    setAppToasts(prev => prev.filter(toast => toast.id !== id))
  }, [])

  const pushTextToast = useCallback(
    (tip: { severity: 'info' | 'error' | 'success'; message: string; durationMs?: number }) => {
      setAppToasts(prev =>
        pushAppToast(prev, {
          id: createToastId(),
          kind: 'text',
          severity: tip.severity,
          message: tip.message,
          durationMs: tip.durationMs ?? 4000,
        })
      )
    },
    []
  )

  const pushFileSavedToast = useCallback(
    (path: string, titleKey: FileSavedTitleKey, durationMs = 4000, detail?: string) => {
      setAppToasts(prev =>
        pushAppToast(prev, {
          id: createToastId(),
          kind: 'fileSaved',
          path,
          titleKey,
          durationMs,
          detail,
        })
      )
    },
    []
  )

  return {
    appToasts,
    dismissAppToast,
    pushTextToast,
    pushFileSavedToast,
  }
}
