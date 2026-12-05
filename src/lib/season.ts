export function seasonOf(month: number): string {
  if (month >= 3 && month <= 5) return '春'
  if (month >= 6 && month <= 8) return '夏'
  if (month >= 9 && month <= 11) return '秋'
  return '冬'
}

/** 本地按月判定换季首周：3 月/9 月的前 7 天 */
export function isSeasonChangeWeek(now = new Date()): boolean {
  return (now.getMonth() === 2 || now.getMonth() === 8) && now.getDate() <= 7
}
