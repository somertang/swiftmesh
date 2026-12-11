import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isModelFileName } from '../src/lib/modelSource'

/** Paths from OS "Open with" / shell; claimed by the renderer after it is ready. */
let pendingShellModelPaths: string[] = []
/** Once claimed, keep returning the same list (React StrictMode remounts safely). */
let claimedShellModelPaths: string[] | null = null

export function collectModelPathsFromArgv(argv: string[], execPath = process.execPath): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const execKey = path.resolve(execPath).toLowerCase()
  for (const raw of argv) {
    if (!raw || raw.startsWith('-')) continue
    let trimmed = raw.replace(/^"(.+)"$/, '$1')
    if (trimmed === '.' || /electron(\.exe)?$/i.test(trimmed)) continue
    if (/^file:/i.test(trimmed)) {
      try {
        trimmed = fileURLToPath(trimmed)
      } catch {
        continue
      }
    }
    if (!isModelFileName(trimmed)) continue
    const resolved = path.resolve(trimmed)
    const key = resolved.toLowerCase()
    if (key === execKey || seen.has(key)) continue
    seen.add(key)
    out.push(resolved)
  }
  return out
}

export function enqueueShellModelPaths(filePaths: string[]): void {
  for (const filePath of filePaths) {
    const key = filePath.toLowerCase()
    if (pendingShellModelPaths.some(p => p.toLowerCase() === key)) continue
    if (claimedShellModelPaths?.some(p => p.toLowerCase() === key)) continue
    pendingShellModelPaths.push(filePath)
  }
}

export function takePendingShellModelPaths(): string[] {
  if (claimedShellModelPaths) return [...claimedShellModelPaths]
  claimedShellModelPaths = pendingShellModelPaths
  pendingShellModelPaths = []
  return [...claimedShellModelPaths]
}
