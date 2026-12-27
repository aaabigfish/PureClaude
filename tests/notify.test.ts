import { beforeEach, describe, expect, it, vi } from 'vitest'

const { shown, badge, settings } = vi.hoisted(() => ({
  shown: [] as { title: string; body: string }[],
  badge: vi.fn(),
  settings: { notify: true }
}))

vi.mock('electron', () => {
  class Notification {
    static isSupported = () => true
    constructor(private o: { title: string; body: string }) {}
    on() {}
    show() {
      shown.push(this.o)
    }
  }
  class Tray {
    on() {}
    isDestroyed = () => false
    setToolTip() {}
    setContextMenu() {}
    displayBalloon(o: { title: string; content: string }) {
      shown.push({ title: o.title, body: o.content })
    }
  }
  return {
    app: { setBadgeCount: badge, dock: { bounce: vi.fn() }, on: vi.fn(), getPath: () => '/nowhere', quit: vi.fn() },
    BrowserWindow: class {},
    dialog: {},
    Menu: { buildFromTemplate: () => ({}) },
    nativeImage: { createFromBuffer: () => ({ addRepresentation() {} }) },
    Notification,
    Tray
  }
})
vi.mock('../src/main/settings', () => ({ getSettings: async () => settings }))

import { initTray, notifyIfHidden } from '../src/main/tray'

/** 假窗口：只有提醒用到的那几个方法 */
function fakeWindow() {
  const handlers: Record<string, () => void> = {}
  const w = {
    focused: true,
    visible: true,
    isDestroyed: () => false,
    isFocused: () => w.focused,
    isVisible: () => w.visible,
    flashFrame() {},
    on: (ev: string, h: () => void) => void (handlers[ev] = h),
    focus() {
      w.focused = true
      handlers.focus()
    }
  }
  return w
}

const settle = () => new Promise((r) => setTimeout(r))
const win = fakeWindow()
initTray(win as never, () => ({ runs: 0, tasks: 0 }))

describe('需要用户处理时的系统通知', () => {
  beforeEach(() => {
    win.focus()
    win.visible = true
    settings.notify = true
    shown.length = 0
    badge.mockClear()
  })

  it('用户正看着窗口时不打扰', async () => {
    notifyIfHidden('等待你的确认', '要执行 shell_exec')
    await settle()
    expect(shown).toEqual([])
    expect(badge).not.toHaveBeenCalled()
  })

  it('切到别的应用（窗口可见但没有焦点）时提醒', async () => {
    win.focused = false
    notifyIfHidden('等待你的确认', '要执行\n  shell_exec')
    await settle()
    expect(shown).toEqual([{ title: '等待你的确认', body: '要执行 shell_exec' }])
    expect(badge).toHaveBeenLastCalledWith(1)
  })

  it('收进托盘时提醒', async () => {
    win.focused = false
    win.visible = false
    notifyIfHidden('任务已结束', '会话')
    await settle()
    expect(shown).toHaveLength(1)
  })

  it('设置里关掉后不提醒', async () => {
    settings.notify = false
    win.focused = false
    notifyIfHidden('任务已结束', '会话')
    await settle()
    expect(shown).toEqual([])
    expect(badge).not.toHaveBeenCalled()
  })

  it('角标累计，回到窗口后清零', async () => {
    win.focused = false
    notifyIfHidden('任务已结束', 'a')
    notifyIfHidden('任务出错', 'b')
    await settle()
    expect(badge).toHaveBeenLastCalledWith(2)
    win.focus()
    expect(badge).toHaveBeenLastCalledWith(0)
    win.focused = false
    notifyIfHidden('任务已结束', 'c')
    await settle()
    expect(badge).toHaveBeenLastCalledWith(1)
  })
})
