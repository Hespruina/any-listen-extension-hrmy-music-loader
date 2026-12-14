# 扩展上架 PR：hrmy-music-loader

提交到 [any-listen/any-listen-extension-store](https://github.com/any-listen/any-listen-extension-store) 的物料与说明。

## 改动内容

在 `extensions/hrmy-music-loader/` 下新增两个文件：

| 文件 | 来源 | 说明 |
| --- | --- | --- |
| `meta.json` | 本目录 `meta.json` | 自行托管模式，指向 releases 的 `version.json` |
| `icon.png` | 本目录 `icon.png` | 256×256，与包内 `resources/icon.png` 逐字节一致 |

> 商店同步脚本（`scripts/utils.ts: verifyManifest`）会在首次同步时从 `.alix` 包内再提取一次
> `resources/icon.png` 覆盖该目录，PR 里的图标主要用于评审预览，两边必须一致。

## PR 标题

```
Add extension: HRMYMusic Loader
```

## PR 描述

```markdown
## HRMYMusic Loader

给 AnyListen 增加一个在线音源 **HRMYMusic**，唯一上游是 `https://mymusic.zhrhello.top/openapi/v1`（同一作者的站点）：搜索、播放、歌词、封面全部走这套开放 API，不做任何转售或二次分发。

- 扩展 ID：`hrmy-music-loader`
- 仓库：https://github.com/Hespruina/any-listen-extension-hrmy-music-loader
- 许可证：Apache-2.0
- 发布方式：自行托管（`version_info_url` 指向 releases 的 `version.json`）

### 功能

- **在线音源 HRMYMusic**（资源 id `hrmymusic`）：`musicSearch` / `musicUrl` / `musicLyric` / `musicPic`
- **搜索**：每页 20 条，按 `has_more` 提示是否还有下一页
- **播放**：只取 128k / 320k；直链经宿主 `createProxyUrl` 代理，规避渲染进程 CORS，可选落盘缓存
- **歌词**：LRC 原样返回
- **可选凭据**：可填 API Key 名称与 key；填写后搜索结果带酷我 id，收藏/歌单里的歌即使随机 id 过期、缓存被删，也能直接用酷我 id 取流。不填则按访客工作；只填一半会直接报错，不静默降级
- **命令**：查看上游状态（调用 `/v1/me`，显示身份、两项 id 权限与限流额度）、探测搜索与取链
- **过期 id 回查**：随机 id 仅 30 分钟有效，播放/取词失效时按「酷我 id → 缓存新 id → 宿主 id → 歌名+歌手回查」逐级解析

### 限流设计

代码**不做任何本地限流**（无队列、无延迟、无令牌桶）。收到 `429`/`E_BUSY`（或带 `Retry-After` 的 503）时读取
`Retry-After`，弹窗提示并自动重试（默认 3 次，无该头时 1s/2s/4s 退避），单次等待上限默认 30s，
超过则立即失败并说明原因，避免搜索挂住一两分钟。401/403/404 与普通 503 不重试。

### 权限与隐私

- `grant` 仅 `internet`，不使用 `isolate_context`，不加载任何第三方脚本；
- 无账号、无登录、无遥测；不读取本地文件、不访问剪贴板；
- 所有请求只发往 `mymusic.zhrhello.top`（作者自有域名），上游地址硬编码，不提供任意 URL 代理能力。

### 已做的校验

- `npm run typecheck` 通过；本地 `npm test` 24/24（Retry-After 解析、退避与重试决策边界、id 候选链、
  Song 映射、设置解析；测试目录不入库，仅为开发期自检）；
- 上游 v1 端点（`/me` / 搜索 / 曲目信息 / 批量信息 / 换址 / 取流 / 歌词 / 封面）均已用真实请求验证，
  覆盖访客与带密钥两种身份、`upstream_id_kw` 取流/取词、403 无权限、404 `E_UNKNOWN_TRACK`，
  以及一次故意触发的 429（`retry-after: 7` + `E_BUSY`）；
- `extensions/hrmy-music-loader/meta.json` 的 `id` 与包内 manifest 一致；`sha256` 与签名由商店
  `Verify Extensions Data` 在 PR CI 中按 Release 资产自动校验。
```

## 上架前检查清单

| 步骤 | 说明 |
| --- | --- |
| 1. 仓库公开 | `Hespruina/any-listen-extension-hrmy-music-loader` 需为 public，否则商店取不到 `version.json` |
| 2. 配置 Secrets | 仓库 Settings → Secrets and variables → Actions 添加 `PRI_KEY` / `PUB_KEY`（与本地 `.env` 同值）。**首次发版后不可换钥**：商店用首次记录的公钥验签后续版本 |
| 3. 打 tag 发版 | 推送 `main` 触发 `release.yml`，产出 `hrmy-music-loader_v1.1.1.alix` + `version.json` |
| 4. 验证 version.json | `curl -L https://github.com/Hespruina/any-listen-extension-hrmy-music-loader/releases/latest/download/version.json` 应返回 1.1.1 与 `.alix` 下载地址 |
| 5. Fork 商店仓库 | 在 `extensions/hrmy-music-loader/` 放入本目录的 `meta.json` 与 `icon.png` |
| 6. 提交 PR | 标题与描述用上文内容，等待 `Verify Extensions Data` 通过 |

注意：第 3 步之前提交 PR，商店的同步脚本会因取不到 `version.json` 而失败，必须先发版。

## 后续发版

修改 `package.json` 的 `version`、`publish/version.json` 的 `version` 与 `download_url`（版本段必须一致，
工作流会校验）、`publish/changeLog.md`，推送 `main` 即可。商店会定期拉取 `version.json` 自动同步，
无需再次提交 PR。
