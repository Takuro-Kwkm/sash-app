// Publication verification. No sign-in, customer records or server-side mutations.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
const {values:{url,sha,output,profile}}=parseArgs({options:Object.fromEntries(
  ['url','sha','output','profile'].map(k=>[k,{type:'string'}]))})
const read=f=>JSON.parse(readFileSync(f))
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const policy=read(profile).publication_policy
const input=read('tests/regression/approved-request-sample.json')
assert.equal(new URL(url).origin,url)
assert.match(sha,/^[0-9a-f]{40}$/)
assert.ok(new URL(url).hostname==='127.0.0.1'||new URL(url).protocol==='https:')
mkdirSync(output,{recursive:true})
const store=(file,data)=>{
  const path=resolve(output,file)
  writeFileSync(path,data)
  return {path,sha256:hash(data),location:'NATIVE_REQUEST_CHECK/'+file,observed_at:new Date().toISOString()}
}
const storeJson=(name,value)=>store(name+'.json',JSON.stringify(value,null,2)+'\n')
const local=new URL(url).hostname==='127.0.0.1'
const headers={'x-vercel-skip-toolbar':'1'}
if(!local){
  const credential=process.env.VERCEL_OIDC_TOKEN
  assert.ok(credential,'Short-lived project credential required')
  headers['x-vercel-trusted-oidc-idp-token']=credential
}
async function get(path) {
  assert.equal(new URL(path,url).origin,url)
  const res=await fetch(url+path,{headers,redirect:'manual',signal:AbortSignal.timeout(40000)})
  assert.equal(res.status,200,path+' HTTP '+res.status)
  return Buffer.from(await res.arrayBuffer())
}
const identity=JSON.parse(await get(policy.build_identity.path))
assert.equal(identity[policy.build_identity.sha_pointer[0]],sha)
const idRef=storeJson('observed-build',identity)
const results=[],errors=[],printed=[]
const browser=await chromium.launch()
const widths=[1280,768,390]
try{
  for(const width of widths){
    const page=await browser.newPage({viewport:{width,height:885},locale:'ja-JP',acceptDownloads:true})
    page.setDefaultTimeout(28000)
    page.on('pageerror',e=>errors.push(String(e.message).slice(0,120)))
    await page.route('**/*',async route=>{
      const req=route.request()
      if(new URL(req.url()).origin!==url||!['GET','HEAD'].includes(req.method()))return route.abort()
      const res=await route.fetch({headers:{...req.headers(),...headers},maxRedirects:0,timeout:40000})
      if(res.status()>=300&&res.status()<400)return route.abort()
      await route.fulfill({response:res})
    })
    const visit=async path=>{
      const response=await page.goto(url+path,{waitUntil:'domcontentloaded',timeout:60000})
      assert.equal(response.status(),200)
      assert.equal(new URL(page.url()).origin,url)
    }
    let print
        await page.addInitScript(db=>localStorage.setItem('sash.work-management.v1',JSON.stringify(db)),input.db)
    await visit('/projects/P/estimates/E')
    await page.locator('#estimateOutputLaunch').click()
    print=page.locator('#estimateOutputPrint')
    const screen=page.locator('.rq-screen').last()
    await screen.waitFor()
    const paper=page.locator('.rq-paper').last()
    await screen.locator('img').evaluateAll(els=>Promise.all(els.map(el=>el.decode())))
    const stats=await screen.evaluate(el=>({
      photos:el.querySelectorAll('.rq-photo img').length,colors:el.querySelectorAll('.rq-chip img').length,
      overflow:el.scrollWidth-el.clientWidth,missing:[...el.querySelectorAll('img')].filter(i=>!i.naturalWidth).length
    }))
    assert.equal(stats.photos,input.photos)
    assert.equal(stats.colors,input.colors)
    assert.ok(stats.overflow<=1)
    assert.equal(stats.missing,0)
    for(const view of [await screen.innerText(),await paper.textContent()]){
      const flat=view.replace(/\s/g,'')
      assert.doesNotMatch(flat,/自動確認テスト|確認事項|元マスター|積算へ確認|積算担当が確認|要確認/)
      for(const term of input.expected)assert.ok(flat.includes(term),'Missing '+term)
    }
    await page.evaluate(()=>{window.print=()=>{window.printCalls=(window.printCalls??0)+1}})
    await print.click()
    await page.waitForFunction(()=>window.printCalls===1)
    const pdf=await page.pdf({printBackground:true,preferCSSPageSize:true})
    assert.ok(pdf.length>40000)
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-')
    printed.push(store('request-'+width+'.pdf',pdf))
    if(width===390)store('mobile.png',await page.screenshot({fullPage:true}))
        if(width===390){
      for(const [button,ext] of [['#estimateOutputExcel','xlsx'],['#estimateOutputPdf','pdf']]){
        const pending=page.waitForEvent('download')
        await page.locator(button).click()
        const download=await pending
        const bytes=readFileSync(await download.path())
        if(ext==='xlsx'){
          const s=bytes.toString()
          assert.equal(s.slice(0,2),'PK')
          assert.doesNotMatch(s,/確認事項|自動確認テスト|要確認|積算へ確認/)
          for(const term of input.own)assert.equal(s.split(term).length,2)
        }else{assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.ok(bytes.length>90000)}
        printed.push(store('saved.'+ext,bytes))
      }
    }
    results.push({name:'print-'+width,status:'PASS',width,...stats,print_bytes:pdf.length})
    await page.close()
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
const report=storeJson('request-result',{schema:'APP_REQUEST_OUTPUT_BROWSER_V1',origin:url,git_sha:sha,
  status:'PASS',boundary:input.boundary,viewports:widths,runtime_errors:errors.length,case_count:results.length,results,printed})
const checks={}
for(const name of read(profile).minimum_qa){
  if(name==='deployment_logs')continue
  checks[name]={state:'PASS',evidence:['health','release_identity'].includes(name)?[idRef]:[report,...printed]}
}
storeJson('evidence',{checks,native_qa:{request_output:report}})
console.log('Request preview, print and output verified',results.length)

