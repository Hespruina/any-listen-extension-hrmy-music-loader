/**
 * 上游 HTTP 客户端：唯一的出口。
 *
 * 事实（2026-12-14 实测 v1）：
 * - 宿主 `request` 对 `content-type: application/json` 的响应会直接把 body 解析成对象；
 * - 限流：`HTTP 429` + `Retry-After: <秒>` + `{code:"E_BUSY"}`；503 若带 `Retry-After` 也按限流处理；
 * - 凭据：`X-API-Key-Name` + `X-API-Key` 必须成对；只带一半或对不上 = `401 E_UNAUTHORIZED`；
 * - 权限：用 `upstream_id_kw` 当入参而无「用 id」权限 = `403 E_FORBIDDEN`；
 * - 索引外曲目 = `404 E_UNKNOWN_TRACK`（信息/封面），取流可能回 `503 E_UNAVAILABLE`。
 *
 * 本文件**不做任何本地限流**：不排队、不延迟、不限制调用频率。
 * 只有明确的限流信号（429 / E_BUSY，或带 Retry-After 的 503）才提示并自动重试。
 */

import {
  API_BASE,
  API_KEY_HEADER,
  API_KEY_NAME_HEADER,
  USER_AGENT,
} from '../shared/constants'
import { decideRetry, parseRetryAfterMs } from '../shared/retry'
import type { ApiEnvelope, HostResponse } from '../shared/types'
import { log, request, t } from './host'
import { markRateLimited, notifyRateLimit } from './notice'
import type { RuntimeSettings } from './settings'

/** 上游返回的业务错误 / HTTP 错误 */
export class UpstreamError extends Error {
  readonly code: string
  readonly status: number

  constructor(message: string, code: string, status: number) {
    super(message)
    this.name = 'UpstreamError'
    this.code = code
    this.status = status
  }
}

/** 明确的限流：可自动重试 */
export class RateLimitError extends UpstreamError {
  readonly retryAfterMs: number | null

  constructor(message: string, code: string, status: number, retryAfterMs: number | null) {
    super(message, code, status)
    this.name = 'RateLimitError'
    this.retryAfterMs = retryAfterMs
  }
}

/** 本地配置问题（名称/key 只填了一半），请求不会发出 */
export class ConfigError extends UpstreamError {
  constructor(message: string) {
    super(message, 'E_CONFIG', 0)
    this.name = 'ConfigError'
  }
}

const pickHeader = (
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string | string[] | undefined => {
  if (!headers) return undefined
  const lower = name.toLowerCase()
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key]
  }
  return undefined
}

/**
 * 拼接查询串。
 *
 * 不能用全局 `URL` / `URLSearchParams`：扩展主进程跑在 `vm.createContext` 里，
 * 这两个构造函数不存在（MusicFree Source Loader 已实测并自带 polyfill，这里只需要拼接）。
 */
export const buildUrl = (path: string, params: Record<string, string | number | undefined> = {}): string => {
  const pairs: string[] = []
  for (const key of Object.keys(params)) {
    const value = params[key]
    if (value == null || value === '') continue
    pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  }
  const query = pairs.join('&')
  return `${API_BASE}${path}${query ? `?${query}` : ''}`
}

const extractEnvelope = (body: unknown): ApiEnvelope | null => {
  if (body == null) return null
  if (typeof body === 'string') {
    const text = body.trim()
    if (!text) return null
    try {
      const parsed: unknown = JSON.parse(text)
      return parsed && typeof parsed === 'object' ? (parsed as ApiEnvelope) : null
    } catch {
      return null
    }
  }
  if (typeof body === 'object') {
    if (body instanceof Uint8Array) return null
    const record = body as Record<string, unknown>
    if (!('code' in record)) return null
    return record as unknown as ApiEnvelope
  }
  return null
}

const describeStatus = (status: number): string => (status ? `HTTP ${status}` : 'no status')

