/* GO4: descriptive TURAN research evidence. No order or account mutation. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TuranGO4=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const finite=v=>typeof v==='number'&&Number.isFinite(v);
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  const arms=['ORIGINAL','INVERSE','WAIT','NO_TRADE'];
  const labels={ORIGINAL:'Orijinal',INVERSE:'Ters yön',WAIT:'Bekle',NO_TRADE:'İşlem yok'};
  const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=(v,n=0)=>finite(v)?v.toLocaleString('tr-TR',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
  const money=v=>finite(v)?(v>0?'+':'')+fmt(v,2)+' USDT':'Ölçülmedi';
  const clock=v=>Number.isFinite(Date.parse(v||''))?new Date(v).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'short',timeStyle:'short'}):'—';
  function freshness(core,manifest,health,sha,now=Date.now()){
    const pinned=/^[a-f0-9]{40}$/.test(sha||'');
    const aligned=Boolean(pinned&&core?.source_scan_id&&manifest?.scan_id===core.source_scan_id&&manifest.publication_valid===true&&manifest.no_real_orders===true);
    const dates=[core?.generated_at_utc,manifest?.finished_at_utc,health?.updated_at].map(x=>Date.parse(x||''));
    const ages=dates.map(x=>Number.isFinite(x)?(now-x)/60000:null);
    const healthAligned=Boolean(aligned&&health?.publication_scan_id===core.source_scan_id&&['OK','DEGRADED_SCHEDULE_GAP'].includes(health.status));
    const fresh=aligned&&healthAligned&&ages.every(x=>x!==null&&x>=-2&&x<=25);
    return {aligned,healthAligned,fresh,age:ages[1],coreAge:ages[0],healthAge:ages[2],state:!aligned?'UNVERIFIED':fresh?'FRESH':'ARCHIVE_OR_STALE'};
  }
  function common(q){
    if(!q||q.auto_promote!==false||q.portfolio_return!==false||!count(q.eligible_records)||!count(q.matched_count)||!count(q.excluded_count)||q.matched_count+q.excluded_count!==q.eligible_records)return null;
    const values=q.modeled_totals_usdt||{};
    if(q.matched_count>0&&(!arms.every(k=>finite(values[k]))||values.NO_TRADE!==0))return null;
    return {n:q.matched_count,eligible:q.eligible_records,excluded:q.excluded_count,values:q.matched_count?values:null,days:count(q.utc_day_clusters)?q.utc_day_clusters:null,coverage:q.eligible_records?100*q.matched_count/q.eligible_records:null};
  }
  function model(core,manifest,health,sha,now=Date.now()){
    const fresh=freshness(core,manifest,health,sha,now);
    const e=core?.experiments;
    if(!fresh.aligned||core?.no_real_orders!==true||core?.research_only!==true||e?.scan_id!==core.source_scan_id||e?.no_real_orders!==true||e?.separate_from_shared_cash!==true)return {fresh,available:false};
    const paired=e.paired_results||{}, cap=e.capacity_audit, hold=e.forward_holdout, q=core.learning_quality?.strict_prospective;
    const dedup=Array.isArray(paired.independent_cohorts)?paired.independent_cohorts.map(x=>common(x.four_arm_common)):null;
    const dedupMatched=dedup?.length&&dedup.every(Boolean)?dedup.reduce((n,x)=>n+x.n,0):null;
    const cash=core.paper_evidence;
    const safeCash=cash?.scan_id===core.source_scan_id&&cash.no_real_orders===true&&cash.reconciled===true?cash:null;
    const capOK=cap?.schema==='turan.capacity.audit.v1'&&cap.no_cash_pnl_mixing===true&&cap.auto_promote===false&&count(cap.experiment_count)&&count(cap.matched_primary_tickets)&&cap.matched_primary_tickets<=cap.experiment_count&&Object.values(cap.status_counts||{}).every(count)&&Object.values(cap.status_counts||{}).reduce((a,b)=>a+b,0)===cap.experiment_count;
    const holdOK=hold?.policy==='GO3_FIXED_FOUR_ARM_HOLDOUT_V1'&&hold.auto_promote===false&&hold.profit_verified===false;
    return {fresh,available:true,e,paired,dedupMatched,cash:safeCash,capacity:capOK?cap:null,holdout:holdOK?hold:null,strict:q?.auto_promote===false?q:null,quality:core.learning_quality};
  }
  function strategy(m,s){
    if(!m?.available||!/^T(?:00[1-9]|0[1-9][0-9]|1[0-9]{2}|200)$/.test(s.id||''))return null;
    const exact=(m.paired.cohorts||[]).filter(x=>x.strategy_id===s.id&&x.strategy_version===s.strategy_version&&x.rules_hash===s.rules_hash&&x.exchange==='OKX'&&x.contract_type==='USDT-SWAP'&&x.experiment_policy==='T-vNext-CHALLENGER-equal-conditions-v1');
    const hold=m.holdout?.by_strategy?.find(x=>x.strategy_id===s.id&&x.strategy_version===s.strategy_version&&x.rules_hash===s.rules_hash);
    return {common:exact.length===1?common(exact[0].four_arm_common):null,hold:hold?{state:hold.state,common:common(hold)}:null,
      capacity:m.capacity?.by_strategy?.find(x=>x.strategy_id===s.id)?.counts||null,
      realized:m.cash&&finite(s.paper_realized_usdt)?s.paper_realized_usdt:null, floating:m.cash&&finite(s.paper_unrealized_usdt)?s.paper_unrealized_usdt:null};
  }
  const fact=(k,v)=>'<div class="go4-fact"><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>';
  const grid=html=>'<div class="go4-grid">'+html+'</div>';
  const note=t=>'<p class="go4-note">'+esc(t)+'</p>';
  function armHTML(a){
    if(!a)return note('Dört kollu ortak örneklem bu sürümde yayımlanmadı.');
    return note(fmt(a.n)+' / '+fmt(a.eligible)+' ortak deney · '+fmt(a.excluded)+' hariç · '+fmt(a.coverage,1)+'% kapsam · '+fmt(a.days)+' UTC gün kümesi')+
      grid(arms.map(k=>fact(labels[k],a.values?money(a.values[k]):'Ölçülmedi')).join(''));
  }
  function capHTML(c){
    return c?grid(fact('Dolmuş',fmt(c.FILLED??0))+fact('Kapasite / risk engeli',fmt(c.CAPACITY_BLOCKED??0))+fact('Diğer dolmamış',fmt(c.OTHER_UNFILLED??0))+fact('Kesin eşleşme yok',fmt(c.NO_EXACT_PRIMARY_TICKET??0))+fact('Belirsiz bilet',fmt(c.AMBIGUOUS_TICKET??0))):note('Kesin bilet eşleştirmesi henüz yayımlanmadı.');
  }
  function summaryHTML(m){
    if(!m?.available)return note('Aynı taramadan doğrulanmış GO3 öğrenme verisi yok. Sonuç üretilmedi.');
    const e=m.e,p=m.paired,h=m.holdout,c=m.cash,q=m.strict,cap=m.capacity;
    const stale=c?.open_marks_complete===true?'Tüm açık değerlemeler doğrulandı':c?.open_marks_complete===false?fmt(c.stale_open_count)+' eski fiyatlı açık pozisyon':'Açık fiyat kalitesi raporlanmadı';
    return '<div class="go4-state '+(m.fresh.fresh?'go4-fresh':'go4-stale')+'">'+esc(m.fresh.fresh?'Güncel tarama':'Arşiv / gecikmiş veya sağlık kimliği doğrulanmadı')+' · Kaynak yaşı '+esc(fmt(m.fresh.age,1))+' dk</div>'+
      '<h4>Deney kanıtı</h4>'+grid(fact('Ham kayıt',fmt(e.raw_experiment_record_count??p.raw_experiment_records))+fact('Tekilleştirilmiş',fmt(p.independent_experiment_count))+fact('Eşdeğer tekrar',fmt(p.duplicate_equivalent_records))+fact('Ortak dört kol',fmt(m.dedupMatched))+fact('Çelişkili eşdeğer',fmt(p.conflicting_equivalent_events)))+
      note('Tekilleştirme istatistiksel bağımsızlık değildir. Deney getirileri ortak kasaya eklenmez.')+
      '<h4>Sanal kasa · ayrı muhasebe</h4>'+(c?grid(fact('Kasa değeri',money(c.equity_usdt))+fact('Gerçekleşmiş',money(c.realized_usdt))+fact('Açık PnL',money(c.unrealized_usdt))+fact('Açık fiyat durumu',stale)):note('Aynı taramadan mutabakatlı sanal kasa yok.'))+
      '<h4>Kapasite seçilimi · bütün kayıtlı sürümler</h4>'+ (cap?note(fmt(cap.matched_primary_tickets)+' kesin bilet / '+fmt(cap.experiment_count)+' deney'): '')+capHTML(cap?.status_counts)+note('Eşleşmeyen kayıt engelli sayılmaz. Bu dağılım nedensel kanıt değildir.')+
      '<h4>İleri tahmin kalitesi</h4>'+(q?grid(fact('Geçerli zaman sıralı çift',fmt(q.paired_count))+fact('Hariç / doğrulanmamış',fmt(q.excluded_or_unverified_count))+fact('Model MAE',finite(q.model_mae_pct)?fmt(q.model_mae_pct,3)+'%':'Ölçülmedi')+fact('Sıfır MAE',finite(q.zero_baseline_mae_pct)?fmt(q.zero_baseline_mae_pct,3)+'%':'Ölçülmedi')+fact('Referansa göre beceri',finite(q.mae_skill_pct)?fmt(q.mae_skill_pct,2)+'%':'Ölçülmedi')):note('Sıkı ileri tahmin ölçümü henüz yayımlanmadı.'))+
      (m.quality?.exclusion_reasons?note(Object.entries(m.quality.exclusion_reasons).map(([k,v])=>({'NO_VALID_CLOSED_LABEL':'Geçerli kapanış yok','NO_VALID_FORECAST':'Geçerli tahmin yok','PENDING_OUTCOME':'Bekleyen sonuç'}[k]||k)+': '+fmt(v)).join(' · ')):'')+
      '<h4>Sabit ileri doğrulama · geçmişten ayrı</h4>'+(h?note((({NOT_STARTED:'Başlamadı',COLLECTING:'Veri birikiyor',REVIEW_ONLY:'İnceleme dönemi'}[h.state])||h.state)+' · '+clock(h.window_start_utc)+' – '+clock(h.window_end_exclusive_utc)+' TSİ (bitiş hariç) · '+fmt(h.frozen_rule_count)+' sabit kural · '+fmt(h.maturity_hours)+' saat olgunlaşma')+armHTML(common(h.common_sample)):note('Yeni ileri doğrulama raporu henüz yayımlanmadı.'))+
      note('Otomatik terfi kapalı. Tam net ekonomik PnL ve bağımsız kârlılık kanıtlanmadı.');
  }
  function strategyHTML(m,s){
    const r=strategy(m,s);if(!r)return '';
    return '<details class="go4-strategy"><summary>Ortak dört kol · kasa · ileri doğrulama</summary>'+
      armHTML(r.common)+grid(fact('Sanal gerçekleşmiş PnL',money(r.realized))+fact('Sanal açık PnL',money(r.floating)))+
      '<h4>Kapasite · tüm sürümler</h4>'+capHTML(r.capacity)+
      '<h4>Yeni sabit dönem</h4>'+(r.hold?note(({NOT_STARTED:'Başlamadı',COLLECTING:'Veri birikiyor',REVIEW_ONLY:'İnceleme',RULE_CHANGED_REVIEW_ONLY:'Kural değişti, yalnız inceleme'}[r.hold.state])||r.hold.state)+armHTML(r.hold.common):note('Bu sabit sürüm için ileri rapor yok.'))+
      note('Tutarlar model sonucudur; kâr kanıtı değildir.')+'</details>';
  }
  return {freshness,common,model,strategy,summaryHTML,strategyHTML};
});
