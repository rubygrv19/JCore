import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useUserSession } from '#imports'
import TimeshitPage from '../../app/pages/services/timeshit.vue'
import activityExamples from '../../docs/timeshit-activity.examples.json'
import connectionExamples from '../../docs/timeshit-connection.examples.json'
import repositoryExamples from '../../docs/timeshit-repositories.examples.json'

const api = vi.hoisted(() => ({
  getTimeshitConnection: vi.fn(),
  getTimeshitRepositories: vi.fn(),
  getTimeshitPreferences: vi.fn(),
  getTimeshitBranches: vi.fn(),
  getTimeshitCommits: vi.fn(),
  getTimeshitCommitDetail: vi.fn(),
  startTimeshitActivity: vi.fn(),
  continueTimeshitActivity: vi.fn()
}))
vi.mock('../../app/utils/timeshit-client', () => api)

let pinia: Pinia
beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  useUserSession().session.value = { id: 'synthetic-session', user: { email: 'test@example.invalid' } }
  api.getTimeshitConnection.mockReset().mockResolvedValue({ ...connectionExamples.connected, generation: repositoryExamples.tracked.generation })
  api.getTimeshitRepositories.mockReset().mockResolvedValue(repositoryExamples.tracked)
  api.getTimeshitPreferences.mockReset().mockResolvedValue({ schemaVersion: '1.0', historyDefaultBranch: 'development' })
  api.getTimeshitBranches.mockReset()
  api.getTimeshitCommits.mockReset()
  api.getTimeshitCommitDetail.mockReset()
  api.startTimeshitActivity.mockReset().mockImplementation(async (input) => {
    const now = Date.now()
    return {
      ...structuredClone(activityExamples.snapshots.completeEmpty),
      revision: 1,
      generation: input.expectedGeneration,
      selectionRevision: input.expectedSelectionRevision,
      account: connectionExamples.connected.account,
      range: input.range,
      branchName: input.branchName,
      startedAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 30 * 60 * 1000).toISOString()
    }
  })
  api.continueTimeshitActivity.mockReset()
})
afterEach(() => {
  disposePinia(pinia)
  document.body.innerHTML = ''
})

describe('Timeshit activity branch selection', () => {
  it('submits one exact branch for every tracked repository and labels the result scope', async () => {
    const wrapper = await mountSuspended(TimeshitPage, { attachTo: document.body })
    try {
      await flushPromises()
      const branchInput = wrapper.find('input[placeholder="All branches"]')
      expect(branchInput.exists()).toBe(true)
      expect(wrapper.text()).toContain('to scan that branch in each tracked repository')
      await branchInput.setValue('development')
      await wrapper.findAll('button').find(button => button.text() === 'Collect activity')!.trigger('click')
      await flushPromises()

      expect(api.startTimeshitActivity).toHaveBeenCalledWith(expect.objectContaining({ branchName: 'development' }))
      expect(wrapper.text()).toContain('Branch development across tracked repositories')
    } finally {
      wrapper.unmount()
    }
  })
})
