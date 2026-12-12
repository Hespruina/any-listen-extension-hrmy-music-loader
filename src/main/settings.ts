/** 运行时设置：每次请求前读取，改设置即时生效（宿主 setConfigs 后无需重启扩展） */

import {
  CONFIG_KEYS,
  MAX_RETRIES_DEFAULT,
  MAX_RETRIES_LIMIT,
  REQUEST_TIMEOUT_DEFAULT,
  REQUEST_TIMEOUT_MAX,
  REQUEST_TIMEOUT_MIN,
  RETRY_WAIT_CAP_DEFAULT,
  RETRY_WAIT_CAP_MAX,
  RETRY_WAIT_CAP_MIN,
} from '../shared/constants'
import { toBool, toInt } from '../shared/settings'
import { configuration, log } from './host'

export interface RuntimeSettings {
  cacheEnabled: boolean
  noticeEnabled: boolean
  /** 允许的重试次数（不含首次请求） */
  maxRetries: number
  /** 单次等待上限（毫秒） */
  waitCapMs: number
  requestTimeoutMs: number
}

export const readSettings = async (): Promise<RuntimeSettings> => {
  let values: unknown[] = []
  try {
    values = await configuration.getConfigs<[unknown, unknown, unknown, unknown, unknown]>([
      CONFIG_KEYS.cache,
      CONFIG_KEYS.notice,
      CONFIG_KEYS.maxRetries,
      CONFIG_KEYS.retryWaitCap,
      CONFIG_KEYS.requestTimeout,
    ])
  } catch (error) {
    log.warn(`[hrmymusic] read settings failed, falling back to defaults: ${(error as Error).message}`)
  }

  const capSeconds = toInt(values[3], RETRY_WAIT_CAP_DEFAULT, RETRY_WAIT_CAP_MIN, RETRY_WAIT_CAP_MAX)
  return {
    cacheEnabled: toBool(values[0], false),
    noticeEnabled: toBool(values[1], true),
    maxRetries: toInt(values[2], MAX_RETRIES_DEFAULT, 0, MAX_RETRIES_LIMIT),
    waitCapMs: capSeconds * 1000,
    requestTimeoutMs: toInt(
      values[4],
      REQUEST_TIMEOUT_DEFAULT,
      REQUEST_TIMEOUT_MIN,
      REQUEST_TIMEOUT_MAX
    ),
  }
}
