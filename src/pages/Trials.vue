<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta, navItems, rowTime } from '../core/workspace'
import { useWorkspace, useTrialSheets, trialStore } from '../store'
import { emptyDraft } from '../core/trial-state'
import type { TrialDraft } from '../core/trial-state'
import { isStale, summarizeEvidence, verdictFor } from '../domain/trial/engine'
import { FINISH_STATE, START_STATE } from '../domain/trial/types'
import type { TrialOutcome, TrialSheet } from '../domain/trial/types'
import SectionHead from '../components/SectionHead.vue'
import TrialEditor from '../components/TrialEditor.vue'

const app = useWorkspace()
const trialState = useTrialSheets()
const editable = computed(() => app.state.role === 'operator')
const edited = ref<TrialDraft>()
const expanded = ref<string>('')
const feedback = ref('')

const itemMap = computed(() => new Map(app.state.items.map(item => [item.id, item])))
const edgeName = (edgeId: string) => itemMap.value.get(edgeId)?.name ?? edgeId

type Row = {
  sheet: TrialSheet
  stale: boolean
  outcome: TrialOutcome
}

const rows = computed<Row[]>(() =>
  trialState.sheets.map(sheet => ({
    sheet,
    stale: isStale(sheet, app.state.items),
    outcome: verdictFor(app.state.items, sheet),
  })),
)

const staleCount = computed(() => rows.value.filter(row => row.stale).length)
const validCount = computed(() => rows.value.filter(row => !row.stale && row.outcome.verdict === 'valid').length)
const failedCount = computed(() => rows.value.filter(row => !row.stale && row.outcome.verdict !== 'valid').length)

const evidence = computed(() => summarizeEvidence(app.state.items, trialState.sheets))
const witnessedCount = computed(() => evidence.value.filter(row => row.count > 0).length)

function openCreate() {
  edited.value = emptyDraft()
  feedback.value = ''
}
function openEdit(sheet: TrialSheet) {
  edited.value = {
    id: sheet.id,
    number: sheet.number,
    weather: sheet.weather,
    actionsText: sheet.actions.join('\n'),
    note: sheet.note,
  }
  feedback.value = ''
}
function save(draft: TrialDraft) {
  const message = trialStore.save(draft)
  if (!message) feedback.value = ''
  return message
}
function remove(sheet: TrialSheet) {
  feedback.value = trialStore.remove(sheet.id)
  if (!feedback.value && expanded.value === sheet.id) expanded.value = ''
}
function withdrawStale() {
  feedback.value = trialStore.withdrawStale()
  if (!feedback.value) feedback.value = ''
}
function toggle(id: string) {
  expanded.value = expanded.value === id ? '' : id
}

const verdictMeta: Record<TrialOutcome['verdict'], { label: string; tone: 'good' | 'warn' | 'neutral' }> = {
  valid: { label: '核对通过', tone: 'good' },
  broken: { label: '走法全断', tone: 'warn' },
  unfinished: { label: '未到交信', tone: 'warn' },
}
</script>

