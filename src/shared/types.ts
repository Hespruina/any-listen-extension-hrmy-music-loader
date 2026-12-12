/** 上游 `https://mymusic.zhrhello.top/openapi` 的响应结构（以 openapi.json 为准） */

export interface ApiEnvelope {
  code: number | string
  msg: string
  data?: unknown
}

export interface Song {
  id: string
  title: string
  artist: string
  album?: string
  /** 秒 */
  duration: number
  cover?: string
}

export interface SearchData {
  page: number
  items: Song[]
  has_more?: boolean
}

export interface UrlData {
  url: string
  /** mp3 / ogg / flac / aac */
  type?: string
  quality?: string
  /** 秒 */
  expires_in?: number
}

export interface LyricData {
  lyric: string
  format?: string
}

export interface RootInfo {
  name: string
  version: string
  spec?: string
  endpoints?: string[]
}

/** 宿主 `request` 的最小响应形状（packages/shared/nodejs/request.ts） */
export interface HostResponse {
  statusCode?: number
  headers?: Record<string, string | string[] | undefined>
  body?: unknown
  history?: string[]
}
