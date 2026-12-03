// 选品决策层（批五从旧整套合成脚本迁移；旧脚本已删除）。
// 只保留档位/场景选品、resolveSlots 与 audit 红线；不含任何槽位、贴图、合成、生图逻辑。
// 合成管线已废止；本文件供入库校验/60 对断言/未来生成端复用。

export const BANDS = ['HOT', 'WARM', 'MILD', 'COOL', 'CHILLY', 'FREEZING']
export const SCENES = ['COMMUTE', 'DATE', 'INTERVIEW', 'SPORT']

/** 各温度档槽位 → 单品资产名（不含扩展名）；与 src/lib/illustrations.ts 的 MAP 保持一致 */
export const BAND_MAP = {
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

/** 场景 → 档 → 槽位覆盖单品；未覆盖的槽回落到默认 BAND_MAP。空字符串表示该槽位不出件。
 *  选品差异硬要求：同档 5 套（默认 + 四场景）两两不同；INTERVIEW 正装向（衬衫 / 西裤 / 正装鞋，
 *  禁运动鞋 / 凉鞋 / 短裤），COMMUTE 可保留休闲鞋与牛仔，二者同档至少 1 槽不同单品。 */
export const SCENE_BAND_MAP = {
  COMMUTE: {
    HOT: { TOP: 'shirt-chambray', BOTTOM: 'bottom-jeans-wide-blue', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    WARM: { TOP: 'shirt-chambray', BOTTOM: 'bottom-jeans-wide-blue', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    MILD: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'knit-cardigan', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    COOL: { TOP: 'knit-sweater', BOTTOM: 'bottom-jeans-wide-blue', OUTER: 'jacket-olive', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    CHILLY: { TOP: 'knit-sweater', BOTTOM: 'bottom-jeans-wide-blue', OUTER: 'jacket-padded', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
    FREEZING: { TOP: 'knit-sweater', BOTTOM: 'bottom-jeans-wide-blue', OUTER: 'down-light', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
  },
  INTERVIEW: {
    HOT: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-bag-white-chain' },
    WARM: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-bag-white-chain' },
    MILD: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'outer-tweed-beige', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    COOL: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'outer-tweed-beige', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    CHILLY: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'outer-tweed-beige', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
    FREEZING: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'down-light', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
  },
  DATE: {
    HOT: { TOP: 'top-tee-white-cropped', BOTTOM: 'skirt-pleated', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    WARM: { TOP: 'top-tee-white-cropped', BOTTOM: 'skirt-pleated', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    MILD: { TOP: 'shirt-chambray', BOTTOM: 'skirt-pleated', OUTER: 'knit-cardigan', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    COOL: { TOP: 'knit-sweater', BOTTOM: 'skirt-pleated', OUTER: 'outer-tweed-beige', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    CHILLY: { TOP: 'knit-sweater', BOTTOM: 'skirt-pleated', OUTER: 'jacket-padded', SHOES: 'boots-ankle', ACCESSORY: 'accessory-necklace-gold' },
    FREEZING: { TOP: 'knit-sweater', BOTTOM: 'skirt-pleated', OUTER: 'down-light', SHOES: 'boots-ankle', ACCESSORY: 'accessory-necklace-gold' },
  },
  SPORT: {
    HOT: { TOP: 'top-tee-white-cropped', BOTTOM: 'shorts-cotton', SHOES: 'sneakers-white', ACCESSORY: '' },
    WARM: { TOP: 'top-tee-white-cropped', BOTTOM: 'shorts-cotton', SHOES: 'sneakers-white', ACCESSORY: '' },
    MILD: { TOP: 'top-tee-white-cropped', BOTTOM: 'shorts-khaki', OUTER: 'knit-cardigan', SHOES: 'sneakers-white' },
    COOL: { TOP: 'knit-sweater', BOTTOM: 'pants-straight', OUTER: 'jacket-olive', SHOES: 'sneakers-white' },
    CHILLY: { TOP: 'knit-sweater', BOTTOM: 'pants-straight', OUTER: 'jacket-padded', SHOES: 'sneakers-white' },
    FREEZING: { TOP: 'knit-sweater', BOTTOM: 'pants-straight', OUTER: 'down-light', SHOES: 'sneakers-white' },
  },
}

/** 场景合规红线：面试禁运动鞋 / 凉鞋 / 短裤；运动必须运动鞋 */
export const SCENE_RULES = {
  INTERVIEW: { deny: ['sneakers-white', 'sandals', 'shorts-cotton', 'shorts-khaki'] },
  SPORT: { requireShoes: 'sneakers-white' },
}

/** 合并默认档与场景覆盖；覆盖值为空串表示该槽不出件 */
export function resolveSlots(band, sceneKey) {
  const base = { ...BAND_MAP[band] }
  if (!sceneKey) return base
  const overlay = SCENE_BAND_MAP[sceneKey]?.[band] ?? {}
  for (const [slot, asset] of Object.entries(overlay)) {
    if (asset === '') delete base[slot]
    else base[slot] = asset
  }
  return base
}

export function audit(sceneKey, band, slots) {
  const rule = SCENE_RULES[sceneKey]
  if (!rule) return
  const assets = Object.values(slots)
  if (rule.deny) {
    for (const bad of rule.deny) {
      if (assets.includes(bad)) throw new Error(`${sceneKey}/${band} 违规出现禁用单品 ${bad}`)
    }
  }
  if (rule.requireShoes && slots.SHOES !== rule.requireShoes) {
    throw new Error(`${sceneKey}/${band} 运动鞋缺失：${slots.SHOES ?? '无'}`)
  }
}

/** 6 张默认档文件名（顺序固定） */
export const DEFAULT_FILES = BANDS.map((band) => `${band}.png`)

/** 24 张场景图文件名 */
export const SCENE_FILES = SCENES.flatMap((scene) => BANDS.map((band) => `${scene}-${band}.png`))

/** 30 张全集文件名 */
export const ALL_FILES = [...DEFAULT_FILES, ...SCENE_FILES]
