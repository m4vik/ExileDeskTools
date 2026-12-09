# Searching: Workspace, Live, Bulk buy, Regex, Mods

**Where:** Trade → **Trading** (Ctrl+3). Four views: Workspace, Live, Regex, Mods.

Workspace, Live and Bulk buy use the trade site with your account: press **Connect** in the top bar
first. Regex and Mods work offline.

## Workspace: your saved searches

![Workspace before connecting](img/tr-trading-workspace.png)

Workspace is a folder tree of saved searches on the left, with the real trade site embedded on the right.

1. Press **+** (or **+ New search**). A new entry is created and the trade site opens.
2. Build the search on the site as usual. It is **captured automatically**, and the entry is named
   after the item you typed. You can also paste a trade URL.
3. Click an entry later to reopen its search. Drag entries into folders (the folder button) to keep
   farming searches, gear upgrades and flips apart.

Search results are switched to **Instant Buyout**, the mode that allows travel to the seller's hideout.

**Bulk buy.** The **Bulk buy** chip at the top right turns on the built-in PoE Bulk Buyer: the trade page
shows who sells the most of an item and buys the lot in one click. Use it for anything you buy by the
stack, such as waystones, tablets or omens.

**Use case: restocking maps.** Save a search for your waystone tier with the mods you run. Before each
session, open it, turn on Bulk buy, and buy the cheapest big seller's stack in one go.

## Live: new listings as they appear

![Live with no watched searches](img/tr-trading-live.png)

Live watches up to 20 of your saved searches at once (**0/20 live**). Press **Go live** on a search;
when a new listing matches, you get a **Live trade ping** (banner and sound; set them in
Trade → Settings → Notifications) and the newest one shows at the top.

**Ctrl+G** travels to the newest ping's hideout while you stay in game. Trade never buys or whispers for
you; the purchase is still your click in the seller's hideout.

**Use case: sniping an underpriced unique.** Save a search for the unique with a price ceiling below the
market (check the price on Economy → Uniques). Go live, keep playing, press Ctrl+G when it pings.

## Regex: search strings for the game's search box

![Regex for waystones](img/tr-trading-regex.png)

1. Pick a kind: **Waystones** (tier, revives, yields and map mods), **Tablets** (Precursor tablets by type
   and mods) or **Relics** (Trial of the Sekhemas relic mods).
2. Quick start: **No curses**, **No extra chaos damage**, **No -max resistances**, or **Ready-made
   searches**. Set tier, revives, rarity and corrupted state on the left.
3. Pick mods into **Must have**, **Include** (Any or All) and **Exclude**. Each column has its own filter
   and Prefixes / Suffixes switch.
4. The string at the top updates as you go, with its length (the game allows 250). **Copy**, or
   **Search on trade** to run the same search on the trade site.

**Example from the screenshot:** "No curses", plus Must have *#% increased Quantity of Waystones found in
Map*. The string is `"e \(T" "f Wa" "! We|h En|hai"`, 30 of 250 characters. Paste it into your stash
search box and only waystones with that mod and no curses light up.

To reuse a string without opening Trade, save it to Exile Desk's [Library](Library.md) and paste it in
game with Ctrl+Shift+R.

## Mods: what can roll, and how likely

![Mods for rings at item level 82](img/tr-trading-mods.png)

Pick an **Item type**, the **Item level** and, if you craft with one, the **Orb** (its minimum modifier
level is applied). The tables show every **Prefix** and **Suffix** family that can roll, how many tiers
are open at that level (8 / 8), and the **Chance** of hitting that family. Tags (Elemental, Life,
Speed…) filter the list. **Paste item** reads an item copied from the game.

**Use case: is this craft worth it?** Rings, item level 82: *+# to maximum Life* is an 8 % prefix,
*+#% to all Elemental Resistances* a 4.9 % suffix. If you need both, the odds of hitting them together
with one orb are small; buy the base with one already on it instead. Expand a row to see its tiers.

For full crafting recipes and a shopping list, see Exile Desk's [Craft](Craft.md) page.
