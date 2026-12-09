'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const go=require('../web/uzayx/turan/go4-evidence.js');
const time='2026-12-10T04:00:00Z',now=Date.parse(time),sha='a'.repeat(40);
const common={eligible_records:3,matched_count:2,excluded_count:1,modeled_totals_usdt:{ORIGINAL:-2,INVERSE:1,WAIT:0,NO_TRADE:0},utc_day_clusters:1,auto_promote:false,portfolio_return:false};
const strategy={id:'T001',strategy_version:'v2',rules_hash:'hash',paper_realized_usdt:-3,paper_unrealized_usdt:null};
const core={source_scan_id:'s',generated_at_utc:time,no_real_orders:true,research_only:true,
 experiments:{scan_id:'s',no_real_orders:true,separate_from_shared_cash:true,paired_results:{cohorts:[{strategy_id:'T001',strategy_version:'v2',rules_hash:'hash',exchange:'OKX',contract_type:'USDT-SWAP',experiment_policy:'T-vNext-CHALLENGER-equal-conditions-v1',four_arm_common:common}],independent_cohorts:[{four_arm_common:common}],independent_experiment_count:3}},
 paper_evidence:{scan_id:'s',no_real_orders:true,reconciled:true,open_marks_complete:false,stale_open_count:2},
 learning_quality:{strict_prospective:{paired_count:0,model_mae_pct:null,auto_promote:false}}};
const manifest={scan_id:'s',finished_at_utc:time,publication_valid:true,no_real_orders:true};
const health={publication_scan_id:'s',last_scan_id:'different',updated_at:time,status:'OK'};
const m=()=>go.model(core,manifest,health,sha,now);
test('same immutable scan freshness, wrong scan and old data fail current status',()=>{
 assert.equal(m().fresh.fresh,true);
 assert.equal(go.model(core,{...manifest,scan_id:'bad'},health,sha,now).available,false);
 assert.equal(go.model(core,manifest,health,null,now).available,false);
 assert.equal(go.model(core,manifest,{...health,publication_scan_id:null},sha,now).fresh.fresh,false);
 assert.equal(go.model(core,manifest,health,sha,now+26*60000).fresh.fresh,false);
 assert.equal(go.model(core,manifest,health,sha,now-10*60000).fresh.fresh,false);
});
test('four arms require common denominator, zero no-trade, and no unknown substitution',()=>{
 assert.equal(go.common(common).n,2);
 assert.equal(go.common({...common,excluded_count:0}),null);
 assert.equal(go.common({...common,modeled_totals_usdt:{...common.modeled_totals_usdt,WAIT:null}}),null);
 assert.equal(go.common({...common,modeled_totals_usdt:{...common.modeled_totals_usdt,NO_TRADE:1}}),null);
 assert.equal(go.common({...common,matched_count:0,excluded_count:3}).values,null);
});
test('strategy exact hash version domain, legacy exclusion, null cash',()=>{
 assert.equal(go.strategy(m(),strategy).common.n,2);
 assert.equal(go.strategy(m(),{...strategy,rules_hash:'different'}).common,null);
 assert.equal(go.strategy(m(),{...strategy,id:'L001'}),null);
 assert.equal(go.strategy(m(),strategy).floating,null);
 assert.match(go.strategyHTML(m(),strategy),/Orijinal/);
});
test('missing GO3 fields and stale marks explicitly labeled',()=>{
 const s=go.summaryHTML(m());
 assert.match(s,/2 eski fiyat/);assert.match(s,/henüz yayımlanmadı/);
 assert.match(s,/Ölçülmedi/);
 assert.equal(m().dedupMatched,2);
 assert.equal(go.model({...core,experiments:{...core.experiments,scan_id:'bad'}},manifest,health,sha,now).available,false);
});
