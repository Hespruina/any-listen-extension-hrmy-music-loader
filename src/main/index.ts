/** 扩展入口（运行在宿主的 vm 上下文中，只能 require('any-listen')） */

import { API_BASE } from '../shared/constants'
import { initCommands } from './commands'
import { log, t } from './host'
import { initResource } from './resource'

const init = async (): Promise<void> => {
  initResource()

  await initCommands().catch((error: unknown) => {
    log.error(t('error.initCommandsFailed', { message: (error as Error).message }))
  })

  log.info(`[hrmymusic] extension initialized (upstream=${API_BASE})`)
}

void init()
