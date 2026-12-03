import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, ShoppingBag } from 'lucide-react'
import {
  formatPrice,
  generateOutfits,
  SCENES,
  type MockProduct,
  type OutfitPiece,
  type RecommendedOutfit,
  type SceneKey,
} from '../../lib/recommend'
import { jdLink, taobaoLink } from '../../lib/shop-links'
import StylistCard from './StylistCard'
import FormulaOutfitCard from './FormulaOutfitCard'
import SceneSelector from './SceneSelector'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { BodyProfile } from '../../types/models'

const SLOT_LABEL: Record<OutfitPiece['slot'], string> = {
  TOP: '上装',
  BOTTOM: '下装',
  OUTER: '外套',
  SHOES: '鞋履',
  ACCESSORY: '配饰',
}

function WardrobeImage({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])
  if (!url) return null
  return <img src={url} alt={alt} className="h-full w-full object-cover" />
}

function MockThumb({ product }: { product: MockProduct }) {
  return (
    <div
      className="flex h-full w-full items-center justify-center"
      style={{ backgroundColor: product.color }}
    >
      <ShoppingBag size={20} className="text-gray-400" />
    </div>
  )
}

function Piece({ piece }: { piece: OutfitPiece }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-gray-100 bg-gray-50 p-2">
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-white">
        {piece.source === 'wardrobe' && piece.imageBlob ? (
          <WardrobeImage blob={piece.imageBlob} alt={piece.label} />
        ) : (
          piece.product && <MockThumb product={piece.product} />
        )}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-400">{SLOT_LABEL[piece.slot]}</p>
        <p className="truncate text-sm text-gray-700">{piece.label}</p>
      </div>
    </div>
  )
}

function MissingProductLink({ product, theme }: { product: MockProduct; theme: string }) {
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

function OutfitCard({ outfit }: { outfit: RecommendedOutfit }) {
  return (
    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-800">{outfit.title}</h3>
        <span className="text-xs text-gray-400">方案</span>
      </div>
      <p className="text-xs leading-relaxed text-gray-500">{outfit.reason}</p>

      <div className="grid grid-cols-2 gap-2">
        {outfit.pieces.map((piece) => (
          <Piece key={`${piece.slot}-${piece.label}`} piece={piece} />
        ))}
      </div>

      {outfit.missing.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-gray-400">你衣橱还缺这件</p>
          <div className="grid grid-cols-2 gap-2">
            {outfit.missing.map((product) => (
              <MissingProductLink key={product.id} product={product} theme={outfit.theme} />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

interface OutfitRecommendProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
}

export default function OutfitRecommend({ weather, clothes, profile }: OutfitRecommendProps) {
  const [seed, setSeed] = useState(0)
  const [scene, setScene] = useState<SceneKey | null>(null)
  const outfits = useMemo(() => generateOutfits({ weather, clothes }, seed), [weather, clothes, seed])

  // 选中场景后映射到既有主题：有衣橱时只展示匹配该主题的方案；未选场景保留三套
  const sceneTheme = SCENES.find((s) => s.key === scene)?.theme
  const visibleOutfits = useMemo(
    () => (sceneTheme ? outfits.filter((o) => o.theme === sceneTheme) : outfits),
    [outfits, sceneTheme],
  )

  // 可见方案里去重后的缺失单品汇总，记录首次出现时所属主题
  const missingAll = useMemo(() => {
    const map = new Map<string, { product: MockProduct; theme: string }>()
    for (const outfit of visibleOutfits) {
      for (const product of outfit.missing) {
        if (!map.has(product.id)) map.set(product.id, { product, theme: outfit.theme })
      }
    }
    return [...map.values()]
  }, [visibleOutfits])

  // 空衣橱冷启动：不渲染三套 mock 商品方案，改出一张纯本地公式卡；有衣橱时沿用下面的规则搭配
  const isEmpty = clothes.length === 0

  if (isEmpty) {
    return (
      <section className="space-y-3">
        <SceneSelector value={scene} onChange={setScene} />
        <FormulaOutfitCard weather={weather} sceneKey={scene} />
        <StylistCard weather={weather} clothes={clothes} profile={profile} />
      </section>
    )
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800">今日搭配方案</h2>
        <button
          onClick={() => setSeed((s) => s + 1)}
          className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-3 py-1.5 text-xs text-gray-500 hover:text-indigo-600"
        >
          <RefreshCw size={14} /> 换一批
        </button>
      </div>

      <SceneSelector value={scene} onChange={setScene} />

      {visibleOutfits.map((outfit) => (
        <OutfitCard key={outfit.id} outfit={outfit} />
      ))}

      {missingAll.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-400">衣橱缺品汇总（点击跳转到淘宝 / 京东搜索）</p>
          <div className="grid grid-cols-2 gap-2">
            {missingAll.map(({ product, theme }) => (
              <MissingProductLink key={product.id} product={product} theme={theme} />
            ))}
          </div>
        </div>
      )}

      <StylistCard weather={weather} clothes={clothes} profile={profile} />
    </section>
  )
}
