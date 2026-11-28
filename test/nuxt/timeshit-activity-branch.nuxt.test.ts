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
      branchNames: input.branchNames,
      startedAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 30 * 60 * 1000).toISOString()
    }
  })
  api.continueTimeshitActivity.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  disposePinia(pinia)
  document.body.innerHTML = ''
})

describe('Timeshit activity branch selection', () => {
  it('defaults Start and End dates to the current Jakarta month and submits multiple selected branches', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-27T11:00:00Z'))
    const wrapper = await mountSuspended(TimeshitPage, { attachTo: document.body })
    try {
      await flushPromises()
      const startButton = wrapper.find('button[aria-label^="Start date:"]')
      const endButton = wrapper.find('button[aria-label^="End date:"]')
      expect(startButton.text()).toBe('Nov 1, 2026')
      expect(endButton.text()).toBe('Nov 30, 2026')

      const branchInput = wrapper.find('input[placeholder="All branches"]')
      expect(branchInput.exists()).toBe(true)
      expect(wrapper.text()).toContain('to scan those branches in each tracked repository')
      await branchInput.setValue('main')
      await branchInput.trigger('keydown', { key: 'Enter' })
      await branchInput.setValue('development')
      await wrapper.findAll('button').find(button => button.text() === 'Collect activity')!.trigger('click')
      await flushPromises()

      expect(api.startTimeshitActivity).toHaveBeenCalledWith(expect.objectContaining({
        range: { startDate: '2026-11-01', endDate: '2026-11-30', timeZone: 'Asia/Jakarta' },
        branchNames: ['main', 'development']
      }))
      expect(wrapper.text()).toContain('Branches main, development across tracked repositories')
    } finally {
      wrapper.unmount()
    }
  })
})
