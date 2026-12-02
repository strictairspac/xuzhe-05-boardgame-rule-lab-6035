// 浏览器端到端验证：通过 CDP 驱动真实 Chromium，验证试玩单补录页面的完整交互。
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'

const BASE = 'http://localhost:4173'
const browser = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  '--remote-debugging-port=9222', '--user-data-dir=/tmp/chrome-trial-profile',
  'about:blank',
], { stdio: 'ignore' })

const getJson = path => fetch('http://127.0.0.1:9222' + path).then(r => r.json())
let tab
for (let i = 0; i < 40; i += 1) {
  try {
    const list = await getJson('/json')
    tab = list.find(t => t.type === 'page')
    if (tab?.webSocketDebuggerUrl) break
  } catch { /* 等待浏览器启动 */ }
  await sleep(300)
}
if (!tab) { browser.kill(); throw new Error('Chromium CDP 未就绪') }
const ws = new WebSocket(tab.webSocketDebuggerUrl, { maxPayload: 1 << 28 })
await new Promise(resolve => ws.once('open', resolve))

let seq = 0
const pending = new Map()
ws.on('message', data => {
  const msg = JSON.parse(data)
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
})
const send = (method, params = {}) => new Promise(resolve => {
  const id = ++seq
  pending.set(id, resolve)
  ws.send(JSON.stringify({ id, method, params }))
})
const evalJs = async expression => {
  const { result } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(result.exceptionDetails.exception?.description ?? result.exceptionDetails))
  return result.result.value
}
const text = async sel => evalJs(`document.querySelector(${JSON.stringify(sel)})?.textContent?.trim() ?? null`)
const click = async sel => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'MISSING'; el.click(); return 'ok' })()`)
const typeInto = async (sel, value) => evalJs(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'ok';
})()`)

