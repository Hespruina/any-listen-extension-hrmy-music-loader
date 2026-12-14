/** AnyListen 资源动作 → HRMYMusic 上游端点（v1） */

import { DEFAULT_SEARCH_LIMIT, SOURCE_ID } from '../shared/constants'
import { buildQuery } from '../shared/query'
import { getLyric, getPlayUrl, searchSongs } from './api'
import { log, musicUtils, registerResourceAction, t } from './host'
import { canUseUpstreamId, ensureIdentity } from './identity'
import {
  estimateTotal,
  getPicUrl,
  isValidSong,
  toMusicInfo,
  upstreamQuality,
} from './map'
import { callWithIds } from './resolver'
import { readSettings } from './settings'

type ResourceActions = Parameters<typeof registerResourceAction>[0]
type MusicSearchParams = Parameters<NonNullable<ResourceActions['musicSearch']>>[0]
type MusicUrlParams = Parameters<NonNullable<ResourceActions['musicUrl']>>[0]
type MusicCommonParams = Parameters<NonNullable<ResourceActions['musicLyric']>>[0]
type MusicPicParams = Parameters<NonNullable<ResourceActions['musicPic']>>[0]

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const LABEL = {
  search: () => t('label.search'),
  url: () => t('label.url'),
  lyric: () => t('label.lyric'),
}

const musicSearch = async (params: MusicSearchParams) => {
  const page = Math.max(1, Number(params.page) || 1)
  const requested = Number(params.limit)
  const limit = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : DEFAULT_SEARCH_LIMIT
  const query = buildQuery(params.name, params.artist)
  if (!query) return { list: [], total: 0, page, limit }

  const settings = await readSettings()
  // 有「用 id」权限时，封面直接用酷我 id 构造，收藏超过 30 分钟也不会变成裂图
  if (settings.credentialsPresent) await ensureIdentity(settings).catch(() => {})
  const preferRidArt = canUseUpstreamId()

  const startedAt = Date.now()
  const result = await searchSongs(query, page, { settings, label: LABEL.search() })
  const items = result.data.items ?? []
  const hasMore = result.data.has_more === true
  const list = items.slice(0, limit).filter(isValidSong)
  const withRid = list.filter((song) => str(song.upstream_id_kw).length > 0).length

  log.info(
    `[hrmymusic] search "${query}" page=${page}: ${list.length} item(s)` +
      `${withRid ? `, ${withRid} with kw id` : ''} in ${Date.now() - startedAt}ms` +
      ` (attempts=${result.attempts}${result.waitedMs ? `, waited ${result.waitedMs}ms` : ''})`
  )

  const now = Date.now()
  return {
    list: list.map((song) => toMusicInfo(song, now, preferRidArt)),
    total: estimateTotal(page, list.length, hasMore),
    page,
    limit,
  }
}

const musicUrl = async (params: MusicUrlParams) => {
  const settings = await readSettings()
  const quality = upstreamQuality(params.quality)

  const data = await callWithIds(params.musicInfo, {
    settings,
    label: LABEL.url(),
    run: (query) => getPlayUrl(query, quality, { settings, label: LABEL.url() }),
    getRid: (result) => str(result.upstream_id_kw),
  })

  const directUrl = str(data.url)
  if (!directUrl) throw new Error(t('error.noUrl', { name: params.musicInfo.name }))

  // 与 MusicFree 加载器一致：直链经宿主代理，规避渲染进程的 CORS；失败则回退直链
  const url = await musicUtils
    .createProxyUrl(directUrl, {}, settings.cacheEnabled)
    .catch((error: unknown) => {
      log.warn(`[hrmymusic] proxy url failed, fallback to direct url: ${(error as Error).message}`)
      return directUrl
    })

  log.info(
    `[hrmymusic] url for "${params.musicInfo.name}" (${quality}) ok${
      data.expires_in ? `, expires in ${data.expires_in}s` : ''
    }`
  )
  return { quality: data.quality || quality, url }
}

const musicLyric = async (params: MusicCommonParams) => {
  const settings = await readSettings()
  const data = await callWithIds(params.musicInfo, {
    settings,
    label: LABEL.lyric(),
    run: (query) => getLyric(query, { settings, label: LABEL.lyric() }),
  })

  const lyric = data.lyric ?? ''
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

const musicPic = async (params: MusicPicParams): Promise<string> =>
  getPicUrl(params.musicInfo, canUseUpstreamId())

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
