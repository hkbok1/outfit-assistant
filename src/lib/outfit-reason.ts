import { coordination } from './aesthetic'
import { colorDot } from './tagging'
import { pieceRole, type FitSlot } from './recommend'

/**
 * 搭配理由由实际选中的单品推导（纯本地、同步、可单测）。
 * 红线：不算得出来就返回空串、整行不渲染；禁止拿空衣橱冷启动公式的通用模板句兜底。
 * 理由里出现的颜色 / 单品名只能来自这套实拍件的标签或名称，不编造图里没有的描述。
 */

/** 标准色值 → 相对亮度（0–255），用于上下装明度比较；PRINT/OTHER 回退中性灰 */
function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2) || 'cc', 16)
  const g = parseInt(h.slice(2, 4) || 'cc', 16)
  const b = parseInt(h.slice(4, 6) || 'cc', 16)
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/** 明度差达到该阈值才判上下深浅关系，否则视为深浅接近、不强调方向 */
const TONE_GAP = 25

/** 上装取 TOP，缺则取外套；下装取 BOTTOM。缺任一不给深浅句 */
function toneRelation(owned: FitSlot[]): string {
  const upper = owned.find((s) => s.slot === 'TOP') ?? owned.find((s) => s.slot === 'OUTER')
  const lower = owned.find((s) => s.slot === 'BOTTOM')
  if (!upper?.cloth || !lower?.cloth) return ''
  const diff = luminance(colorDot(upper.cloth.color)) - luminance(colorDot(lower.cloth.color))
  if (diff > TONE_GAP) return '上浅下深，层次压得住'
  if (diff < -TONE_GAP) return '上深下浅，上装是视觉重点'
  return ''
}

/** 配色结论：复用 coordination 的同色系 / 中性 / 白名单呼应判定；不点名具体色名，避免颜色词越界 */
function coordNote(owned: FitSlot[]): string {
  const res = coordination(owned.map((s) => ({ color: s.cloth!.color })))
  if (!res.valid) return ''
  if (res.families.length === 0) return '中性色为主，好搭不挑'
  if (res.families.length === 1) return '同色系过渡，顺色协调'
  return '上下色相互呼应'
}

/**
 * 由一套实拍件生成搭配理由；无实拍件返回空串（组件据此整行不渲染）。
 * 逐件作用点名复用 recommend 的 pieceRole，不另造第二套逐件逻辑。
 */
export function buildOutfitReason(slots: FitSlot[]): string {
  const owned = slots.filter((s) => s.cloth)
  if (owned.length === 0) return ''

  const roles = owned.map((s) => pieceRole(s.slot, s.cloth!.name))
  const notes = [toneRelation(owned), coordNote(owned)].filter(Boolean)

  return notes.length > 0 ? `${roles.join('；')}。${notes.join('，')}。` : `${roles.join('；')}。`
}
