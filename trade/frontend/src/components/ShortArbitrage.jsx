import { useEffect, useState } from 'react'
import { readShortBooks } from '../../../../shared/shortArbitrage.ts'
import { ShortArbitrageView } from '../../../../shared/shortArbitrageView.tsx'
import { api } from '../lib/api.js'

export default function ShortArbitrage({ league }) {
  const [books, setBooks] = useState([])
  const [fees, setFees] = useState()
  const [problem, setProblem] = useState('')
  const read = window.poe2desktop?.shortExchangeBooks

  useEffect(() => {
    let active = true
    let pending = false
    const refresh = async () => {
      if (!read || pending || document.hidden) return
      pending = true
      try {
        const books = await read()
        if (active) {
          setBooks(readShortBooks(books))
          setProblem('')
        }
      } catch {
        if (active) setProblem('Could not read the Vaal Street captures. Retry on the next scan.')
      } finally {
        pending = false
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 2000)
    document.addEventListener('visibilitychange', refresh)
    void api.exchangeFees().then(value => { if (active) setFees(value) }).catch(() => {})
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [read, league])

  return <div className="card">
    <h2>Short Arbitrage</h2>
    {!read && <p>Open the Trade desktop app to read Vaal Street captures from this computer.</p>}
    {problem && <p role="status">{problem}</p>}
    <ShortArbitrageView books={books} fees={fees} league={league} />
  </div>
}
