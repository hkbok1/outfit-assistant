/**
 * 分享图编码 worker：主线程只负责画，PNG 编码放到这里，
 * 避免 1080×1440 编码时把界面卡住（实测主线程编码单次约 150-180ms）。
 * 只接一张位图，编完就退出；浏览器不支持 OffscreenCanvas 时回 null，由主线程兜底。
 */
interface EncodeRequest {
  bitmap: ImageBitmap
  width: number
  height: number
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<EncodeRequest>) => void) | null
  postMessage: (message: unknown) => void
}

const scope = self as unknown as WorkerScope

scope.onmessage = async (event) => {
  const { bitmap, width, height } = event.data
  try {
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      scope.postMessage({ blob: null })
      return
    }
    ctx.drawImage(bitmap, 0, 0)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    scope.postMessage({ blob })
  } catch {
    // 编码失败由主线程重试一次，这里不抛
    scope.postMessage({ blob: null })
  } finally {
    bitmap.close()
  }
}
