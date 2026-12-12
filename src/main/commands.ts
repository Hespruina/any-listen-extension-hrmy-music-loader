/** 扩展命令：上游状态与一次真实探测（用户手动触发，命令本身不产生后台流量） */

import { API_BASE } from '../shared/constants'
import { getPlayUrl, getRootInfo, searchSongs } from './api'
import { UpstreamError } from './http'
import { app, command, log, t } from './host'
import { toMusicInfo } from './map'
import { getLastRateLimitAt } from './notice'
import { readSettings } from './settings'

const errorText = (error: unknown): string => {
  if (error instanceof UpstreamError) return `${error.code} ${error.status ? `(${error.status})` : ''}: ${error.message}`
  return error instanceof Error ? error.message : String(error)
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** 不依赖 Intl（扩展 vm 里可能没有完整 i18n 数据），手动格式化本地时间 */
const formatTime = (timestamp: number): string => {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

const upstreamStatus = async (): Promise<string> => {
  const settings = await readSettings()
  const startedAt = Date.now()
  try {
    const result = await getRootInfo({ settings, label: t('label.status') })
    const lastRateLimit = getLastRateLimitAt()
    const message = t('message.status', {
      name: result.data.name ?? 'HRMYMusic',
      version: result.data.version ?? '-',
      ms: Date.now() - startedAt,
      upstream: API_BASE,
      lastRateLimit: lastRateLimit ? formatTime(lastRateLimit) : t('message.neverRateLimited'),
      retries: settings.maxRetries,
      cap: Math.round(settings.waitCapMs / 1000),
    })
    await app.showMessage(message, { type: 'info' })
    return message
  } catch (error) {
    const message = t('message.statusFailed', { reason: errorText(error) })
    await app.showMessage(message, { type: 'error' })
    return message
  }
}

const probe = async (): Promise<string> => {
  const settings = await readSettings()
  const input = await app.showInputDialog({
    title: t('command.probeDialogTitle'),
    placeholder: t('command.probeDialogPlaceholder'),
    value: '周杰伦',
  })
  const query = input?.trim()
  if (!query) return ''

  const startedAt = Date.now()
  try {
    const search = await searchSongs(query, 1, { settings, label: t('label.search') })
    const first = search.data.items?.[0]
    if (!first) {
      const message = t('message.probeNoResult', { query, ms: Date.now() - startedAt })
      await app.showMessage(message, { type: 'info' })
      return message
    }

    const musicInfo = toMusicInfo(first)
    const searchMs = Date.now() - startedAt
    let urlText: string
    try {
      const url = await getPlayUrl(String(first.id), '320k', { settings, label: t('label.url') })
      const expires = url.data.expires_in ? `, ${url.data.expires_in}s` : ''
      urlText = t('message.probeUrlOk', { type: url.data.type ?? '-', quality: url.data.quality ?? '-', expires })
    } catch (error) {
      urlText = t('message.probeUrlFail', { reason: errorText(error) })
    }

    const message = t('message.probeResult', {
      query,
      count: search.data.items.length,
      ms: searchMs,
      title: `${musicInfo.name} - ${musicInfo.singer}`,
      url: urlText,
    })
    await app.showMessage(message, { type: 'info' })
    log.info(`[hrmymusic] probe "${query}": ${message}`)
    return message
  } catch (error) {
    const message = t('message.probeFailed', { query, reason: errorText(error) })
    await app.showMessage(message, { type: 'error' })
    return message
  }
}

export const initCommands = async (): Promise<void> => {
  await command.registerCommand('upstreamStatus', upstreamStatus)
  await command.registerCommand('probe', probe)
}
