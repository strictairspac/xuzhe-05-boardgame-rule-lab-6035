// 引擎规则验证：通过 Vite 的模块加载跑 src 下的 TS（与应用同一套解析）。
// 运行：node test/engine.test.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: new URL('../vite.config.ts', import.meta.url).pathname,
  server: { middlewareMode: true },
  optimizeDeps: { noDiscovery: true, include: [] },
  logLevel: 'warn',
})
const { edgesForWeather, isStale, parseActions, ruleFingerprint, summarizeEvidence, verdictFor } = await vite.ssrLoadModule('/src/domain/trial/engine.ts')

let id = 0
const item = (name, from, to, action, when) => ({
  id: 'RG' + String(++id).padStart(2, '0'),
  name, group: 'g', note: '',
  values: { from, to, action, when },
})

// 与 src/domain/records.ts 种子规则一致
function seedItems() {
  id = 0
  return [
    item('领信出门', '领信', '选路', '离开邮局', '任何'),
    item('翻越茶坡', '选路', '翻山', '翻山', '晴天'),
    item('山路接班', '翻山', '骑楼', '抵达骑楼', '晴天'),
    item('提前避雨', '选路', '避雨', '走入亭子', '雨天'),
    item('原路重选', '避雨', '选路', '回路口', '雨天'),
    item('投递', '骑楼', '交信', '交付信件', '任何'),
    item('坡道返程', '翻山', '选路', '撤回路口', '晴天'),
  ]
}
const sheet = (number, weather, actions) => ({ number, weather, actions })
let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('✓', name) }

check('parseActions 按行/逗号拆分并剔除空行', () => {
  assert.deepEqual(parseActions('离开邮局\n  \n翻山，交付信件'), ['离开邮局', '翻山', '交付信件'])
})

check('晴天完整走通：4 条共同转移', () => {
  const r = verdictFor(seedItems(), sheet('T1', '晴天', ['离开邮局', '翻山', '抵达骑楼', '交付信件']))
  assert.equal(r.verdict, 'valid')
  assert.equal(r.commonEdgeIds.length, 4)
  assert.equal(r.routes.length, 1)
})

check('动作不存在：第一步之后走法全断并指出断点', () => {
  const r = verdictFor(seedItems(), sheet('T2', '晴天', ['离开邮局', '抄近道']))
  assert.equal(r.verdict, 'broken')
  assert.equal(r.breakStep, 2)
  assert.match(r.reason, /第 2 步/)
  assert.deepEqual(r.commonEdgeIds, [])
})

check('雨天避雨后无接续：动作走完未到交信，整单不计', () => {
  const r = verdictFor(seedItems(), sheet('T3', '雨天', ['离开邮局', '走入亭子', '回路口']))
  assert.equal(r.verdict, 'unfinished')
  assert.deepEqual(r.commonEdgeIds, [])
  assert.match(r.reason, /选路/)
})

check('天气过滤：晴天看不到避雨边，雨天看不到翻山边', () => {
  const items = seedItems()
  assert.ok(edgesForWeather(items, '晴天').every(e => e.when !== '雨天'))
  assert.ok(edgesForWeather(items, '雨天').every(e => e.action !== '翻山'))
})

check('含撤回重走的序列仍走通，返程边与主路边都在共同集', () => {
  const r = verdictFor(
    seedItems(),
    sheet('T4', '晴天', ['离开邮局', '翻山', '撤回路口', '翻山', '抵达骑楼', '交付信件']),
  )
  assert.equal(r.verdict, 'valid')
  const names = r.commonSteps.map(s => s.action)
  for (const expected of ['离开邮局', '翻山', '撤回路口', '抵达骑楼', '交付信件']) {
    assert.ok(names.includes(expected), `共同集缺少 ${expected}`)
  }
})

