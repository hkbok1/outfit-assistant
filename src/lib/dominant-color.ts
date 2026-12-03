/**
 * 从实拍衣物 Blob 提取主色：本地 canvas 降采样 + 颜色桶量化取众数，纯前端取色。
 * 不调用生成模型、不联网；失败回退中性灰。供素体真色示意（C2）填槽位色块。
 */

/** 近白背景阈值：实拍裁剪图四周残留的白底不计入主色 */
function isNearWhite(r: number, g: number, b: number): boolean {
  return r > 235 && g > 235 && b > 235
}

export async function dominantColor(blob: Blob): Promise<string> {
  const FALLBACK = '#e5e7eb'
  try {
    const bmp = await createImageBitmap(blob)
    const size = 32
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return FALLBACK
    ctx.drawImage(bmp, 0, 0, size, size)
    if (typeof bmp.close === 'function') bmp.close()

    const { data } = ctx.getImageData(0, 0, size, size)
    const buckets = new Map<string, { r: number; g: number; b: number; n: number }>()
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3]
      if (alpha < 128) continue
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      if (isNearWhite(r, g, b)) continue
      // 每通道量化到 8 档，相近色归入同一桶
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`
      const cur = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 }
      cur.r += r
      cur.g += g
      cur.b += b
      cur.n += 1
      buckets.set(key, cur)
    }

    let best: { r: number; g: number; b: number; n: number } | null = null
    for (const v of buckets.values()) {
      if (!best || v.n > best.n) best = v
    }
    if (!best || best.n === 0) return FALLBACK

    const round = (v: number) => Math.round(v / best!.n)
    const hex = [round(best.r), round(best.g), round(best.b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
    return `#${hex}`
  } catch {
    return FALLBACK
  }
}