<template>
  <main>
    <SectionHead :title="navItems[3].label" hint="按单号补录纸上天气与动作顺序，从领信核到交信，统计每条转移有几张单作证。">
      <AppButton v-if="editable" primary @click="openCreate">补录试玩单</AppButton>
    </SectionHead>

    <section class="panel trial-summary">
      <div class="metric-chip"><strong>{{ trialState.sheets.length }}</strong><span>试玩单</span></div>
      <div class="metric-chip"><strong>{{ validCount }}</strong><span>核对通过</span></div>
      <div class="metric-chip"><strong>{{ failedCount }}</strong><span>整单不计</span></div>
      <div class="metric-chip"><strong>{{ witnessedCount }}</strong><span>有证据的转移</span></div>
      <div class="metric-chip" :class="{ alert: staleCount > 0 }"><strong>{{ staleCount }}</strong><span>规则已更新·覆盖撤下</span></div>
    </section>

    <section v-if="staleCount" class="panel stale-banner">
      <div>
        <h2>规则更新后有 {{ staleCount }} 张旧单待处理</h2>
        <p>这些单保存后规则发生过增删改，旧覆盖先撤下、不计入证据；其余未受影响的试玩单照常作证。撤下会删除过期录入，未过期单保留。</p>
      </div>
      <AppButton v-if="editable" :disabled="!staleCount" @click="withdrawStale">撤下过期旧覆盖</AppButton>
    </section>

    <section class="panel">
      <h2>转移作证统计</h2>
      <p class="table-hint">仅统计规则未变且核对通过的试玩单；同一单号重复保存只计一次。计数为该单全部走法共同经过的转移。</p>
      <div v-if="!evidence.length" class="empty">还没有可统计的规则转移。</div>
      <div v-else class="table-scroll">
        <table aria-label="每条转移的试玩证据数">
          <thead><tr>
            <th scope="col">规则</th><th scope="col">转移</th><th scope="col">动作</th><th scope="col">天气</th><th scope="col">作证单数</th><th scope="col">作证单号</th>
          </tr></thead>
          <tbody>
            <tr v-for="row in evidence" :key="row.edge.id">
              <th scope="row">{{ row.edge.name }} <small>{{ row.edge.id }}</small></th>
              <td>{{ row.edge.from }} → {{ row.edge.to }}</td>
              <td>{{ row.edge.action }}</td>
              <td>{{ row.edge.when }}</td>
              <td><strong :class="{ zero: row.count === 0 }">{{ row.count }}</strong></td>
              <td><small v-if="row.sheets.length">{{ row.sheets.join('、') }}</small><span v-else class="muted">无</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <h2>试玩单核对明细</h2>
      <div v-if="!rows.length" class="empty">还没有补录试玩单。点击右上角「补录试玩单」开始。</div>
      <div v-else class="trial-list">
        <article v-for="row in rows" :key="row.sheet.id" class="trial-card" :class="{ stale: row.stale }">
          <header class="trial-head">
            <button type="button" class="trial-toggle" :aria-expanded="expanded === row.sheet.id" @click="toggle(row.sheet.id)">
              <strong>{{ row.sheet.number }}</strong>
              <small>{{ row.sheet.weather }} · {{ row.sheet.actions.length }} 个动作 · {{ rowTime(row.sheet.at) }}</small>
            </button>
            <div class="trial-tags">
              <StatusPill v-if="row.stale" tone="neutral">规则已更新·覆盖撤下</StatusPill>
              <StatusPill v-else :tone="verdictMeta[row.outcome.verdict].tone">{{ verdictMeta[row.outcome.verdict].label }}</StatusPill>
            </div>
            <div v-if="editable" class="trial-actions">
              <AppButton class="small-button" @click="openEdit(row.sheet)">编辑</AppButton>
              <AppButton class="small-button" @click="remove(row.sheet)">删除</AppButton>
            </div>
          </header>
          <p v-if="row.sheet.note" class="trial-note">{{ row.sheet.note }}</p>
          <p class="trial-reason" :class="row.outcome.verdict === 'valid' ? 'ok' : 'bad'">
            <template v-if="row.stale">规则更新后旧覆盖已撤下，本单当前不计证据；可打开编辑后重新保存，按新规则重算。</template>
            <template v-else>{{ row.outcome.reason }}</template>
          </p>

          <div v-show="expanded === row.sheet.id" class="trial-detail">
            <h3>纸上动作顺序</h3>
            <ol class="action-seq">
              <li v-for="(action, index) in row.sheet.actions" :key="index"
                :class="{ break: !row.stale && row.outcome.verdict === 'broken' && row.outcome.breakStep === index + 1 }">
                <span class="step-no">{{ index + 1 }}</span>{{ action }}
              </li>
            </ol>

            <template v-if="!row.stale">
              <h3 v-if="row.outcome.verdict === 'valid'">共同经过的转移（{{ row.outcome.commonEdgeIds.length }} 条）</h3>
              <ul v-if="row.outcome.verdict === 'valid'" class="edge-list">
                <li v-for="step in row.outcome.commonSteps" :key="step.edgeId">
                  <span class="step-no">{{ step.index }}</span>{{ step.from }} → {{ step.to }}
                  <small>（{{ step.action }} · {{ edgeName(step.edgeId) }}）</small>
                </li>
              </ul>
              <p v-else class="trial-reason bad">
                <template v-if="row.outcome.verdict === 'broken'">断点：{{ row.outcome.reason }}</template>
                <template v-else>未抵达{{ FINISH_STATE }}：{{ row.outcome.reason }}</template>
              </p>
              <p v-if="row.outcome.verdict === 'valid' && row.outcome.routes.length > 1" class="multi-route">
                共 {{ row.outcome.routes.length }} 条走法对得上，仅共同经过的转移计入作证；起点{{ START_STATE }}、终点{{ FINISH_STATE }}。
              </p>
            </template>
          </div>
        </article>
      </div>
    </section>

    <p v-if="feedback" class="feedback" role="alert">{{ feedback }}</p>
    <TrialEditor v-if="edited" :draft="edited" :on-save="save" @close="edited = undefined" />
  </main>
</template>
