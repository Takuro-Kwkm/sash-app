import { mountRequest, jpegPages } from '/estimate-output/request-sheet.mjs';
import { requestFromModel } from '/estimate-output/request-model.mjs';
import { createEstimateOutputModel } from '/estimate-output/model.mjs';
import { buildPdfFromJpegPages, estimatePdfFileName } from '/estimate-output/pdf-renderer.mjs';
import { createEstimateXlsxBlob, estimateXlsxFileName } from '/estimate-output/xlsx-renderer.mjs';

const esc=(value)=>String(value??'').replace(/[&<>"']/g,(character)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':'&quot;',"'":"&#39;"})[character]);
const show=(value)=>value===null||value===undefined||value===''?'—':esc(value);

function identity(){
  const parts=location.pathname.split('/').filter(Boolean);
  if(parts[0]!=='projects'||parts[2]!=='estimates'||!parts[1]||!parts[3])return null;
  if(parts[4]&&parts[4]!=='summary')return null;
  return {projectId:parts[1],estimateId:parts[3]};
}

function modelFor(route){
  const db=window.__sashWorkApp?.readDatabase?.();
  const project=(db?.projects??[]).find((row)=>row.project_id===route.projectId&&!row.deleted_at);
  const estimate=(db?.estimates??[]).find((row)=>row.estimate_id===route.estimateId&&!row.deleted_at);
  if(!project||!estimate)throw new Error('対象の案件または見積が見つかりません。');
  const openings=(db?.openings??[]).filter((row)=>row.estimate_id===route.estimateId&&!row.deleted_at).sort((a,b)=>(a.sort_order??0)-(b.sort_order??0));
  return createEstimateOutputModel({project,estimate,openings});
}

function saveBlob(blob,fileName){
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download=fileName;link.hidden=true;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function renderOutput(route){
  const model=modelFor(route);const main=document.querySelector('#appMain');if(!main)return;
  const header=document.querySelector('#headerContext');if(header)header.textContent='見積出力';
  main.innerHTML=outputMarkup(model);
  const sheet=mountRequest(main.querySelector('[data-estimate-document]'),requestFromModel(model));
  const reportFailure=()=>{main.querySelector('[role="alert"]').textContent='帳票を出力できませんでした。画像を読み込んでから再度お試しください。';};
  document.querySelector('#estimateOutputBack')?.addEventListener('click',(event)=>{event.preventDefault();const url=new URL(location.href);url.searchParams.delete('estimateOutput');history.replaceState({},'',url.pathname);window.dispatchEvent(new PopStateEvent('popstate'));});
  document.querySelector('#estimateOutputPdf')?.addEventListener('click',async(event)=>{
    const button=event.currentTarget;
    button.disabled=true;
    try{
      const pages=await jpegPages(sheet.pages);
      if(button.isConnected)saveBlob(new Blob([buildPdfFromJpegPages(pages)],{type:'application/pdf'}),estimatePdfFileName(model));
    }catch{reportFailure();}finally{button.disabled=false;}
  });
  document.querySelector('#estimateOutputExcel')?.addEventListener('click',()=>saveBlob(createEstimateXlsxBlob(model,{requestForm:true}),estimateXlsxFileName(model)));
  document.querySelector('#estimateOutputPrint')?.addEventListener('click',()=>sheet.print().catch(reportFailure));
}

function outputMarkup(model){
  return `<div class="breadcrumbs"><a href="${esc(location.pathname)}" id="estimateOutputBack">見積へ戻る</a></div>
  <div class="page-heading estimate-output-heading"><div><div class="eyebrow">商品仕様見積依頼書</div><h1>見積出力</h1><p class="lead">${show(model.project.project_name)} · 見積 ${model.estimate.estimate_no} · Revision ${model.estimate.revision_no}</p></div><div class="button-row estimate-output-actions"><button class="button" id="estimateOutputPrint">印刷</button><button class="button" id="estimateOutputExcel">Excel</button><button class="button primary" id="estimateOutputPdf">PDF</button></div></div>
  <p role="alert"></p><div data-estimate-document></div>`;
}

function sync(){
  const route=identity();if(!route)return;
  const outputMode=new URL(location.href).searchParams.get('estimateOutput')==='1';
  if(outputMode){if(!document.querySelector('#estimateOutputPdf'))renderOutput(route);return;}
  if(document.querySelector('#estimateOutputLaunch'))return;
  const actions=document.querySelector('.page-heading > .button-row');if(!actions)return;
  const button=document.createElement('button');button.type='button';button.className='button';button.id='estimateOutputLaunch';button.textContent='見積出力';
  button.addEventListener('click',()=>{const url=new URL(location.href);url.searchParams.set('estimateOutput','1');history.pushState({},'',url);renderOutput(route);});
  actions.prepend(button);
}

new MutationObserver(()=>queueMicrotask(sync)).observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener('popstate',()=>queueMicrotask(sync));queueMicrotask(sync);
