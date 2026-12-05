import { useMemo, useState } from 'react'
import {
  bandOf,
  buildFormulaOutfit,
  classifyWardrobe,
  fitSlots,
  outfitCandidates,
  partialKind,
  type SceneKey,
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

export default function OutfitRecommend({ weather, clothes, profile }: OutfitRecommendProps) {
  const [scene, setScene] = useState<SceneKey | null>(null)
  const [selected, setSelected] = useState(0)
  const state = useMemo(
    () => classifyWardrobe(weather, clothes, profile),
    [weather, clothes, profile],
  )
  const kind = state === 'PARTIAL' ? partialKind(weather, clothes, profile) : null
  const candidates = useMemo(
    () =>
      state === 'EMPTY' || kind === 'B2'
        ? []
        : outfitCandidates(weather, clothes, profile, scene ?? undefined),
    [state, kind, weather, clothes, profile, scene],
  )
  const selectedCandidate = candidates[selected] ?? candidates[0] ?? null

  const todayPlan = useMemo<StylistPlanPiece[]>(() => {
    if (selectedCandidate) {
      return selectedCandidate.plan.map((p) => ({
        slot: SLOT_LABEL[p.slot],
        label: p.label,
        color: p.color,
      }))
    }
    if (state === 'EMPTY' || kind === 'B2') {
      return buildFormulaOutfit(weather, scene ?? undefined).pieces.map((piece) => ({
        slot: SLOT_LABEL[piece.slot],
        label: piece.label,
      }))
    }
    return fitSlots(weather, clothes, profile)
      .filter((item) => item.cloth)
      .map((item) => ({
        slot: SLOT_LABEL[item.slot],
        label: item.cloth!.name,
        color: colorLabel(item.cloth!.color),
      }))
  }, [selectedCandidate, state, kind, weather, scene, clothes, profile])

  const todayItems = selectedCandidate
    ? selectedCandidate.slots.map((s) => s.cloth).filter((c): c is WardrobeRecord => Boolean(c))
    : state === 'FULL' || kind === 'B1'
      ? fitSlots(weather, clothes, profile).map((s) => s.cloth).filter((c): c is WardrobeRecord => Boolean(c))
      : []
  const itemIds = todayItems.map((item) => item.id)
  const outfitKey = selectedCandidate?.outfitKey ?? todayPlan.map((p) => `${p.slot}:${p.label}`).join('|')
  const band = bandOf(weather.temperature)
  const daily =
    state === 'FULL' || kind === 'B1' ? (
      <DailyReportCard
        key={`${band}-${scene ?? 'none'}-${clothes.length}-${clothes.reduce((m, c) => Math.max(m, c.createdAt), 0)}`}
        weather={weather}
        clothes={clothes}
        profile={profile}
        sceneKey={state === 'FULL' ? null : scene}
        candidates={candidates}
        onSelect={setSelected}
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
          slotsOverride={selectedCandidate?.slots}
        />
      )}

      {state === 'PARTIAL' && kind === 'B2' && (
        <FormulaOutfitCard weather={weather} sceneKey={scene} owned={clothes} profile={profile} />
      )}

      {state === 'FULL' && (
        <FlatOutfitCard
          weather={weather}
          clothes={clothes}
          profile={profile}
          comment={daily}
          slotsOverride={selectedCandidate?.slots}
        />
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
