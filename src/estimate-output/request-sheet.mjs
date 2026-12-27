import { media } from './request-media.mjs'

// Output only. Prices, quantities, conditions and labels belong to the saved handoff.
const names = {sash:'サッシ',interior:'インテリア',exterior:'エクステリア'}
const titles = {sash:'商品仕様見積依頼書',interior:'見積明細書',exterior:'積算見積依頼書'}
const text = v => String(v ?? '').trim()
const html = v => text(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const norm = v => text(v).normalize('NFKC').replace(/\s+/g,' ')
const colorName = v => norm(v).replace(/\s*\([A-Z]{1,3}\)$/,'')
const number = n => n.toLocaleString('ja-JP',{maximumFractionDigits:6})
const yen = n => '¥'+number(n)
const present = v => text(v) && text(v)!=='—'
const distinct = items => [...new Set(items.map(text).filter(Boolean))]
const join = (...xs) => xs.map(text).filter(Boolean).join('　')
const labelled = (k,v) => present(v)?k+' '+text(v):''
const partLabel = k => k.replace('シークレットドアストッパー床側色','ストッパー床側').replace(/^旗丁番色$/,'丁番色')
const proofNote = '商品画像と色見本は参考です。寸法・色は明細の記載を優先します。'
const quantityKey = /^(?:営業|見積)?(?:依頼)?数量$/
const colorKey = /(?:^色柄$|^カラー$|^カラー組合せ$|色$|カラー$)/
const fieldsOf = entries => entries.filter(([k,v])=>text(k)&&present(v)).map(([k,v])=>[text(k),text(v)])
const pairText = ([k,v]) => k+'　'+v

// Only explicit axis labels or dimension fields stated in mm qualify for a scale drawing.
function dimensions(rows,axis) {
  let width,depth
  for(const [k,value] of rows) {
    const v=norm(value).replaceAll(',','')
    if(!/サイズ|寸法|幅|^高さ|W呼称|H呼称|特注[WHD]|製作高|奥行|間口|^W\b|^H\b/.test(k))continue
    const pair=v.match(/(?:W\s*|幅\s*)(\d+(?:\.\d+)?)\s*(?:mm)?\s*[×xX]\s*(H|高さ|D|奥行き?)\s*(\d+(?:\.\d+)?)/)
    if(pair && (axis==='D'?/^D|奥行/:/^H|高さ/).test(pair[2]))return [Number(pair[1]),Number(pair[3])]
    const mm=v.match(/(?:^|[| ]+)(?:[WHD]\s*)?(\d+(?:\.\d+)?)\s*mm$/i)
    const val=mm?.[1]??(/mm/i.test(k)&&/^\d+(?:\.\d+)?$/.test(v)?v:null)
    if(!val)continue
    if(/^(幅|特注W|W呼称|製作幅|間口|掲載幅|W\b)/.test(k))width=Number(val)
    if((axis==='D'?/^(奥行|特注D|掲載奥行|D\b)/:/^(高さ|特注H|H呼称|製作高|H\b)/).test(k))depth=Number(val)
  }
  return width>0&&depth>0?[width,depth]:null
}

function illustrations(line,rows) {
  const vals=Object.fromEntries(rows)
  const rules=media.rules.filter(r=>r.group===line.group && (!r.maker||r.maker===line.maker))
  const match=(name,expected)=>{
    let got=norm(vals[name])
    if(name==='デザイン')got=got.replace(/^デザイン\s*/,'').split(/[ |]/)[0]
    return [expected].flat().some(v=>norm(v)===got)
  }
  const score=r=>Object.entries(r.colors).filter(([k,v])=>colorName(vals[k])===colorName(v)).length
  const photo=rules.filter(r=>r.fields&&Object.entries(r.fields).every(([k,v])=>match(k,v)))
    .sort((a,b)=>score(b)-score(a))[0]
  const caption=photo?[photo.caption]:[]
  if(photo)for(const [key,val] of Object.entries(photo.colors)) {
    if(colorName(vals[key])!==colorName(val)&&!photo.caption.includes(val))caption.push(key.replace('屋根材色','屋根')+'は'+val)
  }
  const palette=[]
  for(const [key,value] of rows){
    if(!colorKey.test(key)||value==='未入力'||value==='なし')continue
    if(key==='カラー組合せ' && [vals.外観色,vals.内観色].every(v=>v===value))continue
    const id=rules.find(r=>r.part===key&&colorName(r.value)===colorName(value))?.img
    if(!id && !/^(本体色|外観色|内観色|枠色|屋根材色|把手色|引手色|旗?丁番色|色柄|カラー|扉色|セット色|ドア色|柱色|パネル色|子扉色)$/.test(key))continue
    const existing=palette.find(p=>p.id&&p.id===id&&p.value===value&& !/外観色|内観色/.test(key))
    if(existing)existing.keys.push(key)
    else palette.push({keys:[key],value,id})
  }
  for(const p of palette)p.label=p.keys.map(k=>p.keys.length>1?partLabel(k).replace(/色$/,''):partLabel(k)).join('・')+(p.keys.length>1?'色':'')
  return {photo:photo?.img,caption,palette}
}

// The request document contains the chosen specifications and authored text.
// Validation notes belong to the estimate workflow, never to a printed row.
function formatLine(raw,i,app){
  const rows=fieldsOf(raw.fields||[]), axis=app==='exterior'?'D':'H'
  const visual=illustrations(raw,rows)
  const dims=dimensions(rows,axis)
  const dimension=dims?'W '+number(dims[0])+' × '+axis+' '+number(dims[1]):''
  const specs=[],service=fieldsOf(raw.service||[])
  for(const [label,value] of rows){
    if(label==='特別仕様の相談'&&value==='なし')continue
    if(quantityKey.test(label)&&raw.qty!=null&&Number(norm(value).match(/^[\d,]+/)?.[0].replaceAll(',',''))===Number(raw.qty)&&!/[^\d,\sセット]/.test(norm(value)))continue
    if(visual.palette.some(p=>p.keys.includes(label)&&p.value===value))continue
    if(label==='カラー組合せ'&&visual.palette.filter(p=>p.value===value&&p.keys.some(k=>/内観色|外観色/.test(k))).length===2)continue
    if(['窓種類','タイプ'].includes(label)&&raw.title.endsWith(value))continue
    // Retain size codes and units on the original line, including nominal dimensions.
    specs.push([label,value])
  }
  const price=Number.isFinite(raw.price)?yen(raw.price):''
  const state=raw.state||''
  return {...visual,dims,axis,dimension,specs,service,
    idx:i,seq:text(raw.no??i+1).padStart(2,'0'),location:raw.location||'',maker:raw.maker,
    title:raw.title||'商品未選択',qty:raw.qty??'未入力',state,price,blocked:raw.blocked,
    right:join(raw.blocked?state:'',price||(app==='sash'?'金額未確定':app==='interior'?'要見積':'')),
    detail:distinct(raw.detail||[]),audit:raw.audit}
}
export function makeRequest(app,project,rows){
  const inner=app==='interior',sash=app==='sash',outside=app==='exterior'
  const lines=rows.map((r,i)=>formatLine(r,i,app))
  const known=rows.filter(l=>Number.isFinite(l.price))
  const unpriced=rows.length-known.length,subtotal=known.reduce((n,l)=>n+l.price,0)
  const partial=rows.some(r=>r.qty==null||!Number.isFinite(Number(r.qty)))
  const qty=rows.reduce((n,r)=>n+(Number(r.qty)||0),0)
  const deliveries=lines.filter(l=>l.service.some(([,v])=>v==='商品の納入のみ')).length
  const installs=lines.filter(l=>l.service.some(([,v])=>v==='当社で施工まで')).length
  const stats=[[sash?'開口明細':'商品明細',lines.length+'件'],['依頼数量'+(partial?'（入力済み）':''),number(qty)]]
  const extra=[]
  if(outside)stats.push(['納入のみ／施工まで',deliveries+'件 ／ '+installs+'件'])
  else {
    if(inner&&unpriced&&known.length)stats.push(['計算済み小計（税抜）',yen(subtotal)])
    stats.push([inner?'カタログ定価合計（税抜）':'見積金額',unpriced||!lines.length?(inner?'要見積':'未確定'):yen(subtotal)])
    if(inner&&unpriced)extra.push('金額未確定の明細が'+unpriced+'件あります。')
  }
  if(inner)extra.push('カタログ定価は消費税・施工費・運賃を含みません。')
  const metadata=[['現場名',project.site_name],['依頼会社',project.request_company],['会社担当',project.request_company_contact],['営業担当',project.sales_person],['回答希望日',project.due_date],['作成日',project.issueDate]].filter(r=>r[1])
  const no=project.no==null?'':'No. '+text(project.no).padStart(3,'0')+(project.revision?'　改訂 '+project.revision:'')
  return {app,name:names[app],title:titles[app],project:project.name||'案件名未入力',
    ref:join(project.quoteName,no),address:join(project.address,labelled('施主',project.customer_name)),
    metadata,stats,extra,lines,sample:!!project.sample,
    memo:join(labelled('案件メモ',project.projectNotes),labelled('見積の備考',project.memo)),
    warning:!lines.length?'明細がありません。':lines.some(l=>l.blocked)?'下書き　未入力または無効な明細があります。':'',
    heading:sash?'開口別の仕様':'商品別の仕様',axis:outside?'D 奥行き':'H 高さ'}
}

export function quoteRequest(app,project,lines,sections){
  return makeRequest(app,project,lines.map(l=>{
    const p=l.p
    const title=p.title.startsWith(p.family)?p.title:p.family.endsWith(p.title)?p.family:p.family+' '+p.title
    const hand=sections?.(l)
    const detail=[]
    if(app==='interior'){
      if(l.breakdown?.length)detail.push(join(l.basis,l.breakdown.map(([k,v])=>text(k).replace(/\s+/g,' ')+' '+v).join('、')))
      detail.push(join(l.prefix,l.source))
    }
    const group=app==='interior'?l.product:app==='sash'?p.family:p.title
    const fields=[...(hand?.specifications||l.fields)]
    if(app==='sash'&&!fields.some(([k])=>k==='窓種類'))fields.unshift(['窓種類',p.title])
    if(app==='sash'&&l.raw?.memo&&!fields.some(([,v])=>v===l.raw.memo))fields.push(['ご要望',l.raw.memo])
    return {title,maker:p.manufacturer,group,fields,service:hand?.service,detail,
      no:l.no,location:l.location,qty:l.qty,price:l.price,state:l.state,blocked:l.blocked,audit:l.audit}
  }))
}


// The print view and direct PDF share page breaks, measurements, images and text.
const font='-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif'
const black='#0d0d0d',ash='#5d5d5d',edge='#d9d9d9',mist='#f7f7f7'
const ink=(x,y,value,size=12,weight=400,fill=black,align='left')=>({kind:'text',x,y,value:String(value),size,weight,fill,align})
const rule=(x,y,w,h=1,fill=edge)=>({kind:'rect',x,y,w,h,fill})
const picture=(x,y,w,h,id)=>({kind:'picture',x,y,w,h,id})
const face=(size,weight)=>weight+' '+size+'px '+font
const shape=(x,y,w,h,line)=>{
  const [a,b]=line.dims
  const scale=Math.min((w-23)/a,(h-30)/b)
  const dx=Math.max(.5,a*scale),dy=Math.max(.5,b*scale)
  const L=x+(w-dx)/2-6,T=y+(h-dy)/2+7
  return [rule(L,T,dx,dy,ash),rule(L+1,T+1,Math.max(0,dx-2),Math.max(0,dy-2),'white'),
    rule(L,T-4,dx,.7,ash),rule(L+dx+4,T,.7,dy,ash),
    ink(L+dx/2,T-8,'W '+number(a),9,500,black,'center'),
    {...ink(L+dx+14,T+dy/2,line.axis+' '+number(b),9,500,black,'center'),turn:true}]
}
function compactField(key,value,line){
  const label=key.replace(/^(幅|高さ)（([WH]呼称?)）$/,'$2')
  if(line.dims){
    const size=norm(value).match(/^([0-9A-Z.-]+)\s*\|\s*([WH])\s*([\d,]+)\s*mm$/i)
    if(size && Number(size[3].replaceAll(',',''))===line.dims[size[2]==='W'?0:1])return size[2]+'呼称 '+size[1]
    const pair=norm(value).match(/^(.+?)\s*(?:\||\() ?(?:W|幅)\s*[\d,]+(?:\s*mm)?\s*×\s*(?:H|奥行)\s*[\d,]+(?:\s*mm)?\)?$/)
    if(pair&&/サイズ/.test(key))return key+' '+pair[1]
  }
  return label+' '+value
}
function pagePlan(doc){
  const ctx=document.createElement('canvas').getContext('2d')
  function wrap(s,w,size=12,weight=400){
    ctx.font=face(size,weight)
    const result=[]
    for(const para of text(s).split(/\r?\n/)){
      let part='',width=0
      // Keep dimensions, finish codes and punctuation together whenever they fit.
      const chunks=para.match(/(?:[（(][A-Za-z0-9]{1,5}[）)]|[0-9]+(?:[.,][0-9]+)*|.)[、。，．）)！？]*/gu)||[]
      for(const chunk of chunks){
        const tokens=ctx.measureText(chunk).width>w-2?[...chunk]:[chunk]
        for(const token of tokens){
          const n=ctx.measureText(token).width
          if(part&&width+n>w-2){result.push(part.trimEnd());width=0;part=''}
          if(!part&&!token.trim())continue
          part+=token;width+=n
        }
      }
      if(part)result.push(part)
    }
    return result
  }
  const left=39,end=755,width=end-left,bottom=1032
  const sheets=[]
  let page,y
  function open(){
    page=[];sheets.push(page)
    page.push(ink(left,45,doc.name+'　│　'+doc.title,14,600),rule(left,59,width,1,black))
    if(sheets.length>1)page.push(ink(end,45,'続き　'+sheets.length,13,600,black,'right'))
    y=69
  }
  function need(h){if(y+h>bottom)open()}
  function para(lines,x,size=12,weight=400,color=black,step=size+5){
    for(const v of lines){need(step);page.push(ink(x,y+size,v,size,weight,color));y+=step}
  }
  open()
  const ref=join(doc.ref,doc.sample?'入力例':'')
  const refLines=wrap(ref,405,13,500)
  if(refLines.length===1)page.push(ink(end,45,refLines[0],13,500,black,'right'))
  else para(refLines,left,13,500)
  const project=wrap(doc.project,width,22,600)
  const contact=wrap(doc.address,303,12)
  if(project.length===1&&wrap(doc.project,395,22,600).length===1&&contact.length===1)
    page.push(ink(end,y+20,contact[0],12,400,ash,'right'))
  para(project,left,22,600,black,30)
  if(contact.length>1||wrap(doc.project,395,22,600).length>1)para(wrap(doc.address,width),left,12,400,ash)
  para(wrap(doc.metadata.map(pairText).join('　　　'),width,12),left)
  if(doc.warning)para(wrap(doc.warning,width,13,600),left,13,600)
  need(94);y+=10
  const part=width/doc.stats.length
  const statRows=doc.stats.map(([label,v])=>[label,wrap(v,part-20,16,600)])
  const height=Math.max(1,...statRows.map(r=>r[1].length))*20+32
  page.push(rule(left,y,width,height,mist),rule(left,y,width),rule(left,y+height,width))
  statRows.forEach(([label,vals],i)=>{
    const x=left+i*part
    if(i)page.push(rule(x,y+10,1,height-20))
    page.push(ink(x+12,y+17,label,11,400,ash))
    vals.forEach((v,j)=>page.push(ink(x+part-12,y+39+j*20,v,16,600,black,'right')))
  })
  y+=height+10
  page.push(ink(left,y+18,doc.heading,15,600),ink(end,y+18,'寸法比の参考図　W 幅 × '+doc.axis+'（mm）',11,400,ash,'right'),rule(left,y+28,width,1,'#888'))
  y+=32
  for(const l of doc.lines){
    const head=join(l.seq,l.location,l.maker,l.title)
    const headLines=wrap(head,475,15,600)
    const right=wrap(join('数量 '+l.qty,l.right),226,14,600)
    const headHeight=16+Math.max(headLines.length,right.length)*20
    const specs=[...l.service,...l.specs]
    const swatches=l.palette.map(p=>{
      let rows=wrap(p.value,115,12,500)
      const code=p.value.match(/^(.*?)\s*([(（][0-9A-Za-z]+[）)])$/)
      if(code&&rows.length>1)rows=[...wrap(code[1],115,12,500),...wrap(code[2],115,12,500)]
      return {...p,rows,tags:wrap(p.label,111,10)}
    })
    const chipHeight=p=>Math.max(40,10+p.tags.length*13+p.rows.length*16)
    const paletteH=swatches.reduce((h,p)=>h+chipHeight(p),0)
    const cols=swatches.length?312:490
    // Keep every specification and its label together, packing short pairs across the row.
    const info=[];let run=''
    for(const [k,v] of specs){
      const s=compactField(k,v,l)
      if(run&&wrap(run+'　'+s,cols,12).length>1){info.push(run);run=''}
      const parts=wrap(s,cols,12)
      if(parts.length>1){info.push(...parts.slice(0,-1));run=parts.at(-1)}
      else run=run?run+'　'+s:s
    }
    if(run)info.push(run)
    const titleHeight=l.dimension?22:0
    const textH=info.length*16+titleHeight
    const details=wrap(l.detail.join('　'),width-86,11.5)
    const mainH=Math.max(130,textH+3,paletteH+3)
    const total=headHeight+mainH+3+details.length*16+10
    if(y+total>bottom&&total<=bottom-69&&y>75)open()
    else need(Math.min(total,headHeight+152))
    if(headHeight<340){
      headLines.forEach((v,i)=>page.push(ink(left,y+23+i*20,v,15,600)))
      right.forEach((v,i)=>page.push(ink(end,y+23+i*20,v,14,600,black,'right')))
      y+=headHeight
    } else {
      para(headLines,left,15,600)
      para(right,left,14,600)
    }
    need(144)
    const graphicY=y+3
    if(l.photo){
      page.push(picture(left,graphicY,115,99,l.photo))
      l.caption.flatMap(s=>wrap(s,125,10)).forEach((v,i)=>page.push(ink(left+57,graphicY+112+i*12,v,10,400,ash,'center')))
    }else page.push(rule(left,graphicY,114,98,mist),ink(left+57,graphicY+52,'商品画像未登録',11,400,ash,'center'))
    if(l.dims)page.push(...shape(left+119,graphicY,84,99,l),ink(left+161,graphicY+112,'依頼寸法の比率',10,400,ash,'center'))
    const x=left+213
    const blockH=Math.max(130,Math.min(mainH,bottom-y-7))
    if(l.dimension)page.push(ink(x,y+15,l.dimension+' mm',14,600))
    let n=0
    while(n<info.length&&titleHeight+(n+1)*16<=blockH){
      page.push(ink(x,y+titleHeight+13+n*16,info[n]));n++
    }
    let dy=0
    if(swatches.length)page.push(rule(end-183,y+1,1,blockH-4))
    const more=[]
    for(const p of swatches){
      const h=chipHeight(p)
      if(dy+h>blockH){more.push(p);continue}
      const col=end-173,top=y+dy+4
      const w=swatches.length===1?75:48,ph=swatches.length===1?58:32
      if(p.id)page.push(rule(col,top,w+2,ph+2,edge),rule(col+1,top+1,w,ph,'white'),picture(col+1,top+1,w,ph,p.id))
      else page.push(rule(col,top,w,ph,mist),ink(col+24,top+19,'未登録',10,400,ash,'center'))
      const px=swatches.length===1?col:col+57,py=top+(swatches.length===1?65:0)
      p.tags.forEach((v,i)=>page.push(ink(px,py+10+i*13,v,10,400,ash)))
      p.rows.forEach((v,i)=>page.push(ink(px,py+p.tags.length*13+14+i*16,v,12,500)))
      dy+=h
    }
    y+=blockH+3
    function continuation(h){
      if(y+h>bottom){open();page.push(ink(left,y+16,l.seq+'　明細の続き',13,600));y+=26}
    }
    for(const v of info.slice(n)){continuation(17);page.push(ink(left,y+13,v));y+=16}
    for(const p of more){
      continuation(41)
      if(p.id)page.push(picture(left,y,44,34,p.id))
      const words=wrap(join(p.label,p.value,p.id?'':'色見本未登録'),width-58)
      for(const v of words){continuation(17);page.push(ink(left+57,y+13,v));y+=17}
      y+=Math.max(6,40-17*words.length)
    }
    details.forEach((v,i)=>{
      const start=page
      continuation(17)
      if(!i||page!==start)page.push(ink(left,y+12,'価格内訳',12,600))
      page.push(ink(left+84,y+12,v,11.5,400,ash));y+=16
    })
    y+=9;page.push(rule(left,Math.min(y,bottom+4),width));y+=3
  }
  if(doc.memo){y+=6;para(wrap(doc.memo,width,12,500),left,12,500)}
  sheets.forEach((p,i)=>{
    p.push(rule(left,1040,width),ink(left,1060,proofNote,11,400,ash))
    p.push(ink(left,1082,doc.extra.join('　'),11,400,ash),ink(end,1082,(i+1)+' / '+sheets.length,12,500,ash,'right'))
  })
  for(const sheet of sheets)for(const a of sheet)if(a.kind==='text'){
    ctx.font=face(a.size,a.weight)
    a.span=ctx.measureText(a.value).width
  }
  return sheets
}
function svgNodes(nodes){
  return nodes.map(a=>{
    if(a.kind==='rect')return '<rect x="'+a.x+'" y="'+a.y+'" width="'+a.w+'" height="'+a.h+'" fill="'+a.fill+'"/>'
    if(a.kind==='picture'){
      const pic=media.assets[a.id]
      const image='<image x="'+a.x+'" y="'+a.y+'" width="'+a.w+'" height="'+a.h+'" preserveAspectRatio="xMidYMid meet" href="'+pic.src+'"/>'
      return pic.url?'<a href="'+html(pic.url)+'" rel="noopener noreferrer" target="_blank">'+image+'</a>':image
    }
    return '<text '+(a.span?'textLength="'+a.span+'" lengthAdjust="spacingAndGlyphs" ':'')+'x="'+a.x+'" y="'+a.y+'" font-size="'+a.size+'" font-weight="'+a.weight+'" fill="'+a.fill+'" text-anchor="'+({left:'start',center:'middle',right:'end'}[a.align])+'"'+(a.turn?' transform="rotate(-90 '+a.x+' '+a.y+')"':'')+'>'+html(a.value)+'</text>'
  }).join('')
}
function renderPages(pages){
  return pages.map(p=>'<svg class="rq-page" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 794 1123">'+svgNodes(p)+'</svg>').join('')
}
async function decode(ids){
  const pictures=new Map()
  await Promise.all([...new Set(ids)].map(async key=>{
    const img=new Image()
    img.src=media.assets[key].src
    await img.decode()
    pictures.set(key,img)
  }))
  return pictures
}
export async function jpegPages(pages){
  const pictures=await decode(pages.flat().filter(a=>a.kind==='picture').map(a=>a.id))
  const canvas=document.createElement('canvas')
  canvas.width=1588;canvas.height=2246
  const ctx=canvas.getContext('2d')
  ctx.scale(2,2)
  return pages.map(page=>{
    ctx.fillStyle='white';ctx.fillRect(0,0,794,1123)
    for(const a of page){
      if(a.kind==='rect'){ctx.fillStyle=a.fill;ctx.fillRect(a.x,a.y,a.w,a.h)}
      else if(a.kind==='picture'){
        const img=pictures.get(a.id)
        const s=Math.min(a.w/img.naturalWidth,a.h/img.naturalHeight)
        const w=img.naturalWidth*s,h=img.naturalHeight*s
        ctx.drawImage(img,a.x+(a.w-w)/2,a.y+(a.h-h)/2,w,h)
      }else{
        ctx.save();ctx.font=face(a.size,a.weight);ctx.fillStyle=a.fill;ctx.textAlign=a.align
        ctx.translate(a.x,a.y);if(a.turn)ctx.rotate(-Math.PI/2)
        ctx.fillText(a.value,0,0);ctx.restore()
      }
    }
    const raw=atob(canvas.toDataURL('image/jpeg',.94).split(',')[1])
    return {bytes:Uint8Array.from(raw,c=>c.charCodeAt(0)),width:canvas.width,height:canvas.height}
  })
}

