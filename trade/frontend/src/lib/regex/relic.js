// The relic search string (Trial of the Sekhemas): must-have mods, wanted mods, unwanted mods,
// appended text. A relic stash holds only relics, so no kind anchor; the price note is the
// listing's, as on the other kinds.
import { priceRange } from './number.js'
import { wantedTerms, avoidTerm, joinTerms } from './terms.js'

export function relicRegex(s, table) {
  return joinTerms([
    ...wantedTerms(s.must, 'all', table, s.round10),
    ...wantedTerms(s.want, s.wantMode, table, s.round10),
    avoidTerm(s.avoid, table),
    s.price?.on ? priceRange(s.price.min, s.price.max, s.price.currency) : null,
    s.append || null,
  ])
}
