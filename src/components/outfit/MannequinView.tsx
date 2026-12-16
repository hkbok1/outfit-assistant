import { useState } from 'react'
import { bandImageSrc, outfitImageSrc } from '../../lib/illustrations'
import type { SceneKey, TempBand, Gender } from '../../lib/recommend'

/**
 * 搭配示意图：只渲染整套静态图（通用插画，不是真人试穿）。
 * 命名上刻意不叫「上身效果」，避免让用户以为这是自己的照片模拟。
 * 原换装预览依赖分层槽位色块，插画库没有同场景同档多候选、运行时也无二次生成，
 * 点击只会留下占位色块，故按用户指令整体删除；此组件不再提供任何换装控件。
 * 图片源：有场景只用场景图，无场景用默认档；场景图失败直接文字失败态，绝不静默换默认图。
 */

interface MannequinViewProps {
  band: TempBand
  sceneKey?: SceneKey | null
  gender?: Gender
}

export default function MannequinView({ band, sceneKey, gender }: MannequinViewProps) {
  const [failed, setFailed] = useState(false)
  const sceneSrc = outfitImageSrc(band, sceneKey, gender)
  const bandSrc = bandImageSrc(band, gender)
  const currentSrc = sceneKey ? sceneSrc : bandSrc

  return (
    <figure className="mx-auto w-64 max-w-full space-y-1 text-center">
      <div className="relative aspect-square w-full" role="img" aria-label="搭配示意图">
        {!failed ? (
          <img
            src={currentSrc}
            alt="整套搭配示意图"
            loading="lazy"
            onError={() => setFailed(true)}
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          <p className="flex h-full items-center justify-center text-xs text-gray-400">
            示意图加载失败
          </p>
        )}
      </div>
      <figcaption className="text-[11px] text-gray-400">搭配示意图 · 通用插画，不是真人试穿</figcaption>
    </figure>
  )
}
