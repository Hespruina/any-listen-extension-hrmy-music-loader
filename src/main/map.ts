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

/**
 * 生成 MusicInfoOnline。
 *
 * - `meta.musicId` 存上游随机 id（换址/歌词/封面都用它），`meta.source` 必须是本扩展的
 *   资源 id，否则宿主播放时找不到本扩展；
 * - `meta.qualitys` 必须非空，否则宿主校验会丢弃整条结果（MusicFree Source Loader 实测）；
 * - 封面用上游返回的绝对地址（可能为空串）。
 */
export const toMusicInfo = (song: Song, now: number = Date.now()): MusicInfoOnline => {
  const musicId = String(song.id)
  const cover = str(song.cover)
  return {
    id: `hr_${musicId}`,
    name: str(song.title),
    singer: str(song.artist),
    interval: formatInterval(song.duration),
    isLocal: false,
    meta: {
      musicId,
      albumName: str(song.album),
      picUrl: cover || null,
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

/** 从 musicInfo 取上游 id（搜索时写入 meta.musicId） */
export const getMusicId = (musicInfo: MusicInfoOnline): string => {
  const meta = musicInfo.meta as Record<string, unknown>
  return str(meta.musicId) || musicInfo.id.replace(/^hr_/, '')
}

/** 封面地址：优先用搜索结果里的 cover，缺失时回落到上游封面端点 */
export const getPicUrl = (musicInfo: MusicInfoOnline): string => {
  const meta = musicInfo.meta as Record<string, unknown>
  const pic = str(meta.picUrl)
  if (pic) return pic
  const id = getMusicId(musicInfo)
  return id ? `${API_BASE}/art/${encodeURIComponent(id)}` : ''
}

/** 分页总数：上游只给 has_more，没有总数，按页大小推算（与 MusicFree 加载器一致） */
export const estimateTotal = (page: number, received: number, hasMore: boolean): number => {
  if (hasMore) return page * PAGE_SIZE + PAGE_SIZE
  return (page - 1) * PAGE_SIZE + received
}
