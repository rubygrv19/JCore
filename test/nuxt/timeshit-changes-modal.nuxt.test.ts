import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useUserSession } from '#imports'
import TimeshitPage from '../../app/pages/services/timeshit.vue'
import { useTimeshitHistoryStore } from '../../app/stores/timeshit-history'
import historyExamples from '../../docs/timeshit-history.examples.json'
import connectionExamples from '../../docs/timeshit-connection.examples.json'
import repositoryExamples from '../../docs/timeshit-repositories.examples.json'

const api = vi.hoisted(() => ({
  getTimeshitConnection: vi.fn(),
  getTimeshitRepositories: vi.fn(),
  getTimeshitPreferences: vi.fn(),
  getTimeshitBranches: vi.fn(),
  getTimeshitCommits: vi.fn(),
  getTimeshitCommitDetail: vi.fn()
}))
vi.mock('../../app/utils/timeshit-client', () => api)

let pinia: Pinia
beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  useUserSession().session.value = { id: 'synthetic-session', user: { email: 'test@example.invalid' } }
  api.getTimeshitConnection.mockReset().mockResolvedValue({ ...connectionExamples.connected, generation: historyExamples.branches.generation })
  api.getTimeshitRepositories.mockReset().mockImplementation(async (_page: number, tracked = false) => tracked
    ? repositoryExamples.tracked
    : { ...repositoryExamples.tracked, page: 1, hasNext: false })
  api.getTimeshitPreferences.mockReset().mockResolvedValue({ schemaVersion: '1.0', historyDefaultBranch: 'development' })
  api.getTimeshitBranches.mockReset().mockResolvedValue(historyExamples.branches)
  api.getTimeshitCommits.mockReset().mockResolvedValue(historyExamples.commits)
  api.getTimeshitCommitDetail.mockReset().mockResolvedValue(historyExamples.commitDetail)
})
afterEach(() => {
  disposePinia(pinia)
  document.body.innerHTML = ''
})

describe('Timeshit commit changes modal', () => {
  it('opens from View changes, ignores outside interaction, and closes with Escape or Close', async () => {
    const wrapper = await mountSuspended(TimeshitPage, { attachTo: document.body })
    try {
      await flushPromises()
      const history = useTimeshitHistoryStore()
      await history.selectRepository(repositoryExamples.tracked.repositories[0] as never)
      await flushPromises()
      api.getTimeshitCommitDetail.mockResolvedValueOnce({
        ...historyExamples.commitDetail,
        files: historyExamples.commitDetail.files.map(file => ({
          ...file,
          status: 'modified',
          additions: 1,
          deletions: 1,
          patch: '@@ -1 +1 @@\n-Old API contract\n+Read-only API contract'
        }))
      })

      const viewChanges = wrapper.findAll('button').find(button => button.text() === 'View changes')
      expect(viewChanges).toBeDefined()
      await viewChanges!.trigger('click')
      await flushPromises()

      let dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')
      expect(dialog).not.toBeNull()
      expect(dialog?.className).toContain('inset-0')
      expect(dialog?.textContent).toContain('Document read-only history API')
      expect(dialog?.textContent).toContain('docs/api.md')
      expect(dialog?.textContent).toContain('modified')
      const fileTrigger = [...dialog!.querySelectorAll<HTMLButtonElement>('[data-slot="trigger"]')]
        .find(button => button.textContent?.includes('docs/api.md'))
      expect(fileTrigger).toBeDefined()
      fileTrigger!.click()
      await flushPromises()
      expect(dialog?.querySelector('[data-diff-kind="addition"]')?.className).toContain('bg-[#e6ffec]')
      expect(dialog?.querySelector('[data-diff-kind="deletion"]')?.className).toContain('bg-[#ffebe9]')

      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      await flushPromises()
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()
      expect(document.body.querySelector('[role="dialog"]')).toBeNull()

      await viewChanges!.trigger('click')
      await flushPromises()
      dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')
      expect(dialog).not.toBeNull()
      const close = dialog!.querySelector<HTMLButtonElement>('[data-slot="close"]')
      expect(close).not.toBeNull()
      close!.click()
      await flushPromises()
      expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    } finally {
      wrapper.unmount()
    }
  })

  it('shows a failed detail request inside the open dialog', async () => {
    api.getTimeshitCommitDetail.mockRejectedValueOnce(new Error('Upstream response details'))
    const wrapper = await mountSuspended(TimeshitPage, { attachTo: document.body })
    try {
      await flushPromises()
      const history = useTimeshitHistoryStore()
      await history.selectRepository(repositoryExamples.tracked.repositories[0] as never)
      await flushPromises()

      const viewChanges = wrapper.findAll('button').find(button => button.text() === 'View changes')
      expect(viewChanges).toBeDefined()
      await viewChanges!.trigger('click')
      await flushPromises()

      const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')
      expect(dialog?.textContent).toContain('Commit changes unavailable')
      expect(dialog?.textContent).toContain('Unable to load GitHub history')
      expect(dialog?.textContent).not.toContain('Upstream response details')
    } finally {
      wrapper.unmount()
    }
  })
})
