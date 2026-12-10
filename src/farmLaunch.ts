import type {FarmStrategyEntry} from '../shared/farmFilter';

export type LaunchFarm = FarmStrategyEntry & {
  patch: '1.0';
  links: {name: string; url: string}[];
  openTrade?: boolean;
};

const tablet = {name: 'PoE2DB · tablet modifiers', url: 'https://poe2db.tw/us/Tablet'};
const notes = {name: '1.0.0 patch notes', url: 'https://pathofexile2.com/community/post/683'};
const bilibili = (id: string, name: string) => ({name: name + ' · CN', url: 'https://www.bilibili.com/video/' + id});
const expedition = {name: 'Raimus · early Expedition', url: 'https://www.youtube.com/watch?v=FwZ-kYOaglo&t=620s'};
const section = (title: string, content: string) => ({title, content});

export const LAUNCH_FARMS: LaunchFarm[] = [
  {
    name: 'Pre-map gold and Currency Exchange', category: 'Exchange', patch: '1.0', investment: 'Low', openTrade: true,
    links: [
      {name: 'Nex · pre-map flipping', url: 'https://www.youtube.com/watch?v=-KpJ5OhabLI'},
      {name: 'MazBro · Ange arbitrage', url: 'https://www.youtube.com/watch?v=19iFZukRMwE&t=795s'},
      {name: 'Path of Stonks · arbitrage guide', url: 'https://www.youtube.com/watch?v=IsGV2rIJEE4'},
      {name: 'Three-leg walkthrough · 中文', url: 'https://github.com/danding0726/poe2-arbitrage-overlay/blob/main/README.zh-CN.md'},
      {name: 'POE2 Market Arbitrage Desk', url: 'https://poe2marketdesk.com'},
    ],
    sections: [
      section('Core idea', 'After unlocking the exchange, keep gold and trading capital in separate budgets. Start with one liquid pair and a sample order small enough to fill on both sides.'),
      section('Requirements and setup', 'Pick up compact rare items on a short campaign loop and sell them to a vendor for gold. Time the entire loop including town visits. Atlas masters, tablets and Waystones are unnecessary before maps. Later, compare a tablet with 25–35% increased Gold found in Map against the same loop without it.'),
      section('Two-leg spread', '- Write down what YOU receive per unit given at the exchange. Record available depth and gold for the actual stack.\n- Buy at one price and sell back at another. A spread between posted orders only pays if both fill. Keep the unfilled portion in inventory until it sells.\n- Track starting units, returned units, gold spent and fill time. Compare realized results to the estimate in Trade.'),
      section('Three-leg example', 'Illustrative quotes only. Start with 100 Exalted. At 2 Exalted per Chaos buy 50 Chaos. At 10 Chaos per Divine buy 5 Divine. At 21 Exalted per Divine receive 105 Exalted. Gross profit is 5 Exalted and gross ROI is 5%. If the three quotes cost 2,500 gold together, the return is 0.002 Exalted per gold. Subtract your own gold valuation and any other costs before calling this net profit.'),
      section('Risks and exits', 'Check the same league and timestamp for all three quotes. Round down whole units at every leg. Requote the next leg after any partial fill. Published hourly claims and historical currency averages cannot guarantee fills.'),
    ],
  },
  {
    name: 'Zero-point Expedition chests and logbooks', category: 'Expedition', patch: '1.0', investment: 'Low',
    links: [tablet, expedition, bilibili('BV1omCFzpEWw', 'Low-entry chest route')],
    sections: [
      section('Core idea', 'Start on early maps with no specialist points. Open easy Expedition chests and collect runic markers when the remnant modifiers suit your damage type.'),
      section('Build and Waystone', 'Choose the lowest tier you can clear consistently. Use inexpensive Waystones and avoid pairing a dangerous damage roll with runic packs. A starter with one reliable damage type can skip a remnant that grants immunity to it.'),
      section('Tablets and Atlas', 'One Expedition Tablet adds a Kalguuran Expedition. Buy a plain tablet first. Compare 15–25% increased quantity of logbooks from Runic Monsters against 15–25% increased Runic Monster Markers. No master is required to begin. Add Expedition passives after the base loop pays for entry.'),
      section('Route', '- Inspect each remnant and chest before placing explosives.\n- Put safe reward remnants early in the chain, followed by large runic markers or chest clusters. Leave dangerous markers uncovered.\n- Clear one area at a time, collect logbooks and price the entire batch before deciding whether to run books yourself.'),
      section('What sells and what to measure', 'Track logbooks, exchangeable currency and usable bases. Count missed detonations and deaths as run time. Weigh bulk book sales against boss risk and the opportunity cost of running the books.'),
    ],
  },
  {
    name: 'Spiritbox · buried strongboxes and Azmeri spirits', category: 'Expedition', patch: '1.0', investment: 'High',
    links: [tablet, notes, bilibili('BV1MFCYzeELg','Strongboxes in Expedition'), {name:'Spiritbox discussion',url:'https://www.reddit.com/r/PathOfExile2/comments/1whqp5o'}],
    sections: [
      section('Core idea', 'Pair Expedition strongboxes with spirits on maps your build already clears quickly. Test each source of additional encounters separately before stacking investments.'),
      section('Build and Waystone', 'Use sustained area damage, stun or freeze recovery, and a route with room to kite. Test a familiar high-tier map first. Avoid combined burst-damage rolls or remnants that disable your recovery or damage.'),
      section('Tablet rolls', 'Prioritize the Expedition suffix “Expeditions contain (1–2) buried Strongboxes in Map”. Compare the prefix “Map contains 1 additional Azmeri Spirits” with item rarity (8–12%) for your market. An Overseer unique, Season of the Hunt, hunts map bosses and does not guarantee a spirit at each box.'),
      section('Atlas master', 'Jado’s Secrets of the Azmeri supports the spirit route. Compare with Doryani’s Dam the River on rare-heavy maps. Check Gaining Traction and each remnant on the current Atlas before allocating.'),
      section('How to run', '- Scout the spirit path and buried strongboxes before starting the chain.\n- Pick compatible reward remnants and cover the boxes with explosives.\n- Follow safe spirit movement and clear nearby packs before opening another box.'),
      section('Loot and risk', 'Sort bulk currency, keys and high-level bases separately. Compare the sale value against tablet cost per use and time spent positioning spirits. The published chest-quantity fix does not establish a profit rate for this combination.'),
    ],
  },
  {
    name: 'Strongholds and Varric’s Treasury', category: 'Strongholds', patch: '1.0', investment: 'Medium',
    links: [notes,{name:'GGG release FAQ',url:'https://store.steampowered.com/news/app/2694490/view/698783137904199598'}],
    sections: [
      section('Core idea', 'Progress the Conquerors league siege and the Atlas together. Choose objectives that advance the next siege before spending on farm-only detours.'),
      section('Build and Waystones', 'Use a character that can finish bosses consistently. Bring a Waystone you could complete after losing temporary buffs. Read the failure condition on the destination before committing a costly key or tablet.'),
      section('Atlas and tablets', 'Core Atlas points come from marked Stronghold maps and quest objectives. Plan a path to the next marked objective. Doryani’s Terraformer changes biomes. No unique tablet is required for recruitment. The Grand Project applies to Precursor Tower maps only and opens nearby paths when the tower is completed.'),
      section('Campaign loop', '- Collect supplies, choose a faction and review recruitment options at Varric.\n- Match the available troops to the stronghold, then assault it and work toward a Treasury room.\n- Record supply cost, map travel and failed assaults when comparing routes.'),
      section('Loot and risk', 'Value Treasury crafting currency from the actual item tooltip and filled sales. Treat early listed prices and army compositions as provisional.'),
    ],
  },
  {
    name: 'Delirium · Simulacrum splinter runs', category: 'Delirium', patch: '1.0', investment: 'Medium',
    links: [tablet, notes, {name:'0.5 archive · splinter run video',url:'https://www.youtube.com/watch?v=mf0PqlImql4'}],
    sections: [
      section('Core idea', 'Fast clear and predictable layouts keep more encounters inside the fog. Compare splinters banked per minute at two map tiers.'),
      section('Build and Waystones', 'Choose continuous area damage and reliable movement. Prefer open or linear maps and skip long side rooms while the fog advances. Lower the tier if rare packs stop the run.'),
      section('Tablets and Atlas', 'Use a Delirium Tablet with 15–30% increased stack size of Simulacrum Splinters. Without Clear Skies, consider the 3–5 second pause on rare kills. Clear Skies keeps fog from dissipating. Jado’s tablet bonuses are an option when the extra stacks cover entry costs.'),
      section('Route and sales', '- Trigger the mirror facing your planned route.\n- Keep moving between dense packs and collect splinters along the route.\n- Sell splinter stacks, Simulacrums or distilled emotions after checking demand. Include the price of a failed or incomplete map.'),
    ],
  },
  {
    name: 'Abyss pits and Depths', category: 'Abyss', patch: '1.0', investment: 'Low',
    links: [tablet, notes, bilibili('BV1dskfzEE4P','Early Abyss')],
    sections: [
      section('Core idea', 'Start with an inexpensive Abyss encounter. Upgrade to an overrun map only after measuring the value of the pits you can actually finish.'),
      section('Build and Waystone', 'Bring mobile clear and reliable sustain. Start below your maximum tier and avoid rolls that undermine recovery. Stop increasing pit difficulty when it costs more time than it adds loot.'),
      section('Tablets and Atlas', 'An Abyss Tablet can roll “Abyss Pits in Map are twice as likely to have Rewards” or 10–20% increased chance to lead to an Abyssal Depths. Prioritize the encounter you intend to run. Unforeseen Consequences has one use and adds 14–18 Abysses. No master is required for baseline tests.'),
      section('Route and sales', '- Follow the fissure and close each pit before moving on.\n- Enter Depths only when your character and map permit a safe finish.\n- Separate Desecrated currency, signets and marketable omens. Amanamu’s Void Omen is no longer guaranteed. Record dry runs as well as rare drops.'),
    ],
  },
  {
    name: 'Trials of Chaos and the Sekhemas', category: 'Trials', patch: '1.0', investment: 'Medium',
    links: [notes,{name:'Trial of the Sekhemas',url:'https://poe2db.tw/us/Trial_of_the_Sekhemas'},{name:'Trial of Chaos',url:'https://poe2db.tw/us/The_Trial_of_Chaos'}],
    sections: [
      section('Core idea', 'Farm a trial that suits your build and entry price. Compare complete runs per hour, including failed attempts.'),
      section('Entry and setup', 'Use an appropriately leveled Inscribed Ultimatum for Chaos or a Djinn Barya for Sekhemas. Waystones, Atlas masters and tablets do not add rooms to trials. Choose single-target damage and mobility. For Sekhemas build Honour resistance on relics.'),
      section('Route', '- In Chaos choose penalties your build can handle through the final boss.\n- In Sekhemas plan the next rooms around Honour, fountains, keys and the merchant.\n- Keep valuable entry relics separate and establish a baseline before attempting special conditions.'),
      section('Sales and risk', 'Price Soul Cores, relics and boss-specific drops by market and item level. A no-hit unique relic is a separate high-risk run. Never include a hypothetical Temporalis drop in baseline hourly income.'),
    ],
  },
  {
    name: 'Ritual · favour and deferrals', category: 'Ritual', patch: '1.0', investment: 'Medium', links: [tablet, notes, {name:'Earlier guide · Ritual walkthrough',url:'https://www.youtube.com/watch?v=bFSqtGmLgIM'}],
    sections: [
      section('Core idea', 'Build tribute across altars, then spend it on sellable omens and bases. Preserve enough tribute to defer expensive rewards.'),
      section('Build and Waystone', 'Pick layouts with room to move around the altar. A build with area coverage and recovery handles repeated dense encounters. Avoid damage or sustain combinations that threaten a full altar chain.'),
      section('Tablets and Atlas', 'Ritual Tablets can roll 35–70% increased chance for Favours to be Omens, or 20–30% reduced deferral cost. Freedom of Faith doubles available rerolls and raises favour costs. Jado is optional when scaling tablets.'),
      section('Route and sales', '- Clear nearby monsters before activating each altar.\n- Inspect rewards and defer high-value offers before spending tribute on rerolls.\n- Price the actual omen or base in the current league. Exclude removed chaotic map omens from your shopping list.'),
    ],
  },
  {
    name: 'Essences · selective corruption', category: 'Essence', patch: '1.0', investment: 'Medium', links:[tablet,notes],
    sections: [
      section('Core idea', 'Target imprisoned rares for the essences your market buys in bulk. Compare paid corruption attempts against selling uncorrupted stacks.'),
      section('Setup and Atlas', 'Bring strong single-target damage and a safe familiar Waystone. Look for an additional Essence on a tablet and Doryani’s Archaic Corruption, which adds a 13% chance of double corruption. Heavy monster-damage rolls raise the cost of a failed encounter.'),
      section('Route and risk', '- Read the essence types before releasing the monster.\n- Commit corruption only when likely sale outcomes justify the consumable.\n- Record the input essence, saleable result and failures separately. Price bulk stacks by tier and type.'),
    ],
  },
  {
    name: 'Corrupted Precursor Beacon', category: 'Beacons', patch:'1.0', investment:'Medium', links:[notes,{name:'Vaal.Tools · item reference',url:'https://vaal.tools'}],
    sections:[
      section('Core idea','Use accessible corrupted beacons as an optional unique-item roll while advancing the Atlas.'),
      section('Setup and Atlas','Choose a build that can complete the encounter without spending a premium Waystone. Use nearby objectives to keep the journey short. No specific tablet guarantees the desired unique. A Temple Tablet adds Vaal Beacons and should not be priced as a guaranteed Corrupted Precursor Beacon.'),
      section('Route and risk','- Inspect the encounter, item level and corruption condition.\n- Finish the encounter and evaluate the actual reward against recent trades.\n- Log travel, failed runs, low-value uniques and key costs. A larger item pool makes a specific drop less predictable.'),
    ],
  },
  {
    name:'Six-player Expedition party',category:'Party',patch:'1.0',investment:'High',links:[bilibili('BV1Cd1mzuEhQ','Six-player farming'),tablet],
    sections:[
      section('Core idea','Coordinate six individual players for high-investment Expedition. Compare realized earnings per player-hour with a solo session of similar length.'),
      section('Setup and Atlas','Assign invitations, carry, defensive support and loot accounting before opening. Use Waystones the group can survive and an Expedition Tablet with 1–2 buried strongboxes. Start with Jado’s spirit route only if the group can regroup around each box.'),
      section('Route and settlement','- Agree on consumable reimbursement and loot splits.\n- Have one player read remnants for immunities that disable the carry. Pull and open boxes only after the group has assembled.\n- Sell bulk currency and bases, deduct supplies, then divide proceeds by player time. Unfilled listings stay in inventory.'),
      section('Risk','A disconnected support, incompatible remnant or delayed sale can erase the apparent advantage. The linked CN demonstration predates the 1.0 launch.'),
    ],
  },
];
