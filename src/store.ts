import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { workspace } from './core/state'
import { createTrialStore } from './core/trial-state'

export const trialStore = createTrialStore(
  () => workspace.state().items,
  () => workspace.state().role,
)

export const useWorkspace = defineStore('workspace', () => {
  const state = shallowRef(workspace.state())
  workspace.subscribe(() => { state.value = workspace.state() })
  return { state }
})

export const useTrialSheets = defineStore('trial-sheets', () => {
  const sheets = shallowRef(trialStore.state())
  trialStore.subscribe(() => { sheets.value = trialStore.state() })
  return { sheets }
})

export { workspace }
