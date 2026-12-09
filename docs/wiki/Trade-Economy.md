# Economy: reading the market

**Where:** Trade → **Economy** (Ctrl+4). Six views: Hold, Inflation, Top movers, Market, Spreads, Uniques.

Use Economy to decide *what* to trade before you decide *how*. Spreads, the flip finder, has its own
guide: [Flipping](Trade-Flipping.md).

## Market: pair history and busiest markets

![Market](img/tr-eco-market.png)

- **Pair history** (left): pick a currency and what it is priced in. The upper chart is the rate, the
  lower one the volume. Here, Divine Orb priced in Exalted Orb over a week.
- **Busiest markets, last 24h** (right): where the volume is, with the amount traded and the rate.
  **raw turnover** shows the raw amounts instead of values.
- **All markets** (below): every pair with its rate, capacity and age. **Filter by currency** narrows it.

**Use case: is this a good time to sell Divines for Exalted?** Open Pair history for Divine in Exalted.
If the rate is at the top of its week and the volume bars are tall, buyers are paying up: sell into it.
If the rate jumped on thin volume, wait; it may fall back.

## Inflation

![Inflation against Hinekora's Lock](img/tr-eco-inflation.png)

Inflation shows how currencies lose or gain value over the league, measured **against** a currency you
choose (top right). Pick a stable, expensive one (Divine Orb, Hinekora's Lock, Mirror) as the yardstick.

- **Last 7 days / Per day / Last 24h**: how fast the basket of currencies rises against the yardstick.
- The chart and table index every currency at **start = 100**. Toggle lines with **Graph**.
- Below: **Economy size** (value changing hands per day, in Mirrors) and **Across leagues**, the Divine
  price in Exalted for past leagues, lined up by day of league.

**Example (Standard):** against Hinekora's Lock, prices rose 37.6 % in 7 days, 7.1 % a day. Vaal Orb went
from 100 to 1,155 (+1,054.7 %). If you hold a pile of a currency that inflates this fast against your
yardstick, it is losing value every day you keep it. Turn it into something steadier.

**Use case: when to sell Exalted for Divine.** Look at **Across leagues**: past leagues show how the
Divine price in Exalted moved, day by day. If it usually keeps climbing at this point of a league,
Exalted you hold buy fewer Divines each day, so convert sooner rather than later.

## Hold

"What to hold": a ranking of good, safe places to park currency against inflation, priced in Divine,
with a forecast of the return over the period you plan to hold (the window in the top bar). It learns
from past leagues' daily data.

![Hold between leagues](img/tr-eco-hold.png)

*Between leagues it says "Nothing to hold yet": it needs a running challenge league's daily history.*

**Use case: you are going on a break for a week.** Set the window to 7 days, open Hold, and move the
currency you won't use into the top entries instead of leaving it in something that inflates.

## Top movers

The biggest upward swings across every currency over the window in the top bar, largest first. Click a
row for the same chart as a Board card. Like Hold, it needs a running league; between leagues it shows
"No upward movers".

**Use case:** check Top movers after a patch or a big streamer build. A currency climbing for two days on
rising volume is worth buying early; one that spiked once on no volume is not.

## Uniques

Unique item prices from poe2scout, refreshed every hour, in Exalted. Search by name, filter by category.
It is the app's only unique price, and it matters most in a league's first hours, when nobody knows what
anything is worth. Standard has no unique prices, so this view was empty when the screenshots were
taken.

## Board

Not part of Economy, but the fastest price check: see [Trade → Board](Trade.md#board).
