/**
 * 换址 / 歌词的 id 解析器。
 *
 * 解决的核心问题：搜索返回的随机 id 只有 30 分钟有效，收藏或歌单里的歌过一夜就取不到流；
 * 而酷我 id（upstream_id_kw）是长期稳定的，只要凭据有「用 id」权限就能直接换址。
 *
 * 顺序：酷我 id → 内存里的新随机 id → 宿主 meta 里的随机 id → 全失败则按「歌名+歌手」
 * 回查一次搜索，拿新 id/酷我 id 再试；回查结果缓存在内存里，避免每次播放都吃搜索配额。
 *
 * 401 一律直接抛出（凭据配错必须看得见），403 只降级当前这首的通道，绝不静默变访客。
 */

import { ID_CACHE_LIMIT, ID_SAFE_MS } from '../shared/constants'
import { buildIdCandidates } from '../shared/identifier'
import { buildQuery, normalizeText } from '../shared/query'
import type { IdQuery, Song } from '../shared/types'
import { searchSongs } from './api'
import { isForbidden, isStaleId, isUnauthorized, isUnavailable } from './http'
import { log, t } from './host'
import { canUseUpstreamId, credentialsSignature, ensureIdentity } from './identity'
import { getMusicId, getSearchedAt, getUpstreamIdKw, type MusicInfoOnline } from './map'
import type { RuntimeSettings } from './settings'

interface CacheEntry {
  id: string
  rid: string
  idAt: number
  ridAt: number
}

const cache = new Map<string, CacheEntry>()

/** 以随机 id 作为稳定键：宿主回传的 meta.musicId 不会随后续刷新而改变 */
const cacheKeyOf = (info: MusicInfoOnline): string =>
  getMusicId(info) || info.id || `${info.name}\u0000${info.singer}`

const remember = (info: MusicInfoOnline, patch: { id?: string; rid?: string }): void => {
  const key = cacheKeyOf(info)
  const prev = cache.get(key)
  const now = Date.now()
  const entry: CacheEntry = {
    id: patch.id ?? prev?.id ?? '',
    rid: patch.rid ?? prev?.rid ?? '',
    idAt: patch.id ? now : (prev?.idAt ?? 0),
    ridAt: patch.rid ? now : (prev?.ridAt ?? 0),
  }
  cache.delete(key)
  cache.set(key, entry)
  if (cache.size > ID_CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
}

/** 「用 id」被 403 拒绝后，本次会话不再尝试该通道（凭据变更后自动解除） */
let ridBlockedFor = ''
const isRidBlocked = (settings: RuntimeSettings): boolean =>
  ridBlockedFor !== '' && ridBlockedFor === credentialsSignature(settings)
const blockRid = (settings: RuntimeSettings): void => {
  ridBlockedFor = credentialsSignature(settings)
}

const resolveAllowRid = async (settings: RuntimeSettings): Promise<boolean> => {
  if (!settings.credentialsPresent || isRidBlocked(settings)) return false
  await ensureIdentity(settings)
  return canUseUpstreamId()
}

const pickMatch = (items: Song[], info: MusicInfoOnline): Song | null => {
  const title = normalizeText(info.name)
  const singer = normalizeText(info.singer)
  if (!title) return null
  const sameTitle = items.filter((item) => normalizeText(item.title) === title)
  return (
    sameTitle.find((item) => singer.length > 0 && normalizeText(item.artist).includes(singer)) ??
    sameTitle[0] ??
    null
  )
}

/** 回查：按歌名+歌手搜索一次，取标题匹配度最高的一条 */
const searchFresh = async (
  info: MusicInfoOnline,
  settings: RuntimeSettings
): Promise<Song | null> => {
  const query = buildQuery(info.name, info.singer)
  if (!query) return null

  const result = await searchSongs(query, 1, { settings, label: t('label.refreshSearch') })
  const hit = pickMatch(result.data.items ?? [], info)
  if (!hit) return null

  remember(info, { id: String(hit.id), rid: hit.upstream_id_kw })
  return hit
}

export interface IdCallOptions<T> {
  settings: RuntimeSettings
  label: string
  run: (query: IdQuery) => Promise<{ data: T }>
  /** 从成功响应里提取 upstream_id_kw（换址响应会回传） */
  getRid?: (data: T) => string
}

/**
 * 依次尝试候选通道；全部失效时回查一次搜索再试。
 * 最多两轮，不会无限递归。
 */
export const callWithIds = async <T>(
  info: MusicInfoOnline,
  options: IdCallOptions<T>
): Promise<T> => {
  const { settings } = options
  let lastError: unknown = null

  for (let round = 0; round < 2; round++) {
    const allowRid = await resolveAllowRid(settings)
    const cached = cache.get(cacheKeyOf(info))
    const candidates = buildIdCandidates({
      metaId: getMusicId(info),
      metaRid: getUpstreamIdKw(info),
      metaIdAt: getSearchedAt(info),
      cachedId: cached?.id ?? '',
      cachedRid: cached?.rid ?? '',
      cachedIdAt: cached?.idAt ?? 0,
      now: Date.now(),
      allowRid,
      idSafeMs: ID_SAFE_MS,
    })

    for (const query of candidates) {
      try {
        const result = await options.run(query)
        const rid = options.getRid?.(result.data) ?? ''
        if (rid) remember(info, { rid })
        return result.data
      } catch (error) {
        if (isUnauthorized(error)) throw error
        if (isForbidden(error) && 'upstream_id_kw' in query) {
          log.warn(
            `[hrmymusic] ${options.label}: key has no "use id" permission, fallback to random id`
          )
          blockRid(settings)
          lastError = error
          continue
        }
        if (isStaleId(error) || isUnavailable(error)) {
          lastError = error
          continue
        }
        throw error
      }
    }

    if (round === 1) break

    const hit = await searchFresh(info, settings).catch((error: unknown) => {
      log.warn(
        `[hrmymusic] ${options.label}: re-search for "${info.name}" failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return null
    })
    if (!hit) break
    log.info(`[hrmymusic] ${options.label}: refreshed ids for "${info.name}"`)
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(t('error.missingId', { name: info.name }))
}
