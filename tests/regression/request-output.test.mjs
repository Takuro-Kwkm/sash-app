import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const read=name=>JSON.parse(readFileSync(name,'utf8'))
const release=read('contracts/production/release-profiles/request-output-20261228.v1.json')
const sample=read('tests/regression/approved-request-sample.json')
const config=release.application_ui_release

test('Release files match the approved output and connection',()=>{
  const files=read('contracts/production/request-output-20261228/approved-files.json')
  for(const [name,entry] of Object.entries(files)){
    assert.equal(entry.sha256,release.publication_policy.protected_files[name])
  }
  for(const [name,hash] of Object.entries({...release.native_files,...release.publication_policy.protected_files})){
    assert.equal(createHash('sha256').update(readFileSync(name)).digest('hex'),hash,name)
  }
})

test('The output uses its own registered scope and preserves the production destination',()=>{
  const source=read('contracts/production/release-profile.v1.json')
  const lifecycle=read(release.lifecycle.configuration)
  assert.deepEqual(release.destination,source.destination)
  assert.deepEqual(release.lifecycle.storage_destination,source.lifecycle.storage_destination)
  assert.equal(lifecycle.connections[0].scope,config.scope)
  assert.equal(lifecycle.connections[0].product_id,config.application_id)
  assert.equal(config.product_fact_mutation_allowed,false)
  assert.equal(config.qa_history_reset,false)
  assert.deepEqual(release.mandatory_approvals,['UI','Output','Release'])
  assert.equal(release.publication_policy.auto_assign_custom_domains,false)
  assert.deepEqual(release.publication_policy.allowed_merge_differences,[])
})

import {createEstimateOutputModel,authoredRequestFields} from '../../src/estimate-output/model.mjs'
import {requestFromModel} from '../../src/estimate-output/request-model.mjs'
import {createEstimateXlsxBytes} from '../../src/estimate-output/xlsx-renderer.mjs'
const {projects,estimates,openings}=sample.db
const model=createEstimateOutputModel({project:projects[0],estimate:estimates[0],openings})
test('Only authored requests enter the request-form column',()=>{
  const s=Buffer.from(createEstimateXlsxBytes(model,{requestForm:true})).toString()
  for(const note of sample.own)assert.equal(s.split(note).length,2)
  assert.doesNotMatch(s,/確認事項|自動確認テスト|要確認/)
  assert.deepEqual(authoredRequestFields({issues:[{kind:'SYSTEM',message:'automatic'}]}),[])
})
test('Printed opening counts, photos and selected finishes survive',()=>{
  const doc=requestFromModel(model)
  assert.equal(doc.stats[1][1],'4')
  assert.equal(doc.lines.filter(l=>l.photo).length,sample.photos)
  assert.equal(doc.lines.flatMap(l=>l.palette).length,sample.colors)
  const text=JSON.stringify(doc.lines.map(l=>l.specs))
  for(const note of sample.own)assert.ok(text.includes(note))
  assert.doesNotMatch(text,/自動確認テスト|確認事項/)
})
