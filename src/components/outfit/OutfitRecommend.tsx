import { useEffect, useMemo, useState } from 'react'
import {
  bandOf,
  buildFormulaOutfit,
  classifyWardrobe,
  fitSlots,
  outfitCandidates,
  partialKind,
  SCENES,
  type SceneKey,
} from '../../lib/recommend'
import { colorLabel } from '../../lib/tagging'
import { SLOT_LABEL } from '../../lib/slots'
import type { StylistPlanPiece } from '../../lib/stylist'
import { recentOutfitKeys } from '../../lib/coach-store'
import { listLookbook } from '../../lib/lookbook-store'
import {
  bumpRerollCount,
  dominantAdjustment,
  getStylePrefs,
  REROLL_THRESHOLD,
  recordAdjustment,
  rememberPreference,
  resetRerollCount,
  type StyleAdjustment,
} from '../../lib/style-prefs'
import DailyReportCard from './DailyReportCard'
import FeedbackBar from './FeedbackBar'
import FormulaOutfitCard from './FormulaOutfitCard'
import FlatOutfitCard from './FlatOutfitCard'
import MixedOutfitCard from './MixedOutfitCard'
import RerollBar from './RerollBar'
import SceneSelector from './SceneSelector'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { BodyProfile } from '../../types/models'

/** 由首页固定操作条调用的控制句柄 */
export interface OutfitControls {
  reroll: () => void
  adjust: (adj: StyleAdjustment | null) => void
  canReroll: boolean
  activeAdjustment: StyleAdjustment | null
}

interface OutfitRecommendProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
  /** 首页把「换一套」提到固定操作条时置 true，内联操作条不再渲染 */
  hideReroll?: boolean
  /** 渲染期写入，供上层固定操作条取用 */
  controlsRef?: { current: OutfitControls | null }
}