const results = []
const check = (name, cond) => { results.push([name, !!cond]); console.log(cond ? '✓' : '✗', name) }

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Page.navigate', { url: BASE + '/trials' })
  await sleep(1200)

  // 1. 种子四张单：2 张通过（SY-01、SY-04）、2 张失败（SY-02 未到交信、SY-03 全断）
  check('导航出现「试玩单补录」入口', await text('nav a[href="/trials"]') === '试玩单补录')
  const heading = await text('.page-heading h1')
  check('页面标题为试玩单补录', heading === '试玩单补录')
  const chips = await evalJs('[...document.querySelectorAll(".metric-chip strong")].map(e => e.textContent)')
  check('汇总芯片显示 4 张单 / 2 通过 / 2 整单不计', chips[0] === '4' && chips[1] === '2' && chips[2] === '2')
  check('初始无过期单', chips[4] === '0')

  const cardCount = await evalJs('document.querySelectorAll(".trial-card").length')
  check('渲染四张试玩单卡片', cardCount === 4)
  const tags = await evalJs('[...document.querySelectorAll(".trial-tags .pill")].map(e => e.textContent)')
  check('状态标签含 2 个核对通过、2 个失败态', tags.filter(t => t === '核对通过').length === 2 && tags.length === 4)

  // 2. 证据表：SY-01 与 SY-04 都走通主路，领信→选路边应有 2 张单作证
  const evidenceRows = await evalJs('[...document.querySelectorAll(".panel table tbody tr")].map(tr => [...tr.children].map(td => td.textContent.trim()))')
  const startRow = evidenceRows.find(r => r[1].includes('领信') && r[1].includes('选路'))
  check('领信→选路边有 2 张单作证（SY-01、SY-04）', startRow && startRow[4] === '2' && startRow[5].includes('SY-01') && startRow[5].includes('SY-04'))
  const rainEdge = evidenceRows.find(r => r[1].includes('选路') && r[1].includes('避雨'))
  check('雨天避雨边 0 单作证（SY-02 未到交信，整单不计）', rainEdge && rainEdge[4] === '0')

  // 3. 展开 SY-03，看到全断断点提示
  await evalJs(`[...document.querySelectorAll('.trial-card')].find(c => c.textContent.includes('SY-03')).querySelector('.trial-toggle').click()`)
  await sleep(300)
  const brokenReason = await evalJs(`[...document.querySelectorAll('.trial-card')].find(c => c.textContent.includes('SY-03')).querySelector('.trial-reason').textContent`)
  check('SY-03 指出第 2 步走法全断', brokenReason.includes('第 2 步') && brokenReason.includes('全断'))

  // 4. 补录一张新的有效单 SY-10
  await click('button.app-button.primary')
  await sleep(400)
  check('编辑器弹出', (await evalJs('document.querySelectorAll(".edit-sheet").length')) === 1)
  const inputs = await evalJs('[...document.querySelectorAll(".edit-sheet input, .edit-sheet textarea")].map(e => e.tagName)')
  await typeInto('.edit-sheet input', 'SY-10')
  await typeInto('.edit-sheet textarea', '离开邮局\n翻山\n抵达骑楼\n交付信件')
  await click('.edit-sheet button[type=submit]')
  await sleep(500)
  check('保存后编辑器关闭', (await evalJs('document.querySelectorAll(".edit-sheet").length')) === 0)
  const chips2 = await evalJs('[...document.querySelectorAll(".metric-chip strong")].map(e => e.textContent)')
  check('试玩单数变 5、通过数变 3', chips2[0] === '5' && chips2[1] === '3')
  const startRow2 = (await evalJs('[...document.querySelectorAll(".panel table tbody tr")].map(tr => [...tr.children].map(td => td.textContent.trim()))')).find(r => r[1].includes('领信') && r[1].includes('选路'))
  check('领信→选路边作证升到 3 单（SY-01、SY-04、SY-10）', startRow2[4] === '3' && startRow2[5].includes('SY-10'))

  // 5. 同单号 SY-10 重试保存（改备注但单号不变），计数不翻倍
  await evalJs(`[...document.querySelectorAll('.trial-card')].find(c => c.textContent.includes('SY-10')).querySelector('.trial-actions button').click()`)
  await sleep(400)
  await typeInto('.edit-sheet textarea', '离开邮局\n翻山\n抵达骑楼\n交付信件')
  await click('.edit-sheet button[type=submit]')
  await sleep(500)
  const chips3 = await evalJs('[...document.querySelectorAll(".metric-chip strong")].map(e => e.textContent)')
  const startRow3 = (await evalJs('[...document.querySelectorAll(".panel table tbody tr")].map(tr => [...tr.children].map(td => td.textContent.trim()))')).find(r => r[1].includes('领信') && r[1].includes('选路'))
  check('同单号覆盖后单数仍 5、领信边仍 3 单（不重复计数）', chips3[0] === '5' && startRow3[4] === '3')

  // 6. 改规则：在转移条目页给「翻越茶坡」改目标状态，制造规则更新
  await send('Page.navigate', { url: BASE + '/records' })
  await sleep(1000)
  await evalJs(`[...document.querySelectorAll('table tbody tr')].find(tr => tr.textContent.includes('翻越茶坡')).querySelector('button').click()`)
  await sleep(400)
  const toInputIndex = await evalJs(`[...document.querySelectorAll('.edit-sheet input')].findIndex(i => i.value === '翻山')`)
  await evalJs(`(() => {
    const inputs = [...document.querySelectorAll('.edit-sheet input')];
    const target = inputs[${toInputIndex}];
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(target, '茶坡新线');
    target.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
  await click('.edit-sheet button[type=submit]')
  await sleep(500)
  await send('Page.navigate', { url: BASE + '/trials' })
  await sleep(1200)
  const chips4 = await evalJs('[...document.querySelectorAll(".metric-chip strong")].map(e => e.textContent)')
  check('规则更新后出现 5 张过期单（全部旧覆盖撤下）', chips4[4] === '5')
  check('过期后通过作证数归零', chips4[1] === '0')
  const startRow4 = (await evalJs('[...document.querySelectorAll(".panel table tbody tr")].map(tr => [...tr.children].map(td => td.textContent.trim()))')).find(r => r[1].includes('领信') && r[1].includes('选路'))
  check('证据表里所有边计数清零（旧覆盖撤下）', startRow4[4] === '0')
  check('出现撤下过期旧覆盖按钮', (await evalJs('[...document.querySelectorAll("button")].some(b => b.textContent.includes("撤下过期"))')) === true)

  // 7. 撤下过期单
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('撤下过期')).click()`)
  await sleep(600)
  const chips5 = await evalJs('[...document.querySelectorAll(".metric-chip strong")].map(e => e.textContent)')
  check('撤下后试玩单清空、过期数归零', chips5[0] === '0' && chips5[4] === '0')

  // 8. 刷新页面，状态持久化
  await send('Page.reload')
  await sleep(1200)
  const afterReload = await evalJs('[...document.querySelectorAll(".metric-chip strong")].map(e => e.textContent)')
  check('刷新后空列表被持久化', afterReload[0] === '0')
} finally {
  ws.close()
  browser.kill()
}

const failed = results.filter(([, ok]) => !ok)
console.log(`\n${results.length - failed.length}/${results.length} 项端到端检查通过`)
process.exit(failed.length ? 1 : 0)
