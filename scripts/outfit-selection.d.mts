import type { Slot } from '../src/lib/recommend'

export interface ResolvedOutfitPiece {
  slot: Slot
  asset: string
  label: string
}

export interface CardOutfit {
  pieces: ResolvedOutfitPiece[]
  imageSrc: string
}

export const BANDS: readonly string[]
export const SCENES: readonly string[]
export const ASSET_LABELS: Record<string, string>
export const OUTFIT_SLOT_ORDER: readonly Slot[]
export const FORMULA_PIECES: Record<string, ResolvedOutfitPiece[]>

export function resolveSlots(
  band: string,
  sceneKey?: string | null,
): Partial<Record<Slot, string>>

export function resolveOutfitPieces(
  band: string,
  sceneKey?: string | null,
  gender?: string,
): ResolvedOutfitPiece[]

export function resolveCardOutfit(
  band: string,
  sceneKey?: string | null,
  gender?: string,
): CardOutfit

export function audit(sceneKey: string, band: string, slots: Partial<Record<Slot, string>>): void

export const SCENE_REQUIRE: Record<string, { denyKeywords?: string[]; shoeDenylist?: string[]; requireShoeKeywords?: string[] }>
