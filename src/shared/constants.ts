/** 全局常量：唯一上游（v1）、资源 id、配置键与重试默认值 */

/** 清单里声明的资源 id，必须与 `meta.source` 一致（宿主按它找扩展） */
export const SOURCE_ID = 'hrmymusic'

/**
 * 唯一上游。所有资源动作走 `/openapi/v1/`；
 * 旧的无版本路径由上游中间件 308 跳到 v1，本扩展不依赖跳转。
 */
export const API_BASE = 'https://mymusic.zhrhello.top/openapi/v1'
/** 入口索引（只用于状态展示时的地址说明，不参与请求） */
export const ENTRY_URL = 'https://mymusic.zhrhello.top/openapi'

export const USER_AGENT = 'AnyListen-HRMYMusicLoader/1.1'

/** 上游每页固定 20 条（实测 page=1 返回 20 条 + has_more） */
export const PAGE_SIZE = 20
export const DEFAULT_SEARCH_LIMIT = 20

/** 宿主只接受这些音质键；上游实际只提供 128k / 320k */
export const QUALITY_128 = '128k'
export const QUALITY_320 = '320k'

/** 随机 id 的官方有效期是 30 分钟；这里留 5 分钟余量，避免踩边界 */
export const ID_TTL_MS = 30 * 60 * 1000
export const ID_SAFE_MS = 25 * 60 * 1000

/** 解析缓存容量（收藏里反复播放时避免重复搜索） */
export const ID_CACHE_LIMIT = 500

export const CONFIG_KEYS = {
  cache: 'enabledCache',
  notice: 'rateLimitNotice',
  maxRetries: 'maxRetries',
  retryWaitCap: 'retryWaitCapSeconds',
  requestTimeout: 'requestTimeoutMs',
  apiKeyName: 'apiKeyName',
  apiKey: 'apiKey',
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

/** 凭据请求头（上游也支持查询串 key_name / key；本扩展统一走请求头） */
export const API_KEY_NAME_HEADER = 'X-API-Key-Name'
export const API_KEY_HEADER = 'X-API-Key'
