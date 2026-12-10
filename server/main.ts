import {plannerFeed} from '../shared/exchangePlanner.ts';
import {investmentQuotes} from '../shared/investments.ts';
import defaultLeagues from '../shared/trade2Leagues.json' with {type: 'json'};
import {pickActiveLeague, summarizeTradeListings, TradeRateLimiter, type TradeListing} from '../shared/tradeRateLimit.ts';
import Fastify from 'fastify';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {timingSafeEqual} from 'node:crypto';
import {Archive} from './store.ts';
import {archiveDays,rankLongIdeas,rankShortIdeas,type FlipIdeas} from '../shared/flipIdeas.ts';
import {parsePoe2dbItem,poe2dbUrl,type ItemInfo} from '../shared/itemInfo.ts';
import {barFromTrade,barTradeIds,exchangeItemsFromTrade,leagueIds,type TradePrice,type TradeSeries} from '../shared/tradeFeed.ts';
const root=process.env.DATA_DIR??'market-data'; mkdirSync(root,{recursive:true});
// Per-request info logging wrote a line to market.log for every UI poll; keep warnings only.
const store=new Archive(join(root,'market.sqlite'));const api=Fastify({logger:{level:process.env.MARKET_LOG_LEVEL??'warn'}});
const host=process.env.HOST??'127.0.0.1',token=process.env.MARKET_TOKEN;
if(!['127.0.0.1','localhost','::1'].includes(host)&&!token)throw Error('MARKET_TOKEN is required for a network-facing server');
api.addHook('onRequest',async(req,reply)=>{
  const origin=req.headers.origin;
  if(origin && ['http://tauri.localhost','https://tauri.localhost','tauri://localhost','http://localhost:1420','http://127.0.0.1:1420','http://localhost:3000','http://127.0.0.1:3000',...(process.env.MARKET_DEV_ORIGINS?.split(',')??[])].includes(origin)){
    reply.header('Access-Control-Allow-Origin',origin).header('Vary','Origin').header('Access-Control-Allow-Headers','Authorization,Content-Type').header('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  }
  if(req.method==='OPTIONS')return reply.code(204).send();
  if(token){const actual=Buffer.from(req.headers.authorization??''),expected=Buffer.from('Bearer '+token);
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return reply.code(401).send({error:'Server access key required'});}
});
api.options('/*',async()=>{});
const blockedUntil=new Map<string,number>();
const USER_AGENT=process.env.MARKET_AGENT??'ExileDesk/1.0 personal market cache';
const tradeLimiter=new TradeRateLimiter(1100);
const priceCheckCache=new Map<string,{received:number;body:unknown}>();

function isValidLeagueName(name:unknown):name is string{
  return typeof name==='string'&&name.trim().length>0&&name.trim().length<=80&&!/[\/\\<>]/.test(name)&&name.trim()!=='.'&&name.trim()!=='..';
}

async function upstream(url:string,etag?:string,init?:RequestInit){
  const site=new URL(url).origin;
  if((blockedUntil.get(site)??0)>Date.now())throw Error('The source is temporarily rate-limiting requests');
  const res=await fetch(url,{...init,headers:{'User-Agent':USER_AGENT,...(etag?{'If-None-Match':etag}:{}),...(init?.headers??{})},signal:AbortSignal.timeout(20000)});
  if(res.status===429){const retry=res.headers.get('retry-after')??'300';const end=/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry);blockedUntil.set(site,Number.isFinite(end)?end:Date.now()+300000);}
  if(res.status!==304&&!res.ok)throw Error('Source: HTTP '+res.status);return res;
}
// Exchange rates, history and flip series come from ExileDesk Trade's backend (one market crawl for
// both apps; Exile Desk starts Trade in the background). This server no longer downloads the GGG
// archive; it keeps the on-demand sources Trade has no endpoint for (trade price check, poe.ninja
// overviews, poe2db item cards) and serves the Trade data in the shapes the screens read.
const TRADE_URL=process.env.EXILEDESK_TRADE_URL??'http://127.0.0.1:8210';
const TRADE_DOWN='ExileDesk Trade is not running: start it on the Trade page (it starts with Exile Desk unless turned off in Settings).';
async function tradeGet<T>(path:string,init?:RequestInit):Promise<T>{
  let res:Response;
  try{res=await fetch(TRADE_URL+path,{...init,headers:{'Content-Type':'application/json',...(init?.headers??{})},signal:AbortSignal.timeout(60000)});}
  catch{throw Error(TRADE_DOWN)}
  if(!res.ok)throw Error('ExileDesk Trade: HTTP '+res.status);
  return await res.json() as T;
}
// Trade's price table is rebuilt at most every few minutes; a short memo keeps every bar poll cheap.
const memo=new Map<string,{at:number;value:Promise<unknown>}>();
function memoTrade<T>(path:string,ttlMs:number):Promise<T>{
  const hit=memo.get(path);
  if(hit&&Date.now()-hit.at<ttlMs)return hit.value as Promise<T>;
  const value=tradeGet<T>(path);
  memo.set(path,{at:Date.now(),value});
  value.catch(()=>memo.delete(path));
  return value;
}
const tradePrices=()=>memoTrade<{league:string;prices:TradePrice[]}>('/api/exiledesk/prices',60_000);
const tradeSeries=(quote:string,hours:number)=>memoTrade<TradeSeries>('/api/exiledesk/series?'+new URLSearchParams({quote,hours:String(hours)}),120_000);

async function cachedJson(url:string,ttlMs:number,sourceName:string){
  const old=store.db.prepare('SELECT * FROM cache WHERE url=?').get(url);
  if(old && Date.now()-Number(old.fetched)<ttlMs){
    return {source:sourceName,received:Number(old.fetched),stale:false,data:JSON.parse(String(old.json))};
  }
  try{
    const res=await upstream(url,old?.etag as string|undefined);
    const data=res.status===304&&old?JSON.parse(String(old.json)):await res.json();
    const received=Date.now();
    store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,res.headers.get('etag')??String(old?.etag??''),JSON.stringify(data),received);
    return {source:sourceName,received,stale:false,data};
  }catch(e){
    if(old)return {source:sourceName,received:Number(old.fetched),stale:true,data:JSON.parse(String(old.json))};
    throw e;
  }
}

