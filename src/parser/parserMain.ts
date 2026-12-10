import { loadModelSourceToObject3D, revokeModelSourceUrls } from '../lib/convert/loadModelSourceToObject3D'
import { disposeObject3DResources } from '../lib/disposeObject3D'
import { normalizeAssetPath, type ModelFormat, type ModelSource } from '../lib/modelSource'
import { serializeSceneToRenderPayload, type RenderPayload } from '../lib/smsh/renderPayload'

type ParserCompanionInput = {
  relativePath: string
  data: ArrayBuffer
}

type ParserRequestPayload = {
  requestId: string
  format: ModelFormat
  mainData: ArrayBuffer
  companions: ParserCompanionInput[]
}

type ParserResponsePayload =
  | { requestId: string; ok: true; payload: RenderPayload }
  | { requestId: string; ok: false; error: string }

type SmshParserBridge = {
  onParseRequest: (handler: (req: ParserRequestPayload) => void) => () => void
  sendParseResult: (res: ParserResponsePayload) => Promise<void>
}

declare global {
  interface Window {
    smshParser?: SmshParserBridge
  }
}

function buildTempModelSource(req: ParserRequestPayload): ModelSource {
  const mainUrl = URL.createObjectURL(new Blob([req.mainData]))
  const resourceUrls: Record<string, string> = {}
  for (const comp of req.companions) {
    const normalized = normalizeAssetPath(comp.relativePath)
    const url = URL.createObjectURL(new Blob([comp.data]))
    resourceUrls[normalized] = url
    const base = normalized.split('/').pop()
    if (base && !(base in resourceUrls)) {
      resourceUrls[base] = url
    }
  }
  return {
    format: req.format,
    mainUrl,
    label: 'protected',
    path: null,
    resourceUrls,
  }
}

async function handleParseRequest(req: ParserRequestPayload): Promise<void> {
  const bridge = window.smshParser
  if (!bridge) return
  const source = buildTempModelSource(req)
  try {
    const root = await loadModelSourceToObject3D(source)
    try {
      const payload = serializeSceneToRenderPayload(root, root.animations)
      await bridge.sendParseResult({ requestId: req.requestId, ok: true, payload })
    } finally {
      disposeObject3DResources(root)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await bridge.sendParseResult({ requestId: req.requestId, ok: false, error: message })
  } finally {
    revokeModelSourceUrls(source)
  }
}

if (window.smshParser) {
  window.smshParser.onParseRequest(req => {
    void handleParseRequest(req)
  })
}
