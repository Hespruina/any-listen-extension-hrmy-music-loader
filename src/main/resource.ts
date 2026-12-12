/** AnyListen 资源动作 → HRMYMusic 上游端点 */

import { DEFAULT_SEARCH_LIMIT, SOURCE_ID } from '../shared/constants'
import { getLyricById, getPlayUrl, searchSongs } from './api'
import { log, musicUtils, registerResourceAction, t } from './host'
import { isNotFound, type ApiResult } from './http'
import {
  estimateTotal,
  getMusicId,
  getPicUrl,
  isValidSong,
  toMusicInfo,
  upstreamQuality,
  type MusicInfoOnline,
} from './map'
import { readSettings, type RuntimeSettings } from './settings'

type ResourceActions = Parameters<typeof registerResourceAction>[0]
type MusicSearchParams = Parameters<NonNullable<ResourceActions['musicSearch']>>[0]
type MusicUrlParams = Parameters<NonNullable<ResourceActions['musicUrl']>>[0]
type MusicCommonParams = Parameters<NonNullable<ResourceActions['musicLyric']>>[0]
type MusicPicParams = Parameters<NonNullable<ResourceActions['musicPic']>>[0]

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** 宿主传 name + artist，上游只接受一个 q；artist 已包含在歌名里时不重复拼接 */
export const buildQuery = (name: string, artist?: string): string => {
  const title = str(name)
  const singer = str(artist)
  if (!singer || title.toLowerCase().includes(singer.toLowerCase())) return title
  return `${title} ${singer}`.trim()
}

const normalize = (value: string): string => value.toLowerCase().replace(/[\s\-_/·.]/g, '')

const LABEL = {
  search: () => t('label.search'),
  url: () => t('label.url'),
  lyric: () => t('label.lyric'),
  refreshSearch: () => t('label.refreshSearch'),
}

/**
 * 上游搜索返回的 id 只在 30 分钟内有效；播放/取词遇到 404 时按「歌名 + 歌手」回查一次，
 * 拿到新 id 再重试。仅在 404 时触发，不会给正常请求增加额外搜索配额。
 */
const findFreshId = async (
  musicInfo: MusicInfoOnline,
  settings: RuntimeSettings
): Promise<string | null> => {
  const query = buildQuery(musicInfo.name, musicInfo.singer)
  if (!query) return null

  const result = await searchSongs(query, 1, { settings, label: LABEL.refreshSearch() })
  const targetTitle = normalize(musicInfo.name)
  const targetSinger = normalize(musicInfo.singer ?? '')

  const sameTitle = result.data.items.filter((song) => normalize(song.title) === targetTitle)
  const hit =
    sameTitle.find((song) => targetSinger && normalize(song.artist).includes(targetSinger)) ??
    sameTitle[0]
  return hit ? String(hit.id) : null
}

/** 先按原 id 取，404 时回查新 id 再取一次 */
const withFreshId = async <T>(
  musicInfo: MusicInfoOnline,
  settings: RuntimeSettings,
  label: string,
  run: (id: string, afterRefresh: boolean) => Promise<ApiResult<T>>
): Promise<ApiResult<T>> => {
  const id = getMusicId(musicInfo)
  if (!id) throw new Error(t('error.missingId', { name: musicInfo.name }))

  try {
    return await run(id, false)
  } catch (error) {
    if (!isNotFound(error)) throw error

    log.warn(`[hrmymusic] ${label}: id "${id}" is stale (404), re-searching "${musicInfo.name}"`)
    const freshId = await findFreshId(musicInfo, settings).catch((searchError: unknown) => {
      log.warn(`[hrmymusic] ${label}: re-search failed: ${(searchError as Error).message}`)
      return null
    })
    if (!freshId) throw error
    return run(freshId, true)
  }
}

const musicSearch = async (params: MusicSearchParams) => {
  const page = Math.max(1, Number(params.page) || 1)
  const requested = Number(params.limit)
  const limit = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : DEFAULT_SEARCH_LIMIT
  const query = buildQuery(params.name, params.artist)
  if (!query) return { list: [], total: 0, page, limit }

  const settings = await readSettings()
  const startedAt = Date.now()
  const result = await searchSongs(query, page, { settings, label: LABEL.search() })
  const items = result.data.items ?? []
  const hasMore = result.data.has_more === true
  const list = items.slice(0, limit).filter(isValidSong)

  log.info(
    `[hrmymusic] search "${query}" page=${page}: ${list.length} item(s) in ${
      Date.now() - startedAt
    }ms (attempts=${result.attempts}${result.waitedMs ? `, waited ${result.waitedMs}ms` : ''})`
  )

  return {
    list: list.map((song) => toMusicInfo(song)),
    total: estimateTotal(page, list.length, hasMore),
    page,
    limit,
  }
}

const musicUrl = async (params: MusicUrlParams) => {
  const settings = await readSettings()
  const quality = upstreamQuality(params.quality)
  const result = await withFreshId(params.musicInfo, settings, LABEL.url(), (id) =>
    getPlayUrl(id, quality, { settings, label: LABEL.url() })
  )

  const directUrl = str(result.data.url)
  if (!directUrl) throw new Error(t('error.noUrl', { name: params.musicInfo.name }))

  // 与 MusicFree 加载器一致：直链经宿主代理，规避渲染进程的 CORS；失败则回退直链
  const url = await musicUtils
    .createProxyUrl(directUrl, {}, settings.cacheEnabled)
    .catch((error: unknown) => {
      log.warn(
        `[hrmymusic] proxy url failed, fallback to direct url: ${(error as Error).message}`
      )
      return directUrl
    })

  log.info(
    `[hrmymusic] url for "${params.musicInfo.name}" (${quality}) ok${
      result.data.expires_in ? `, expires in ${result.data.expires_in}s` : ''
    }`
  )
  return { quality: result.data.quality || quality, url }
}

const musicLyric = async (params: MusicCommonParams) => {
  const settings = await readSettings()
  const result = await withFreshId(params.musicInfo, settings, LABEL.lyric(), (id) =>
    getLyricById(id, { settings, label: LABEL.lyric() })
  )

  const lyric = result.data.lyric ?? ''
  if (!lyric.trim()) throw new Error(t('error.noLyric', { name: params.musicInfo.name }))

  return {
    lyric,
    tlyric: null,
    rlyric: null,
    name: params.musicInfo.name,
    singer: params.musicInfo.singer,
    interval: params.musicInfo.interval,
  }
}

const musicPic = async (params: MusicPicParams): Promise<string> => getPicUrl(params.musicInfo)

export const initResource = (): void => {
  registerResourceAction({
    musicSearch: (params) => {
      if (params.source && params.source !== SOURCE_ID) throw new Error(`Unknown source: ${params.source}`)
      return musicSearch(params)
    },
    musicPic: (params) => musicPic(params),
    musicUrl: (params) => musicUrl(params),
    musicLyric: (params) => musicLyric(params),
  })
}
