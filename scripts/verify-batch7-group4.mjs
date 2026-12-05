#!/usr/bin/env node
/** 批七组四：配饰识别 + 品牌字段（真实模型 4 无 logo + 1 logo）+ v1 备份兼容 */
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

const ROOT=fileURLToPath(new URL('../', import.meta.url))
const require=createRequire(`${ROOT}/package.json`)
const sharp=require('sharp')
const server=await createServer({root:ROOT,server:{middlewareMode:true},appType:'custom',logLevel:'error'})
const mod=await server.ssrLoadModule('/src/lib/vision.ts')
const backup=await server.ssrLoadModule('/src/lib/backup.ts')
const tagging=await server.ssrLoadModule('/src/lib/tagging.ts')
await server.close()

const prompt=mod.VISION_SYSTEM_PROMPT
const tee=await readFile(`${ROOT}/public/illustrations/top-tee-white-cropped.png`)
const logo=await sharp(tee).composite([{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="444" height="368"><text x="222" y="210" text-anchor="middle" font-family="Arial" font-size="54" font-weight="bold" fill="#111">NIKE</text></svg>`),top:0,left:0}]).png().toBuffer()
const logoPath=`${ROOT}/docs/evidence/group4-logo.png`
await writeFile(logoPath, logo)

async function call(file,label){
  await new Promise((r)=>setTimeout(r,6500))
  const image=await sharp(await readFile(file)).flatten({background:'#fff'}).resize(1024,1024,{fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer()
  const res=await fetch('https://outfit-proxy-efcmerkyvb.cn-hangzhou.fcapp.run/vision',{
    method:'POST',headers:{'Content-Type':'application/json',Origin:'https://hkb-outfit.surge.sh'},
    body:JSON.stringify({model:'deepseek-flash',messages:[{role:'system',content:prompt},{role:'user',content:[{type:'text',text:'识别这张衣物照片，按要求只返回 JSON。'},{type:'image_url',image_url:{url:`data:image/jpeg;base64,${image.toString('base64')}`}}]}],temperature:0.2,max_tokens:1200,thinking:{type:'disabled'}}),
  })
  const text=await res.text();let parsed=null
  try{const data=JSON.parse(text);const c=data?.choices?.[0]?.message?.content??'';const s=c.indexOf('{'),e=c.lastIndexOf('}');parsed=s>=0&&e>s?JSON.parse(c.slice(s,e+1)):null}catch{}
  return {label,status:res.status,items:parsed?.garments??[],error:parsed?null:text.slice(0,200)}
}

await new Promise((r)=>setTimeout(r,60000))
const bag=await call(`${ROOT}/public/illustrations/accessory-bag-white-chain.png`,'bag')
const noLogo=[]
for(const [asset,label] of [['top-tee-white-cropped','tee'],['pants-straight','pants'],['dress-floral','dress']]){
  noLogo.push(await call(`${ROOT}/public/illustrations/${asset}.png`,label))
}
const logoRes=await call(logoPath,'logo')
const oldBackup=backup.parseBackup(JSON.stringify({schemaVersion:1,exportedAt:Date.now(),profile:null,clothes:[{name:'旧备份白T',category:'TOP',color:'WHITE',style:'CASUAL',season:'SUMMER',sizeLabel:'',sizeParsed:null,note:'',fit:null,wornCount:0,createdAt:Date.now(),image:'data:image/png;base64,iVBORw0KGgo=',label:null}]}))
const result={
  generatedAt:new Date().toISOString(),
  promptHasBrand:prompt.includes('品牌 brand'),
  accessoryCategoryInOptions:tagging.CATEGORY_OPTIONS.some(o=>o.value==='ACCESSORY'),
  bag:{status:bag.status,category:bag.items[0]?.category,name:bag.items[0]?.name,brand:bag.items[0]?.brand??''},
  noLogo:noLogo.map(x=>({label:x.label,status:x.status,brand:x.items[0]?.brand??'',name:x.items[0]?.name})),
  logo:{status:logoRes.status,brand:logoRes.items[0]?.brand??'',name:logoRes.items[0]?.name},
  oldBackupVersion:oldBackup.schemaVersion,oldBackupCount:oldBackup.clothes.length,newSchema:backup.BACKUP_SCHEMA_VERSION,
}
await writeFile(`${ROOT}/docs/evidence/batch7-group4.json`,JSON.stringify(result,null,2),'utf8')
console.log(JSON.stringify(result,null,2))
if(result.bag.category!=='ACCESSORY'||!result.bag.name||result.noLogo.some(x=>x.brand)||!result.logo.brand||result.oldBackupVersion!==2||result.oldBackupCount!==1||result.newSchema!==2)process.exit(1)
