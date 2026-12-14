/** 搜索关键词与标题归一化（主进程与解析器共用，纯函数） */

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** 宿主传 name + artist，上游只接受一个 q；artist 已包含在歌名里时不重复拼接 */
export const buildQuery = (name: string, artist?: string): string => {
  const title = str(name)
  const singer = str(artist)
  if (!singer || title.toLowerCase().includes(singer.toLowerCase())) return title
  return `${title} ${singer}`.trim()
}

/** 比较标题/歌手用：忽略大小写、空白与常见分隔符 */
export const normalizeText = (value: unknown): string =>
  str(value).toLowerCase().replace(/[\s\-_/·.]/g, '')
