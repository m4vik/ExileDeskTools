# Stash and Convert

**Where:** Trade → **Stash** (Ctrl+2).

Stash is what you hold, priced at today's market. Arbitrage, net worth and the top bar all read from it,
so fill it in first.

![Stash with demo holdings](img/tr-stash.png)

*Demo holdings: 12 Divine, 40 Chaos, 150 Vaal, 2,400 Exalted.*

## Adding what you hold

1. Type a name in **Add currency…** (for example "vaal"), pick it from the list.
2. Type the amount, press **Add**.
3. Edit any amount in its box; the totals update at once. **×** removes a row.

The toggles decide what counts. Turn a row off to keep it out of net worth and out of
[Arbitrage](Trade-Arbitrage.md) (for example currency you are saving for a craft). The toggle on
**Currency** switches the whole group.

**Find in stash** (or **/**) filters the rows.

## Net worth and liquid net worth

- **Net worth**: everything you hold at market value. In the example: 23.5 Divine.
- **Liquid net worth**: what you would actually get if you sold it on the exchange now. Thin markets
  and spreads cost something, so it is lower: 22.9.

A big gap between the two means part of your wealth is in items that are hard to sell at that price.

**Auto** and the currency buttons on the right choose the unit the values are shown in.

## Sales

The **Sales** box lists your trade-site sales for this league, today and this week. It needs your account
connected (**Connect** in the top bar), then the refresh button. Without it, it says "no session".

## Merchant

**Where:** Stash → **Merchant**.

![Merchant before connecting](img/tr-merchant.png)

Merchant reviews the items you have listed for Instant Buyout: what **needs action**, the **market
floor** for each (the cheapest other Instant Buyout listing), and **your sales history**. It reads your
shop from your account, so it needs **Connect** first.

## Convert

**Where:** Stash → Arbitrage, the **Convert** box at the top.

Convert finds the cheapest way to turn one currency into another, directly or through a third one.

![Convert 2,500 Exalted into Divine](img/tr-convert-c.png)

**Example.** Have *Exalted Orb*, want *Divine Orb*, amount **2,500**, **Find route**:

- **2,500 Exalted → 2 Divine**, 0.2 % under market, 1,600 gold.
- **Enter: 1247 → 1**: type that ratio into the exchange.
- **3 other routes**: the alternatives through other currencies, in case the direct book is thin.

### Whole lots matter

The exchange trades in whole units. With **2,400** Exalted instead of 2,500, Convert can only buy
**1** Divine, which comes out about **48 % under market**: you pay 2,400 for what 1,247 should buy.
Convert shows this percentage so you notice. Round your amount to whole lots (1,247 per Divine here)
and keep the rest.

## Tips

- Update Stash after a big session; Arbitrage, Convert and net worth are only as right as its numbers.
- Turning off a row is quicker than deleting it when you want to try "what if I didn't have this".
