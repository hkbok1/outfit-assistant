// 衣橱 / 身体档案的导出与导入备份：全部记录（图片转 base64 dataURL）+ 档案打包单个 JSON。
// 导入只新增，不覆盖、不删除现有数据；默认跳过已存在同款；非法 JSON 在解析阶段即报错，不半写入。
import type { BodyProfile, ClothCategory, Pattern, Season, SizeParsed, FitResult } from '../types/models'
import {
  listClothes,
  saveClothes,
  garmentKey,
  type WardrobeRecord,
  type WardrobeDraft,
} from './wardrobe-store'
import { getProfile, saveProfile } from './profile-store'
import { listLookbook, importLookbookEntry, type LookbookEntry } from './lookbook-store'
import { getFeedbackProfile, saveFeedbackProfile } from './coach-store'
import { CATEGORY_OPTIONS, SEASON_OPTIONS, COLOR_OPTIONS, STYLE_OPTIONS, PATTERN_OPTIONS } from './tagging'

export const BACKUP_SCHEMA_VERSION = 3
/** 单文件导入大小前置提示阈值：100MB */
export const BACKUP_SIZE_WARN_BYTES = 100 * 1024 * 1024

const CATEGORY_VALUES = new Set(CATEGORY_OPTIONS.map((o) => o.value))
const SEASON_VALUES = new Set(SEASON_OPTIONS.map((o) => o.value))
const COLOR_VALUES = new Set(COLOR_OPTIONS.map((o) => o.value))
const STYLE_VALUES = new Set(STYLE_OPTIONS.map((o) => o.value))
const PATTERN_VALUES = new Set(PATTERN_OPTIONS.map((o) => o.value))

/** 备份内的单条衣物：Blob 图片转为 dataURL 字符串 */
interface BackupCloth {
  name: string
  category: ClothCategory
  color: string
  style: string
  season: Season
  /** 花纹五档；旧备份缺值按 SOLID 兜底，不升 schema 版本 */
  pattern?: Pattern
  /** 品牌参考；v1 旧备份没有该字段 */
  brand?: string
  sizeLabel: string
  sizeParsed: SizeParsed | null
  note: string
  fit: FitResult | null
  wornCount: number
  createdAt: number
  image: string
  label: string | null
}

export interface BackupFile {
  schemaVersion: number
  exportedAt: number
  profile: BodyProfile | null
  clothes: BackupCloth[]
  lookbook?: LookbookEntry[]
  feedbackProfile?: string
}

export interface ImportSummary {
  total: number
  added: number
  skipped: number
  failed: number
}

// ---------- Blob ↔ dataURL ----------

function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('read blob failed'))
    reader.readAsDataURL(blob)
  })
}

async function dataURLToBlob(dataUrl: string): Promise<Blob> {
  const response = await fetch(dataUrl)
  if (!response.ok) throw new Error('decode image failed')
  return response.blob()
}

// ---------- 导出 ----------

/** 读取全部衣橱记录与身体档案，打包为可序列化备份对象（图片已转 dataURL） */
export async function buildBackup(): Promise<BackupFile> {
  const [clothes, profile, lookbook] = await Promise.all([listClothes(), getProfile(), listLookbook()])
  const feedbackProfile = getFeedbackProfile()?.text ?? ''
  const items: BackupCloth[] = []
  for (const c of clothes) {
    const image = await blobToDataURL(c.imageBlob)
    const label = c.labelBlob ? await blobToDataURL(c.labelBlob) : null
    items.push({
      name: c.name,
      category: c.category,
      color: c.color,
      style: c.style,
      season: c.season,
      pattern: c.pattern,
      brand: c.brand ?? '',
      sizeLabel: c.sizeLabel,
      sizeParsed: c.sizeParsed,
      note: c.note,
      fit: c.fit,
      wornCount: c.wornCount,
      createdAt: c.createdAt,
      image,
      label,
    })
  }
  return { schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: Date.now(), profile, clothes: items, lookbook, feedbackProfile }
}

/** 生成下载文件名：outfit-backup-YYYYMMDD-HHmm.json */
export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
  return `outfit-backup-${stamp}.json`
}

// ---------- 解析与校验（不写库） ----------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function pickEnum<T extends string>(allowed: Set<string>, raw: unknown, fallback: T): T {
  return typeof raw === 'string' && allowed.has(raw) ? (raw as T) : fallback
}

