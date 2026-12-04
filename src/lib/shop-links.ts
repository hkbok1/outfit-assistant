// 缺品商品外链跳转：不做站内下单，跳到淘宝 / 京东搜索结果页，新窗口打开。
// 关键词由「性别 + 商品名（含品类）+ 风格词」拼接，如「男式 针织毛衣 通勤」。
import type { MockProduct } from './recommend'

export type ShopGender = 'MALE' | 'FEMALE' | 'UNSPECIFIED'

const GENDER_LABEL: Record<ShopGender, string> = {
  MALE: '男式',
  FEMALE: '女式',
  UNSPECIFIED: '',
}

/** 方案主题 → 搜索用风格词 */
const THEME_SEARCH_WORD: Record<string, string> = {
  CASUAL: '休闲',
  FORMAL: '通勤',
  SPORT: '运动',
}

/** 拼接搜索关键词：性别 + 商品名 + 风格词 */
export function buildSearchKeyword(
  product: MockProduct,
  theme: string,
  gender: ShopGender = 'UNSPECIFIED',
): string {
  const styleWord = THEME_SEARCH_WORD[theme] ?? ''
  return [GENDER_LABEL[gender], product.title, styleWord].filter(Boolean).join(' ')
}

/** 淘宝搜索外链 */
export function taobaoLink(
  product: MockProduct,
  theme: string,
  gender: ShopGender = 'UNSPECIFIED',
): string {
  const q = encodeURIComponent(buildSearchKeyword(product, theme, gender))
  return `https://s.taobao.com/search?q=${q}`
}

/** 京东搜索外链 */
export function jdLink(
  product: MockProduct,
  theme: string,
  gender: ShopGender = 'UNSPECIFIED',
): string {
  const q = encodeURIComponent(buildSearchKeyword(product, theme, gender))
  return `https://search.jd.com/Search?keyword=${q}`
}
