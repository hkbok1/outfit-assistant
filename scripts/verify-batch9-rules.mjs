#!/usr/bin/env node
/** 批九 1+2：配色硬约束/联合评分、monochrome、81 组合耗时、廓形关键词 */
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT=fileURLToPath(new URL('../', import.meta.url))
const server=await createServer({root:ROOT,server:{middlewareMode:true},appType:'custom',logLevel:'error'})
const rec=await server.ssrLoadModule('/src/lib/recommend.ts')
const aes=await server.ssrLoadModule('/src/lib/aesthetic.ts')
await server.close()

const weather={city:'泉州',latitude:24.93,longitude:118.61,temperature:22,weatherCode:2,condition:'CLOUDY',conditionLabel:'多云',windSpeed:8,humidity:70,precipitation:0,observedAt:new Date().toISOString()}
const profile=null
const mk=(id,name,category,color,style='CASUAL',season='ALL',wornCount=0)=>(
  {id,name,category,color,style,season,brand:'',sizeLabel:'',sizeParsed:null,note:'',imageBlob:new Blob([]),labelBlob:null,fit:null,wornCount,skippedCount:0,createdAt:Number(id.replace(/\D/g,''))||Date.now()}
)
const clash=[
  mk('1','红上衣','TOP','RED'),mk('2','绿长裤','BOTTOM','GREEN'),mk('3','黄鞋','SHOES','YELLOW'),
  mk('4','白T','TOP','WHITE'),mk('5','黑裤','BOTTOM','BLACK'),mk('6','白鞋','SHOES','WHITE'),
]
const clashCombos=rec.outfitCandidates(weather,clash,profile)
const clashNoDouble=clashCombos.every((c)=>{
  const fams=[...new Set(c.slots.map(s=>s.cloth? aes.colorFamily(s.cloth.color):null).filter(f=>f&&f!=='NEUTRAL'))]
  return fams.length<=1
})
const mono=[mk('11','蓝色上衣','TOP','BLUE'),mk('12','蓝色长裤','BOTTOM','BLUE'),mk('13','蓝色鞋','SHOES','BLUE')]
const monoCombo=rec.outfitCandidates(weather,mono,profile)[0]
const silhouetteCases=[
  {top:'宽松衬衫',bottom:'阔腿裤',expect:-1},
  {top:'修身衬衫',bottom:'宽松裤',expect:1},
  {top:'白衬衫',bottom:'长裤',expect:0},
  {top:'白T',bottom:'长裙',outer:'长款风衣',expect:-1},
]
const silhouette=silhouetteCases.map((c)=>({...c,actual:aes.silhouetteScore({top:c.top,bottom:c.bottom,outer:c.outer})}))
const big=[]
for(let i=0;i<12;i++){const categories=['TOP','BOTTOM','OUTER','SHOES'];const colors=['WHITE','BLACK','BLUE','BEIGE'];big.push(mk(String(100+i),`款${i}${categories[i%4]}`,categories[i%4],colors[i%4]))}
const started=performance.now();let count=0;for(let i=0;i<20;i++){count+=rec.outfitCandidates(weather,big,profile).length}const ms=(performance.now()-started)/20
const evidence={
  clashCount:clashCombos.length,
  clashFamilies:clashCombos.map(c=>c.slots.map(s=>s.cloth?.color??'').filter(Boolean)).slice(0,3),
  clashNoDouble,
  monoWinner:monoCombo?{key:monoCombo.outfitKey,score:monoCombo.score}:null,
  silhouette,
  avg81Ms:Number(ms.toFixed(3)),
  candidateCount:count,
}
await writeFile(`${ROOT}/docs/evidence/batch9-rules.json`,JSON.stringify(evidence,null,2),'utf8')
console.log(JSON.stringify(evidence,null,2))
if(!clashNoDouble||silhouette.some(x=>x.actual!==x.expect)||ms>=5)process.exit(1)
