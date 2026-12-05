import { useMemo, useState } from 'react'
import {
  bandOf,
  buildFormulaOutfit,
  classifyWardrobe,
  fitSlots,
  partialKind,
  type SceneKey,
  type Slot,
} from '../../lib/recommend'
import { colorLabel } from '../../lib/tagging'
import { SLOT_LABEL } from '../../lib/slots'
import type { StylistPlanPiece } from '../../lib/stylist'
import DailyReportCard from './DailyReportCard'
import FeedbackBar from './FeedbackBar'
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
  const state = useMemo(
    () => classifyWardrobe(weather, clothes, profile),
    [weather, clothes, profile],
  )
  const kind = state === 'PARTIAL' ? partialKind(weather, clothes, profile) : null
  const todayPlan = useMemo<StylistPlanPiece[]>(() => {
    if (state === 'EMPTY' || kind === 'B2') {
      return buildFormulaOutfit(weather, scene ?? undefined).pieces.map((piece) => ({
        slot: SLOT_LABEL[piece.slot],
        label: piece.label,
      }))
    }
    if (state === 'FULL') {
      return fitSlots(weather, clothes, profile)
        .filter((item) => item.cloth)
        .map((item) => ({
          slot: SLOT_LABEL[item.slot],
          label: item.cloth!.name,
          color: colorLabel(item.cloth!.color),
        }))
    }
    const formula = buildFormulaOutfit(weather, scene ?? undefined)
    return fitSlots(weather, clothes, profile).map((item) => {
      if (item.cloth) {
        return {
          slot: SLOT_LABEL[item.slot],
          label: item.cloth.name,
          color: colorLabel(item.cloth.color),
        }
      }
      const piece = formula.pieces.find((p) => p.slot === (item.slot as Slot))
      return { slot: SLOT_LABEL[item.slot], label: piece?.label ?? '待补充' }
    })
  }, [state, kind, weather, scene, clothes, profile])

  const todayItems = useMemo(() => {
    if (state !== 'FULL' && kind !== 'B1') return []
    return fitSlots(weather, clothes, profile)
      .map((item) => item.cloth)
      .filter((item): item is WardrobeRecord => Boolean(item))
  }, [state, kind, weather, clothes, profile])

  const itemIds = todayItems.map((item) => item.id)
  const outfitKey = todayPlan.map((p) => `${p.slot}:${p.label}`).join('|')
  const band = bandOf(weather.temperature)
  const daily = state === 'FULL' || kind === 'B1' ? (
    <DailyReportCard
      key={`${band}-${scene ?? 'none'}-${clothes.length}-${clothes.reduce((m, c) => Math.max(m, c.createdAt), 0)}`}
      weather={weather}
      clothes={clothes}
      profile={profile}
      sceneKey={state === 'FULL' ? null : scene}
      plan={todayPlan}
      outfitKey={outfitKey}
    />
  ) : null

  return (
    <section className="space-y-3">
      <SceneSelector value={state === 'FULL' ? null : scene} onChange={setScene} disabled={state === 'FULL'} />

      {state === 'EMPTY' && <FormulaOutfitCard weather={weather} sceneKey={scene} />}

      {state === 'PARTIAL' && kind === 'B1' && (
        <MixedOutfitCard
          weather={weather}
          clothes={clothes}
          sceneKey={scene}
          gender={profile?.gender}
          profile={profile}
          comment={daily}
        />
      )}

      {state === 'PARTIAL' && kind === 'B2' && (
        <FormulaOutfitCard weather={weather} sceneKey={scene} owned={clothes} profile={profile} />
      )}

      {state === 'FULL' && (
        <FlatOutfitCard weather={weather} clothes={clothes} profile={profile} comment={daily} />
      )}

      <FeedbackBar
        weather={weather}
        sceneKey={state === 'FULL' ? null : scene}
        plan={todayPlan}
        itemIds={itemIds}
        outfitKey={outfitKey}
        weatherBand={band}
      />
    </section>
  )
}