async function resolveLiveLeagues(){
  // ExileDesk Trade owns the league: one league for both apps, from GGG's own trade list.
  try{
    const [rows,status]=await Promise.all([tradeGet<unknown>('/api/leagues'),tradeGet<{league?:string}>('/api/status')]);
    const leagues=leagueIds(rows);
    const active=String(status.league??'').trim()||pickActiveLeague(leagues,'Standard');
    if(leagues.length)return {active,leagues:[...new Set([active,...leagues])],source:'ExileDesk Trade',received:Date.now()};
  }catch{
    // Trade not running yet: fall back to the public lists below
  }
  const merged:string[]=[];
  let source='archive';
  let received=Date.now();
  try{
    const scout=await cachedJson('https://api.poe2scout.com/api/leagues',1800_000,'poe2scout');
    const items=Array.isArray(scout.data)?scout.data:Array.isArray((scout.data as {leagues?:unknown[]})?.leagues)?(scout.data as {leagues:unknown[]}).leagues:[];
    for(const row of items){
      const val=typeof row==='string'?row:String((row as {value?:string;id?:string;name?:string})?.value??(row as {id?:string})?.id??(row as {name?:string})?.name??'').trim();
      if(val)merged.push(val);
    }
    if(merged.length){source=scout.source;received=scout.received;}
  }catch{
    // Fall back to GGG trade2 leagues or local archive
  }
  if(!merged.length){
    try{
      const ggg=await cachedJson('https://www.pathofexile.com/api/trade2/data/leagues',1800_000,'GGG trade2');
      const rows=Array.isArray((ggg.data as {result?:unknown[]})?.result)?(ggg.data as {result:unknown[]}).result:[];
      for(const row of rows){
        const r=row as {id?:string;realm?:string};
        if(r.id&&(!r.realm||r.realm==='poe2'))merged.push(r.id.trim());
      }
      if(merged.length){source=ggg.source;received=ggg.received;}
    }catch{
      // Fall back to archive/defaults below
    }
  }
  if(!merged.length)merged.push(...defaultLeagues.leagues);
  const leagues=[...new Set(merged.filter(Boolean))];
  const active=pickActiveLeague(leagues,'Standard');
  return {active,leagues,source,received};
}

