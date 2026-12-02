import type { Item } from '../../core/types'
import { FINISH_STATE, START_STATE } from './types'
import type { TrialEdge, TrialOutcome, TrialRoute, TrialSheet, TrialStep, TrialWeather } from './types'

function clean(value: unknown): string {
  return String(value ?? '').trim()
}

/** 把纸上一行动作拆成清洗后的匹配文本；空行、纯空白一律剔除。 */
export function parseActions(raw: string): string[] {
  return raw
    .split(/\r?\n|[,，、;；]/)
    .map(clean)
    .filter(Boolean)
}

/**
 * 规则版本指纹：只由当前转移条目内容决定。
 * 任一条规则增删或字段改动都会让指纹变化，从而让旧试玩单的覆盖撤下。
 */
export function ruleFingerprint(items: Item[]): string {
  const rows = items
    .map(item => [
      item.id,
      clean(item.values.from),
      clean(item.values.to),
      clean(item.values.action),
      clean(item.values.when),
    ].join('|'))
    .sort()
  return rows.join('‖')
}

/** 按试玩单天气取有效边：「任何」始终可用，否则只取同天气规则。 */
export function edgesForWeather(items: Item[], weather: TrialWeather): TrialEdge[] {
  return items
    .map((item): TrialEdge => ({
      id: item.id,
      from: clean(item.values.from),
      to: clean(item.values.to),
      action: clean(item.values.action),
      when: clean(item.values.when),
      name: clean(item.name),
    }))
    .filter(edge => edge.from && edge.to && edge.action)
    .filter(edge => edge.when === '任何' || edge.when === weather)
}

type OpenRoute = { steps: TrialStep[]; edgeIds: string[]; state: string }

/**
 * 核对一张试玩单。
 *
 * 动作序列从领信开始逐步匹配：每一步在当前状态下找「同动作」的出边。
 * 一个状态下同动作指向多个后继时展开成多条走法；只要还有走法能继续，
 * 就在所有存活走法里继续走下一步。某一步所有走法都找不到出边，即为走法全断；
 * 序列走完仍没有任何走法抵达交信，即为未到交信。两种情况整单不计。
 *
 * 多条走法都走通时，只计它们共同经过的转移（边 ID 交集，按首条走法的顺序呈现）。
 */
export function verdictFor(items: Item[], sheet: Pick<TrialSheet, 'weather' | 'actions'>): TrialOutcome {
  const edges = edgesForWeather(items, sheet.weather)
  const actions = sheet.actions.filter(Boolean)
  const base: TrialOutcome = {
    verdict: 'broken',
    reason: '',
    commonEdgeIds: [],
    commonSteps: [],
    routes: [],
    edgeCount: edges.length,
  }

  if (!actions.length) {
    return { ...base, verdict: 'unfinished', reason: '没有录入任何动作，无法从领信出发。' }
  }

  let open: OpenRoute[] = [{ steps: [], edgeIds: [], state: START_STATE }]

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i]
    const next: OpenRoute[] = []
    for (const route of open) {
      // 已经抵达交信的走法不再继续延伸，避免交信之后的多余动作制造断点。
      if (route.state === FINISH_STATE) {
        next.push(route)
        continue
      }
      const hits = edges.filter(edge => edge.from === route.state && edge.action === action)
      for (const edge of hits) {
        const step: TrialStep = { index: i + 1, action, from: edge.from, to: edge.to, edgeId: edge.id }
        next.push({
          steps: [...route.steps, step],
          edgeIds: [...route.edgeIds, edge.id],
          state: edge.to,
        })
      }
    }
    if (!next.length) {
      return {
        ...base,
        verdict: 'broken',
        breakStep: i + 1,
        reason: `第 ${i + 1} 步「${action}」：从${open.length ? open[0].state : START_STATE}没有可匹配的规则，所有走法在此全断。`,
      }
    }
    open = next
  }

  const routes: TrialRoute[] = open
    .filter(route => route.state === FINISH_STATE)
    .map(route => ({ steps: route.steps, edgeIds: route.edgeIds }))

  if (!routes.length) {
    const ends = [...new Set(open.map(route => route.state))].join('、')
    return {
      ...base,
      verdict: 'unfinished',
      reason: `动作已走完，停在「${ends}」，没有任何走法抵达${FINISH_STATE}。`,
    }
  }

  // 多条走法都对得上：只计共同经过的转移（边 ID 交集）。
  let common = new Set(routes[0].edgeIds)
  for (const route of routes.slice(1)) {
    common = new Set(route.edgeIds.filter(id => common.has(id)))
  }
  const commonSteps = routes[0].steps.filter(step => common.has(step.edgeId))

  return {
    ...base,
    verdict: 'valid',
    reason:
      routes.length > 1
        ? `${routes.length} 条走法都能从${START_STATE}到${FINISH_STATE}，只计共同经过的 ${common.size} 条转移。`
        : `走法从${START_STATE}走通到${FINISH_STATE}，途经 ${common.size} 条转移。`,
    commonEdgeIds: commonSteps.map(step => step.edgeId),
    commonSteps,
    routes,
  }
}

/** 规则更新后，该试玩单保存时的指纹是否已经过期（旧覆盖先撤下）。 */
export function isStale(sheet: TrialSheet, items: Item[]): boolean {
  return sheet.ruleFingerprint !== ruleFingerprint(items)
}

export type EdgeEvidence = {
  edge: TrialEdge
  count: number
  sheets: string[]
}

/**
 * 汇总当前每条转移有几张有效试玩单作证。
 * 仅统计：指纹未过期（规则未变）且核对通过的试玩单；同一单号只计一次。
 */
export function summarizeEvidence(items: Item[], sheets: TrialSheet[]): EdgeEvidence[] {
  const byEdge = new Map<string, { count: number; sheets: Set<string> }>()
  for (const sheet of sheets) {
    if (isStale(sheet, items)) continue
    const outcome = verdictFor(items, sheet)
    if (outcome.verdict !== 'valid') continue
    for (const edgeId of new Set(outcome.commonEdgeIds)) {
      const entry = byEdge.get(edgeId) ?? { count: 0, sheets: new Set<string>() }
      if (!entry.sheets.has(sheet.number)) {
        entry.sheets.add(sheet.number)
        entry.count += 1
      }
      byEdge.set(edgeId, entry)
    }
  }
  return edgesForWeather(items, '晴天')
    .concat(edgesForWeather(items, '雨天'))
    .filter((edge, index, all) => all.findIndex(other => other.id === edge.id) === index)
    .map(edge => {
      const entry = byEdge.get(edge.id)
      return { edge, count: entry?.count ?? 0, sheets: entry ? [...entry.sheets] : [] }
    })
    .sort((a, b) => b.count - a.count || a.edge.id.localeCompare(b.edge.id))
}
