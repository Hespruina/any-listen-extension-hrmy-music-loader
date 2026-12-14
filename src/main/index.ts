/** 扩展入口（运行在宿主的 vm 上下文中，只能 require('any-listen')） */

import { API_BASE, CONFIG_KEYS } from '../shared/constants'
import { initCommands } from './commands'
import { configuration, log, t } from './host'
import { ensureIdentity, getIdentity } from './identity'
import { initResource } from './resource'
import { readSettings } from './settings'

const CREDENTIAL_KEYS: string[] = [CONFIG_KEYS.apiKeyName, CONFIG_KEYS.apiKey]

const init = async (): Promise<void> => {
  initResource()

  await initCommands().catch((error: unknown) => {
    log.error(t('error.initCommandsFailed', { message: (error as Error).message }))
  })

  // 填了凭据才预查 /me，用于判断「用 id」权限；访客不发这条请求
  await readSettings()
    .then(async (settings) => {
      if (settings.credentialsPresent) await ensureIdentity(settings)
    })
    .catch((error: unknown) => {
      log.warn(`[hrmymusic] identity precheck failed: ${(error as Error).message}`)
    })

  // 改完名称/key 立刻重查身份，避免用旧权限继续走 upstream_id_kw
  configuration.onConfigChanged((keys) => {
    if (!keys.some((key) => CREDENTIAL_KEYS.includes(key))) return
    void readSettings()
      .then((settings) => ensureIdentity(settings, true))
      .catch((error: unknown) => {
        log.warn(`[hrmymusic] identity refresh failed: ${(error as Error).message}`)
      })
  })

  const identity = getIdentity()
  const authMode = identity?.authenticated ? `key ${identity.keyName}` : 'visitor'
  log.info(`[hrmymusic] extension initialized (upstream=${API_BASE}, auth=${authMode})`)
}

void init()
