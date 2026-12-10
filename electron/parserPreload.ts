import { contextBridge, ipcRenderer } from 'electron'
import type { ModelFormat } from '../src/lib/modelSource'
import type { RenderPayload } from '../src/lib/smsh/renderPayload'

export type ParserCompanionInput = {
  relativePath: string
  data: ArrayBuffer
}

export type ParserRequestPayload = {
  requestId: string
  format: ModelFormat
  mainData: ArrayBuffer
  companions: ParserCompanionInput[]
}

export type ParserResponsePayload =
  | { requestId: string; ok: true; payload: RenderPayload }
  | { requestId: string; ok: false; error: string }

export type SmshParserBridge = {
  onParseRequest: (handler: (req: ParserRequestPayload) => void) => () => void
  sendParseResult: (res: ParserResponsePayload) => Promise<void>
}

const smshParser: SmshParserBridge = {
  onParseRequest: handler => {
    const listener = (_event: Electron.IpcRendererEvent, req: ParserRequestPayload) => {
      handler(req)
    }
    ipcRenderer.on('smsh-parser:parse', listener)
    return () => ipcRenderer.removeListener('smsh-parser:parse', listener)
  },
  sendParseResult: res => ipcRenderer.invoke('smsh-parser:result', res),
}

contextBridge.exposeInMainWorld('smshParser', smshParser)
