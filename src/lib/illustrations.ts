// 插画资产映射：按温度档 + 公式槽位选一件代表单品图层。
// 资产为本地自有 PNG（public/illustrations/，构建期去底压缩），运行时不联网、不调 AI。
import type { SceneKey, Slot, TempBand, Gender } from './recommend'

export const ILLUS_BASE = '/illustrations'

/** 按性别选整套图目录：男性走 outfits-male，女性 / 未指定走 outfits */
function outfitDir(gender?: Gender): string {
  return gender === 'MALE' ? 'outfits-male' : 'outfits'
}

/**
 * 整套图路径：优先场景图 `<SCENE>-<BAND>.png`，无场景 / 场景图缺失回落默认 `<BAND>.png`。
 * 两级回落由视图 onError 链式处理；本函数只给首选路径。
 */
export function outfitImageSrc(band: TempBand, sceneKey?: SceneKey | null, gender?: Gender): string {
  const dir = outfitDir(gender)
  if (sceneKey) return `${ILLUS_BASE}/${dir}/${sceneKey}-${band}.png`
  return `${ILLUS_BASE}/${dir}/${band}.png`
}

/** 默认档整套图路径（场景图回落兜底） */
export function bandImageSrc(band: TempBand, gender?: Gender): string {
  return `${ILLUS_BASE}/${outfitDir(gender)}/${band}.png`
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

