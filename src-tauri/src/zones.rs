use std::{collections::BTreeMap,sync::OnceLock};

fn aliases()->&'static BTreeMap<String,String>{
 static ALIASES:OnceLock<BTreeMap<String,String>>=OnceLock::new();
 ALIASES.get_or_init(||serde_json::from_str(include_str!("../../shared/campaignZones.json")).expect("valid campaign zone data"))
}

pub fn matches(expected:&str,observed:&str)->bool{
 let names=aliases();
 expected.split('|').map(str::trim).filter(|alias|!alias.is_empty()).any(|alias|{
  alias.eq_ignore_ascii_case(observed)||names.iter().any(|(id,name)|
   (id.eq_ignore_ascii_case(observed)&&name.eq_ignore_ascii_case(alias))||
   (name.eq_ignore_ascii_case(observed)&&id.eq_ignore_ascii_case(alias)))
 })
}

pub fn is_town(zone:&str)->bool{
 let names=aliases();
 zone.split('|').map(str::trim).filter(|t|!t.is_empty()).any(|token|{
  matches!(token.to_ascii_lowercase().as_str(),
   "g1_town"|"g2_town"|"g3_town"|"g4_town"|"g5_town"|"g6_town"|"g_endgame_town"|"p1_town"|"p2_town"|"p3_town")
  || names.iter().any(|(id,name)|{
   let low=id.to_ascii_lowercase();
   matches!(low.as_str(),"g1_town"|"g2_town"|"g3_town"|"g4_town"|"g5_town"|"g6_town"|"g_endgame_town"|"p1_town"|"p2_town"|"p3_town")
    && name.eq_ignore_ascii_case(token)
  })
 })
}

/// Exile UI-style lookahead matcher:
/// Advances immediately on the current step, or looks ahead up to 4 steps to seamlessly
/// pass unzoned boss/quest milestones (zone == "") and skipped optional zones without
/// falsely skipping forward on accidental town portal visits.
pub fn resolve_advance(step_zones:&[&str],completed:usize,observed:&str)->Option<usize>{
 let observed=observed.trim();
 if observed.is_empty()||completed>=step_zones.len(){return None;}
 if !step_zones[completed].trim().is_empty() && matches(step_zones[completed],observed){
  return Some(completed);
 }
 let observed_town=is_town(observed);
 // Back in a zone this run already split on (a portal back after selling in town, the same
 // instance re-entered): that is not progress, so it may not jump over zones still to visit.
 // Without this, Grelwood → town → Grelwood skipped the Red Vale to "Return to the Grelwood".
 let revisit=step_zones[..completed].iter().any(|z|!z.trim().is_empty()&&matches(z,observed));
 let limit=(completed+4).min(step_zones.len()-1);
 for idx in (completed+1)..=limit{
  let candidate=step_zones[idx];
  if candidate.trim().is_empty() || !matches(candidate,observed){continue;}
  let only_unzoned=step_zones[completed..idx].iter().all(|z|z.trim().is_empty());
  if observed_town||revisit{
   if only_unzoned{return Some(idx);}
   continue;
  }
  return Some(idx);
 }
 None
}

/// Whether entering `observed` starts the saved route by itself (same rules as `shouldAutoStart` in
/// shared/campaignTracker.ts): its first zone, the second when the first step has none, or The Riverbank
/// for a route that begins in Act 1. An Act 3 or interlude route no longer starts on a new character.
pub fn should_auto_start(steps:&[(&str,&str)],observed:&str)->bool{
 let observed=observed.trim();
 let Some(&(first_zone,first_text))=steps.first() else{return false};
 if observed.is_empty(){return false;}
 if !first_zone.trim().is_empty()&&matches(first_zone,observed){return true;}
 if first_zone.trim().is_empty()&&steps.get(1).is_some_and(|(zone,_)|!zone.trim().is_empty()&&matches(zone,observed)){return true;}
 matches("The Riverbank",observed)&&starts_in_act_one(first_zone,first_text)
}

/// The zone's area ID (`G1_4`), from an ID or a name, first alias that resolves.
fn zone_id(zone:&str)->Option<String>{
 let names=aliases();
 zone.split('|').map(str::trim).filter(|t|!t.is_empty()).find_map(|token|{
  names.keys().find(|id|id.eq_ignore_ascii_case(token)).cloned()
   .or_else(||names.iter().find(|(_,name)|name.eq_ignore_ascii_case(token)).map(|(id,_)|id.clone()))
 })
}

/// `detectStepAct(step) === 'act1'` in shared/campaignTracker.ts.
fn starts_in_act_one(zone:&str,text:&str)->bool{
 if let Some(id)=zone_id(zone){
  let id=id.to_ascii_uppercase();
  if ["G1_","G2_","G3_","G4_","G5_","G6_","P1_","P2_","P3_"].iter().any(|p|id.starts_with(p)){return id.starts_with("G1_");}
 }
 let text=text.to_lowercase();
 let act56=["акт5","акт 5","акт6","акт 6","act5","act 5","act6","act 6"].iter().any(|k|text.contains(k));
 let interlude=["интерлюд","interlude","mount kriar","khari bazaar","ориат","oriath","атлас","atlas"].iter().any(|k|text.contains(k));
 !act56&&!interlude
}

