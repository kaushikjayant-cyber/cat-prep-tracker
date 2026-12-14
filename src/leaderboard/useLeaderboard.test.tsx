import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const publish = vi.fn()
const forgetLocal = vi.fn()
vi.mock('./service', async (orig) => ({
  ...(await orig<typeof import('./service')>()),
  createLeaderboardService: () => ({ publish, forgetLocal }),
}))

let weekScore = 50
vi.mock('../data/hooks', () => ({
  useAppState: () => ({
    today: '2026-12-16',
    weekStart: '2026-12-14',
    history: [],
    thisWeek: { score: weekScore },
  }),
  useMocks: () => [],
  useMeta: () => true,
}))
vi.mock('../sync/SyncProvider', () => ({
  useSync: () => ({ configured: true, ready: true, client: {}, userId: 'u1' }),
}))

import { PUBLISH_DEBOUNCE_MS, useAutoPublish } from './useLeaderboard'

describe('useAutoPublish', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    publish.mockReset().mockResolvedValue({ ok: true })
    forgetLocal.mockReset()
    weekScore = 50
  })
  afterEach(() => vi.useRealTimers())

  it('publishes once after the debounce on open, not before', async () => {
    renderHook(() => useAutoPublish())
    await act(() => vi.advanceTimersByTimeAsync(PUBLISH_DEBOUNCE_MS - 100))
    expect(publish).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(200))
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish.mock.calls[0]![0]).toMatchObject({ weekScore: 50, weekStart: '2026-12-14' })
  })

  it('republishes when scores change and not when they stay the same', async () => {
    const { rerender } = renderHook(() => useAutoPublish())
    await act(() => vi.advanceTimersByTimeAsync(PUBLISH_DEBOUNCE_MS + 50))
    rerender()
    await act(() => vi.advanceTimersByTimeAsync(PUBLISH_DEBOUNCE_MS + 50))
    expect(publish).toHaveBeenCalledTimes(1)
    weekScore = 60
    rerender()
    await act(() => vi.advanceTimersByTimeAsync(PUBLISH_DEBOUNCE_MS + 50))
    expect(publish).toHaveBeenCalledTimes(2)
    expect(publish.mock.calls[1]![0]).toMatchObject({ weekScore: 60 })
  })

  it('is silent on failure and clears the opt-in when the row is gone', async () => {
    publish.mockResolvedValue({ ok: false, reason: 'not-on-board' })
    renderHook(() => useAutoPublish())
    await act(() => vi.advanceTimersByTimeAsync(PUBLISH_DEBOUNCE_MS + 50))
    expect(forgetLocal).toHaveBeenCalledTimes(1)
  })

  it('does not clear the opt-in on a network failure', async () => {
    publish.mockResolvedValue({ ok: false, reason: 'Failed to fetch' })
    renderHook(() => useAutoPublish())
    await act(() => vi.advanceTimersByTimeAsync(PUBLISH_DEBOUNCE_MS + 50))
    expect(forgetLocal).not.toHaveBeenCalled()
  })
})
