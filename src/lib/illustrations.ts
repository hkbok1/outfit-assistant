// 插画资产映射：按温度档 + 公式槽位选一件代表单品图层。
// 资产为本地自有 PNG（public/illustrations/，构建期去底压缩），运行时不联网、不调 AI。
import type { SceneKey, Slot, TempBand } from './recommend'

export const ILLUS_BASE = '/illustrations'

/** 512 系槽位框（与 scripts/illustrations-outfits.mjs 对齐；分层色块兜底态共用） */
export interface SlotBox {
  x: number
  y: number
  w: number
  h: number
}

export const SLOT_BOX: Record<Slot, SlotBox> = {
  TOP: { x: 190, y: 127, w: 132, h: 110 },
  BOTTOM: { x: 206, y: 246, w: 100, h: 186 },
  OUTER: { x: 176, y: 128, w: 160, h: 162 },
  SHOES: { x: 198, y: 432, w: 116, h: 54 },
  ACCESSORY: { x: 216, y: 152, w: 80, h: 76 },
}

/**
 * 整套图路径：优先场景图 `<SCENE>-<BAND>.png`，无场景 / 场景图缺失回落默认 `<BAND>.png`。
 * 两级回落由视图 onError 链式处理；本函数只给首选路径。
 */
export function outfitImageSrc(band: TempBand, sceneKey?: SceneKey | null): string {
  if (sceneKey) return `${ILLUS_BASE}/outfits/${sceneKey}-${band}.png`
  return `${ILLUS_BASE}/outfits/${band}.png`
}

/** 默认档整套图路径（场景图回落兜底） */
export function bandImageSrc(band: TempBand): string {
  return `${ILLUS_BASE}/outfits/${band}.png`
}

/** 各温度档每个槽位对应的资产名（不含扩展名）；缺槽位留空，视图回退占位色块 */
const MAP: Record<TempBand, Partial<Record<Slot, string>>> = {
  HOT: {
    TOP: 'top-tee-white-cropped',
    BOTTOM: 'shorts-cotton',
    SHOES: 'sandals',
    ACCESSORY: 'accessory-necklace-gold',
  },
  WARM: {
    TOP: 'top-tee-white-cropped',
    BOTTOM: 'bottom-jeans-wide-blue',
    SHOES: 'sneakers-white',
    ACCESSORY: 'accessory-bag-white-chain',
  },
  MILD: {
    TOP: 'shirt-chambray',
    BOTTOM: 'pants-straight',
    OUTER: 'knit-cardigan',
    SHOES: 'loafers-casual',
  },
  COOL: {
    TOP: 'knit-sweater',
    BOTTOM: 'pants-straight',
    OUTER: 'jacket-olive',
    SHOES: 'loafers-casual',
  },
  CHILLY: {
    TOP: 'knit-sweater',
    BOTTOM: 'pants-straight',
    OUTER: 'jacket-padded',
    SHOES: 'boots-ankle',
    ACCESSORY: 'accessory-necklace-gold',
  },
  FREEZING: {
    TOP: 'knit-sweater',
    BOTTOM: 'pants-straight',
    OUTER: 'down-light',
    SHOES: 'boots-ankle',
    ACCESSORY: 'accessory-necklace-gold',
  },
}

/** 返回该槽位插画的同源路径；无对应资产时返回 null（视图回退占位色块） */
export function illustrationFor(band: TempBand, slot: Slot): string | null {
  const asset = MAP[band]?.[slot]
  return asset ? `${ILLUS_BASE}/${asset}.png` : null
}

export interface ItemMeta {
  /** long：长风衣，按自身长度渲染，不开新槽 */
  extent?: 'regular' | 'long'
  /** full：连衣裙整件套；v1 仅登记，裙装叠穿模式 v2 */
  type?: 'full'
}

/** 单品版型 / 连体标记（与 public/illustrations/manifest.json 保持一致，静态读取不联网） */
const ITEM_META: Record<string, ItemMeta> = {
  'trench-beige': { extent: 'long' },
  'dress-floral': { type: 'full' },
}

export function itemMeta(asset: string): ItemMeta {
  return ITEM_META[asset] ?? {}
}