#[cfg(test)]
mod tests{
 use super::{is_town,matches,resolve_advance};
 #[test]
 fn maps_legacy_area_names_without_conflating_town_and_field(){
  assert!(matches(" Clearfell Encampment | Town ","G1_TOWN"));
  assert!(matches("G1_13_1","Ogham Farmlands"));
  assert!(!matches("Clearfell","G1_town"));
  assert!(!matches("Ogham Village","G1_13_1"));
  assert!(!matches("","G1_4"));
 }
 #[test]
 fn matches_act_two_variants_and_excludes_unrelated_zones(){
  assert!(matches("The Halani Gates","G2_3a"));
  assert!(matches("The Halani Gates","G2_3s"));
  assert!(matches("The Ardura Caravan","G2_town"));
  assert!(matches("Dreadnought","G2_12"));
  assert!(!matches("Deshar","G2_9_2"));
  assert!(!matches("G2_3","G2_3s"));
 }
 #[test]
 fn separates_jungle_returns_from_waterways(){
  assert!(matches("The Matlan Waterways","G3_2_2"));
  assert!(matches("The Azak Bog | Azak Bog","G3_7"));
  assert!(!matches("Jungle Ruins","G3_2_2"));
  assert!(!matches("Infested Barrens","G3_2_2"));
 }
 #[test]
 fn recognizes_act_four_story_variants(){
  assert!(matches("Arastas","G4_8a"));
  assert!(matches("Arastas","G4_8b"));
  assert!(matches("Ngakanu","G4_11_1b"));
  assert!(!matches("Heart of the Tribe","G4_11_1b"));
 }
 #[test]
 fn distinguishes_interlude_areas_from_campaign_areas(){
  assert!(matches("The Glade","P3_Town"));
  assert!(matches("Sel Khari Sanctuary","P2_3"));
  assert!(matches("The Galai Gates","P2_5"));
  assert!(!matches("The Halani Gates","P2_5"));
  assert!(!matches("Ogham Farmlands","P1_1"));
  assert!(!matches("","P3_7"));
 }
 #[test]
 fn auto_advances_across_boss_milestone_without_skipping_on_town_portal(){
  let route=["Clearfell Encampment","Clearfell","Freythorn","Ogham Farmlands","","Vastiri Outskirts"];
  assert!(is_town("G1_town"));
  assert!(is_town("The Hideaway") && is_town("G6_town") && is_town("The Ziggurat Refuge"));
  assert!(matches("The Hallowed Tombs","G5_8_1") && matches("Oriana\x27s Dream","G6_5"));
  assert_eq!(resolve_advance(&route,4,"G2_1"),Some(5));
  assert_eq!(resolve_advance(&route,2,"Ogham Farmlands"),Some(3));
  assert_eq!(resolve_advance(&route,1,"G1_town"),None);
 }
 #[test]
 fn portal_back_into_a_finished_zone_does_not_skip_ahead(){
  // The built-in Act 1 order: Grelwood, Red Vale, town, back to Grelwood.
  let route=["Clearfell Encampment","Clearfell","The Grelwood","The Red Vale","Clearfell Encampment","The Grelwood","The Grim Tangle"];
  // Entered Grelwood (step 2 done): town and back, or the English arrival line after "Generating".
  assert_eq!(resolve_advance(&route,3,"G1_town"),None);
  assert_eq!(resolve_advance(&route,3,"The Grelwood"),None);
  assert_eq!(resolve_advance(&route,3,"G1_4"),None);
  // The real return, after the Red Vale and town: exact step.
  assert_eq!(resolve_advance(&route,5,"G1_4"),Some(5));
  // A first visit still skips an optional zone.
  assert_eq!(resolve_advance(&route,3,"G1_6"),Some(6));
  let skip=["Clearfell","Freythorn","Ogham Farmlands"];
  assert_eq!(resolve_advance(&skip,1,"G1_13_1"),Some(2));
  // Revisit across only a boss step (no zone) still advances.
  let boss=["The Grelwood","","The Grelwood"];
  assert_eq!(resolve_advance(&boss,1,"G1_4"),Some(2));
 }
 #[test]
 fn auto_start_only_for_routes_that_begin_there(){
  use super::should_auto_start;
  let full=[("Clearfell Encampment","Reach the encampment"),("Clearfell","")];
  assert!(should_auto_start(&full,"G1_1"));
  assert!(should_auto_start(&full,"G1_town"));
  assert!(!should_auto_start(&full,"G2_1"));
  let act2=[("Vastiri Outskirts","Start of Act 2"),("The Ardura Caravan","")];
  assert!(!should_auto_start(&act2,"G1_1"));
  assert!(should_auto_start(&act2,"G2_1"));
  let unzoned=[("","Talk to the Hooded One"),("The Glade","")];
  assert!(should_auto_start(&unzoned,"P3_Town"));
  let interlude=[("","Start the interlude: Mount Kriar"),("The Glade","")];
  assert!(!should_auto_start(&interlude,"G1_1"));
  let custom=[("","My practice route"),("","")];
  assert!(should_auto_start(&custom,"The Riverbank"));
 }
}
