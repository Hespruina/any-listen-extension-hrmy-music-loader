/** 上游 `https://mymusic.zhrhello.top/openapi/v1` 的响应结构（以 v1 openapi.json 与实测为准） */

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
  /**
   * 酷我条目 id（纯数字）。只有开通「获取酷我 id」权限的凭据才会收到该字段；
   * 字段缺席即表示没有该权限。
   */
  upstream_id_kw?: string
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
  /** 凭据有「获取酷我 id」权限时回传，可长期复用 */
  upstream_id_kw?: string
}

export interface LyricData {
  lyric: string
  format?: string
}

/** `GET /me`：身份、两项 id 权限与各接口限流额度（访客也会返回，权限全 false） */
export interface MeData {
  version: string
  authenticated: boolean
  key_name: string
  permissions: {
    /** 响应里携带 upstream_id_kw（「取 id」） */
    upstream_id_kw?: boolean
    /** 允许把 upstream_id_kw 当入参（「用 id」） */
    upstream_lookup_kw?: boolean
  }
  limits: Record<string, number | string | null>
}

/** 换址/歌词/信息/封面统一的两条入参通道 */
export type IdQuery = { id: string } | { upstream_id_kw: string }

/** 宿主 `request` 的最小响应形状（packages/shared/nodejs/request.ts） */
export interface HostResponse {
  statusCode?: number
  headers?: Record<string, string | string[] | undefined>
  body?: unknown
  history?: string[]
}
