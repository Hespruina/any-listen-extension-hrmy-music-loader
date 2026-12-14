/** 扩展命令：上游身份/状态与一次真实探测（用户手动触发，不产生后台流量） */

import { API_BASE } from '../shared/constants'
import { getPlayUrl, searchSongs } from './api'
import { UpstreamError } from './http'
import { app, command, log, t } from './host'
import { canUseUpstreamId, ensureIdentity, type IdentityState } from './identity'
import { toMusicInfo } from './map'
import { getLastRateLimitAt } from './notice'
import { readSettings } from './settings'

const errorText = (error: unknown): string => {
  if (error instanceof UpstreamError) {
    return `${error.code} ${error.status ? `(${error.status})` : ''}: ${error.message}`
  }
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

const mark = (value: boolean): string => (value ? '✓' : '✗')

/** 把 /me 的 limits 原样字段转成一行可读文案 */
const formatLimits = (identity: IdentityState): string => {
  const limits = identity.limits
  if (!Object.keys(limits).length) return t('message.limitsUnknown')

  const parts: string[] = []
  const add = (key: string, label: string, unit = '/分'): void => {
    const value = limits[key]
    if (value == null || value === '') return
    parts.push(`${label} ${value}${unit}`)
  }
  add('search_per_min', t('limit.search'))
  if (limits.search_gap_seconds) {
    parts.push(t('limit.searchGap', { seconds: String(limits.search_gap_seconds) }))
  }
  add('resolve_per_min', t('limit.resolve'))
  add('track_per_min', t('limit.track'))
  add('lyric_per_min', t('limit.lyric'))
  add('art_per_min', t('limit.art'))
  return parts.join(' · ')
}

const upstreamStatus = async (): Promise<string> => {
  const settings = await readSettings()
  const startedAt = Date.now()

  // force：即使访客也真的问一次 /me，把权限与限流额度显示出来
  const identity = await ensureIdentity(settings, true)
  const elapsed = Date.now() - startedAt
  const lastRateLimit = getLastRateLimitAt()

  const identityText = identity.authenticated
    ? t('message.identityKey', { name: identity.keyName || '-' })
    : t('message.identityVisitor')

  const message = t('message.status', {
    version: identity.version || '-',
    upstream: API_BASE,
    ms: elapsed,
    identity: identityText,
    fetchId: mark(identity.canFetchId),
    useId: mark(identity.canUseId),
    limits: formatLimits(identity),
    lastRateLimit: lastRateLimit ? formatTime(lastRateLimit) : t('message.neverRateLimited'),
    retries: settings.maxRetries,
    cap: Math.round(settings.waitCapMs / 1000),
    error: identity.error ? t('message.statusErrorLine', { reason: identity.error }) : '',
  })

  await app.showMessage(message, { type: identity.error ? 'error' : 'info' })
  return message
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

  if (settings.credentialsPresent) await ensureIdentity(settings).catch(() => {})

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
      const rid = first.upstream_id_kw
      const idQuery = canUseUpstreamId() && rid
        ? { upstream_id_kw: String(rid) }
        : { id: String(first.id) }
      const url = await getPlayUrl(idQuery, '320k', { settings, label: t('label.url') })
      const expires = url.data.expires_in ? `, ${url.data.expires_in}s` : ''
      urlText = t('message.probeUrlOk', {
        type: url.data.type ?? '-',
        quality: url.data.quality ?? '-',
        expires,
      })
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