api.get('/v1/leagues/active',async()=>resolveLiveLeagues());
// The league picked in Exile Desk becomes ExileDesk Trade's league (its crawl follows it).
api.post<{Body:{league?:string}}>('/v1/leagues/active',async(req,reply)=>{
  const league=req.body?.league;
  if(!isValidLeagueName(league))return reply.code(400).send({error:'Provide a league.'});
  try{
    await tradeGet('/api/settings',{method:'PUT',body:JSON.stringify({patch:{league:league.trim()}})});
    memo.clear();
    return {league:league.trim()};
  }catch(e){return reply.code(503).send({error:String(e instanceof Error?e.message:e)})}
});

// The info-bar ticker (Divine, Chaos, Exalted, … plus pinned slots), valued by ExileDesk Trade.
api.get<{Querystring:{league?:string;pins?:string}}>('/v1/market/bar',async(req,reply)=>{
  try{
    const pins=String(req.query.pins??'').split(',');
    const {league,prices}=await tradePrices();
    const ids=barTradeIds(prices,pins);
    const moves=await memoTrade<{moves:Record<string,number>}>('/api/exiledesk/trend?'+new URLSearchParams({ids:ids.join(',')}),60_000)
      .then(r=>r.moves).catch(()=>({}));
    const {items,rates,pinned}=barFromTrade(prices,moves,pins);
    return {league,source:'ExileDesk Trade',received:Date.now(),stale:!items.length,items,rates,pinned};
  }catch(e){return reply.code(503).send({error:String(e instanceof Error?e.message:e)})}
});

// Directly traded pairs, with their actual hour. A common reference price would
// mechanically cancel around a triangle and contains no cross-market signal.
api.get('/v1/market/planner-rates',async(_req,reply)=>{
  try{
    const [exalted,chaos]=await Promise.all([tradeSeries('exalted',24),tradeSeries('chaos',24)]);
    return plannerFeed(exalted,chaos);
  }catch(e){return reply.code(503).send({error:String(e instanceof Error?e.message:e)})}
});

api.get('/v1/market/exchange-fees',async(_req,reply)=>{
  try{return await memoTrade('/api/exiledesk/exchange-fees',60_000)}
  catch(e){return reply.code(503).send({error:String(e instanceof Error?e.message:e)})}
});

// Every currency with a value, most traded first, for picking pinned ticker slots.
api.get<{Querystring:{league?:string}}>('/v1/market/exchange-items',async(_req,reply)=>{
  try{
    const [{league,prices},exSeries]=await Promise.all([tradePrices(),tradeSeries('exalted',3).catch(()=>null)]);
    return {league,latest:exSeries?.latest??0,items:exchangeItemsFromTrade(prices,exSeries)};
  }catch(e){return reply.code(503).send({error:String(e instanceof Error?e.message:e)})}
});

