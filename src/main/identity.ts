/**
 * 上游身份缓存：权限以 `GET /openapi/v1/me` 为准。
 *
 * - 访客（未填凭据）不发请求，直接按「无两项 id 权限」处理；
 * - 填了凭据才查 /me，用来判断能否把 upstream_id_kw 当入参；
 * - 凭据变更、或超过 5 分钟，下一次调用自动重查；
 * - /me 失败只记状态（401 等错误会在真正的资源请求上原样暴露，不静默降级）。
 */

import { getMe } from './api'
import { log, t } from './host'
import type { RuntimeSettings } from './settings'

export interface IdentityState {
  checkedAt: number
  version: string
  authenticated: boolean
  keyName: string
  /** 响应里带 upstream_id_kw（「取 id」） */
  canFetchId: boolean
  /** 允许把 upstream_id_kw 当入参（「用 id」） */
  canUseId: boolean
  limits: Record<string, string>
  error: string | null
}

const IDENTITY_TTL_MS = 5 * 60 * 1000
/** /me 失败后的冷却：避免凭据配错时每次搜索都多打一条失败请求 */
const IDENTITY_ERROR_TTL_MS = 60 * 1000

const visitorState: IdentityState = {
  checkedAt: 0,
  version: '',
  authenticated: false,
  keyName: '',
  canFetchId: false,
  canUseId: false,
  limits: {},
  error: null,
}

let state: IdentityState | null = null
let signature = ''
let inFlight: Promise<IdentityState> | null = null

export const credentialsSignature = (settings: RuntimeSettings): string =>
  `${settings.apiKeyName}\u0000${settings.apiKey}`

export const getIdentity = (): IdentityState | null => state

/** 只有确认有「用 id」权限时才走 upstream_id_kw，避免每首歌先吃一次 403 */
export const canUseUpstreamId = (): boolean => state?.canUseId === true
export const canFetchUpstreamId = (): boolean => state?.canFetchId === true

const toLimits = (raw: Record<string, unknown> | undefined): Record<string, string> => {
  const limits: Record<string, string> = {}
  if (!raw) return limits
  for (const key of Object.keys(raw)) {
    const value = raw[key]
    if (value == null) continue
    limits[key] = String(value)
  }
  return limits
}

const refresh = async (settings: RuntimeSettings): Promise<IdentityState> => {
  const now = Date.now()

  if (settings.credentialError) {
    state = {
      ...visitorState,
      checkedAt: now,
      error: t('error.credentialIncomplete', {
        missing: settings.credentialError === 'name' ? t('credential.name') : t('credential.key'),
      }),
    }
    signature = credentialsSignature(settings)
    return state
  }

  try {
    const result = await getMe({ settings, label: t('label.identity') })
    const data = result.data
    const permissions = data.permissions ?? {}
    state = {
      checkedAt: now,
      version: String(data.version ?? ''),
      authenticated: data.authenticated === true,
      keyName: String(data.key_name ?? ''),
      canFetchId: permissions.upstream_id_kw === true,
      canUseId: permissions.upstream_lookup_kw === true,
      limits: toLimits(data.limits as unknown as Record<string, unknown>),
      error: null,
    }
    log.info(
      `[hrmymusic] identity: ${state.authenticated ? `key ${state.keyName}` : 'visitor'} ` +
        `(fetch-id=${state.canFetchId}, use-id=${state.canUseId})`
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    state = { ...visitorState, checkedAt: now, keyName: settings.apiKeyName, error: message }
    log.warn(`[hrmymusic] identity check failed: ${message}`)
  }

  signature = credentialsSignature(settings)
  return state
}

/** 取得当前身份；访客不发网络请求 */
export const ensureIdentity = async (
  settings: RuntimeSettings,
  force = false
): Promise<IdentityState> => {
  const currentSignature = credentialsSignature(settings)
  const now = Date.now()

  if (!settings.credentialsPresent && !force) {
    if (!state || state.authenticated || signature !== currentSignature) {
      state = { ...visitorState, checkedAt: now }
      signature = currentSignature
    }
    return state
  }

  const ttl = state?.error ? IDENTITY_ERROR_TTL_MS : IDENTITY_TTL_MS
  const fresh =
    state != null &&
    signature === currentSignature &&
    now - state.checkedAt < ttl
  if (!force && fresh) return state!

  if (inFlight) return inFlight
  inFlight = refresh(settings).finally(() => {
    inFlight = null
  })
  return inFlight
}
