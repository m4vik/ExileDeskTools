# Arbitrage: currency loops

**Where:** Trade → Stash → **Arbitrage** (Ctrl+K "arb").

An arbitrage loop is a chain of Currency Exchange trades that ends in the currency you started with, but
more of it: *Chaos → Divine → something → Chaos*. Each step uses rates people are posting right now, so
you need no farming, only orders and patience. Arbitrage finds these loops from what you hold, prices the
gold fee of every step, and estimates how long each step takes to fill.

![Arbitrage with one loop open](img/tr-arb-loop.png)

## Before you start

1. Put your currency in **Stash → Stash** (see [Stash and Convert](Trade-Stash.md)). Arbitrage only builds
   loops from currencies you hold. The box **What arbitrage can use** at the top left shows them.
2. Set **Gold value**: how much a Divine is worth to you in gold. Every exchange step costs gold; slide
   toward *gold cheap* if you have plenty, toward *gold precious* if you are short. Loops that burn a lot
   of gold drop down the list when gold is precious.

## Presets

Pick one to start; each sets the filters underneath.

| Preset | Use it when |
|---|---|
| **Balanced** | Default. 20 %+ margin, liquid markets, no step slower than an hour. |
| **High Yield** | Sorts only by profit per hour per gold spent. |
| **Quick flips** | You have 15 minutes. Busy markets (10k+ traded/h), 5 %+ margin, fast steps. |
| **Big margins** | You can wait. 66 %+ margin, slower steps allowed. |
| **Gold efficient** | You are short on gold. Ranks by margin per gold. |
| **Safe** | Low risk: modest margin (8 %+), deep markets, capped gold. |

**Filters** fine-tune it: **Minimum margin %**, **Start from** (everything you hold, or one currency) and
**More filters** (max gold per loop, minimum liquidity, minimum traded volume per hour, maximum minutes
per step, exchange steps only). The app warns you when a filter is so loose that the loops can't
really fill.

## Reading a loop

The list shows one row per loop:

| Column | Meaning |
|---|---|
| **Loop** | The chain with the rate of each step (0.177 → 1.08 → 13.45). |
| **Needs** | What you put in. |
| **Profit** | What you get back on top, and as a percentage. |
| **Yield** | S/A/B/C: profit per hour per 1k gold, ranked against the loops on screen. There is always an S. |
| **Gold** | Total gold fees for the whole loop. |
| **Takes** | Estimated time for all steps to fill. |

Click a row to see its steps. Each step shows the order to place: **Enter** is the ratio you type in
the exchange (for example *17 Chaos → 3 Divine*), **Gold** its fee, and **Traded / h** how much of that
market trades per hour.

## Worked example

From the screenshot, holding 12 Divine, 40 Chaos and 2,400 Exalted, minimum margin 2 %:

| Step | Order | Rate | Traded/h |
|---|---|---|---|
| 1 | Buy 7 Divine Orb with 40 Chaos Orb | 0.177 | 31,475 |
| 2 | Buy 7 Perfect Jeweller's Orb with 7 Divine Orb | 1.08 | 408 |
| 3 | Buy 94 Chaos Orb with 7 Perfect Jeweller's Orb | 13.45 | **27** |

**Needs 40 Chaos, ends with 94: +54 Chaos (+135 %), 27,640 gold, about 22 minutes.**

How to run it:

1. Open the Currency Exchange, pick *I want Divine / I have Chaos*. Place the order from step 1's
   **Enter** column (17 Chaos → 3 Divine ratio, 7 Divine total). [Vaal Street](Vaal-Street.md) can type
   the numbers in for you: right-click the game's box.
2. When it fills, place step 2, then step 3.
3. Check the **Traded / h** column *before* step 1. This is the lesson of the example:

> **Thin last leg.** Steps 1 and 2 are busy markets. Step 3 trades only 27 Perfect Jeweller's Orbs an
> hour, and the whole +135 % hangs on selling 7 of them at 13.45 Chaos. One seller undercutting you, or the
> one buyer leaving, and you are left holding Jeweller's Orbs. A big margin with a thin last step is the
> classic "too good to be true" loop. Prefer loops where every step trades many times what you push in, or
> use the **Safe** or **Quick flips** preset, which filter thin steps out.

## Arbitrage vs. Spreads

- Arbitrage chains several markets and counts gold fees.
- [Spreads](Trade-Flipping.md) is one market: buy low, list high. It does not count gold fees, so take
  them off the margin yourself.

## Convert

The **Convert** box at the top of the same view finds the cheapest way to turn one currency into another,
possibly through a third. See [Stash and Convert](Trade-Stash.md#convert).

## Tips

- Prices are as fresh as "prices from … ago" above the list. Press Alt+R in Vaal Street to check the live
  book before each step.
- Loops die fast once others see them. Place step 1 only when you are ready to do all steps.
- "Nothing found" usually means the minimum margin is too high. Loosen it, or try another preset.
