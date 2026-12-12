/** 全局常量：唯一上游、资源 id、配置键与重试默认值 */

/** 清单里声明的资源 id，必须与 `meta.source` 一致（宿主按它找扩展） */
export const SOURCE_ID = 'hrmymusic'

/** 唯一上游。本扩展没有任何“可配置音源地址”，避免变成通用代理 */
export const API_BASE = 'https://mymusic.zhrhello.top/openapi'
export const UPSTREAM_ORIGIN = 'https://mymusic.zhrhello.top'
export const USER_AGENT = 'AnyListen-HRMYMusicLoader/1.0'

/** 上游每页固定 20 条（实测 page=1 返回 20 条 + has_more） */
export const PAGE_SIZE = 20
export const DEFAULT_SEARCH_LIMIT = 20

/** 宿主只接受这些音质键；上游实际只提供 128k / 320k */
export const QUALITY_128 = '128k'
export const QUALITY_320 = '320k'

export const CONFIG_KEYS = {
  cache: 'enabledCache',
  notice: 'rateLimitNotice',
  maxRetries: 'maxRetries',
  retryWaitCap: 'retryWaitCapSeconds',
  requestTimeout: 'requestTimeoutMs',
} as const

/** 单次请求超时（毫秒） */
export const REQUEST_TIMEOUT_DEFAULT = 15_000
export const REQUEST_TIMEOUT_MIN = 3_000
export const REQUEST_TIMEOUT_MAX = 60_000

/** 首次收到 429/503 之后最多自动重试几次（不含首次请求） */
export const MAX_RETRIES_DEFAULT = 3
export const MAX_RETRIES_LIMIT = 5

/**
 * 单次等待上限（秒）。
 *
 * 上游 `Retry-After` 常见值是 7–8 秒（搜索间隔 ≥8s 规则），但触到「20 次/分」窗口末尾时
 * 可能要求等待 40–60 秒。等待时间超过该上限时直接失败并说明原因，而不是让搜索挂住一两分钟。
 */
export const RETRY_WAIT_CAP_DEFAULT = 30
export const RETRY_WAIT_CAP_MIN = 1
export const RETRY_WAIT_CAP_MAX = 120

/** 没有 Retry-After 时的退避基数：1s → 2s → 4s → 8s */
export const BACKOFF_BASE_MS = 1_000

/** 同一类限流提示的最小间隔（避免并发请求把弹窗刷屏；不影响请求节奏） */
export const NOTICE_COOLDOWN_MS = 15_000
