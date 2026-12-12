/** 设置项的数值解析（宿主把 input 以字符串存） */

export const toInt = (raw: unknown, fallback: number, min: number, max: number): number => {
  if (raw == null || raw === '') return fallback
  const value = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export const toBool = (raw: unknown, fallback: boolean): boolean =>
  typeof raw === 'boolean' ? raw : raw == null ? fallback : raw === 'true'