const styles=`
.rq-root{width:100%;max-width:880px;margin:auto;min-width:0;container:request / inline-size;overflow-wrap:anywhere;color:#0d0d0d;background:#fff;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;text-align:left;font-variant-numeric:tabular-nums}
.rq-root *{box-sizing:border-box;min-width:0}
.rq-root :is(h1,h2,h3,p,dl,dd,figure,section){margin:0;padding:0;letter-spacing:normal;line-height:1.5;color:inherit}
.rq-root :is(h1,h2,h3,strong,b){font-weight:600}
.rq-root .rq-top,.rq-root .rq-head,.rq-title{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px 16px}
.rq-top{border-bottom:1px solid #0d0d0d;padding:10px 0}
.rq-root .rq-title{padding:14px 0 8px}.rq-root .rq-title h1{font-size:22px}
.rq-root .rq-meta{color:#555;display:flex;gap:8px 20px;flex-wrap:wrap;font-size:14px;margin-bottom:14px}
.rq-root .rq-stats{display:flex;flex-wrap:wrap;gap:10px 0;background:#f9f9f9;border-block:1px solid #0002;padding:12px 0;margin-bottom:10px}
.rq-stats>div{flex:1 1 140px;display:flex;flex-direction:column;padding:0 14px;border-inline-start:1px solid #0002}
.rq-stats>div:first-child{border:0}.rq-stats dt,.rq-root small,.rq-root .rq-sub{font-size:13px;color:#5d5d5d}
.rq-root .rq-stats dd{font-size:18px;font-weight:600;text-align:right}
.rq-root .rq-title h2,.rq-root .rq-head h3{font-size:16px;flex:1 1 auto}
.rq-root .rq-label{font-size:13px;color:#5d5d5d;white-space:nowrap}
.rq-root .rq-item{border-top:1px solid #0002;padding:18px 0 16px}
.rq-root .rq-head{margin-bottom:14px;font-size:15px}
.rq-root .rq-layout{display:grid;grid-template-columns:1fr 1.55fr minmax(165px,.86fr);gap:16px;align-items:start}
.rq-root .rq-visual{display:flex;align-items:center;gap:6px}
.rq-root .rq-visual>*{flex:1;text-align:center}
.rq-root .rq-visual .rq-photo{flex:1.34}
.rq-root .rq-visual :is(img,svg,.rq-missing){display:block;width:100%;height:110px;object-fit:contain}
.rq-root .rq-visual small{display:block;font-size:11px;margin-top:5px}
.rq-root .rq-missing{background:#f9f9f9;display:grid!important;place-items:center;color:#5d5d5d;font-size:12px}
.rq-root .rq-zoom,.rq-root .rq-dismiss{color:inherit;text-transform:none;text-decoration:none;display:block;cursor:zoom-in;outline-offset:3px;border:0;border-radius:6px;background:white;padding:0;margin:0;width:100%;height:auto;font:inherit;line-height:1.5}
.rq-root .rq-zoom:hover,.rq-root .rq-dismiss:hover{background:#0000000d}
.rq-root .rq-size{display:block;font-size:16px;padding-bottom:6px}
.rq-root .rq-spec .q-pair{display:grid;grid-template-columns:minmax(76px,32%) minmax(0,1fr);gap:10px;margin:0;padding:3px 0;border:0;font-size:14px}
.rq-root .rq-spec dt{font-size:inherit;color:#5d5d5d}.rq-root .rq-spec dd{font-size:inherit;white-space:pre-line}
.rq-root .rq-palette{border-inline-start:1px solid #0002;padding-inline-start:12px;display:grid;gap:12px}
.rq-root .rq-chip{display:flex;align-items:center;gap:8px;font-size:13px;text-align:left}
.rq-root .rq-chip img,.rq-root .rq-chip .rq-missing{flex:none;width:46px;height:38px;border:1px solid #0002;object-fit:contain;border-radius:4px;font-size:11px}
.rq-root .rq-chip small{display:block;font-size:12px}.rq-root .rq-chip img.rq-material{object-fit:cover}
.rq-root .rq-layout:has(.rq-palette:empty){grid-template-columns:1fr 2.5fr}.rq-root .rq-palette:empty{display:none}
.rq-root .rq-warning,.rq-root .rq-extra{background:#f9f9f9;border-radius:10px;padding:12px;margin-top:14px;color:inherit;font-size:14px;white-space:pre-wrap}
.rq-root .rq-warning p,.rq-root .rq-extra p{font-size:inherit;margin-top:4px;white-space:pre-line}
.rq-root .rq-extra{background:white;border:1px solid #0002}
.rq-root .rq-bottom{border-top:1px solid #0002;padding-top:14px;white-space:pre-line}
.rq-root .rq-editor{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:10px}
.rq-root .rq-edit{color:inherit;font:inherit;cursor:pointer;background:white;border:1px solid #0002;padding:8px 12px;border-radius:10px}
.rq-root .rq-edit:hover{background:#0000000d}
.rq-root .rq-modal{margin:auto;padding:16px;border:1px solid #0002;border-radius:10px;width:min(92vw,510px);background:white;color:#0d0d0d;max-height:90dvh;overflow:auto;box-shadow:none}
.rq-root .rq-modal::backdrop{background:#0008}.rq-root .rq-modal .rq-dismiss{width:40px;flex:none;height:40px;font-size:22px;cursor:pointer}
.rq-root .rq-modal .rq-head{align-items:center;flex-wrap:nowrap}
.rq-root .rq-modal img{width:100%;height:min(42dvh,360px);object-fit:contain;border:1px solid #0002;border-radius:8px}
.rq-root .rq-modal p{margin-block:12px;font-size:14px}.rq-root .rq-modal a{color:#5d5d5d;text-decoration:underline;text-underline-offset:3px}
.rq-paper{display:none}
@container request (max-width:690px){
 .rq-root .rq-layout,.rq-root .rq-layout:has(.rq-palette:empty){grid-template-columns:1fr;gap:14px}
 .rq-root .rq-head h3{order:3;flex-basis:100%}.rq-root .rq-head{gap:6px}
 .rq-root .rq-palette{grid-template-columns:repeat(auto-fit,minmax(149px,1fr));padding:12px 0 0;border:0;border-top:1px solid #0002}
 .rq-root .rq-visual :is(img,svg,.rq-missing){height:125px}.rq-root .rq-visual figure{background:#f9f9f9;border-radius:8px}
 .rq-root .rq-visual small{font-size:12px}.rq-root .rq-stats>div{flex:1 1 50%;display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:5px;padding-inline:10px}
 .rq-root .rq-stats>div:nth-child(odd){border:0}.rq-root .rq-stats>div:nth-child(3):last-child{flex-basis:100%;border-top:1px solid #0002;padding-top:10px}
 .rq-root .rq-stats dd{font-size:15px}.rq-root .rq-spec .q-pair{padding:5px 0}
 .rq-root .rq-title h1{font-size:20px}.rq-root .rq-meta{gap:6px 12px}
}
@page{size:A4 portrait;margin:0}
@media print{
 html:has(.rq-root),body:has(.rq-root){margin:0!important;padding:0!important;height:auto!important;overflow:visible!important;background:white!important}
 body:has(.rq-root) :is(div,main,article,section,aside,dialog):has(.rq-root){display:block!important;position:static!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important;border:0!important;overflow:visible!important;height:auto!important;min-height:0!important;max-height:none!important;transform:none!important}
 body:has(.rq-root)>*:not(:has(.rq-root)):not(.rq-root),body:has(.rq-root) *:has(>.rq-root,> * .rq-root)>*:not(.rq-root):not(:has(.rq-root)){display:none!important}
 .rq-root{container-type:normal!important;max-width:none!important;margin:0!important;padding:0!important;display:block!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .rq-root .rq-screen,.rq-root dialog,.rq-root style{display:none!important}
 .rq-root .rq-paper{display:block!important}
 .rq-root .rq-page{display:block!important;width:209.7mm!important;height:296.6mm!important;max-width:none!important;break-before:page;break-inside:avoid}
 .rq-root .rq-page:first-child{break-before:auto}
 .rq-root .rq-page text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}
}`


