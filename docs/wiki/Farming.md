# Farming

Open **Farming** under Trade & craft. **League 1.0** contains plans based on the published 1.0.0 changes and pre-release guides. **Previous patches** keeps the original 0.5.5 guides, including their historical prices and Atlas setups. **My farms** contains your saved guides.

Choose a mechanic, a budget or a search term to find a route. Each 1.0 plan explains its entry requirements, Waystone and tablet choices, relevant Atlas options, run sequence, drops for sale and risks. Expand **Precursor Tablets** to search base tablets, uniques and affixes independently of the strategy list. The lookup links to its dated PoE2DB source.

**Pre-map gold and Currency Exchange → Open Trade** opens the exchange planner. Enter all quote directions, quantities and gold fees from the same league. Use recorded fills to compare the estimate with actual earnings. Register map expenses, elapsed time and returns in the [Strat Calculator](Trade-Strat-Calculator.md).

## Record your own strategy

1. Choose **+ Custom farm** and enter a name, category, budget and route.
2. Add the source and patch to the guide. Record sample size, consumable cost per use, gold, duration, deaths and completed sales.
3. Save and reopen the entry in **My farms**. Filter by its category to compare it with other personal guides.

## Add a built-in launch plan

Add a typed entry to `src/farmLaunch.ts`. Use a unique name and category, specify capital requirements and link at least one source for the mechanics. Mark historical video demonstrations by patch. Measure return from realized sales after launch and state the league, sample size and date before citing an hourly rate. Run `node --test server/launchFarmCatalog.test.ts server/farmFilter.test.ts` and open the new category in Farming.

The [Resources directory](Resources.md) links to the video, market, Atlas and datamining sources.
