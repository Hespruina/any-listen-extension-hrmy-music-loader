/* eslint-disable @typescript-eslint/no-require-imports */
/** 宿主 API 引用（扩展内只允许 require('any-listen')） */

const api = require('any-listen')

export const log = {
  info: (...args: unknown[]) => api.logcat.info(...args),
  warn: (...args: unknown[]) => api.logcat.warn(...args),
  error: (...args: unknown[]) => api.logcat.error(...args),
  debug: (...args: unknown[]) => api.logcat.debug(...args),
}

export const request = api.request!
export const t = api.t
export const configuration = api.configuration
export const musicUtils = api.musicUtils
export const app = api.app
export const command = api.command
export const registerResourceAction = api.registerResourceAction