check('真正的多后继分支：同状态同动作两条边时展开多走法并取交集', () => {
  const items = [
    item('领信出门', '领信', '选路', '离开邮局', '任何'),
    item('翻越茶坡', '选路', '翻山', '翻山', '晴天'),
    item('便道', '选路', '便道', '翻山', '晴天'),
    item('山路接班', '翻山', '骑楼', '抵达骑楼', '晴天'),
    item('便道接班', '便道', '骑楼', '抵达骑楼', '晴天'),
    item('投递', '骑楼', '交信', '交付信件', '任何'),
  ]
  const r = verdictFor(items, sheet('T5', '晴天', ['离开邮局', '翻山', '抵达骑楼', '交付信件']))
  assert.equal(r.verdict, 'valid')
  assert.equal(r.routes.length, 2)
  // 共同转移只剩：离开邮局、交付信件。分叉的两条「翻山」边、以及来源不同的
  // 两条「抵达骑楼」边（翻山→骑楼 / 便道→骑楼）都不是同一条边，全部排除。
  assert.equal(r.commonEdgeIds.length, 2)
  const commonActions = new Set(r.commonSteps.map(s => s.action))
  assert.deepEqual([...commonActions].sort(), ['交付信件', '离开邮局'])
})

check('规则指纹：改字段或增删规则都会让指纹变化', () => {
  const items = seedItems()
  const fp = ruleFingerprint(items)
  assert.equal(ruleFingerprint(structuredClone(items)), fp)
  const changed = structuredClone(items)
  changed[1].values.to = '新坡'
  assert.notEqual(ruleFingerprint(changed), fp)
  const added = [...structuredClone(items), item('补路', '骑楼', '交信', '加急投递', '任何')]
  assert.notEqual(ruleFingerprint(added), fp)
})

check('isStale：指纹过期即撤下，未过期照用', () => {
  const items = seedItems()
  const fresh = { ...sheet('T6', '晴天', ['离开邮局']), id: 'a', ruleFingerprint: ruleFingerprint(items), at: '', note: '' }
  const old = { ...fresh, id: 'b', ruleFingerprint: 'old-fp' }
  assert.equal(isStale(fresh, items), false)
  assert.equal(isStale(old, items), true)
})

check('证据汇总：只计有效单的共同转移，断点单与过期单不作证', () => {
  const items = seedItems()
  const fp = ruleFingerprint(items)
  const withFp = s => ({ ...s, id: s.number, ruleFingerprint: fp, at: '', note: '' })
  const validA = withFp(sheet('A', '晴天', ['离开邮局', '翻山', '抵达骑楼', '交付信件']))
  const validB = withFp(sheet('B', '晴天', ['离开邮局', '翻山', '抵达骑楼', '交付信件']))
  const broken = withFp(sheet('C', '晴天', ['离开邮局', '抄近道']))
  const stale = { ...withFp(sheet('D', '晴天', ['离开邮局', '翻山', '抵达骑楼', '交付信件'])), ruleFingerprint: 'stale' }
  const summary = summarizeEvidence(items, [validA, validB, broken, stale])
  const byId = Object.fromEntries(summary.map(row => [row.edge.id, row]))
  assert.equal(byId[items[0].id].count, 2)
  assert.deepEqual(byId[items[0].id].sheets.sort(), ['A', 'B'])
  assert.equal(byId[items[5].id].count, 2)
  assert.ok(summary.every(row => !row.sheets.includes('C') && !row.sheets.includes('D')))
})

check('同单号重复保存后证据不翻倍', () => {
  const items = seedItems()
  const fp = ruleFingerprint(items)
  const first = { id: 'x', number: 'A', weather: '晴天', actions: ['离开邮局', '翻山', '抵达骑楼', '交付信件'], note: '', ruleFingerprint: fp, at: 't1' }
  const second = { ...first, at: 't2' }
  const once = summarizeEvidence(items, [first])
  const twice = summarizeEvidence(items, [first, second])
  assert.deepEqual(twice.map(r => r.count), once.map(r => r.count))
  assert.ok(once.some(r => r.count === 1))
})

check('空动作序列判定未完成而非全断', () => {
  assert.equal(verdictFor(seedItems(), sheet('E', '晴天', [])).verdict, 'unfinished')
})

check('到达交信后的多余动作不制造断点', () => {
  const r = verdictFor(seedItems(), sheet('T7', '晴天', ['离开邮局', '翻山', '抵达骑楼', '交付信件', '交付信件']))
  assert.equal(r.verdict, 'valid')
})

await vite.close()
console.log(`\n全部 ${pass} 项引擎断言通过`)
