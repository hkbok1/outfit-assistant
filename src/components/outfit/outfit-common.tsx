import { useEffect, useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import { formatPrice, type MockProduct, type Slot } from '../../lib/recommend'
import { jdLink, taobaoLink } from '../../lib/shop-links'
import { illustrationFor } from '../../lib/illustrations'
import type { TempBand } from '../../lib/recommend'

/** 实拍件裁剪缩略图：Blob → ObjectURL，卸载回收 */
export function WardrobeImage({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])
  if (!url) return null
  return <img src={url} alt={alt} className="h-full w-full object-cover" />
}

/** mock 商品占位色块 */
export function MockThumb({ product }: { product: MockProduct }) {
  return (
    <div
      className="flex h-full w-full items-center justify-center"
      style={{ backgroundColor: product.color }}
    >
      <ShoppingBag size={20} className="text-gray-400" />
    </div>
  )
}

/** 缺口槽位预生成插画占位；缺资产或加载失败回退中性灰块 */
export function IllustrationThumb({ band, slot, alt }: { band: TempBand; slot: Slot; alt: string }) {
  const src = illustrationFor(band, slot)
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className="flex h-full w-full items-center justify-center bg-gray-100" />
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-full w-full object-contain"
    />
  )
}

/** 缺口段 mock 外链：只挂在缺口槽，不做主导推荐 */
export function MissingProductLink({ product, theme }: { product: MockProduct; theme: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/50 p-2">
      <div className="flex items-center gap-2">
        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg">
          <MockThumb product={product} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs text-gray-700">{product.title}</p>
          <p className="text-xs font-medium text-indigo-600">{formatPrice(product.priceCents)}</p>
        </div>
      </div>
      <div className="flex gap-1.5">
        <a
          href={taobaoLink(product, theme)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 rounded-lg bg-orange-50 px-2 py-1 text-center text-xs text-orange-600 hover:bg-orange-100"
        >
          淘宝
        </a>
        <a
          href={jdLink(product, theme)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 rounded-lg bg-red-50 px-2 py-1 text-center text-xs text-red-600 hover:bg-red-100"
        >
          京东
        </a>
      </div>
    </div>
  )
}