export default function OutfitRecommend({ weather, clothes, profile, hideReroll = false, controlsRef }: OutfitRecommendProps) {
  const [scene, setScene] = useState<SceneKey | null>(null)
  const [selected, setSelected] = useState(0)
  const [adjustment, setAdjustment] = useState<StyleAdjustment | null>(null)
  const [seed, setSeed] = useState(0)
  const [seenKeys, setSeenKeys] = useState<Set<string>>(new Set())
  const [remembered, setRemembered] = useState(false)
  const [recentPicks, setRecentPicks] = useState<string[]>([])
  const [blockedCombos, setBlockedCombos] = useState<string[]>([])

  // 近期反馈：7 天内已穿单品进冷却；被踩整套进组合级黑名单
  useEffect(() => {
    let alive = true
    void listLookbook()
      .then((entries) => {
        if (!alive) return
        const weekAgo = Date.now() - 7 * 24 * 3600 * 1000
        setRecentPicks(entries.filter((e) => e.worn && e.createdAt > weekAgo).flatMap((e) => e.itemIds))
        setBlockedCombos(entries.filter((e) => !e.worn).map((e) => e.outfitKey))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  const state = useMemo(
    () => classifyWardrobe(weather, clothes, profile),
    [weather, clothes, profile],
  )
  const kind = state === 'PARTIAL' ? partialKind(weather, clothes, profile) : null
  const basePreference = dominantAdjustment(getStylePrefs())
  const preference = adjustment ?? basePreference

  const candidates = useMemo(
    () =>
      state === 'EMPTY' || kind === 'B2'
        ? []
        : outfitCandidates(weather, clothes, profile, scene ?? undefined, {
            excludeKeys: [...seenKeys, ...recentOutfitKeys()],
            seed,
            preference,
            blockedCombos,
            recentPicks,
          }),
    [state, kind, weather, clothes, profile, scene, seenKeys, seed, preference, blockedCombos, recentPicks],
  )
  const baselineCandidates = useMemo(
    () => (state === 'EMPTY' || kind === 'B2' ? [] : outfitCandidates(weather, clothes, profile, undefined)),
    [state, kind, weather, clothes, profile],
  )
  const sceneFallback = Boolean(scene) && candidates.length === 0 && baselineCandidates.length > 0
  const displayCandidates = sceneFallback ? baselineCandidates : candidates
  const selectedCandidate = displayCandidates[selected] ?? displayCandidates[0] ?? null
  const sceneLabel = SCENES.find((s) => s.key === scene)?.label ?? ''
  const sceneMissing =
    Boolean(scene) &&
    Boolean(selectedCandidate) &&
    selectedCandidate!.slots.some(
      (item) => ['TOP', 'BOTTOM', 'OUTER', 'SHOES'].includes(item.slot) && !item.cloth,
    )
  const constraintNote = sceneFallback
    ? `你衣橱暂无适合${sceneLabel}的单品，以下为日常方案`
    : sceneMissing
      ? `衣橱暂无更${sceneLabel}的完整搭配，此为其中最稳妥一套`
      : scene && candidates[0] && baselineCandidates[0] && candidates[0].outfitKey === baselineCandidates[0].outfitKey
        ? `衣橱暂无更${sceneLabel}的单品，此为其中最稳妥一套`
        : undefined
  const effectiveScene = sceneFallback ? null : scene

  const todayPlan = useMemo<StylistPlanPiece[]>(() => {
    if (selectedCandidate) {
      return selectedCandidate.plan.map((p) => ({
        slot: SLOT_LABEL[p.slot],
        label: p.label,
        color: p.color,
      }))
    }
    if (state === 'EMPTY' || kind === 'B2') {
      return buildFormulaOutfit(weather, scene ?? undefined, profile?.gender).pieces.map((piece) => ({
        slot: SLOT_LABEL[piece.slot],
        label: piece.label,
      }))
    }
    return fitSlots(weather, clothes, profile, effectiveScene ?? undefined)
      .filter((item) => item.cloth)
      .map((item) => ({
        slot: SLOT_LABEL[item.slot],
        label: item.cloth!.name,
        color: colorLabel(item.cloth!.color),
      }))
  }, [selectedCandidate, state, kind, weather, scene, clothes, profile, effectiveScene])

  const todayItems = selectedCandidate
    ? selectedCandidate.slots.map((s) => s.cloth).filter((c): c is WardrobeRecord => Boolean(c))
    : state === 'FULL' || kind === 'B1'
      ? fitSlots(weather, clothes, profile, effectiveScene ?? undefined).map((s) => s.cloth).filter((c): c is WardrobeRecord => Boolean(c))
      : []
  const itemIds = todayItems.map((item) => item.id)
  const outfitKey = selectedCandidate?.outfitKey ?? todayPlan.map((p) => `${p.slot}:${p.label}`).join('|')
  const band = bandOf(weather.temperature)
  const canReroll = displayCandidates.length > 1 || seed > 0

  function handleScene(next: SceneKey | null) {
    resetRerollCount(scene)
    setScene(next)
    setSelected(0)
    setSeenKeys(new Set())
    setRemembered(false)
    setSeed(0)
  }

  function handleReroll() {
    const current = displayCandidates[selected]
    if (current) setSeenKeys((prev) => new Set(prev).add(current.outfitKey))
    const count = bumpRerollCount(scene)
    if (count >= REROLL_THRESHOLD) {
      rememberPreference(scene, adjustment)
      setRemembered(true)
    }
    if (selected < displayCandidates.length - 1) {
      setSelected(selected + 1)
    } else {
      setSeed((s) => s + 1)
      setSelected(0)
    }
  }

  useEffect(() => {
    if (controlsRef) controlsRef.current = { reroll: handleReroll, adjust: handleAdjust, canReroll, activeAdjustment: adjustment }
  })

  function handleAdjust(adj: StyleAdjustment | null) {
    setAdjustment(adj)
    if (adj) recordAdjustment(adj)
    setSeed((s) => s + 1)
    setSelected(0)
    setRemembered(false)
  }

  const daily =
    state === 'FULL' || kind === 'B1' ? (
      <DailyReportCard
        key={`${band}-${scene ?? 'none'}-${clothes.length}-${clothes.reduce((m, c) => Math.max(m, c.createdAt), 0)}`}
        weather={weather}
        clothes={clothes}
        profile={profile}
        sceneKey={scene}
        candidates={displayCandidates}
        onSelect={setSelected}
        outfitKey={outfitKey}
      />
    ) : null

  return (
    <section className="space-y-3">
      <SceneSelector value={scene} onChange={handleScene} />

      {state === 'EMPTY' && <FormulaOutfitCard weather={weather} sceneKey={scene} profile={profile} />}

      {state === 'PARTIAL' && kind === 'B1' && (
        <MixedOutfitCard
          weather={weather}
          clothes={clothes}
          sceneKey={effectiveScene}
          gender={profile?.gender}
          profile={profile}
          comment={daily}
          slotsOverride={selectedCandidate?.slots}
          reasonOverride={constraintNote}
          titleOverride={sceneFallback ? '日常方案' : undefined}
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
          sceneKey={scene}
          comment={daily}
          slotsOverride={selectedCandidate?.slots}
        />
      )}

      <RerollBar
        hidden={hideReroll || state === 'EMPTY' || kind === 'B2'}
        hasNext={canReroll}
        activeAdjustment={adjustment}
        remembered={remembered}
        onReroll={handleReroll}
        onAdjust={handleAdjust}
      />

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
