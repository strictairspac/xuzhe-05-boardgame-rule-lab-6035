import type { TrialSheet, TrialWeather } from './types'

export const trialWeatherOptions: TrialWeather[] = ['晴天', '雨天']

/**
 * 演示用纸上试玩单。动作按纸上顺序逐行录入；指纹在首次装载时按当前规则补算。
 * - SY-01：晴天完整走通领信→选路→翻山→骑楼→交信。
 * - SY-02：雨天走到避雨又回选路，动作走完仍未到交信。
 * - SY-03：第一步之后写出规则里不存在的动作，走法全断。
 * - SY-04：含撤回路口的多走法序列，用来核对「只计共同转移」。
 */
export const seedTrialSheets: Array<Omit<TrialSheet, 'ruleFingerprint' | 'at'>> = [
  {
    id: 'seed-sy-01',
    number: 'SY-01',
    weather: '晴天',
    actions: ['离开邮局', '翻山', '抵达骑楼', '交付信件'],
    note: '晴天主路一遍走通。',
  },
  {
    id: 'seed-sy-02',
    number: 'SY-02',
    weather: '雨天',
    actions: ['离开邮局', '走入亭子', '回路口'],
    note: '雨天避雨后无接续，停在路口。',
  },
  {
    id: 'seed-sy-03',
    number: 'SY-03',
    weather: '晴天',
    actions: ['离开邮局', '抄近道'],
    note: '纸上补了一条规则里没有的动作。',
  },
  {
    id: 'seed-sy-04',
    number: 'SY-04',
    weather: '晴天',
    actions: ['离开邮局', '翻山', '撤回路口', '翻山', '抵达骑楼', '交付信件'],
    note: '中途撤回重走，核对共同转移。',
  },
]
