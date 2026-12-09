# Library

**Where:** Exile Desk → In game → **Library**.

Path of Exile 2's stash, vendor and map-device windows have a search box that takes regex. A good
string lights up exactly what you want: vendor gear for your build, waystones without curses, the right
tablets. The Library builds those strings for you, keeps them in folders, and pastes them into the game
with a key.

Three tabs: **My regex**, **Build regex**, **In-game keys**.

## My regex

![My regex: the Vendors folder](img/page-library.png)

Folders on the left (**Vendors**, **Maps**, **Tablets**, **Relics**, or your own with **+ New folder**),
strings on the right. Each string has a name, the regex, **Key** (give it its own hotkey) and **Copy**.

The example folder holds vendor strings for levelling, such as *Crossbow · Act 1*:
`vem|nish|ulde|hilled|zzi|archer`. Paste it into a vendor's search and the bases and mods a crossbow
build wants light up.

- **+ Paste your own regex**: save a string you found elsewhere (a guide, a streamer, poe.re).
- **Open in builder**: edit it in Build regex.
- **Edit the whole folder as a list**: one string per line, for quick bulk edits.
- **Folder hotkey**: one key that opens just this folder in game.

## Build regex: example for waystones

![Building a waystone regex](img/library-build-waystones.png)

Pick what you're searching (waystones here), then:

1. **Tier** and other basics (the screenshot is scrolled past them; tier 16 is set).
2. **Minimum values**: Item rarity, Pack size, Waystone drop chance. Enter a number and the regex matches
   it and anything higher.
3. **Mods**: search by name or mechanic, filter **All / Prefixes / Suffixes**, or use a **Quick start**
   (**No curses**, **No extra chaos damage**, **No -max resistances**). For each mod pick:
   - **Must**: must be on the item.
   - **Any**: any one of the marked mods is enough.
   - **Not**: items with this mod won't light up.

   Each mod shows what it adds to the waystone (for example "+15% item rarity, +15% Waystones"), so you
   can see which "bad" mods are worth running.
4. The chips at the bottom show your picks; **Reset all** clears them. The string is at the bottom with
   its length.

**The example:** tier 16, *No curses* and *No -max resistances* gives
`"tier 16\)" "!hains$" "!h el" "!ble$" "!% ma"`, 45 of 50 characters. Paste it into your stash and only T16
waystones safe for a build without curse immunity light up.

**Save to my regexes** puts it in a folder; **Copy** just copies it.

## In-game keys

![In-game keys](img/library-keys.png)

How to use it in game: open your stash (or any window with search), press the key, pick a string. Exile
Desk pastes it into the search box, replacing what was there.

- **Menu of all regex** (**Ctrl+Shift+R**): a list of your folders with the strings inside. Good when you
  have many. **Open folder directly** can skip to one folder.
- **Folder on its own key**: **Assign** a key to Vendors, Maps, Tablets or Relics; it opens that folder
  straight away.
- **Quick paste** (**Ctrl+Shift+Y**): the one string you use most, pasted with no menu. Pick it here, or
  tick "Quick paste" on any string.
- **Advanced: global shortcuts for folders**: folder keys that work even when the game isn't in front.

## Use case: levelling a new character

Before the league starts, save vendor strings for your build in **Vendors**, one per act. In game, open a
vendor, press Ctrl+Shift+R, pick the act. No typing, no alt-tab.

## Use case: sorting waystones after a session

Build a "safe T15+" string with Must/Not as above and make it your **Quick paste**. Open your dump tab,
press Ctrl+Shift+Y, and move the lit ones to your run tab. For pricing what's left, use
[Conveyor](Conveyor.md).

Waystones, Tablets and Relics also have a regex builder in Trade (Trading → Regex) with more filters
and **Search on trade**. See [Searching](Trade-Searching.md#regex-search-strings-for-the-games-search-box).
