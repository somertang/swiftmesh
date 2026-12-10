import { useCallback, useEffect, useRef, useState } from 'react'
import type { UpdateDialogPhase } from '../components/UpdateAvailableDialog'
import type { UpdatePromptEvent } from '../desktopTypes'
import type { MessageKey, TranslateVars } from '../i18n/messages'
import { readPreferences } from '../lib/preferences'

type PushTextToast = (tip: {
  severity: 'info' | 'error' | 'success'
  message: string
  durationMs?: number
}) => void

type TranslateFn = (key: MessageKey, vars?: TranslateVars) => string

export function useAppUpdater(pushTextToast: PushTextToast, t: TranslateFn) {
  const [updatePrompt, setUpdatePrompt] = useState<UpdatePromptEvent | null>(null)
  const [updatePromptOpen, setUpdatePromptOpen] = useState(false)
  const [updatePromptBusy, setUpdatePromptBusy] = useState(false)
  const [updateDialogPhase, setUpdateDialogPhase] = useState<UpdateDialogPhase>('available')
  const [updateProgressPercent, setUpdateProgressPercent] = useState(0)
  const [updateErrorMessage, setUpdateErrorMessage] = useState('')
  const updateDialogPhaseRef = useRef(updateDialogPhase)
  updateDialogPhaseRef.current = updateDialogPhase

  useEffect(() => {
    if (!window.desktop?.setAutoUpdateEnabled) return
    void (async () => {
      const chrome = await window.desktop?.getWindowChrome?.()
      if (chrome?.platform === 'darwin') return
      void window.desktop!.setAutoUpdateEnabled!(readPreferences().general.autoUpdate)
    })()
  }, [])

  useEffect(() => {
    if (!window.desktop?.onUpdatePrompt) return
    return window.desktop.onUpdatePrompt(prompt => {
      void (async () => {
        let phase: UpdateDialogPhase = 'available'
        let percent = 0
        let errorMessage = ''
        try {
          const status = await window.desktop?.getUpdateStatus?.()
          if (status?.phase === 'downloading') {
            phase = 'downloading'
            percent = status.percent
          } else if (status?.phase === 'ready') {
            phase = 'ready'
          } else if (status?.phase === 'error') {
            phase = 'error'
            errorMessage = status.message
          }
        } catch {
          /* keep available */
        }
        setUpdatePrompt(prompt)
        setUpdateDialogPhase(phase)
        setUpdateProgressPercent(percent)
        setUpdateErrorMessage(errorMessage)
        setUpdatePromptBusy(false)
        setUpdatePromptOpen(true)
      })()
    })
  }, [])

  useEffect(() => {
    if (!window.desktop?.onUpdateStatus) return
    return window.desktop.onUpdateStatus(status => {
      if (
        (status.phase === 'upToDate' || status.phase === 'dev' || status.phase === 'error') &&
        status.userInitiated
      ) {
        if (status.phase === 'upToDate') {
          pushTextToast({
            severity: 'info',
            message: t('update.upToDateMessage', { version: status.version }),
            durationMs: 4000,
          })
        } else if (status.phase === 'dev') {
          pushTextToast({
            severity: 'info',
            message: t('update.devMessage'),
            durationMs: 4000,
          })
        } else {
          pushTextToast({
            severity: 'error',
            message: status.message || t('update.errorMessage'),
            durationMs: 4000,
          })
        }
      }
      if (!updatePromptOpen) return
      if (status.phase === 'downloading') {
        setUpdateDialogPhase('downloading')
        setUpdateProgressPercent(status.percent)
      } else if (status.phase === 'ready') {
        setUpdateDialogPhase('ready')
        setUpdatePromptBusy(false)
      } else if (status.phase === 'error') {
        setUpdateDialogPhase('error')
        setUpdateErrorMessage(status.message)
        setUpdatePromptBusy(false)
      }
    })
  }, [updatePromptOpen, pushTextToast, t])

  useEffect(() => {
    if (!window.desktop?.onUpdateProgress) return
    return window.desktop.onUpdateProgress(progress => {
      if (!updatePromptOpen) return
      setUpdateProgressPercent(progress.percent)
      setUpdateDialogPhase(prev => (prev === 'available' ? 'downloading' : prev))
    })
  }, [updatePromptOpen])

  const onLater = useCallback(() => {
    const phase = updateDialogPhaseRef.current
    setUpdatePromptOpen(false)
    setUpdatePromptBusy(false)
    if (phase === 'available') {
      void window.desktop?.dismissUpdate?.()
    }
  }, [])

  const onUpdateNow = useCallback(() => {
    if (updatePrompt?.releaseUrl) {
      void window.desktop?.openExternalUrl?.(updatePrompt.releaseUrl)
      return
    }
    setUpdatePromptBusy(true)
    setUpdateDialogPhase('downloading')
    setUpdateProgressPercent(0)
    setUpdateErrorMessage('')
    void (async () => {
      const ok = await window.desktop?.downloadUpdate?.()
      setUpdatePromptBusy(false)
      if (ok === false) {
        setUpdateDialogPhase('error')
        setUpdateErrorMessage('')
      }
    })()
  }, [updatePrompt])

  const onRestart = useCallback(() => {
    setUpdatePromptBusy(true)
    void window.desktop?.installUpdate?.()
  }, [])

  return {
    updatePrompt,
    updatePromptOpen,
    updatePromptBusy,
    updateDialogPhase,
    updateProgressPercent,
    updateErrorMessage,
    onLater,
    onUpdateNow,
    onRestart,
  }
}
