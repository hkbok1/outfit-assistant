import { useState } from 'react'
import { bandImageSrc, outfitImageSrc } from '../../lib/illustrations'
import type { SceneKey, TempBand } from '../../lib/recommend'

/**
 * 上身大图：只渲染整套静态图。
 * 原换装预览依赖分层槽位色块，插画库没有同场景同档多候选、运行时也无二次生成，
 * 点击只会留下占位色块，故按用户指令整体删除；此组件不再提供任何换装控件。
 * 图片回落：场景图 → 默认档 → 文字失败态（绝不渲染色块/占位图）。
 */

interface MannequinViewProps {
  band: TempBand
  sceneKey?: SceneKey | null
}

export default function MannequinView({ band, sceneKey }: MannequinViewProps) {
  const [stage, setStage] = useState<'scene' | 'band' | 'failed'>('scene')
  const sceneSrc = outfitImageSrc(band, sceneKey)
  const bandSrc = bandImageSrc(band)
  const currentSrc = stage === 'scene' ? sceneSrc : bandSrc

  function handleImgError() {
    if (stage === 'scene') setStage('band')
    else setStage('failed')
  }

  return (
    <div
      className="relative mx-auto aspect-square w-64 max-w-full"
      role="img"
      aria-label="上身效果大图"
    >
      {stage !== 'failed' ? (
        <img
          src={currentSrc}
          alt="整套搭配上身效果"
          loading="lazy"
          onError={handleImgError}
          className="absolute inset-0 h-full w-full object-contain"
        />
      ) : (
        <p className="flex h-full items-center justify-center text-xs text-gray-400">
          上身图加载失败
        </p>
      )}
    </div>
  )
}
