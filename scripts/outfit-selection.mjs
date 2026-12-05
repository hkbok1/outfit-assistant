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

/** 单品资产 → 具体中文描述；今日照穿卡与场景清单共用 */
export const ASSET_LABELS = {
  'top-tee-white-cropped': '白色短款圆领T恤',
  'shirt-chambray': '浅蓝色棉质衬衫',
  'knit-sweater': '浅灰色针织毛衣',
  'knit-cardigan': '米白色针织开衫',
  'jacket-olive': '橄榄绿休闲夹克',
  'jacket-padded': '浅灰色棉服外套',
  'outer-tweed-beige': '米色粗花呢短外套',
  'trench-beige': '浅卡其色长风衣',
  'down-light': '浅蓝色羽绒服',
  'bottom-jeans-wide-blue': '浅蓝色阔腿牛仔裤',
  'pants-straight': '米白色直筒长裤',
  'shorts-cotton': '浅蓝色牛仔短裤',
  'shorts-khaki': '卡其色短裤',
  'skirt-pleated': '浅灰蓝色百褶半裙',
  'sneakers-white': '白色运动鞋',
  sandals: '米色凉鞋',
  'loafers-casual': '棕色乐福鞋',
  'shoes-flats-white': '白色浅口平底鞋',
  'boots-ankle': '棕色短靴',
  'accessory-bag-white-chain': '白色链条包',
  'accessory-necklace-gold': '金色项链',
  'accessory-scarf': '浅色围巾',
  'accessory-beanie-scarf': '浅灰毛线帽/围巾',
  'dress-floral': '碎花连衣裙',
}

/** 今日照穿卡槽位顺序；配饰单独一行 */
export const OUTFIT_SLOT_ORDER = ['TOP', 'BOTTOM', 'OUTER', 'SHOES', 'ACCESSORY']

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

/**
 * 公式搭配默认态（未点场景 chip）的真实选品：以 v1.2 六张默认整套图为图源反写，
 * 不再使用 BAND_MAP 的旧分层选品（那套只作场景图 base）。
 */
export const FORMULA_PIECES = {
  HOT: [
    { slot: 'TOP', asset: 'top-tee-white-cropped', label: '白色圆领短袖T恤' },
    { slot: 'BOTTOM', asset: 'shorts-cotton', label: '浅蓝色牛仔短裤' },
    { slot: 'SHOES', asset: 'sandals', label: '白色凉鞋' },
    { slot: 'ACCESSORY', asset: '', label: '无' },
  ],
  WARM: [
    { slot: 'TOP', asset: 'shirt-chambray', label: '浅蓝色棉质衬衫' },
    { slot: 'BOTTOM', asset: 'pants-straight', label: '卡其色直筒长裤' },
    { slot: 'SHOES', asset: 'sneakers-white', label: '白色运动鞋' },
    { slot: 'ACCESSORY', asset: '', label: '无' },
  ],
  MILD: [
    { slot: 'TOP', asset: 'top-tee-white-cropped', label: '白色圆领上衣' },
    { slot: 'BOTTOM', asset: 'skirt-pleated', label: '浅灰色及膝半裙' },
    { slot: 'OUTER', asset: 'knit-cardigan', label: '浅灰色短款针织开衫' },
    { slot: 'SHOES', asset: 'shoes-flats-white', label: '白色浅口平底鞋' },
    { slot: 'ACCESSORY', asset: '', label: '无' },
  ],
  COOL: [
    { slot: 'TOP', asset: 'knit-sweater', label: '深灰色高领毛衣' },
    { slot: 'BOTTOM', asset: 'pants-straight', label: '黑色直筒长裤' },
    { slot: 'OUTER', asset: 'trench-beige', label: '短款橄榄绿工装夹克' },
    { slot: 'SHOES', asset: 'boots-ankle', label: '黑色短靴' },
    { slot: 'ACCESSORY', asset: '', label: '无' },
  ],
  CHILLY: [
    { slot: 'TOP', asset: 'knit-sweater', label: '浅灰色高领针织衫' },
    { slot: 'BOTTOM', asset: 'bottom-jeans-wide-blue', label: '深蓝色长裤' },
    { slot: 'OUTER', asset: 'trench-beige', label: '短款浅灰棉服夹克' },
    { slot: 'SHOES', asset: 'boots-ankle', label: '棕色踝靴' },
    { slot: 'ACCESSORY', asset: 'accessory-scarf', label: '浅色围巾' },
  ],
  FREEZING: [
    { slot: 'TOP', asset: 'knit-sweater', label: '米白色高领毛衣' },
    { slot: 'BOTTOM', asset: 'bottom-jeans-wide-blue', label: '深蓝色加绒长裤' },
    { slot: 'OUTER', asset: 'down-light', label: '短款黑色羽绒服' },
    { slot: 'SHOES', asset: 'boots-ankle', label: '浅色雪地靴' },
    { slot: 'ACCESSORY', asset: 'accessory-beanie-scarf', label: '浅灰毛线帽/围巾' },
  ],
}

