/** 上游端点封装：一个端点一个函数，重试策略统一由 http.ts 处理 */

import type { LyricData, RootInfo, SearchData, UrlData } from '../shared/types'
import { apiGet, type ApiGetOptions, type ApiResult } from './http'

export const searchSongs = (
  query: string,
  page: number,
  options: ApiGetOptions
): Promise<ApiResult<SearchData>> => apiGet<SearchData>('/search', { q: query, page }, options)

export const getPlayUrl = (
  id: string,
  quality: '128k' | '320k',
  options: ApiGetOptions
): Promise<ApiResult<UrlData>> => apiGet<UrlData>('/url', { id, quality }, options)

export const getLyricById = (id: string, options: ApiGetOptions): Promise<ApiResult<LyricData>> =>
  apiGet<LyricData>('/lyric', { id }, options)

/** 根路径：返回服务名、版本与端点清单（状态命令用） */
export const getRootInfo = (options: ApiGetOptions): Promise<ApiResult<RootInfo>> =>
  apiGet<RootInfo>('', {}, options)
