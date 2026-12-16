import { useEffect, useMemo, useRef, useState } from 'react'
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
import { localDateKey, readDailyState, recentOutfitKeys } from '../../lib/coach-store'
import { listLookbook } from '../../lib/lookbook-store'
import {
  ADJUSTMENT_LABEL,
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
import type { CustomScene } from '../../lib/custom-scenes'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { BodyProfile } from '../../types/models'

/** 由首页固定操作条调用的控制句柄 */
export interface OutfitControls {
  reroll: () => void
  adjust: (adj: StyleAdjustment | null) => void
  canReroll: boolean
  activeAdjustment: StyleAdjustment | null
  /** 换不了时的说明：空衣橱和「衣橱只有一套」说不同的话 */
  dryNote: string
  dryAction: string
}

interface OutfitRecommendProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
  /** 首页把「换一套」提到固定操作条时置 true，内联操作条不再渲染 */
  hideReroll?: boolean
  /** 渲染期写入，供上层固定操作条取用 */
  controlsRef?: { current: OutfitControls | null }
  /** 空衣橱时把「拍 3 件开搭」向导交给上层打开 */
  onStartKit?: () => void
}

export default function OutfitRecommend({ weather, clothes, profile, hideReroll = false, controlsRef, onStartKit }: OutfitRecommendProps) {
  const [builtinScene, setBuiltinScene] = useState<SceneKey | null>(null)
  const [customScene, setCustomScene] = useState<CustomScene | null>(null)
  // 自定义场景映射到内置规则（base）；映射不到时只按温度档
  const scene: SceneKey | null = customScene ? customScene.base : builtinScene
  const [selected, setSelected] = useState(0)
  const [adjustment, setAdjustment] = useState<StyleAdjustment | null>(null)
  const [seed, setSeed] = useState(0)
  const [remembered, setRemembered] = useState(false)
  const [recentPicks, setRecentPicks] = useState<string[]>([])
  const [blockedCombos, setBlockedCombos] = useState<string[]>([])
  /** 换一套 / 微调没有换出不同搭配时的说明，避免点了没反应 */
  const [rerollNote, setRerollNote] = useState('')
  const noteTimer = useRef<number | null>(null)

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

  /**
   * 昨天及更早推过的组合要避开；但今天日报里存的那一条就是当前首选，
   * 不能把自己屏蔽掉（否则换一套换到第 2 套后候选会凭空只剩 1 套）。
   */
  function skipKeys(extra: string[] = []): string[] {
    const daily = readDailyState()
    const today = localDateKey()
    const older = recentOutfitKeys().filter(
      (k) => !(daily.date === today && daily.entry?.date === today && daily.entry?.outfitKey === k),
    )
    return [...extra, ...older]
  }

  const candidates = useMemo(
    () =>
      state === 'EMPTY' || kind === 'B2'
        ? []
        : outfitCandidates(weather, clothes, profile, scene ?? undefined, {
            excludeKeys: skipKeys(),
            seed,
            preference,
            blockedCombos,
            recentPicks,
          }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, kind, weather, clothes, profile, scene, seed, preference, blockedCombos, recentPicks],
  )
  const baselineCandidates = useMemo(
    () => (state === 'EMPTY' || kind === 'B2' ? [] : outfitCandidates(weather, clothes, profile, undefined)),
    [state, kind, weather, clothes, profile],
  )
  const sceneFallback = Boolean(scene) && candidates.length === 0 && baselineCandidates.length > 0
  const displayCandidates = sceneFallback ? baselineCandidates : candidates
  const selectedCandidate = displayCandidates[selected] ?? displayCandidates[0] ?? null
  const sceneLabel = customScene?.label ?? SCENES.find((s) => s.key === scene)?.label ?? ''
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
  const canReroll = displayCandidates.length > 1

  function flashNote(message: string) {
    setRerollNote(message)
    if (noteTimer.current) window.clearTimeout(noteTimer.current)
    noteTimer.current = window.setTimeout(() => setRerollNote(''), 4200)
  }

  useEffect(
    () => () => {
      if (noteTimer.current) window.clearTimeout(noteTimer.current)
    },
    [],
  )

  /** 按与主列表相同的口径预演候选，用于判断这次操作有没有换出不同的搭配 */
  function peekCandidates(nextSeed: number, extraExclude: string[], pref: StyleAdjustment | null) {
    if (state === 'EMPTY' || kind === 'B2') return []
    return outfitCandidates(weather, clothes, profile, scene ?? undefined, {
      excludeKeys: skipKeys(extraExclude),
      seed: nextSeed,
      preference: pref,
      blockedCombos,
      recentPicks,
    })
  }

  function resetSceneState() {
    setSelected(0)
    setRemembered(false)
    setSeed(0)
    setRerollNote('')
  }

  function handleScene(next: SceneKey | null) {
    resetRerollCount(scene)
    setCustomScene(null)
    setBuiltinScene(next)
    resetSceneState()
  }

  /** 自由输入 / 收藏的自定义场景：清掉内置选中，改用它映射的规则 */
  function handleCustomScene(next: CustomScene | null) {
    resetRerollCount(scene)
    setBuiltinScene(null)
    setCustomScene(next)
    resetSceneState()
  }

  /** 把「换不出新组合」说清楚，而不是点了没反应 */
  const NO_MORE_NOTE = '今天能换的就这一套了，换不出新组合；加一件上装或下装，我就能再排。'

  function handleReroll() {
    const current = displayCandidates[selected]
    if (!current) return
    setRerollNote('')
    const count = bumpRerollCount(scene)
    if (count >= REROLL_THRESHOLD) {
      rememberPreference(scene, adjustment)
      setRemembered(true)
    }
    if (selected < displayCandidates.length - 1) {
      setSelected(selected + 1)
      return
    }
    // 本轮到头了：换一个新 seed 重排，从不同于当前的那一套接着换
    const nextSeed = seed + 1
    const nextList = peekCandidates(nextSeed, [], preference)
    const altIndex = nextList.findIndex((c) => c.outfitKey !== current.outfitKey)
    setSeed(nextSeed)
    if (altIndex >= 0) {
      setSelected(altIndex)
    } else {
      setSelected(0)
      flashNote(NO_MORE_NOTE)
    }
  }

  /** 点「没穿」：把当前这套记入组合黑名单并立刻换一套；衣橱里没有别的组合时如实说明 */
  function handleSkipped() {
    const currentKey = outfitKey
    const nextSeed = seed + 1
    const nextList = peekCandidates(nextSeed, [currentKey], preference)
    const altIndex = nextList.findIndex((c) => c.outfitKey !== currentKey)
    setBlockedCombos((prev) => (prev.includes(currentKey) ? prev : [...prev, currentKey]))
    setSeed(nextSeed)
    if (altIndex >= 0) {
      setSelected(altIndex)
      flashNote('「没穿」记下了：这套以后不推，已换一套')
    } else {
      setSelected(0)
      flashNote('「没穿」记下了：这套以后不推。衣橱里目前只有这一套能搭，暂时换不了别的；再加一件上装或下装，我就能排新组合')
    }
  }

  const dryNote =
    state === 'EMPTY'
      ? '这套按今天温度算好的，就这一套。拍一件你自己的衣服，才能真的换。'
      : '今天能换的只有这一套了。再加一件上装或下装，我就能排新组合。'
  const dryAction = state === 'EMPTY' ? '去拍一件' : '去加一件'

  useEffect(() => {
    if (controlsRef)
      controlsRef.current = {
        reroll: handleReroll,
        adjust: handleAdjust,
        canReroll,
        activeAdjustment: adjustment,
        dryNote,
        dryAction,
      }
  })

  function handleAdjust(adj: StyleAdjustment | null) {
    let nextSeed = seed
    let nextSel = 0
    if (adj) {
      const current = displayCandidates[selected]
      nextSeed = seed + 1
      const nextList = peekCandidates(nextSeed, [], adj)
      if (current) {
        const altIndex = nextList.findIndex((c) => c.outfitKey !== current.outfitKey)
        if (altIndex >= 0) {
          nextSel = altIndex
          setRerollNote('')
        } else {
          flashNote(`按「${ADJUSTMENT_LABEL[adj]}」能挑的还是这一套；加几件单品我再往这个方向找`)
        }
      }
    } else {
      nextSeed = seed + 1
      setRerollNote('')
    }
    setAdjustment(adj)
    if (adj) recordAdjustment(adj)
    setSeed(nextSeed)
    setSelected(nextSel)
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
      <SceneSelector
        value={scene}
        onChange={handleScene}
        custom={customScene}
        onPickCustom={handleCustomScene}
        onClearCustom={() => handleCustomScene(null)}
      />

      {state === 'EMPTY' && (
        <FormulaOutfitCard
          weather={weather}
          sceneKey={scene}
          profile={profile}
          sceneLabelOverride={customScene?.label}
          taglineOverride={customScene?.tagline}
          onStartKit={onStartKit}
        />
      )}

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
        <FormulaOutfitCard
          weather={weather}
          sceneKey={scene}
          owned={clothes}
          profile={profile}
          sceneLabelOverride={customScene?.label}
          taglineOverride={customScene?.tagline}
        />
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

      {rerollNote && (
        <p role="status" className="mt-1 text-center text-[11px] text-amber-600">
          {rerollNote}
        </p>
      )}

      <FeedbackBar
        key={outfitKey}
        weather={weather}
        sceneKey={state === 'FULL' ? null : scene}
        plan={todayPlan}
        itemIds={itemIds}
        outfitKey={outfitKey}
        weatherBand={band}
        onSkipped={handleSkipped}
      />
    </section>
  )
}
