/** id 候选链的纯逻辑：决定一次换址/取词先试哪条通道 */

import type { IdQuery } from './types'

export interface IdCandidateInput {
  /** 宿主回传的随机 id（30 分钟有效） */
  metaId: string
  /** 宿主回传的酷我 id（长期稳定） */
  metaRid: string
  /** 搜索时记录的时间戳；旧数据可能没有 */
  metaIdAt: number | null
  /** 扩展内存缓存里最近换到的新 id */
  cachedId: string
  cachedRid: string
  /** 缓存 id 的获取时间（0 表示无） */
  cachedIdAt: number
  now: number
  /** 是否允许把 upstream_id_kw 当入参（需要「用 id」权限） */
  allowRid: boolean
  /** 随机 id 的安全使用期 */
  idSafeMs: number
}

const uniqPush = (list: IdQuery[], item: IdQuery): void => {
  const key = 'id' in item ? `id:${item.id}` : `rid:${item.upstream_id_kw}`
  const exists = list.some((entry) =>
    'id' in entry ? `id:${entry.id}` === key : `rid:${entry.upstream_id_kw}` === key
  )
  if (!exists) list.push(item)
}

/**
 * 候选顺序：
 * 1. 酷我 id（稳定，收藏里缓存被删后仍可取流）—— 仅在有「用 id」权限时；
 * 2. 内存缓存里的新随机 id（比宿主 meta 里的更新）；
 * 3. 宿主 meta 里的随机 id（没有时间戳时也试一次，交给 404 兜底）。
 *
 * 明确过期的随机 id 不再尝试，直接交给调用方走「回查搜索」，省一次必然失败的请求。
 */
export const buildIdCandidates = (input: IdCandidateInput): IdQuery[] => {
  const list: IdQuery[] = []

  const rid = input.cachedRid || input.metaRid
  if (input.allowRid && rid) uniqPush(list, { upstream_id_kw: rid })

  const cachedFresh =
    input.cachedId.length > 0 &&
    input.cachedIdAt > 0 &&
    input.now - input.cachedIdAt < input.idSafeMs
  if (cachedFresh) uniqPush(list, { id: input.cachedId })

  const metaFresh =
    input.metaId.length > 0 &&
    (input.metaIdAt == null || input.now - input.metaIdAt < input.idSafeMs)
  if (metaFresh && !cachedFresh) uniqPush(list, { id: input.metaId })

  return list
}

/** 搜索结果回写缓存时，用于判断是否还能复用 */
export const isFreshId = (obtainedAt: number, now: number, idSafeMs: number): boolean =>
  obtainedAt > 0 && now - obtainedAt < idSafeMs
