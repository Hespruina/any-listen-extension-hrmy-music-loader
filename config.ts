import type { ExtensionConfig } from '@any-listen/extension-kit/config'

import pkg from './package.json' with { type: 'json' }

/**
 * 单一在线源：HRMYMusic。
 *
 * 与 MusicFree Source Loader 不同，本扩展不加载第三方脚本，也没有隔离上下文，
 * 只是把 mymusic.zhrhello.top/openapi 的既定接口映射成 AnyListen 的资源动作，
 * 因此 `grant` 只需要 `internet`。
 *
 * 限流策略：**不在本地做任何节流**（不排队、不延迟、不预判配额），
 * 只在收到上游 429/503 时提示用户并按 `Retry-After` 自动重试。
 */
const config: ExtensionConfig = {
  id: 'hrmy-music-loader',
  name: 'HRMYMusic Loader',
  description: '{description}',
  version: pkg.version,
  homepage: pkg.homepage,
  license: pkg.license,
  author: pkg.author,
  target_engine: '1.3.1',
  categories: ['music'],
  tags: ['hrmymusic', 'source'],
  download_url_template: `${pkg.homepage}/releases/download/v{version}`,
  icon: './resources/icon.png',
  grant: ['internet'],
  contributes: {
    resource: [
      {
        id: 'hrmymusic',
        name: '{resource.hrmymusic}',
        resource: ['musicSearch', 'musicPic', 'musicUrl', 'musicLyric'],
      },
    ],
    settings: [
      {
        field: 'enabledCache',
        name: '{settings.enabledCache}',
        description: '{settings.enabledCacheDescription}',
        type: 'boolean',
        default: false,
      },
      {
        field: 'apiKeyName',
        name: '{settings.apiKeyName}',
        description: '{settings.apiKeyNameDescription}',
        type: 'input',
        default: '',
      },
      {
        field: 'apiKey',
        name: '{settings.apiKey}',
        description: '{settings.apiKeyDescription}',
        type: 'input',
        default: '',
      },
      {
        field: 'rateLimitNotice',
        name: '{settings.rateLimitNotice}',
        description: '{settings.rateLimitNoticeDescription}',
        type: 'boolean',
        default: true,
      },
      {
        field: 'maxRetries',
        name: '{settings.maxRetries}',
        description: '{settings.maxRetriesDescription}',
        type: 'input',
        default: '3',
      },
      {
        field: 'retryWaitCapSeconds',
        name: '{settings.retryWaitCap}',
        description: '{settings.retryWaitCapDescription}',
        type: 'input',
        default: '30',
      },
      {
        field: 'requestTimeoutMs',
        name: '{settings.requestTimeout}',
        description: '{settings.requestTimeoutDescription}',
        type: 'input',
        default: '15000',
      },
    ],
    commands: [
      {
        command: 'upstreamStatus',
        name: '{command.upstreamStatusName}',
        description: '{command.upstreamStatusDescription}',
      },
      {
        command: 'probe',
        name: '{command.probeName}',
        description: '{command.probeDescription}',
      },
    ],
  },
  buildConfig: {
    isIsolateMode: false,
    mainEntry: 'src/main/index.ts',
  },
}

export default config
