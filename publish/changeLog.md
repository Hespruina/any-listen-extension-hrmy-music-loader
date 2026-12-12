### Feature

- 新增在线音源 HRMYMusic：搜索 / 播放 / 歌词 / 封面，唯一上游为 mymusic.zhrhello.top/openapi
- 不做本地限流；收到 429/503 时按 Retry-After 提示并自动重试，等待上限可配置
- 播放直链经宿主代理，规避渲染进程 CORS；可选缓存
- 上游 id 30 分钟失效后自动按歌名+歌手回查
- 命令：查看上游状态、探测搜索与取链
