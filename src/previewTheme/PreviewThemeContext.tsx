import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  readStoredPreviewTheme,
  writeStoredPreviewTheme,
  type PreviewTheme,
} from '../lib/previewTheme'

type PreviewThemeContextValue = {
  previewTheme: PreviewTheme
  setPreviewTheme: (theme: PreviewTheme) => void
}

const PreviewThemeContext = createContext<PreviewThemeContextValue | null>(null)

export function PreviewThemeProvider({ children }: { children: ReactNode }) {
  const [previewTheme, setPreviewThemeState] = useState<PreviewTheme>(() =>
    typeof window !== 'undefined' ? readStoredPreviewTheme() : 'simple'
  )

  const setPreviewTheme = useCallback((next: PreviewTheme) => {
    setPreviewThemeState(next)
    writeStoredPreviewTheme(next)
  }, [])

  const value = useMemo(
    () => ({ previewTheme, setPreviewTheme }),
    [previewTheme, setPreviewTheme]
  )

  return (
    <PreviewThemeContext.Provider value={value}>{children}</PreviewThemeContext.Provider>
  )
}

export function usePreviewTheme() {
  const ctx = useContext(PreviewThemeContext)
  if (!ctx) throw new Error('usePreviewTheme must be used within PreviewThemeProvider')
  return ctx
}
