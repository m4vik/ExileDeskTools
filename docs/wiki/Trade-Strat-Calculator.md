# Strat Calculator: what a map strategy earns per hour

**Where:** Trade → Stash → **Strat Calculator** (Ctrl+K "strat").

Every farming strategy looks good in a video. The Strat Calculator tells you what yours actually makes:
loot in, costs out, divided by the time you really spent, all at today's prices.

![Strat Calculator with a demo strat](img/tr-strat.png)

*Demo strat: "T15 Breach, juiced".*

## Set up a strat

1. **+** (top of the Strats list) creates a strat. Name it after what you run. The folder button groups
   strats; drag them between folders.
2. Timing:
   - **Automatic.** While the game log (`Client.txt`) is found, an **Auto** badge shows next to the clock.
     The clock runs while you are in a map and pauses in your hideout, in towns and when you go AFK.
     Each new map instance adds one to **Maps run**. Going back into the same map through a portal does
     not count twice.
   - **By hand.** **Start / Pause / Resume** (or **Space**). Click the clock to type a time.
   - **Override** sets hours and minutes yourself, for a session you didn't clock. The auto-timer leaves
     it alone.
3. **Costs**:
   - **Maps run**: counted automatically, or **+1** (or **M**) after each map. Right-click +1 takes one
     back.
   - **Per map**: what one map costs to run (waystone, scarabs, omens), with its currency.
   - **Tablets**: add the tablets you use; they are priced too.
   - **Fixed**: one-off costs for the whole session.
4. **Loot**: add each currency or item you picked up, with its amount. **+** adds one as you go
   (right-click takes one back). Number boxes accept `1,5`, `3*12` and `40k`.

## Reading it

The top right shows **Profit / hour**, with **Net**, **Loot** and **Costs** under it, all in Divine.

**Worked example** (Standard prices):

| | Amount | Value |
|---|---|---|
| Loot | 2 Divine | 2.00 |
| | 380 Exalted | 0.30 |
| | 6 Chaos | 1.06 |
| **Loot total** | | **3.36** |
| Costs | 12 maps × 1 Chaos | **2.12** |
| **Net** | | **1.24** |
| Time | 1:12:00 | |
| **Profit / hour** | | **1.04 Divine** |

What it shows: the 6 Chaos of loot are worth more than the 380 Exalted, and the map cost (2.12) eats
almost two thirds of the loot. Cheaper maps, or more maps per hour, would move the number more than
extra juice.

## Comparing strats

Each strat in the list shows its profit per hour (here 1.04). Run two strats for an hour each and
compare. **↻** on a row refreshes its prices at today's market. The import button at the top of the list
loads a strat file someone shared with you.

## Tips

- Price changes during a league: a strat from last week may be worth more or less today. Press ↻.
- Count the time honestly: hideout, selling and restocking all belong to the strat.
- Combine with [Flipping](Trade-Flipping.md): flipping your loot instead of dumping it raises the Loot
  value but costs time, which the calculator then shows.
