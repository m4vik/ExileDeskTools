# Reward prices

**Where:** in game, **Ctrl+Shift+E** (the `rewards` command; change it in Settings → Hotkeys). The page
Exile Desk → In game → **Reward prices** holds its settings.

Expedition merchants, vendors and Ritual altars show you a list of rewards and let you take one. The
names don't tell you what they're worth. Reward prices reads the panel on screen and puts the current
price next to each reward, with the best one starred.

![Reward prices over a reward panel](img/rewards-overlay.png)

*The reward panel in this screenshot is a mock of the in-game window (no league was running to open a
real one). The price tags and the side panel are the real overlay.*

## How to use it

1. Open the reward window in game.
2. Press **Ctrl+Shift+E**. Exile Desk reads the reward names on screen.
3. Each reward gets a price tag, and the **Reward prices** panel (top right) lists them from best to worst,
   with the league the prices are from.
4. For anything the overlay can't price, hover it and press **Ctrl+D** for a full price check.

## Example: Remnant of the Ancients

Five rewards to choose from:

| Reward | Price |
|---|---|
| ★ **Greater Rune of Leadership** | **8 div** |
| 20x Chaos Orb | 3.3 div (20 × 214 ex) |
| Ancient Rune of Shattering | 2 div |
| 5x Exalted Orb | 5 ex (5 × 1 ex) |
| Runic Alloy | no price |

Take the rune. A stack of 20 Chaos looks like the "currency" pick, but it is worth less than half. For
stacks the tag shows the maths (count × unit price), so you can check it.

"no price" means the market has no data for that item. It's usually cheap, but check with Ctrl+D if
you're not sure.

## The page: keys and map mods

![Reward prices page](img/page-reward-prices.png)

- **Ctrl+Shift+E**: price the rewards on screen; press again to hide. The tags hide on their own after
  12 seconds.
- **Ctrl+Shift+M**: read the map mods under the minimap. Use it inside a map to check what you're
  running.
- **Ctrl+D**: price check the item under the cursor.
- **Map mod region**: where the map mods are read from. Press **Select on screen** and drag a box
  around the mod list under the minimap. Do this once; redo it if you change resolution or UI scale.

Both hotkeys can be changed here.

## Tips

- The panel header shows the league the prices come from (here *Standard*). Make sure it's yours.
- The time in the panel footer (230 ms) is how long the read took. If a name was misread, the full check
  with Ctrl+D is the fallback.
- Prices come from the same market data as [ExileDesk Trade](Trade.md).
