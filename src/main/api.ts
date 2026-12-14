/** 上游端点封装：一个端点一个函数，重试策略统一由 http.ts 处理 */

import type { IdQuery, LyricData, MeData, SearchData, UrlData } from '../shared/types'
import { apiGet, type ApiGetOptions, type ApiResult } from './http'

export const searchSongs = (
  query: string,
  page: number,
  options: ApiGetOptions
): Promise<ApiResult<SearchData>> => apiGet<SearchData>('/search', { q: query, page }, options)

/** 身份、两项 id 权限与各接口限流额度（访客也会返回，权限全 false） */
export const getMe = (options: ApiGetOptions): Promise<ApiResult<MeData>> =>
  apiGet<MeData>('/me', {}, options)

/** 换址：id 与 upstream_id_kw 二选一，后者需要「用 id」权限 */
export const getPlayUrl = (
  query: IdQuery,
  quality: '128k' | '320k',
  options: ApiGetOptions
): Promise<ApiResult<UrlData>> => apiGet<UrlData>('/url', { ...query, quality }, options)

/** 歌词：与换址相同的两条通道 */
export const getLyric = (
  query: IdQuery,
  options: ApiGetOptions
): Promise<ApiResult<LyricData>> => apiGet<LyricData>('/lyric', { ...query }, options)
