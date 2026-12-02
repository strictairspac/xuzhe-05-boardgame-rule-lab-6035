import { meta } from './workspace'
import type { TrialSheet } from '../domain/trial/types'

const key = meta.slug + ':trials:v1'

/** 试玩单独立于规则工作区存储，规则演算的存取不受影响。 */
export function readTrialSheets(): TrialSheet[] | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!Array.isArray(data)) return
    return data.filter(
      row =>
        row &&
        typeof row.id === 'string' &&
        typeof row.number === 'string' &&
        (row.weather === '晴天' || row.weather === '雨天') &&
        Array.isArray(row.actions) &&
        typeof row.ruleFingerprint === 'string' &&
        typeof row.at === 'string',
    )
  } catch {
    return
  }
}

export function writeTrialSheets(sheets: TrialSheet[]): string {
  try {
    localStorage.setItem(key, JSON.stringify(sheets))
    return ''
  } catch {
    return '浏览器无法保存试玩单，请释放存储空间后重试。'
  }
}