api.post<{Body:{league?:string;query?:Record<string,unknown>}}>('/v1/price-check',async(req,reply)=>{
  const body=req.body;
  if(!body||typeof body!=='object'||!isValidLeagueName(body.league)||!body.query||typeof body.query!=='object'||Array.isArray(body.query)){
    return reply.code(400).send({error:'Provide a valid league and Trade 2 query object.'});
  }
  const league=body.league.trim();
  const payloadJson=JSON.stringify({query:body.query,sort:{price:'asc'}});
  if(payloadJson.length>8192)return reply.code(400).send({error:'Price check request is too large.'});
  const cacheKey=league+'|'+payloadJson;
  const cached=priceCheckCache.get(cacheKey);
  if(cached&&Date.now()-cached.received<180_000){
    return {...(cached.body as object),cached:true};
  }
  try{
    const result=await tradeLimiter.schedule(async()=>{
      const searchUrl='https://www.pathofexile.com/api/trade2/search/poe2/'+encodeURIComponent(league);
      const searchRes=await upstream(searchUrl,undefined,{
        method:'POST',
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:payloadJson,
      });
      tradeLimiter.recordResponse(searchRes.headers);
      const searchData=await searchRes.json() as {id?:string;total?:number;result?:string[]};
      const searchId=String(searchData.id??'');
      const total=Number(searchData.total??0);
      const ids=(Array.isArray(searchData.result)?searchData.result:[])
        .filter((id):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{8,128}$/.test(id))
        .slice(0,10);
      const tradeUrl='https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league)+(searchId?'/'+encodeURIComponent(searchId):'');
      if(!ids.length||!searchId){
        return {total,searchId,tradeUrl,summary:null,listings:[],received:Date.now(),cached:false};
      }
      const fetchUrl='https://www.pathofexile.com/api/trade2/fetch/'+ids.join(',')+'?'+new URLSearchParams({query:searchId});
      const fetchRes=await upstream(fetchUrl,undefined,{headers:{Accept:'application/json'}});
      tradeLimiter.recordResponse(fetchRes.headers);
      const fetchData=await fetchRes.json() as {result?:Array<{id?:string;listing?:{indexed?:string;whisper?:string;account?:{name?:string};price?:{amount?:number;currency?:string}}}>};
      const listings:TradeListing[]=(Array.isArray(fetchData.result)?fetchData.result:[]).flatMap(entry=>{
        const price=entry?.listing?.price;
        if(!price||!Number.isFinite(Number(price.amount))||!price.currency)return [];
        return [{
          id:String(entry.id??''),
          priceAmount:Number(price.amount),
          priceCurrency:String(price.currency),
          indexed:entry.listing?.indexed,
          account:entry.listing?.account?.name,
          whisper:entry.listing?.whisper,
        }];
      });
      return {
        total,
        searchId,
        tradeUrl,
        summary:summarizeTradeListings(listings),
        listings:listings.slice(0,10),
        received:Date.now(),
        cached:false,
      };
    });
    if(priceCheckCache.size>200)priceCheckCache.clear();
    priceCheckCache.set(cacheKey,{received:Date.now(),body:result});
    return result;
  }catch(e){
    return reply.code(503).send({error:'Trade 2 unavailable: '+String(e)});
  }
});