/** 发出的请求头：访客不带凭据；配置残缺由调用前拦掉，绝不静默降级 */
const buildHeaders = (settings: RuntimeSettings): Record<string, string> => {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'user-agent': USER_AGENT,
  }
  if (settings.credentialsPresent) {
    headers[API_KEY_NAME_HEADER] = settings.apiKeyName
    headers[API_KEY_HEADER] = settings.apiKey
  }
  return headers
}

/**
 * 单次请求：网络错误、非 2xx、业务错误码都在这里归一化成异常。
 * 注意：不做重试，重试由 `apiGet` 统一处理。
 */
const requestOnce = async (
  path: string,
  params: Record<string, string | number | undefined>,
  settings: RuntimeSettings
): Promise<ApiEnvelope> => {
  if (settings.credentialError) {
    throw new ConfigError(
      t('error.credentialIncomplete', {
        missing: settings.credentialError === 'name' ? t('credential.name') : t('credential.key'),
      })
    )
  }

  const url = buildUrl(path, params)

  let response: HostResponse
  try {
    response = (await request(url, {
      method: 'GET',
      headers: buildHeaders(settings),
      timeout: settings.requestTimeoutMs,
    })) as HostResponse
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new UpstreamError(t('error.network', { message }), 'E_NETWORK', 0)
  }

  const status = Number(response.statusCode) || 0
  const envelope = extractEnvelope(response.body)
  const bodyCode = envelope ? String(envelope.code) : ''
  const bodyMessage = envelope?.msg ? String(envelope.msg) : ''
  const retryAfterMs = parseRetryAfterMs(pickHeader(response.headers, 'retry-after'))

  // 限流：429 / E_BUSY 一定算；503 / E_UNAVAILABLE 只有带 Retry-After 才算
  // （不带头的 503 是「资源取不到」，重试只会白等）
  const isBusy = status === 429 || bodyCode === 'E_BUSY'
  const isUnavailable = status === 503 || bodyCode === 'E_UNAVAILABLE'
  if (isBusy || (isUnavailable && retryAfterMs != null)) {
    throw new RateLimitError(
      bodyMessage || describeStatus(status),
      bodyCode || `E_HTTP_${status}`,
      status,
      retryAfterMs
    )
  }

  if (status === 401 || bodyCode === 'E_UNAUTHORIZED') {
    throw new UpstreamError(
      t('error.unauthorized', {
        name: settings.apiKeyName || '-',
        message: bodyMessage || describeStatus(status),
      }),
      'E_UNAUTHORIZED',
      status
    )
  }

  if (status === 403 || bodyCode === 'E_FORBIDDEN') {
    throw new UpstreamError(
      t('error.forbidden', { message: bodyMessage || describeStatus(status) }),
      'E_FORBIDDEN',
      status
    )
  }

  if (bodyCode === 'E_UNKNOWN_TRACK') {
    throw new UpstreamError(t('error.unknownTrack'), bodyCode, status)
  }

  if (bodyCode === 'E_NOT_FOUND') {
    throw new UpstreamError(t('error.notFound'), bodyCode, status)
  }

  if (isUnavailable) {
    throw new UpstreamError(
      bodyMessage || t('error.unavailable'),
      bodyCode || 'E_UNAVAILABLE',
      status
    )
  }

  if (status < 200 || status >= 300) {
    throw new UpstreamError(
      bodyMessage || describeStatus(status),
      bodyCode || `E_HTTP_${status}`,
      status
    )
  }

  if (!envelope) {
    throw new UpstreamError(t('error.invalidBody'), 'E_INVALID_BODY', status)
  }

  if (String(envelope.code) !== '0') {
    throw new UpstreamError(bodyMessage || t('error.unknown'), bodyCode || 'E_UNKNOWN', status)
  }

  return envelope
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

export interface ApiGetOptions {
  settings: RuntimeSettings
  /** 用于提示文案，如「搜索」「获取播放地址」 */
  label: string
}

export interface ApiResult<T> {
  data: T
  /** 实际发出的请求次数（含重试） */
  attempts: number
  /** 累计因限流等待的毫秒数 */
  waitedMs: number
}

/**
 * 带「限流自动重试」的 GET。
 *
 * - 只对明确限流重试；401/403/404 与业务错误立即抛出，交给调用方处理；
 * - 每次重试前按 `Retry-After` 等待，无该头时按 1s/2s/4s 退避；
 * - 等待超过设置上限时直接失败并说明原因（避免搜索挂住一两分钟）。
 */
export const apiGet = async <T>(
  path: string,
  params: Record<string, string | number | undefined>,
  options: ApiGetOptions
): Promise<ApiResult<T>> => {
  const { settings, label } = options
  let attempts = 0
  let waitedMs = 0

  for (;;) {
    attempts++
    try {
      const envelope = await requestOnce(path, params, settings)
      return { data: envelope.data as T, attempts, waitedMs }
    } catch (error) {
      if (!(error instanceof RateLimitError)) throw error

      markRateLimited()
      const decision = decideRetry({
        attemptsMade: attempts,
        maxRetries: settings.maxRetries,
        retryAfterMs: error.retryAfterMs,
        capMs: settings.waitCapMs,
      })

      if (!decision.retry) {
        if (decision.reason === 'exhausted') {
          const message = t('error.rateLimitedFinal', {
            label,
            retries: attempts - 1,
            reason: error.message,
          })
          log.warn(`[hrmymusic] ${message}`)
          throw new RateLimitError(message, error.code, error.status, error.retryAfterMs)
        }
        const message = t('error.rateLimitWaitTooLong', {
          label,
          seconds: Math.ceil(decision.waitMs / 1000),
          cap: Math.round(settings.waitCapMs / 1000),
          reason: error.message,
        })
        log.warn(`[hrmymusic] ${message}`)
        throw new RateLimitError(message, error.code, error.status, error.retryAfterMs)
      }

      const waitSeconds = Math.max(1, Math.ceil(decision.waitMs / 1000))
      notifyRateLimit(
        t('notice.rateLimit', {
          label,
          seconds: waitSeconds,
          attempt: attempts,
          max: settings.maxRetries,
          reason: error.message,
        }),
        settings.noticeEnabled
      )
      log.info(
        `[hrmymusic] ${label}: upstream rate-limited (${error.code} ${describeStatus(
          error.status
        )}), retry ${attempts}/${settings.maxRetries} in ${waitSeconds}s`
      )

      waitedMs += decision.waitMs
      // 0–250ms 抖动：并发搜索同时被限流时，避免它们在同一个时间点再次撞上上游
      const delayMs = decision.waitMs + Math.floor(Math.random() * 250)
      await sleep(delayMs)
    }
  }
}

/** 随机 id 失效 / 酷我 id 未被索引：换下一条通道或回查 */
export const isStaleId = (error: unknown): boolean =>
  error instanceof UpstreamError &&
  (error.status === 404 || error.code === 'E_NOT_FOUND' || error.code === 'E_UNKNOWN_TRACK')

/** 凭据没有该权限（例如无「用 id」却传了 upstream_id_kw） */
export const isForbidden = (error: unknown): boolean =>
  error instanceof UpstreamError && (error.status === 403 || error.code === 'E_FORBIDDEN')

/** 凭据本身无效：必须直接暴露，绝不能静默降级为访客 */
export const isUnauthorized = (error: unknown): boolean =>
  error instanceof UpstreamError && (error.status === 401 || error.code === 'E_UNAUTHORIZED')

/** 503 资源不可用（非限流） */
export const isUnavailable = (error: unknown): boolean =>
  error instanceof UpstreamError && (error.status === 503 || error.code === 'E_UNAVAILABLE')
