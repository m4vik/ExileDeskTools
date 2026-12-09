# Craft

**Where:** Exile Desk → Trade & craft → **Craft**.

Crafting in Path of Exile 2 is a sequence: the right base, then the right orbs and omens in the right
order. Craft shows each recipe step by step, prices what they need, and tells you whether the
result beats what you're wearing.

Five tabs: **Ready crafts**, **Practice**, **Shopping list**, **My recipes**, **Compare and stash**.

## Ready crafts

![Ready crafts: Physical bow](img/craft-ready.png)

Browse by slot, or open **1.0 crafting** for Treasury materials and the Breach Ring quality ceiling. The guides use the published launch notes. Confirm the item preview before spending currency.

**Example: Physical bow** (Obliterator Bow), four steps:

1. **Get the base**: a magic Obliterator Bow with a useful starting mod. Check the free affixes.
2. Aim for **Adds # to # Physical Damage**.
3. Target **(8–13)% increased Attack Speed**, the Ulaman suffix, using the omens shown.
4. Finish towards Physical Damage, Attack Speed and Critical Hit Chance.

The left card shows the item you're building and what each step targets. **Back** / **Next step** move
through it. **You need** at the bottom lists everything for the whole recipe.

- **Base on Trade**: opens a trade search for the base.
- **Mods on poe2db**: the full mod list for that base.
- **Shopping list →**: sends the recipe's materials to the Shopping list.

## Shopping list: what will it cost?

![Shopping list for the Physical bow](img/craft-shopping.png)

The Physical bow's 7 materials, priced in Divine: the bow, Greater Essence of Abrasion, Preserved
Jawbone, Omen of the Sovereign, Omen of Dextral Necromancy, Perfect Exalted Orb, Omen of Greater
Exaltation.

**Known cost: 0.84 Divine**, and **No price: 2** (the base and the Jawbone have no market price, so add
them yourself under **Add your own item and price**). Change quantities with − / +, add more orbs from the
grid on the left, **Refresh prices**, and **Copy list** to take it to the trade site or exchange.

**Use case:** before you start, compare the known cost with what a finished bow sells for. If the
finished item is cheaper than the materials, buy it instead.

*Prices in the screenshots are Standard's.*

## Practice

The simulator stores item history, pools, branches and costs locally. The seven built-in base pools and the optional presets are 0.5.5 snapshots. New projects use the 1.0 fracture rule. Older projects retain their pool and existing operations. Import a versioned pool for current affix weights.

To practise a fracture, pick a rare base with at least four eligible explicit modifiers. In the catalogue, choose each starting modifier and set its status. For manual entry, append `desecrated`, `ineligible` or `lock` after the name or optional level. The simulator preserves excluded lines and locks one eligible modifier. Rares with three eligible lines and one Desecrated line cannot use the orb. The resulting fracture survives later Annuls and prevents a second Fracturing Orb.

The Treasury recipe walks through applying a recovered material and evaluating its observed result. The preview notes describe random locked replacements. Its name, replacement weights and trade price are omitted until the currency itself is confirmed. [Launch notes](https://poe2db.tw/us/Version_1.0.0)

## My recipes

Write your own recipe with steps in the same format as the ready ones, and save it.

## Compare and stash: is it an upgrade?

![Comparing a bow with the equipped one](img/craft-compare.png)

1. Copy an item in game (Ctrl+C) and paste it in. **Pin for comparison**.
2. Under **Gear from PoB2**, paste your Path of Building 2 export code (or **Import from file**). Pick the
   item set, weapon set and slot. (**Load PoB2 sample** shows a demo; the screenshot uses it.)
3. Read the result.

**Example:** a crafted Obliterator Bow pinned against the equipped *Storm Song* (Weapon 1, Ranger ·
Deadeye):

- **DPS from weapon damage lines**: equipped 276, candidate 215.2, a difference of −60.8.
- The stat table: the new bow has faster attacks (1.38 vs 1.32) and more crit (6.5 % vs 5 %), plus Life
  and Lightning Resistance, but no increased Physical Damage. Storm Song has 132 % of it.

Verdict: not a weapon upgrade, even though it has more of the stats you'd notice first. Sell it, or reroll
the prefixes for physical damage.

**Copy item for PoB2** copies the item so you can paste it into Path of Building for a full check.
**Add to history** keeps it for later comparisons.

## 1.0 launch audit

The original 32 ready-craft walkthroughs were checked for operations, target modifiers and slot assumptions affected by the published 1.0 notes. The catalogue now has 35 walkthroughs. Use the base and affix previews for the final roll on the live client.

| Previous instruction | 1.0 walkthrough |
| --- | --- |
| Budget +5 Lightning wand with a skill-level suffix | Lightning levels occupy a prefix up to +4. The all-spell prefix caps at +3. The second wand walkthrough starts with a purchased fracture and accounts for its occupied prefix. |
| Add Desecration before fracturing a +3 amulet | Fill four fracturable slots with ordinary explicit modifiers before the orb. The boots, jewel and spear paths use the same eligibility check. |
| Roll speed magnitude on a new spear, or use Celestial Alloy for attack speed | Thrud’s Might no longer enables speed magnitude. Celestial Alloy on martial weapons now grants critical hit chance. The revised path targets a natural attack-speed suffix. |
| Remove the Ancient Contempt expansion before making a Very Large Time-Lost jewel | The expanded affix limit is fractured. Ancient Potent Liquid Melancholy now gives Large radius and 25% reduced effect of small passives in the radius. |
| Target a generic tablet-effectiveness prefix | The Breach path targets the rare-tablet pack size or monster rarity prefix. It separates the 1–2 rare-monster suffix from the larger unique-tablet roll. |
| Assume removed quiver tiers are possible shopping targets | The quiver walkthrough lists the three removed tiers, updated ordinary T1 ranges and the new Serrated implicit. |
| Treat quality as a single universal target | A dedicated Breach Ring recipe separates adding maximum quality and applying a catalyst. The cap for quality on the item itself is 50%. |

The 0.5.5 base snapshots remain available for modelling and carry their original patch labels. Personal recipes, project history and imports keep their original data. Instilling's historical Emotion sequences carry a patch notice alongside the ten revised passive descriptions. The Treasury reference intentionally leaves the exact material name and result weights open pending item data.

[Launch notes](https://poe2db.tw/us/Version_1.0.0) · [Fracturing Orb](https://poe2db.tw/us/Fracturing_Orb) · [Tablet affixes](https://poe2db.tw/us/Tablet) · [Essence of the Breach](https://poe2db.tw/us/Essence_of_the_Breach) · [Breach Ring](https://poe2db.tw/us/Breach_Ring)
