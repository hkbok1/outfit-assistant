#!/usr/bin/env node
/** 批十 1+2：运行时场景硬过滤 + 家居服 */
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT=fileURLToPath(new URL('../', import.meta.url))
const server=await createServer({root:ROOT,server:{middlewareMode:true},appType:'custom',logLevel:'error'})
const rec=await server.ssrLoadModule('/src/lib/recommend.ts')
const aes=await server.ssrLoadModule('/src/lib/aesthetic.ts')
console.log('PROBE', aes.sceneAllows('一字拖','SHOES','DATE'), aes.sceneAllows('一字拖','SHOES','INTERVIEW'), aes.sceneAllows('一字拖','SHOES','SPORT'))
await server.close()
const weather={city:'泉州',latitude:24.93,longitude:118.61,temperature:22,weatherCode:2,condition:'CLOUDY',conditionLabel:'多云',windSpeed:8,humidity:70,precipitation:0,observedAt:new Date().toISOString()}
const mk=(id,name,category,color='WHITE',homeWear=false)=>({id,name,category,color,style:'CASUAL',season:'ALL',brand:'',occasion:homeWear?'home':'general',homeWear,sizeLabel:'',sizeParsed:null,note:'',imageBlob:new Blob([]),labelBlob:null,fit:null,wornCount:0,skippedCount:0,createdAt:Number(id)||Date.now()})
const wardrobe=[
  mk('1','白T1','TOP'),mk('2','白T2','TOP'),mk('3','印花宽松长裤','BOTTOM','PRINT'),mk('4','一字拖','SHOES','BEIGE'),mk('5','链条包','ACCESSORY','BEIGE'),
]
const scenes=['COMMUTE','DATE','INTERVIEW','SPORT']
const perScene={}
for(const scene of scenes){
  const combos=rec.outfitCandidates(weather,wardrobe,null,scene)
  const first=combos[0]
  perScene[scene]={
    count:combos.length,
    keys:combos.map(c=>c.outfitKey),
    shoe:first?.slots.find(s=>s.slot==='SHOES')?.cloth?.name??null,
    allNames:(first?.slots??[]).map(s=>s.cloth?.name).filter(Boolean),
  }
}
const noScene=rec.outfitCandidates(weather,wardrobe,null,undefined)[0]
const home=rec.outfitCandidates(weather,[...wardrobe,mk('6','睡裤','BOTTOM','GRAY',true)],null,'DATE')
const homeNames=home.flatMap(c=>c.slots.map(s=>s.cloth?.name).filter(Boolean))
const noSceneHome=rec.outfitCandidates(weather,[...wardrobe,mk('6','睡裤','BOTTOM','GRAY',true)],null,undefined).flatMap(c=>c.slots.map(s=>s.cloth?.name).filter(Boolean))
const evidence={perScene,noSceneKey:noScene?.outfitKey??null,homeSceneHasHome:homeNames.includes('睡裤'),noSceneHasHome:noSceneHome.includes('睡裤'),fourKeysDistinct:new Set(scenes.map(s=>perScene[s].keys[0])).size===4}
await writeFile(`${ROOT}/docs/evidence/batch10-scenes.json`,JSON.stringify(evidence,null,2),'utf8')
console.log(JSON.stringify(evidence,null,2))
const bad=['DATE','INTERVIEW','SPORT'].some(s=>['一字拖','凉鞋'].some(n=>perScene[s].allNames.includes(n)))
if(bad||perScene.SPORT.shoe!==null||evidence.homeSceneHasHome||!evidence.noSceneHasHome)process.exit(1)
