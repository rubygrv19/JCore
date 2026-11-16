import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useUserSession } from '#imports'
import TimeshitPage from '../../app/pages/services/timeshit.vue'
import { useTimeshitRepositoriesStore } from '../../app/stores/timeshit-repositories'
import historyExamples from '../../docs/timeshit-history.examples.json'
import connectionExamples from '../../docs/timeshit-connection.examples.json'
import repositoryExamples from '../../docs/timeshit-repositories.examples.json'

const api = vi.hoisted(() => ({
  getTimeshitConnection: vi.fn(),
  getTimeshitRepositories: vi.fn(),
  changeTimeshitRepository: vi.fn(),
  getTimeshitPreferences: vi.fn(),
  getTimeshitBranches: vi.fn(),
  getTimeshitCommits: vi.fn(),
  getTimeshitCommitDetail: vi.fn()
}))
vi.mock('../../app/utils/timeshit-client', () => api)

const selectedRepository = repositoryExamples.tracked.repositories[0]!
const trackedBefore = { ...repositoryExamples.tracked, repositories: [] }
const trackedAfter = {
  ...repositoryExamples.tracked,
  selectionRevision: '33333333-3333-4333-8333-333333333333'
}
const discoveryPage = {
  ...repositoryExamples.tracked,
  repositories: [{ ...selectedRepository, access: 'not-checked', checkedAt: null }]
}

let pinia: Pinia
beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  useUserSession().session.value = { id: 'synthetic-session', user: { email: 'test@example.invalid' } }
  api.getTimeshitConnection.mockReset().mockResolvedValue({ ...connectionExamples.connected, generation: historyExamples.branches.generation })
  api.getTimeshitRepositories.mockReset().mockImplementation(async (_page: number, tracked = false) => tracked ? trackedBefore : discoveryPage)
  api.changeTimeshitRepository.mockReset().mockResolvedValue({ ...trackedAfter, repositories: [selectedRepository] })
  api.getTimeshitPreferences.mockReset().mockResolvedValue({ schemaVersion: '1.0', historyDefaultBranch: 'development' })
  api.getTimeshitBranches.mockReset().mockResolvedValue(historyExamples.branches)
  api.getTimeshitCommits.mockReset().mockResolvedValue(historyExamples.commits)
  api.getTimeshitCommitDetail.mockReset().mockResolvedValue(historyExamples.commitDetail)
})

afterEach(() => {
  disposePinia(pinia)
  document.body.innerHTML = ''
})

describe('Timeshit repository discovery modal', () => {
  it('opens from Add repository and closes after tracking adds the repository to the saved selection', async () => {
    const wrapper = await mountSuspended(TimeshitPage, { attachTo: document.body })
    try {
      await flushPromises()
      const repositories = useTimeshitRepositoriesStore()
      const addRepository = wrapper.findAll('button').find(button => button.text() === 'Add repository')
      expect(addRepository).toBeDefined()
      expect(wrapper.findAll('button').some(button => button.text() === 'Refresh repositories')).toBe(false)
      await addRepository!.trigger('click')
      await flushPromises()

      let dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')
      expect(dialog?.className).toContain('inset-0')
      expect(dialog?.textContent).toContain('Discover repositories')
      expect(dialog?.textContent).toContain('example/project')
      const refresh = [...dialog!.querySelectorAll<HTMLButtonElement>('button')]
        .find(button => button.textContent?.trim() === 'Refresh repositories')
      expect(refresh).toBeDefined()
      api.getTimeshitRepositories.mockClear()
      refresh!.click()
      await flushPromises()
      expect(api.getTimeshitRepositories.mock.calls).toEqual([[1, true], [1]])
      dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')

      const track = [...dialog!.querySelectorAll<HTMLButtonElement>('button')]
        .find(button => button.textContent?.trim() === 'Track repository')
      expect(track).toBeDefined()
      track!.click()
      await flushPromises()

      expect(api.changeTimeshitRepository).toHaveBeenCalledWith(expect.objectContaining({
        repositoryId: selectedRepository.id,
        action: 'track'
      }))
      expect(repositories.tracked?.repositories.map(repository => repository.id)).toContain(selectedRepository.id)
      expect(document.body.querySelector('[role="dialog"]')).toBeNull()
      expect(wrapper.findAll('button').some(button => button.text() === 'Browse history')).toBe(true)
    } finally {
      wrapper.unmount()
    }
  })
})