/** 解析并校验备份文本；结构非法时抛带中文文案的 Error，调用方据此提示且不写库 */
export function parseBackup(text: string): BackupFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('备份文件不是有效 JSON，未导入任何数据')
  }
  if (!isObject(raw)) throw new Error('备份文件结构不正确，未导入任何数据')
  const version = raw.schemaVersion
  if (version !== 1 && version !== 2 && version !== 3) {
    throw new Error(`备份版本不支持（当前 ${BACKUP_SCHEMA_VERSION}，文件 ${String(version)}），未导入任何数据`)
  }
  if (!Array.isArray(raw.clothes)) throw new Error('备份文件缺少衣物清单，未导入任何数据')

  const clothes: BackupCloth[] = raw.clothes.map((item, index) => {
    if (!isObject(item)) throw new Error(`第 ${index + 1} 条衣物记录不完整，未导入任何数据`)
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!name) throw new Error(`第 ${index + 1} 条衣物缺少名称，未导入任何数据`)
    const image = typeof item.image === 'string' && item.image.startsWith('data:') ? item.image : ''
    if (!image) throw new Error(`第 ${index + 1} 条衣物缺少图片，未导入任何数据`)
    return {
      name,
      category: pickEnum(CATEGORY_VALUES, item.category, 'OTHER'),
      color: pickEnum(COLOR_VALUES, item.color, 'OTHER'),
      style: pickEnum(STYLE_VALUES, item.style, 'OTHER'),
      season: pickEnum(SEASON_VALUES, item.season, 'ALL'),
      pattern: pickEnum(PATTERN_VALUES, item.pattern, 'SOLID'),
      brand: typeof item.brand === 'string' ? item.brand.trim().slice(0, 20) : '',
      sizeLabel: typeof item.sizeLabel === 'string' ? item.sizeLabel : '',
      sizeParsed: isObject(item.sizeParsed) ? (item.sizeParsed as SizeParsed) : null,
      note: typeof item.note === 'string' ? item.note : '',
      fit: isObject(item.fit) ? (item.fit as unknown as FitResult) : null,
      wornCount: typeof item.wornCount === 'number' && Number.isFinite(item.wornCount) ? item.wornCount : 0,
      createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
      image,
      label: typeof item.label === 'string' && item.label.startsWith('data:') ? item.label : null,
    }
  })

  const profile = isObject(raw.profile) ? (raw.profile as unknown as BodyProfile) : null
  const lookbook = Array.isArray(raw.lookbook)
    ? (raw.lookbook as LookbookEntry[]).filter(
        (e): e is LookbookEntry => isObject(e) && typeof e.id === 'string' && typeof e.outfitKey === 'string',
      )
    : []
  const feedbackProfile = typeof raw.feedbackProfile === 'string' ? raw.feedbackProfile : ''
  return { schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: Date.now(), profile, clothes, lookbook, feedbackProfile }
}

// ---------- 导入（只新增） ----------

/**
 * 写入备份：逐条处理，防内存堆积；同款跳过，不覆盖 / 不删除现有数据。
 * 档案仅在当前无档案时导入，已有档案不覆盖。解析失败由 parseBackup 抛出，不进入写库流程。
 */
export async function importBackup(backup: BackupFile): Promise<ImportSummary> {
  const existing = await listClothes()
  const existingKeys = new Set(existing.map((r) => garmentKey(r)))

  let added = 0
  let skipped = 0
  let failed = 0

  for (const item of backup.clothes) {
    try {
      if (existingKeys.has(garmentKey(item))) {
        skipped += 1
        continue
      }
      const imageBlob = await dataURLToBlob(item.image)
      const labelBlob = item.label ? await dataURLToBlob(item.label) : null
      const draft: WardrobeDraft = {
        name: item.name,
        category: item.category,
        color: item.color,
        style: item.style,
        season: item.season,
        pattern: item.pattern,
        brand: item.brand ?? '',
        sizeLabel: item.sizeLabel,
        sizeParsed: item.sizeParsed,
        note: item.note,
        imageBlob,
        labelBlob,
        fit: item.fit,
      }
      const saved: WardrobeRecord = await saveClothes(draft)
      existingKeys.add(garmentKey(saved))
      added += 1
    } catch {
      failed += 1
    }
  }

  for (const entry of backup.lookbook ?? []) {
    try {
      await importLookbookEntry(entry)
    } catch {
      // 单条失败不阻断衣物导入
    }
  }
  if (backup.feedbackProfile && !getFeedbackProfile()) saveFeedbackProfile(backup.feedbackProfile)

  // 身体档案：不覆盖现有档案
  const currentProfile = await getProfile()
  if (backup.profile && !currentProfile) {
    try {
      await saveProfile(backup.profile)
    } catch {
      // 档案写入失败不影响衣物汇总
    }
  }

  return { total: backup.clothes.length, added, skipped, failed }
}
