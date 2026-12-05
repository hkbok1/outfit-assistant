/**
 * 数据模型 TypeScript 类型定义
 * 与 prisma/schema.prisma 中的表结构一一对应。
 * SQLite 不支持 enum，状态/分类字段在库里以 String 存储，这里用联合类型约束取值。
 */

// ---------- 枚举（联合类型） ----------

export type UserRole = 'USER' | 'CREATOR' | 'ADMIN'

export type ClothCategory =
  | 'TOP' // 上装
  | 'BOTTOM' // 下装
  | 'OUTER' // 外套
  | 'DRESS' // 连衣裙
  | 'SHOES' // 鞋履
  | 'ACCESSORY' // 配饰
  | 'OTHER'

export type Season = 'SPRING' | 'SUMMER' | 'AUTUMN' | 'WINTER' | 'ALL'

/** 花纹五档：纯色 / 贴布小图案 / 满印 / 条纹 / 格纹 */
export type Pattern = 'SOLID' | 'DECAL' | 'ALLOVER' | 'STRIPE' | 'CHECK'

export type Occasion = 'DAILY' | 'WORK' | 'DATE' | 'SPORT' | 'PARTY' | 'OTHER'

export type ProductStatus = 'ON_SALE' | 'SOLD_OUT' | 'OFF_SHELF'

export type OrderStatus = 'PENDING' | 'PAID' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'

export type SizeLetter = 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL'

export type FitVerdict = 'FIT' | 'LOOSE' | 'TIGHT' | 'UNKNOWN'

/** 解析后的结构化尺码 */
export interface SizeParsed {
  heightCm?: number | null
  girthCm?: number | null
  letter?: SizeLetter | null
  bodyType?: string | null
}

/** 合身判断结论 */
export interface FitResult {
  verdict: FitVerdict
  reasons: string[]
  category: ClothCategory
}

/** 身体档案（只填一次，本地持久化） */
export interface BodyProfile {
  /** 选品 / 补缺性别口径；未知时不加性别限定 */
  gender?: 'MALE' | 'FEMALE' | 'UNSPECIFIED'
  heightCm?: number | null
  weightKg?: number | null
  shoulderCm?: number | null
  chestCm?: number | null
  waistCm?: number | null
  /** 各品类常穿尺码（字母码或数字码） */
  sizes: Partial<Record<ClothCategory, string>>
  updatedAt: number
}

// ---------- 表模型 ----------

/** 用户 */
export interface User {
  id: string
  role: UserRole
  username: string
  email?: string | null
  passwordHash?: string | null
  nickname?: string | null
  avatarUrl?: string | null
  bio?: string | null
  /** 性别 */
  gender?: string | null
  /** 身高（cm） */
  heightCm?: number | null
  /** 体重（kg） */
  weightKg?: number | null
  createdAt: Date
  updatedAt: Date

  clothes?: ClothItem[]
  outfits?: Outfit[]
  orders?: Order[]
  shop?: CreatorShop | null
}

/** 衣橱衣物 */
export interface ClothItem {
  id: string
  ownerId: string
  category: ClothCategory
  season: Season
  name: string
  brand?: string | null
  color?: string | null
  size?: string | null
  style?: string | null
  sizeLabel?: string | null
  material?: string | null
  /** 实物照片 */
  imageUrl?: string | null
  note?: string | null
  wornCount: number
  createdAt: Date
  updatedAt: Date

  outfits?: Outfit[]
}

/** 搭配方案 */
export interface Outfit {
  id: string
  ownerId: string
  title: string
  occasion: Occasion
  /** 天气标签，配合天气预报 + 穿衣提醒 */
  weatherTag?: string | null
  /** 模拟上身效果图 */
  coverUrl?: string | null
  note?: string | null
  isLiked: boolean
  createdAt: Date
  updatedAt: Date

  clothes?: ClothItem[]
}

/** 达人店铺 */
export interface CreatorShop {
  id: string
  ownerId: string
  name: string
  description?: string | null
  logoUrl?: string | null
  followers: number
  verified: boolean
  createdAt: Date
  updatedAt: Date

  products?: Product[]
}

/** 商品 */
export interface Product {
  id: string
  shopId: string
  title: string
  description?: string | null
  imageUrl?: string | null
  /** 多图画廊，JSON 数组字符串 */
  gallery?: string | null
  category?: string | null
  /** 价格，单位：分 */
  priceCents: number
  stock: number
  status: ProductStatus
  salesCount: number
  createdAt: Date
  updatedAt: Date

  orderItems?: OrderItem[]
}

/** 订单 */
export interface Order {
  id: string
  orderNo: string
  buyerId: string
  status: OrderStatus
  /** 订单总额，单位：分 */
  totalCents: number
  receiverName?: string | null
  receiverPhone?: string | null
  address?: string | null
  remark?: string | null
  createdAt: Date
  updatedAt: Date

  items?: OrderItem[]
}

/** 订单明细（含下单时的商品快照） */
export interface OrderItem {
  id: string
  orderId: string
  productId?: string | null
  productTitle: string
  productImage?: string | null
  /** 成交单价，单位：分 */
  unitPriceCents: number
  quantity: number
  createdAt: Date

  order?: Order | null
  product?: Product | null
}
