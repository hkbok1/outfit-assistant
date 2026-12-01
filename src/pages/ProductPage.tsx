import { useParams } from 'react-router-dom'
import { ShoppingBag } from 'lucide-react'
import { findMockProduct, formatPrice } from '../lib/recommend'

/** 商品详情占位页：当前仅展示 mock 商品信息，真实商品详情/下单链路未开发 */
export default function ProductPage() {
  const { productId } = useParams<{ productId: string }>()
  const product = productId ? findMockProduct(productId) : null

  if (!product) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <ShoppingBag className="text-gray-300" size={32} />
        <p className="text-sm text-gray-400">商品不存在或已下架（占位页）</p>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div
        className="flex aspect-square w-full items-center justify-center rounded-2xl"
        style={{ backgroundColor: product.color }}
      >
        <ShoppingBag size={40} className="text-gray-400" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-lg font-semibold text-gray-800">{product.title}</h1>
        <p className="text-base font-medium text-indigo-600">{formatPrice(product.priceCents)}</p>
        <p className="text-xs text-gray-400">商品详情、评价与下单链路尚未开发，当前为内测占位数据。</p>
      </div>
    </div>
  )
}
