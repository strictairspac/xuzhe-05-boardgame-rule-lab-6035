<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { trialWeatherOptions } from '../domain/trial/seed'
import type { TrialDraft } from '../core/trial-state'

const props = defineProps<{ draft: TrialDraft; onSave: (draft: TrialDraft) => string }>()
const emit = defineEmits<{ close: [] }>()
const form = ref<TrialDraft>({ ...props.draft })
const error = ref('')
const dialog = ref<HTMLElement>()
let previous: HTMLElement | null

onMounted(() => {
  previous = document.activeElement as HTMLElement | null
  dialog.value?.querySelector('input')?.focus()
})
onBeforeUnmount(() => { previous?.focus() })

function submit() {
  const message = props.onSave({ ...form.value })
  if (message) error.value = message
  else emit('close')
}
</script>

<template>
  <div class="edit-layer" @keydown.esc="$emit('close')">
    <section ref="dialog" class="edit-sheet" role="dialog" aria-modal="true" aria-labelledby="trial-editor-heading">
      <div class="editor-title">
        <h2 id="trial-editor-heading">{{ draft.id ? '编辑试玩单' : '补录试玩单' }}</h2>
        <AppButton @click="$emit('close')">关闭</AppButton>
      </div>
      <form class="form-grid" novalidate @submit.prevent="submit">
        <label class="field"><span>试玩单号</span>
          <input v-model="form.number" placeholder="例如 SY-05" />
        </label>
        <label class="field"><span>纸上天气</span>
          <select v-model="form.weather">
            <option v-for="option in trialWeatherOptions" :key="option" :value="option">{{ option }}</option>
          </select>
        </label>
        <label class="field"><span>按顺序做过的动作<small>每行一个，从领信核到交信</small></span>
          <textarea v-model="form.actionsText" rows="7" spellcheck="false"
            placeholder="离开邮局&#10;翻山&#10;抵达骑楼&#10;交付信件" />
        </label>
        <label class="field"><span>备注</span><textarea v-model="form.note" rows="2" /></label>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
        <div class="actions action-row">
          <AppButton primary type="submit">保存试玩单</AppButton>
        </div>
      </form>
    </section>
  </div>
</template>
