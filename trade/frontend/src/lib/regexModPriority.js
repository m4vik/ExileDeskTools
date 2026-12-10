import { WAYSTONE_RULES } from '../../../../shared/waystoneMods.ts'

const DANGER = WAYSTONE_RULES.filter(rule => rule.kind === 'danger')
const BENEFITS = WAYSTONE_RULES.filter(rule => rule.kind === 'valuable')
const VALUE = { top: 4, high: 3, medium: 2 }
const REWARDS = /rarity of items|quantity|gold|chests?|waystone|logbook|artifact|verisium|hiveblood|crystal|strongbox|essence|shrine|currency|simulacrum|splinter/i

/** Rate the modifier itself. The pool uses # placeholders, not actual rolls. */
export function modPriority(kind, text) {
  const main = text.replace(/[[\]]/g, '')
  if (kind === 'relic') return /honour resistance|maximum honour/i.test(main) ? 4 : 2
  for (const part of main.split(/ [~|] /)) {
    const line = part.replace(/#/g, '1')
    if (/temporal chains|(?:ignited|burning|mana siphoning) ground|maximum player resistances/i.test(line)) return -4
    const danger = DANGER.find(rule => rule.patterns.some(pattern => pattern.test(line)))
    if (danger) return -VALUE[danger.tier]
    if (/cursed with|patches of|marked for death|(?:rerolling|deferring) .* costs .*increased tribute/i.test(line)) return -3
    if (/(?:^players|monsters|delirium fog).*\b(?:less|reduced|cannot|magnitude of shock|increased damage|additional projectiles|increased deliriousness)\b/i.test(line) &&
      !/monsters take .*increased damage|monsters (?:deal|have) .*less/i.test(line)) return -2
  }
  const line = main.replace(/#/g, '1')
  const benefit = BENEFITS.find(rule => rule.patterns.some(pattern => pattern.test(line)))
  if (benefit) return benefit.id === 'item-rarity' ? 5 : VALUE[benefit.tier]
  if (/increased (?:number of )?magic monsters|increased magic pack size/i.test(line)) return 2
  if (REWARDS.test(line) && /increased|additional|more|drop|gain|always have|as likely/i.test(line) &&
      !/reduced|less|cannot|dissipates|costs .*increased/i.test(line)) return 2
  return /^players|^monsters|^bosses|^map bosses/i.test(line) ? -1 : 0
}
