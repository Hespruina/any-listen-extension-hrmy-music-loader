/** 上游 Song → AnyListen MusicInfoOnline 的映射 */

import { API_BASE, PAGE_SIZE, QUALITY_128, QUALITY_320, SOURCE_ID } from '../shared/constants'
import type { Song } from '../shared/types'

export type MusicInfoOnline = AnyListen_API.MusicInfoOnline

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** 秒 → "mm:ss"（AnyListen 的 interval 格式） */
export const formatInterval = (seconds: unknown): string | null => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null
  const total = Math.round(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * AnyListen 音质键 → 上游音质。
 *
 * 上游只提供 128k 与 320k；192k 及以上统一取 320k（宁可多给码率，也不降级到 128k）。
 */
export const upstreamQuality = (quality: string | null | undefined): '128k' | '320k' =>
  quality === '128k' ? QUALITY_128 : QUALITY_320

/** 判断上游条目是否可用于展示与后续取链 */
export const isValidSong = (song: unknown): song is Song => {
  if (!song || typeof song !== 'object') return false
  const item = song as Record<string, unknown>
  return str(item.id).length > 0 && str(item.title).length > 0
}

/** 上游封面端点：按随机 id 走路径，按酷我 id 走查询串 */
export const artUrl = (query: { id?: string; upstreamIdKw?: string }): string => {
  if (query.upstreamIdKw) return `${API_BASE}/art?upstream_id_kw=${encodeURIComponent(query.upstreamIdKw)}`
  if (query.id) return `${API_BASE}/art/${encodeURIComponent(query.id)}`
  return ''
}

/**
 * 生成 MusicInfoOnline。
 *
 * - `meta.musicId` 是 30 分钟有效的随机 id；`meta.upstreamIdKw` 是长期稳定的酷我 id
 *   （只有带「取 id」权限的凭据才会拿到）；
 * - `meta.searchedAt` 记录随机 id 的获取时间，播放时据此跳过必然过期的 id；
 * - `meta.source` 必须是本扩展的资源 id，否则宿主播放时找不到本扩展；
 * - `meta.qualitys` 必须非空，否则宿主校验会丢弃整条结果（MusicFree Source Loader 实测）；
 * - 有「用 id」权限时封面直接用酷我 id 构造，收藏超过 30 分钟后封面也不会失效。
 */
export const toMusicInfo = (
  song: Song,
  now: number = Date.now(),
  preferRidArt = false
): MusicInfoOnline => {
  const musicId = String(song.id)
  const upstreamIdKw = str(song.upstream_id_kw)
  const cover = str(song.cover)
  const picUrl = preferRidArt && upstreamIdKw ? artUrl({ upstreamIdKw }) : cover || artUrl({ id: musicId })

  return {
    id: `hr_${musicId}`,
    name: str(song.title),
    singer: str(song.artist),
    interval: formatInterval(song.duration),
    isLocal: false,
    meta: {
      musicId,
      upstreamIdKw,
      searchedAt: now,
      albumName: str(song.album),
      picUrl: picUrl || null,
      createTime: now,
      updateTime: now,
      posTime: now,
      source: SOURCE_ID,
      qualitys: {
        [QUALITY_128]: { sizeStr: null },
        [QUALITY_320]: { sizeStr: null },
      },
    },
  }
}

/** 从 musicInfo 取上游随机 id（搜索时写入 meta.musicId） */
export const getMusicId = (musicInfo: MusicInfoOnline): string => {
  const meta = musicInfo.meta as Record<string, unknown>
  return str(meta.musicId) || musicInfo.id.replace(/^hr_/, '')
}

/** 从 musicInfo 取酷我 id（新搜索结果才带） */
export const getUpstreamIdKw = (musicInfo: MusicInfoOnline): string => {
  const meta = musicInfo.meta as Record<string, unknown>
  return str(meta.upstreamIdKw)
}

/** 随机 id 的获取时间；旧数据没有该字段时返回 null */
export const getSearchedAt = (musicInfo: MusicInfoOnline): number | null => {
  const meta = musicInfo.meta as Record<string, unknown>
  const value = meta.searchedAt
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/**
 * 封面地址：优先用已写入的 picUrl；缺失时按「酷我 id → 随机 id」回落到上游封面端点。
 * 传入 allowRid 表示当前凭据有「用 id」权限。
 */
export const getPicUrl = (musicInfo: MusicInfoOnline, allowRid = false): string => {
  const meta = musicInfo.meta as Record<string, unknown>
  const pic = str(meta.picUrl)
  if (pic) return pic
  const upstreamIdKw = allowRid ? getUpstreamIdKw(musicInfo) : ''
  if (upstreamIdKw) return artUrl({ upstreamIdKw })
  return artUrl({ id: getMusicId(musicInfo) })
}

/** 分页总数：上游只给 has_more，没有总数，按页大小推算（与 MusicFree 加载器一致） */
export const estimateTotal = (page: number, received: number, hasMore: boolean): number => {
  if (hasMore) return page * PAGE_SIZE + PAGE_SIZE
  return (page - 1) * PAGE_SIZE + received
}
