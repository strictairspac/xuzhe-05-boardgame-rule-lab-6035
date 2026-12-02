import type { Item } from '../../core/types'

export type TrialWeather = '晴天' | '雨天'

export type TrialVerdict = 'valid' | 'broken' | 'unfinished'

/** 一条规则转移边（已按天气过滤、字段已清洗）。 */
export type TrialEdge = {
  id: string
  from: string
  to: string
  action: string
  when: string
  name: string
}

/** 走法中的一步，记录命中的规则边。 */
export type TrialStep = {
  index: number
  action: string
  from: string
  to: string
  edgeId: string
}

/** 一条能从领信走到交信的完整走法。 */
export type TrialRoute = {
  steps: TrialStep[]
  edgeIds: string[]
}

/** 试玩单核对结论。 */
export type TrialOutcome = {
  verdict: TrialVerdict
  /** 断点或未完成的说明，用于页面提示。 */
  reason: string
  /** 断点动作在动作序列中的序号（1 起），未抵达时给出。 */
  breakStep?: number
  /** 全部走法共同经过的转移边 ID（按走法顺序）。失败时为空。 */
  commonEdgeIds: string[]
  /** 共同转移的逐步明细。 */
  commonSteps: TrialStep[]
  /** 所有走得通的走法；失败时为空。 */
  routes: TrialRoute[]
  /** 参与核对的有效天气边数。 */
  edgeCount: number
}

/** 纸上试玩单的补录记录。 */
export type TrialSheet = {
  id: string
  /** 单号，工作区内唯一；重复保存按覆盖处理。 */
  number: string
  weather: TrialWeather
  /** 按纸上顺序录入的动作，每行一个。 */
  actions: string[]
  note: string
  /** 保存时规则版本指纹，用于判断规则更新后旧覆盖是否撤下。 */
  ruleFingerprint: string
  at: string
}

export const START_STATE = '领信'
export const FINISH_STATE = '交信'
