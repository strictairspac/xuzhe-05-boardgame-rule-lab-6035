import config from '../../brief.json'

export const meta = config
export const routes = ['/', '/records', '/workbench', '/trials', '/handoff'] as const
/** 试玩单补录是新增模块，brief 的四个模块下标保持不变，单独命名。 */
export const trialModule = '试玩单补录'
export const navItems = [
  { path: routes[0], label: meta.modules[0] },
  { path: routes[1], label: meta.modules[1] },
  { path: routes[2], label: meta.modules[2] },
  { path: routes[3], label: trialModule },
  { path: routes[4], label: meta.modules[3] },
]
export const roles = [
  { value: 'operator', label: '录入员' },
  { value: 'reviewer', label: '复核员' },
  { value: 'reader', label: '访客' },
] as const

export function numberLabel(value: number) {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value)
}

export function rowTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
}
