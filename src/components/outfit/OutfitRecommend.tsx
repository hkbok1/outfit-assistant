import { useMemo, useState } from 'react'
import { classifyWardrobe, partialKind, type SceneKey } from '../../lib/recommend'
import StylistCard from './StylistCard'
import FormulaOutfitCard from './FormulaOutfitCard'
import FlatOutfitCard from './FlatOutfitCard'
import MixedOutfitCard from './MixedOutfitCard'
import SceneSelector from './SceneSelector'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { BodyProfile } from '../../types/models'

interface OutfitRecommendProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
}

/**
 * 展示层三线分流（批四）：
 * - EMPTY  空衣橱 → A 线公式卡（文字公式 + 配色原则主导，mock 不主导）
 * - PARTIAL B1 有实拍但缺槽 → 混合拼图卡（实拍占槽 + 缺口插画占位 + 缺口补充外链）
 * - PARTIAL B2 凑不出完整公式 → 降级 A 线公式卡，已录入件标「你已有」
 * - FULL   实拍凑得满 → 满衣橱实拍平铺卡（真实单品，不做人偶合成）
 * 引擎 pickWardrobe / generateOutfits 组合逻辑不动，本组件只切呈现分支。
 */
export default function OutfitRecommend({ weather, clothes, profile }: OutfitRecommendProps) {
  const [scene, setScene] = useState<SceneKey | null>(null)
  const state = useMemo(() => classifyWardrobe(weather, clothes), [weather, clothes])
  const kind = state === 'PARTIAL' ? partialKind(weather, clothes) : null

  return (
    <section className="space-y-3">
      <SceneSelector value={state === 'FULL' ? null : scene} onChange={setScene} disabled={state === 'FULL'} />

      {state === 'EMPTY' && <FormulaOutfitCard weather={weather} sceneKey={scene} />}

      {state === 'PARTIAL' && kind === 'B1' && (
        <MixedOutfitCard weather={weather} clothes={clothes} sceneKey={scene} gender={profile?.gender} />
      )}

      {state === 'PARTIAL' && kind === 'B2' && (
        <FormulaOutfitCard weather={weather} sceneKey={scene} owned={clothes} />
      )}

      {state === 'FULL' && <FlatOutfitCard weather={weather} clothes={clothes} />}

      <StylistCard weather={weather} clothes={clothes} profile={profile} sceneKey={state === 'FULL' ? null : scene} />
    </section>
  )
}
