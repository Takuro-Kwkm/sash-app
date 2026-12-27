import {makeRequest} from './request-sheet.mjs'
import {authoredRequestFields,outputStateLabel} from './model.mjs'

// The existing model already separates the estimate from site-work fields.
export function requestFromModel(model) {
  const {project,estimate}=model
  return makeRequest('sash',{
    ...project,name:project.project_name,quoteName:estimate.estimate_title,
    no:estimate.estimate_no,revision:estimate.revision_no,due_date:estimate.due_date
  },model.rows.map(row=>{
    const fields=row.display_summary.map(v=>[v.label||'仕様',v.value])
    if(row.size&&!fields.some(([,v])=>v===row.size))fields.unshift(['寸法',row.size])
    if(row.opening_type&&!fields.some(([k])=>k==='窓種類'))fields.unshift(['窓種類',row.opening_type])
    if(row.product_variant&&!fields.some(([,v])=>v===row.product_variant))fields.push(['商品仕様',row.product_variant])
    fields.push(...authoredRequestFields(row))
    if(!row.display_summary.length&&row.major_specifications)fields.push(['主要仕様',row.major_specifications])
    const invalid=['INCOMPLETE','INVALID'].includes(row.state)
    const title=[row.series,row.opening_type||row.product_variant].filter(Boolean).join(' ')
    return {no:row.opening_no,title:title||'商品未選択',maker:row.manufacturer,group:row.series,
      location:[row.floor,row.room_name,row.location].filter(Boolean).join(' '),
      qty:Number.isFinite(row.request_quantity)?row.request_quantity:null,fields,price:row.price,
      audit:row.audit,state:outputStateLabel(row.state),blocked:invalid}
  }))
}
