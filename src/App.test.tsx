import { render, screen } from '@testing-library/react'
import App from './App'

it('A1: shows the setup screen when nothing is set up yet', async () => {
  window.history.pushState({}, '', '/')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Setup' })).toBeInTheDocument()
  expect(window.location.pathname).toBe('/setup')
})
