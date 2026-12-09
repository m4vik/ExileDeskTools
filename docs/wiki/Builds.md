# Builds

The Builds tab picks the build the info bars and the campaign use, and imports new ones.

## Reading a build

- Search the build library by name, class, ascendancy or author. Select a card to preview the guide. Its overview includes the source patch, author and source link when supplied.
- Choose **Skills & gear** to inspect a loadout and its linked supports. Switch variants to see equipment for another stage. **Progression & notes** includes the act selector, breakpoints, zone notes, gem schedule, boss notes and vendor regex supplied by the guide.
- **Use for leveling** applies the selected guide to the campaign and info bars. Its gems, regex, breakpoints and notes appear under the generic route. Browsing another card keeps the active build in place.
- **Generic only** shows the campaign hints with no build-specific gems or tips.
- Built-in builds are listed first; your imported builds follow.

## Importing

- **Open a JSON file** or paste JSON into the box.
- Accepted: a hint pack (`exile-desk-pack/1`), an Exile Desk build file (`exile-desk-build/1`),
  an Exile-UI leveling guide, and a CobraWeed build guide.
- Errors show the exact place in the file; warnings (for example an unknown zone name) import anyway.

## Packs

A pack adds campaign hints for every build, and/or whole builds.
- **Hints on / Hints off** switches a pack's generic hints without removing its builds.
- **Remove** deletes the pack and its builds. Files in the packs folder are deleted from the folder.
- **Packs folder** opens `%APPDATA%\work.exiledesk.personal\packs`. Any `.json` pack you put there loads
  by itself.

## Use case: bring a guide you found online

1. **Copy AI prompt**, paste it into ChatGPT or Claude with the guide's text (gems per act, vendor regex,
   gear breakpoints) and ask for an `exile-desk-pack` file.
2. Save the answer as a `.json` file and **Open a JSON file**. Fix any error it points at; warnings import.
3. Select the new build and click **Use for leveling**. From the next zone, the info bars show its gems and notes under the route, and
   the [Library](Library.md) is the place for its vendor regex.

## Making a build

- **Download template**: every zone's current hints plus an example build. Edit it in any text editor.
- **Copy AI prompt**: copies the rules, the zone list and an example. Paste it into ChatGPT or Claude
  with your build (for example from mobalytics), and ask for an exile-desk-pack file.
- **Export generic hints** and **Export all mine** write the files back out to share.
- An AI client can also add a build directly through the Exile Desk MCP server (`npm run mcp`).
  See `docs/PACK-AUTHORING.md`.