export function mountRequest(host,doc,{edit=null}={}){
  const previews=[]
  const pairs=rows=>rows.map(([k,v])=>'<div class="q-pair"><dt>'+html(k)+'</dt><dd>'+html(v)+'</dd></div>').join('')
  function zoom(id,label,caption,body,kind){
    if(!id)return '<div class="'+kind+'">'+body+'</div>'
    const n=previews.push({id,label,caption})-1
    return '<button type="button" class="rq-zoom '+kind+'" data-enlarge="'+n+'" aria-label="'+html(label)+'を拡大">'+body+'</button>'
  }
  const img=(id,name,cls='')=>'<img class="'+cls+'" alt="'+html(name)+'" src="'+media.assets[id].src+'">'
  const swatch=p=>zoom(p.id,p.label+'　'+p.value,'部材・色の参考例です。最終色は実物でご確認ください。',
    (p.id?img(p.id,p.value,/金物|把手|引手|ストッパー|柱・梁/.test(media.assets[p.id].alt)?'':'rq-material'):'<span class="rq-missing">未登録</span>')+
    '<span><small>'+html(p.label)+'</small>'+html(p.value)+'</span>','rq-chip')
  const help=(title,items,cls)=>items.length?'<section class="'+cls+'"><b>'+title+'</b>'+items.map(v=>'<p>'+html(v)+'</p>').join('')+'</section>':''
  function line(l){
    const reference=l.caption.join('　')
    const photo=zoom(l.photo,l.title,join(reference,'掲載例です。実際の寸法と色は依頼欄をご確認ください。'),
      l.photo?img(l.photo,media.assets[l.photo].alt)+'<small>'+l.caption.map(html).join('<br>')+'</small>':'<span class="rq-missing">商品画像未登録</span>','rq-photo')
    const diagram=l.dims?'<figure><svg role="img" aria-label="'+html(l.dimension)+' mm" viewBox="0 0 130 120">'+svgNodes(shape(5,1,120,118,l))+'</svg><small>依頼寸法の比率</small></figure>':''
    const audit=l.audit?'<details class="q-audit"><summary>保存時の商品情報</summary><dl class="rq-spec">'+pairs([['商品ID',l.audit.product_id],['データ版',l.audit.package_version],['判定',l.audit.validation_state],['参照元',l.audit.source_mode],['識別子',l.audit.runtime_manifest_identity]].filter(([,v])=>present(v)))+'</dl></details>':''
    return '<section class="rq-item" data-request-row="'+l.idx+'"><div class="rq-head"><strong>'+html(join(l.seq,l.location))+'</strong><h3>'+html(join(l.maker,l.title))+'</h3><span><small>数量 </small><strong>'+html(l.qty)+'</strong>'+(l.right?'　 <b>'+html(l.right)+'</b>':'')+'</span></div>'+
      '<div class="rq-layout"><div class="rq-visual">'+photo+diagram+'</div><div>'+(l.dimension?'<strong class="rq-size">'+html(l.dimension)+' mm</strong>':'')+
      (l.service.length?'<dl class="rq-spec q-service" aria-label="納入・施工条件">'+pairs(l.service)+'</dl>':'')+
      '<dl class="rq-spec q-specs">'+pairs(l.specs)+'</dl></div><div class="rq-palette" aria-label="選択色">'+l.palette.map(swatch).join('')+'</div></div>'+
      help('価格内訳',l.detail,'rq-extra')+
      '<div class="rq-editor">'+audit+(edit?'<button type="button" class="rq-edit" data-request-edit="'+l.idx+'">仕様・数量を変更</button>':'')+'</div></section>'
  }
  const pages=pagePlan(doc)
  const root=document.createElement('div')
  root.className='rq-root'
  root.innerHTML='<style>'+styles+'</style><div class="rq-screen"><div class="rq-top"><b>'+doc.name+'　│　'+doc.title+'</b><span>'+html(join(doc.ref,doc.sample?'入力例':''))+'</span></div>'+
    '<div class="rq-title"><h1>'+html(doc.project)+'</h1><span class="rq-sub">'+html(doc.address)+'</span></div><div class="rq-meta">'+doc.metadata.map(r=>'<span>'+html(pairText(r))+'</span>').join('')+'</div>'+
    '<dl class="rq-stats">'+doc.stats.map(([k,v],i)=>'<div><dt>'+html(k)+'</dt><dd'+(i===doc.stats.length-1&&doc.app!=='exterior'?' data-total':'')+'>'+html(v)+'</dd></div>').join('')+'</dl>'+
    (doc.warning?'<p class="rq-warning" role="alert">'+html(doc.warning)+'</p>':'')+
    '<div class="rq-title"><h2>'+doc.heading+'</h2><small>寸法比の参考図　W 幅 × '+doc.axis+'（mm）</small></div>'+
    doc.lines.map(line).join('')+'<div class="rq-bottom">'+(doc.memo?'<p>'+html(doc.memo)+'</p>':'')+
    '<small>'+(doc.extra.length?html(doc.extra.join('　'))+'<br>':'')+proofNote+'</small></div></div>'+
    '<div aria-hidden="true" class="rq-paper">'+renderPages(pages)+'</div>'+
    '<dialog class="rq-modal" aria-label="画像を拡大"><div class="rq-head"><b></b><button type="button" class="rq-dismiss" aria-label="閉じる">×</button></div><img alt=""><p></p><small></small></dialog>'
  host.replaceChildren(root)
  const modal=root.querySelector('dialog')
  root.addEventListener('click',event=>{
    const button=event.target.closest('button')
    if(!button||!root.contains(button))return
    if(button.matches('.rq-dismiss')){modal.close();return}
    if(button.hasAttribute('data-request-edit')){edit?.(Number(button.dataset.requestEdit));return}
    if(!button.hasAttribute('data-enlarge'))return
    const item=previews[Number(button.dataset.enlarge)],source=media.assets[item.id]
    modal.querySelector('b').textContent=item.label
    const img=modal.querySelector('img')
    img.src=source.src;img.alt=source.alt
    modal.querySelector('p').textContent=item.caption
    const note=modal.querySelector('small')
    note.textContent='出典　'
    if(source.url){
      const link=document.createElement('a')
      link.href=source.url;link.rel='noopener noreferrer';link.target='_blank'
      link.textContent=source.cite+' ↗';note.append(link)
    }else note.append(source.cite)
    modal.showModal()
  })
  return {pages,async print(){
    await Promise.all([...root.querySelectorAll('.rq-screen img')].map(i=>i.decode()))
    if(root.isConnected){modal.close();window.print()}
  },destroy(){root.remove()}}
}
