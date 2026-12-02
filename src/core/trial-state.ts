import { parseActions, ruleFingerprint } from '../domain/trial/engine'
import { seedTrialSheets } from '../domain/trial/seed'
import type { TrialSheet, TrialWeather } from '../domain/trial/types'
import type { Item, Role } from './types'
import { readTrialSheets, writeTrialSheets } from './trial-storage'

export type TrialDraft = {
  id: string
  number: string
  weather: TrialWeather
  actionsText: string
  note: string
}

export function emptyDraft(): TrialDraft {
  return { id: '', number: '', weather: '晴天', actionsText: '', note: '' }
}

export function createTrialStore(resolveItems: () => Item[], resolveRole: () => Role) {
  const fingerprintNow = () => ruleFingerprint(resolveItems())
  const seed = (): TrialSheet[] =>
    seedTrialSheets.map(row => ({
      ...row,
      actions: [...row.actions],
      ruleFingerprint: fingerprintNow(),
      at: new Date().toISOString(),
    }))

  let sheets: TrialSheet[] = readTrialSheets() ?? seed()
  const observers = new Set<() => void>()

  function persist(next: TrialSheet[]): string {
    const error = writeTrialSheets(next)
    if (!error) {
      sheets = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => sheets,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    /**
     * 按单号保存。同单号已存在时整体覆盖（重试保存不重复计数）；
     * 新单号则新增。保存时写入当前规则指纹。
     */
    save(draft: TrialDraft): string {
      if (resolveRole() !== 'operator') return '当前身份仅可查看试玩单。'
      const number = draft.number.trim()
      if (!number) return '请填写试玩单号。'
      const actions = parseActions(draft.actionsText)
      if (!actions.length) return '请按顺序录入至少一个动作（每行一个）。'
      const duplicate = sheets.find(sheet => sheet.number === number && sheet.id !== draft.id)
      if (duplicate) return `单号 ${number} 已被另一张试玩单占用，请换一个单号。`
      const next: TrialSheet = {
        id: draft.id || crypto.randomUUID(),
        number,
        weather: draft.weather,
        actions,
        note: draft.note.trim(),
        ruleFingerprint: fingerprintNow(),
        at: new Date().toISOString(),
      }
      const rest = sheets.filter(sheet => sheet.id !== draft.id)
      return persist([next, ...rest])
    },
    remove(id: string): string {
      if (resolveRole() !== 'operator') return '当前身份仅可查看试玩单。'
      return persist(sheets.filter(sheet => sheet.id !== id))
    },
    /** 规则更新后旧覆盖撤下：直接清掉过期试玩单的录入记录。 */
    withdrawStale(): string {
      const current = fingerprintNow()
      return persist(sheets.filter(sheet => sheet.ruleFingerprint === current))
    },
  }
}

export type TrialStore = ReturnType<typeof createTrialStore>
