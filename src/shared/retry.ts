/**
 * 限流重试的纯逻辑（不依赖宿主，便于测试）。
 *
 * 设计原则：**不做本地限流**。这里只回答一个问题——收到 429/503 之后该等多久、
 * 还能不能继续重试；请求节奏始终由用户操作与上游响应决定。
 */

import { BACKOFF_BASE_MS } from './constants'

export type RetryDecision =
  | { retry: true; waitMs: number }
  | { retry: false; reason: 'exhausted' | 'wait-too-long'; waitMs: number }

/**
 * 解析 `Retry-After`：支持「秒数」与 HTTP-date 两种写法（RFC 9110）。
 *
 * @returns 毫秒；无法解析时返回 null，已过期返回 0
 */
export const parseRetryAfterMs = (
  raw: string | string[] | null | undefined,
  nowMs: number = Date.now()
): number | null => {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text) return null

  if (/^\d+(\.\d+)?$/.test(text)) {
    const seconds = Number(text)
    return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null
  }

  const at = Date.parse(text)
  if (!Number.isFinite(at)) return null
  return Math.max(0, at - nowMs)
}

/** 没有 Retry-After 时的指数退避；attempt 从 1 起（第 1 次重试 1s，第 2 次 2s…） */
export const backoffMs = (attempt: number): number => {
  const index = Math.max(1, Math.floor(attempt))
  return BACKOFF_BASE_MS * 2 ** (index - 1)
}

export interface RetryInput {
  /** 已经发出的请求次数（含首次），从 1 起 */
  attemptsMade: number
  /** 允许的重试次数（不含首次） */
  maxRetries: number
  /** 上游给出的 Retry-After；没有则为 null */
  retryAfterMs: number | null
  /** 单次等待上限 */
  capMs: number
}

/**
 * 决定是否重试。
 *
 * - `exhausted`：重试次数已用完
 * - `wait-too-long`：上游要求等待的时间超过上限（此时按上限重试必然再次 429，直接失败更诚实）
 */
export const decideRetry = (input: RetryInput): RetryDecision => {
  const { attemptsMade, maxRetries, retryAfterMs, capMs } = input
  const waitMs = retryAfterMs != null ? retryAfterMs : backoffMs(attemptsMade)

  if (attemptsMade > Math.max(0, maxRetries)) {
    return { retry: false, reason: 'exhausted', waitMs }
  }

  if (retryAfterMs != null && retryAfterMs > capMs) {
    return { retry: false, reason: 'wait-too-long', waitMs }
  }

  return { retry: true, waitMs: Math.min(Math.max(0, waitMs), capMs) }
}
