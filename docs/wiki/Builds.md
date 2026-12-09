# Builds

![The Builds page with the active build and packs.](img/page-builds.png)

The Builds tab picks the build the info bars and the campaign use, and imports new ones.

## Active build

- Pick a build with **Use**. Its gems, regex, breakpoints and notes then show in the info bars under
  the generic route.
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

## Making a build

- **Download template**: every zone's current hints plus an example build. Edit it in any text editor.
- **Copy AI prompt**: copies the rules, the zone list and an example. Paste it into ChatGPT or Claude
  with your build (for example from mobalytics), and ask for an exile-desk-pack file.
- **Export generic hints** and **Export all mine** write the files back out to share.
- An AI client can also add a build directly through the Exile Desk MCP server (`npm run mcp`).
  See `docs/PACK-AUTHORING.md`.
