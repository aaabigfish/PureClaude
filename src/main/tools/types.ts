import type { ImageBlock, Settings } from '@shared/types'

export interface ToolContext {
  settings: Settings
  signal: AbortSignal
  /** 当前会话 ID（浏览器标签页按会话隔离） */
  convId: string
  /** 会话所属项目；未归类会话为空 */
  projectId?: string
}

/** 需要返回图片（如截图）的工具使用该结构 */
export interface ToolOutput {
  content: string
  images?: ImageBlock[]
}

export interface ToolDef {
  name: string
  description: string
  /** MCP 服务器自己声明这个工具只读（readOnlyHint）。只是提示，服务器可以乱写，不据此放行 */
  readOnly?: boolean
  schema: Record<string, unknown>
  /** dangerous 工具默认需要用户确认 */
  dangerous: boolean
  /** 只读、与其他调用互不影响：同一步里有多个这样的调用时可以同时执行 */
  parallel?: boolean
  run(args: any, ctx: ToolContext): Promise<string | ToolOutput>
}

/** 等 p 完成；期间用户点了停止就立刻以“已停止”结束，不再等（p 本身不会被取消） */
export function orAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(new Error('已停止'))
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    p.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

const MAX_OUTPUT = 30000

export function truncate(s: string, max = MAX_OUTPUT): string {
  if (s.length <= max) return s
  const half = Math.floor(max / 2)
  return `${s.slice(0, half)}\n\n...[已截断 ${s.length - max} 字符]...\n\n${s.slice(-half)}`
}

/**
 * 边收边截的输出缓冲：只留开头和结尾，内存占用有上限（命令疯狂打日志时不会把全部输出攒在内存里）。
 * toString() 与对完整输出调用 truncate() 的结果相同。
 */
export class OutputBuffer {
  private head = ''
  private rest = ''
  private total = 0
  constructor(private readonly max = MAX_OUTPUT) {}

  push(s: string) {
    this.total += s.length
    const room = Math.floor(this.max / 2) - this.head.length
    if (room > 0) {
      this.head += s.slice(0, room)
      s = s.slice(room)
    }
    this.rest += s
    // 攒到两倍再裁，避免每来一块数据就复制一次
    if (this.rest.length > this.max * 2) this.rest = this.rest.slice(-this.max)
  }

  toString() {
    if (this.total <= this.max) return this.head + this.rest
    return `${this.head}\n\n...[已截断 ${this.total - this.max} 字符]...\n\n${this.rest.slice(-Math.floor(this.max / 2))}`
  }
}
