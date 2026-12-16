// 自定义场景：把用户随口说的一句话（见家长 / 周五下班撸串 / 下雨天）映射到内置场景规则。
// 纯本地关键词匹配，不调 AI、不新增场景立绘；映射不到固定场合时只按温度档推荐。
import type { SceneKey } from './recommend'

export interface CustomScene {
  id: string
  /** 用户输入的原话（裁剪后，最多 16 字） */
  label: string
  /** 映射到的内置场景规则；null 表示不套固定场合，只按温度档 */
  base: SceneKey | null
  /** 一句话说明，展示在选择器下方 */
  tagline: string
  /** 输入里带「雨」等天气词时标记，便于提示带伞 */
  rainHint?: boolean
}

interface Rule {
  kw: string[]
  base: SceneKey | null
  tagline: string
}

/** 顺序即优先级：越具体的场合放越前面 */
const RULES: Rule[] = [
  { kw: ['面试', '求职', '应聘', '答辩'], base: 'INTERVIEW', tagline: '稳重得体，避开运动感' },
  { kw: ['见家长', '家长', '父母', '长辈', '拜年', '见岳', '见公婆', '亲戚'], base: 'INTERVIEW', tagline: '端庄干净，显得靠谱' },
  { kw: ['婚礼', '伴郎', '伴娘', '喜酒', '婚宴', '订婚', '寿宴', '酒席'], base: 'INTERVIEW', tagline: '体面利落，不抢新人风头' },
  { kw: ['汇报', '述职', '开会', '会议', '见客户', '客户', '谈判', '出差', '通勤', '上班', '办公', '工作日', '周一'], base: 'COMMUTE', tagline: '利落耐看，适合正式一点的场合' },
  { kw: ['约会', '相亲', '纪念日', '看电影', '电影', '聚会', '朋友', '逛街', '撸串', '烧烤', '宵夜', '喝酒', '吃饭', '下午茶', '咖啡', '看展'], base: 'DATE', tagline: '干净精致，带一点松弛感' },
  { kw: ['健身', '运动', '跑步', '撸铁', '游泳', '爬山', '徒步', '球', '骑行', '羽毛球', '瑜伽', '接孩子', '带娃'], base: 'SPORT', tagline: '轻便透气，方便活动' },
]

const RAIN_WORDS = ['雨']

/** 解析一句场景话：命中关键词就套对应内置规则，否则退化为「只按温度档」 */
export function parseSceneText(input: string): CustomScene | null {
  const label = input.trim().replace(/\s+/g, ' ').slice(0, 16)
  if (!label) return null
  const text = label.toLowerCase()
  const rule = RULES.find((r) => r.kw.some((k) => text.includes(k)))
  const rainy = RAIN_WORDS.some((k) => text.includes(k))
  let tagline = rule?.tagline ?? '按今天的温度档来配，不套固定场合'
  if (rainy && !rule) tagline = '按雨天温度档推荐，出门记得带伞'
  return {
    id: `cs-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`,
    label,
    base: rule?.base ?? null,
    tagline,
    rainHint: rainy || undefined,
  }
}

const STORAGE_KEY = 'outfit-custom-scenes-v1'
const MAX_SCENES = 6

function isCustomScene(v: unknown): v is CustomScene {
  if (!v || typeof v !== 'object') return false
  const s = v as Partial<CustomScene>
  return (
    typeof s.id === 'string' &&
    typeof s.label === 'string' &&
    s.label.trim().length > 0 &&
    (s.base === null || ['COMMUTE', 'DATE', 'INTERVIEW', 'SPORT'].includes(String(s.base))) &&
    typeof s.tagline === 'string'
  )
}

export function listCustomScenes(): CustomScene[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isCustomScene).slice(0, MAX_SCENES)
  } catch {
    return []
  }
}

function write(list: CustomScene[]): CustomScene[] {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    // 存储被禁用时本次会话仍可用
  }
  return list
}

/** 收藏到「我的常驻场景」：同名去重，最多 6 个，最新的排最前 */
export function saveCustomScene(scene: CustomScene): CustomScene[] {
  const rest = listCustomScenes().filter((s) => s.label !== scene.label)
  return write([scene, ...rest].slice(0, MAX_SCENES))
}

export function removeCustomScene(id: string): CustomScene[] {
  return write(listCustomScenes().filter((s) => s.id !== id))
}