// Flip ideas for the Vaal Street window: swing trades of the last day and moves of the last week,
// ranked here as before, on ExileDesk Trade's hourly exchange series.
api.get<{Querystring:{league?:string;quote?:string}}>('/v1/market/flips',async(req,reply)=>{
  const {quote='chaos'}=req.query;
  if(!Object.hasOwn(investmentQuotes,quote))return reply.code(400).send({error:'Unknown currency.'});
  try{
    const {league,latest,series}=await tradeSeries(quote,168);
    const result:FlipIdeas={league,quote,latest,short:rankShortIdeas(series,latest),long:rankLongIdeas(series,latest),days:archiveDays(series,latest)};
    return result;
  }catch(e){return reply.code(503).send({error:String(e instanceof Error?e.message:e)})}
});
const flights=new Map<string,Promise<unknown>>();
async function overview(url:string){
  const old=store.db.prepare('SELECT * FROM cache WHERE url=?').get(url);
  if(old && Date.now()-Number(old.fetched)<3600000)return {source:'poe.ninja',received:old.fetched,data:JSON.parse(String(old.json))};
  try{
    const res=await upstream(url,old?.etag as string);const data=res.status===304&&old?JSON.parse(String(old.json)):await res.json();
    const received=Date.now();store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,res.headers.get('etag')??String(old?.etag??''),JSON.stringify(data),received);
    return {source:'poe.ninja',received,data};
  }catch(e){if(old)return {source:'poe.ninja',received:old.fetched,stale:true,data:JSON.parse(String(old.json))};throw e}
}
const exchangeCategories=new Set(['Currency','Essences','Ritual','Runes','SoulCores','Delirium','Breach','Expedition','Fragments','Abyss']);
const itemCategories=new Set(['UniqueWeapons','UniqueArmours','UniqueAccessories','UniqueJewels','UniqueFlasks','UniqueCharms','UniqueTablets']);
api.get<{Querystring:{league:string;type:string}}>('/v1/overview',async(req,reply)=>{
  const {league,type}=req.query;
  if(!isValidLeagueName(league)||(!exchangeCategories.has(type)&&!itemCategories.has(type)))return reply.code(400).send({error:'Unknown league or category'});
  const category=exchangeCategories.has(type)?'exchange/current':'stash/current/item';
  const url='https://poe.ninja/poe2/api/economy/'+category+'/overview?'+new URLSearchParams({league,type});
  if(!flights.has(url))flights.set(url,overview(url).finally(()=>flights.delete(url)));
  try{return await flights.get(url)}catch(e){return reply.code(503).send({error:String(e)})}
});
// Item cards for icon tooltips (name, mods, flavour) from poe2db, kept 30 days. The app window can't read
// poe2db itself (no CORS), so the local server fetches it, one request per name at a time.
const ITEM_INFO_TTL=30*86400000;
async function itemInfo(name:string):Promise<ItemInfo>{
  const url=poe2dbUrl(name);
  const old=store.db.prepare('SELECT * FROM cache WHERE url=?').get(url);
  if(old&&Date.now()-Number(old.fetched)<ITEM_INFO_TTL)return JSON.parse(String(old.json));
  try{
    const res=await fetch(url,{headers:{'User-Agent':USER_AGENT},signal:AbortSignal.timeout(15000)});
    if(res.status===404){const info={...parsePoe2dbItem(name,''),found:false};store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,'',JSON.stringify(info),Date.now());return info;}
    if(!res.ok)throw Error('poe2db: HTTP '+res.status);
    const info=parsePoe2dbItem(name,await res.text());
    store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,'',JSON.stringify(info),Date.now());
    return info;
  }catch(e){if(old)return JSON.parse(String(old.json));throw e}
}
api.get<{Querystring:{name?:string}}>('/v1/item-info',async(req,reply)=>{
  const name=typeof req.query.name==='string'?req.query.name.trim():'';
  if(!name||name.length>80||/[<>{}\\]/.test(name))return reply.code(400).send({error:'Provide an item name.'});
  const key='item-info:'+name.toLowerCase();
  if(!flights.has(key))flights.set(key,itemInfo(name).finally(()=>flights.delete(key)));
  try{return await flights.get(key)}catch(e){return reply.code(503).send({error:String(e)})}
});
// Shutdown. "Close with server" in Exile Desk must stop the server even when the app did not spawn it
// (Start-ExileDesk.ps1, dev checkout, `npm run market`). Only a loopback caller without an Origin header
// and with the custom header may ask: a web page cannot send it (Origin is always present on a cross-site
// POST, and the header is not in Access-Control-Allow-Headers, so the preflight fails).
let stopping=false;
async function shutdown(code=0){
  if(stopping)return;stopping=true;
  const force=setTimeout(()=>process.exit(code),3000);force.unref();
  try{await api.close()}catch{}
  try{store.db.close()}catch{}
  process.exit(code);
}
api.post('/v1/shutdown',async(req,reply)=>{
  const loopback=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'');
  if(!loopback||req.headers.origin||req.headers['x-exile-desk-shutdown']!=='1')return reply.code(403).send({error:'Shutdown is only available to Exile Desk on this PC.'});
  reply.raw.once('finish',()=>void shutdown(0));
  return {ok:true};
});
for(const signal of ['SIGINT','SIGTERM','SIGBREAK','SIGHUP'] as const)process.once(signal,()=>void shutdown(0));
await api.listen({host,port:Number(process.env.PORT??4178)});