/** 男性口径回退：下装换直筒长裤，鞋换乐福鞋，女款配饰去掉 */
const MALE_FALLBACK = {
  'skirt-pleated': { asset: 'pants-straight', label: ASSET_LABELS['pants-straight'] },
  'shoes-flats-white': { asset: 'loafers-casual', label: ASSET_LABELS['loafers-casual'] },
  'accessory-necklace-gold': { asset: '', label: '无' },
  'accessory-bag-white-chain': { asset: '', label: '无' },
}

/** 按性别口径回退女向专属单品；FEMALE / UNSPECIFIED 维持原选品 */
function applyGenderFallback(pieces, gender) {
  if (gender !== 'MALE') return pieces
  return pieces.map((piece) => {
    const fallback = MALE_FALLBACK[piece.asset]
    if (!fallback) return piece
    return { ...piece, asset: fallback.asset, label: fallback.label }
  })
}

/** 今日照穿卡唯一数据源：左栏文字与右栏图的选品描述都从这里来 */
export function resolveOutfitPieces(band, sceneKey, gender) {
  if (!sceneKey) return applyGenderFallback(FORMULA_PIECES[band] ?? [], gender)
  const slots = resolveSlots(band, sceneKey)
  const pieces = OUTFIT_SLOT_ORDER.filter((slot) => slots[slot]).map((slot) => ({
    slot,
    asset: slots[slot],
    label: ASSET_LABELS[slots[slot]] ?? slots[slot],
  }))
  if (!pieces.some((piece) => piece.slot === 'ACCESSORY')) {
    pieces.push({ slot: 'ACCESSORY', asset: '', label: '无' })
  }
  return applyGenderFallback(pieces, gender)
}

/** 场景态/公式态共用：一次性给出选品列表与对应整套图，禁止文图各取一条流水线 */
export function resolveCardOutfit(band, sceneKey, gender) {
  const dir = gender === 'MALE' ? 'outfits-male' : 'outfits'
  const imageSrc = sceneKey
    ? `/illustrations/${dir}/${sceneKey}-${band}.png`
    : `/illustrations/${dir}/${band}.png`
  return { pieces: resolveOutfitPieces(band, sceneKey, gender), imageSrc }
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
// 场景禁忌分两类：denyKeywords 作用于全身单品；shoeDenylist 只作用于鞋履槽，避免误伤上衣。
// 通勤/面试/约会排除拖鞋·一字拖·人字拖·居家鞋；运动排除皮鞋·高跟与西装·西裤等正装；面试额外排除破洞与大面积印花（PRINT 在校验层按颜色拦）。
export const SCENE_REQUIRE = {
  COMMUTE: {
    denyKeywords: ['睡衣', '家居', '睡裤', '居家', 'loungewear'],
    shoeDenylist: ['拖鞋', '一字拖', '人字拖', '居家鞋', 'slipper'],
  },
  DATE: {
    denyKeywords: ['睡衣', '家居', '睡裤', '居家', 'loungewear'],
    shoeDenylist: ['拖鞋', '一字拖', '人字拖', '居家鞋', 'slipper', '凉鞋', 'sandal'],
  },
  INTERVIEW: {
    denyKeywords: ['睡衣', '家居', '睡裤', '居家', 'loungewear', '运动鞋', '球鞋', '跑鞋', 'sneaker', 'running', '破洞'],
    shoeDenylist: ['拖鞋', '一字拖', '人字拖', '居家鞋', 'slipper', '凉鞋', 'sandal'],
  },
  SPORT: {
    requireShoeKeywords: ['运动鞋', '球鞋', '跑鞋', 'sneaker', 'running'],
    // 正装类（西装 / 西服 / 西裤 / 礼服等）整体剔除：运动场合再偏利落也不脱离运动属性，不顶出西装搭运动鞋
    denyKeywords: ['睡衣', '家居', '睡裤', '居家', 'loungewear', '西装', '西服', '正装', '西裤', '西装裤', '礼服', '燕尾服'],
    shoeDenylist: ['皮鞋', '高跟', '拖鞋', '一字拖', '人字拖', '居家鞋', 'slipper'],
  },
}
