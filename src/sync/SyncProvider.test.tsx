import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SyncProvider, useSync } from './SyncProvider'

function Probe() {
  const s = useSync()
  return <p>{s.configured ? 'configured' : 'not configured'}</p>
}

describe('SyncProvider', () => {
  it('is not configured when no client is available', () => {
    render(
      <SyncProvider client={null}>
        <Probe />
      </SyncProvider>,
    )
    expect(screen.getByText('not configured')).toBeInTheDocument()
  })
})
