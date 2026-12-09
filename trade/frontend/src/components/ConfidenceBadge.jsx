import 'react'
import { confidenceBadge } from '../lib/flip.js'

// How far to trust a price: "few trades" / "volatile" / "stable" (backend/app/flip.py `confidence`).
// Drawn on Board cards and in the Flip table; reuses Hold's .conf pill classes.
export default function ConfidenceBadge({ conf }) {
  const b = confidenceBadge(conf)
  return b ? <span className={`conf ${b.cls}`} title={b.title}>{b.text}</span> : null
}
