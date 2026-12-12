/** 限流提示：日志 + 宿主消息框（去抖，避免并发请求把弹窗刷屏） */

import { NOTICE_COOLDOWN_MS } from '../shared/constants'
import { app, log } from './host'

let lastNoticeAt = 0
let lastRateLimitAt = 0
let noticeInFlight = false

/** 最近一次收到限流响应的时刻（供状态命令展示） */
export const getLastRateLimitAt = (): number => lastRateLimitAt

export const markRateLimited = (): void => {
  lastRateLimitAt = Date.now()
}

/**
 * 提示用户正在重试。
 *
 * 注意：**不 await** 对话框，否则会把音乐请求卡在 UI 上；调用方依旧按计划等待重试。
 * 同一时间只允许一个提示，且 15 秒内不重复（并发搜索时只弹第一下）。
 */
export const notifyRateLimit = (message: string, enabled: boolean): void => {
  log.warn(`[hrmymusic] ${message}`)
  if (!enabled) return

  const now = Date.now()
  if (noticeInFlight || now - lastNoticeAt < NOTICE_COOLDOWN_MS) return
  lastNoticeAt = now
  noticeInFlight = true

  void app
    .showMessage(message, { type: 'warning', modal: false })
    .catch((error: unknown) => {
      log.debug(`[hrmymusic] show rate-limit notice failed: ${(error as Error).message}`)
    })
    .finally(() => {
      noticeInFlight = false
    })
}
