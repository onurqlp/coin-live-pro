'use strict';
/* UzayX Read-Only Terminal v1: no exchange order methods, no generated prices. */
(() => {
  const $ = id => document.getElementById(id);
  // Pin data to one immutable GitHub commit; Pages content may be stale when data commits use [skip ci].
  const OWNER_REPO='onurqlp/coin-live-pro';
  let sourceCommit=null,sourceError=null;
  async function currentHead() {
    const payload=await getJson('https://api.github.com/repos/'+OWNER_REPO+'/commits/main');
    if(!/^[a-f0-9]{40}$/.test(payload?.sha||''))throw Error('INVALID_HEAD_SHA');
    return payload.sha;
  }
  function dataUrl(filename) {
    const root=sourceCommit
      ? 'https://raw.githubusercontent.com/'+OWNER_REPO+'/'+sourceCommit+'/web/data/'
      : 'https://raw.githubusercontent.com/'+OWNER_REPO+'/main/web/data/';
    return root+filename+(sourceCommit?'':'?ts='+Date.now());
  }
  const FILES = {
    manifest: 'v4-manifest.json', health: 'health.json', radar: 'v4-radar.json',
    paper: 'v4-paper.json', spark: 'v4-spark-paper.json', early: 'v4-early.json',
    review: 'v4-spark-review.json', ops: 'ops-report.json', diary: 'uzayx-lessons-history.json',
    research: 'uzayx-research.json', strategyBank: 'uzayx-strategy-bank.json', pnl: 'uzayx-pnl-report.json'
  };
  const MAKINE = 'https://raw.githubusercontent.com/onurqlp/makine-core/main/site/data/support.json';
  let db = {}, faults = [], mode = 'ALL', stage = 'ALL', search = '';
  let lastCheckedAt=null,publishedValidity=null;
  const num = (v, digits=2) => Number.isFinite(Number(v)) && v!==null && v!=='' ? Number(v).toLocaleString('tr-TR',{minimumFractionDigits:digits,maximumFractionDigits:digits}) : '—';
  const usd = (v,d=2) => v===null||v===undefined||!Number.isFinite(Number(v)) ? '—' : num(v,d)+' USDT';
  const str = v => v===null||v===undefined?'—':String(v);
  const el = (tag,cl,content) => {const n=document.createElement(tag);if(cl)n.className=cl;if(content!==undefined)n.textContent=String(content);return n;};
  const clear = node => {node.replaceChildren();return node;};
  const set = (id,v) => {const n=$(id);if(n)n.textContent=v;};
  const time = s => {const d=new Date(s||'');return Number.isFinite(+d)?d.toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';};
  const dateTime = s => {const d=new Date(s||'');return Number.isFinite(+d)?d.toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';};
  const age = s => {const t=Date.parse(s||'');return Number.isFinite(t)?Math.round((Date.now()-t)/60000):null;};
  const ageLabel=s=>{const n=age(s);return n===null?'Bilinmiyor':n<0?'Saat farkı':n<2?'Şimdi':n<60?n+' dk':Math.floor(n/60)+' sa';};
  function go(tab) {
    document.querySelectorAll('.tab').forEach(b=>{const on=b.dataset.tab===tab;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    document.querySelectorAll('.workspace').forEach(p=>p.classList.toggle('active',p.id===tab));
    if(location.hash!=='#'+tab)history.replaceState(null,'','#'+tab);
    const anchor=window.innerWidth<=760?document.getElementById(tab):document.querySelector('.tabs');
    if(anchor)window.scrollTo({top:Math.max(0,anchor.getBoundingClientRect().top+scrollY-12),behavior:'auto'});
    window.dispatchEvent(new CustomEvent('uzayx:tab',{detail:{tab}}));
  }
  function row(title,value){const n=el('div','system-row');n.append(el('span','',title),el('b','',value));return n;}
  function readableStage(code) {
    return ({WATCH:'İzle',MOTION:'Hareket gözlemi',SPOTLIGHT:'Öne çıkan',ARCHIVED:'Geçmiş'})[code] || 'İzleniyor';
  }
  const strategyLabels={TREND_BREAKOUT:'Trend kırılması',VOLUME_EXPANSION:'Hacim artışı',BREAKOUT_RETEST:'Kırılım sonrası test',REVERSAL_SETUP:'Yön değişimi',VOLATILITY_SQUEEZE:'Sıkışma',OI_FUNDING_PRESSURE:'Vadeli piyasa baskısı',SHORT_BREAKDOWN:'Düşüş kırılması'};
  function candidateCard(p) {
    const n=el('article','coin-card'), head=el('div','coin-title');
    const isEligible=p.paper_entry_state==='ELIGIBLE'||p.paper_entry_state==='ENTRY_ELIGIBLE';
    const badge=el('span','readiness '+(isEligible?'readiness-ready':'readiness-wait'),isEligible?'Araştırma koşulları oluştu':'Giriş teyidi yok');
    head.append(el('strong','',str(p.symbol)),el('span','side '+(p.side==='SHORT'?'short':''),str(p.side)),badge);
    n.append(head);
    const status=el('p','coin-reason',readableStage(p.lifecycle_stage)+' · '+str(p.strategy_id||strategyLabels[p.strategy_id]||'Strateji gözlemi')+' · '+(p.confirmation_state==='WAIT_4H_CLOSE'?'4 saatlik kapanış bekleniyor':'Teyit bekleniyor'));
    n.append(status);
    const meta=el('div','coin-main');
    [['Piyasa fiyatı (OKX)',num(p.price,6)],['Stop seviyesi (senaryo)',num(p.stop,6)]].forEach(([a,b])=>{
      let cell=el('div');cell.append(el('small','',a),el('b','',b));meta.append(cell);
    });
    n.append(meta);
    const details=el('details','coin-more');const summary=el('summary','','Hedefler ve ayrıntılar');
    details.append(summary);
    const targets=Array.isArray(p.targets)?p.targets.slice(0,3).map((v,i)=>'Hedef '+(i+1)+': '+num(v,6)).join(' · '):'Hedef belirtilmemiş';
    details.append(el('p','',targets));
    details.append(el('p','', 'RSI 4H: '+num(p.metrics?.['4h_rsi'],2)+' · MACD 4H: '+num(p.metrics?.['4h_macd_signed'],3)+' · Hacim: '+num(p.metrics?.['4h_relative_volume'],2)+'x'));
    details.append(el('p','', 'Araştırma puanı: '+num(p.score,0)+' · Bu bir kazanma olasılığı değildir.'));
    details.append(el('p','', 'Son değerlendirme: '+time(p.last_evaluated_at)+' · '+str(p.review_state)));
    n.append(details);
    const actions=el('div','coin-actions');
    const graph=el('button','secondary tiny-action','Grafiği aç ↗');
    graph.type='button';
    graph.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('uzayx:open-chart',{detail:{candidate:p}})));
    actions.append(graph);
    n.append(actions);
    return n;
  }
  function currentGroups(){
    return window.UzayXWatchdesk?.buildGroups(db,sourceCommit)||
      {valid:false,groups:{MOTION:[],WATCH:[],SPARK:[]}};
  }
  const candidates=()=>{const g=currentGroups().groups;return [].concat(g.MOTION||[],g.WATCH||[],g.SPARK||[]);};
  function renderTop() {
    const a=clear($('top-candidates')),radar=db.radar||{},manifest=db.manifest||{},review=db.review||{};
    const c=candidates().sort((x,y)=>(Number(y.score)||0)-(Number(x.score)||0));
    // The former top-three cards were retired. The new watchdesk owns the visible list.
    if(!c.length)a.append(el('div','empty','Yeni teyitli parite bekleniyor.'));
    else a.append(el('span','',c.length+' güncel gözlem izleme listesinde.'));

    set('m-pairs',num(manifest.candidate_counts?.market_pairs,0));
    set('m-watch',num(currentGroups().groups.WATCH.length,0));
    const ready=c.filter(p=>p.paper_entry_state==='ELIGIBLE'||p.paper_entry_state==='ENTRY_ELIGIBLE').length;
    set('m-ready',num(ready,0));
    set('m-age',ageLabel(manifest.finished_at_utc));
    set('snapshot-time','Son tarama: '+time(manifest.finished_at_utc));
    set('radar-age','Veri: '+ageLabel(manifest.finished_at_utc));
    const area=clear($('stage-grid'));
    [['İzlenen',currentGroups().groups.WATCH.length],['Hareketlenen',currentGroups().groups.MOTION.length],['Kıvılcım',currentGroups().groups.SPARK.length]].forEach(([name,qty])=>{
      const x=el('div');x.append(el('small','',name),el('b','',num(qty,0)));area.append(x);
    });
    const fresh=age(manifest.finished_at_utc);
    const valid=manifest.publication_valid===true&&!faults.includes('SCAN_ID_MISMATCH')&&sourceCommit!==null;
    const dataGood=valid&&currentGroups().valid;
    const healthOk=db.health?.status==='OK';
    if(!dataGood){a.replaceChildren(el('div','empty','Kaynak güncel veya tutarlı değil; yeni fırsat listesi gösterilmiyor.'));}
    set('overall-status',!dataGood?'VERİ UYARISI':healthOk?'GÜNCEL':'TARAMA UYARISI');
    $('overall-status').className='chip '+(dataGood&&healthOk?'':'amber');
    set('decision',!dataGood?'Önce veriyi kontrol et':ready?'Koşulları kontrol edilecek parite var':'Şu an giriş teyidi yok');
    set('decision-detail',!dataGood
      ?'Veri eksik, zaman aşımına uğramış veya farklı taramalardan geliyor. Bu ekrana bakarak işlem açmayın.'
      :ready?'Bu bir işlem emri değildir. Binance sözleşmesini, anlık fiyatı ve riski kendiniz doğrulayın.'
      :healthOk?'Takip listesi mevcut ama giriş koşullarını sağlayan parite yok. Şimdilik izlemeye devam edin.'
      :'Takip listesi mevcut; ancak otomatik tarama takviminde aksama algılandı. Emir öncesinde yeni tarama teyidi bekleyin.');
    const c0=review.cohorts?.['TÜMÜ'];
    if(c0){
      set('today-learn',usd(c0.realized_total_usdt));
      set('learn-desc',num(c0.closed,0)+' kapanan sanal denemenin toplam kohort sonucu. Ana kasa bakiyesi değildir.');
    }else{
      set('today-learn','—');
      set('learn-desc','Kapanan işlem raporu henüz doğrulanmadı.');
    }
  }
  function renderRadar() {
    const list=clear($('radar-list'));let all=candidates();
    const wanted=all.filter(p=>(mode==='ALL'||p.side===mode) &&
      (stage==='ALL'||(p.lifecycle_stage||p.stage)===stage||(stage==='SPOTLIGHT'&&p.kind==='SPARK')) &&
      (!search||String(p.symbol||'').toUpperCase().includes(search)||String(p.strategy_id||'').toUpperCase().includes(search)));
    wanted.sort((a,b)=>(Number(b.score)||0)-(Number(a.score)||0)).slice(0,40).forEach(p=>list.append(candidateCard(p)));
    if(!wanted.length)list.append(el('div','empty','Bu filtrede onaylı gözlem yok. Filtreleri değiştirebilirsin.'));
    set('radar-count',wanted.length+' aday listelendi · ilk 40 kayıt gösteriliyor · gerçek emir yok');
  }
  function renderLearn(){
    const r=db.review||{},c=r.cohorts||{},all=c['TÜMÜ'];
    set('learn-net',all?usd(all.realized_total_usdt):'—');
    set('learn-rate',all?.closed?num(all.positive/all.closed*100,1)+'%':'—');
    const records=db.diary?.records;
    const archive=Array.isArray(records)&&records.length
      ? 'Günlük arşiv: '+records.length+' ayrı UTC günü · son kayıt: '+str(records.at(-1)?.day_utc)
      : 'Günlük kayıt arşivi hazır; yeni rapor bekleniyor.';
    const bank=db.strategyBank||{},states=bank.state_counts||{};
    const strategyStatus=bank.registry_count===200
      ? 'TURAN 200: '+num(states.IMPLEMENTED_FORWARD_PAPER,0)+' ileri paper · '+num(states.BLOCKED_REQUIRED_EVIDENCE,0)+' kanıt bekliyor · '+num(states.IMPLEMENTED_CONTROL,0)+' kontrol. Katalog, kâr kanıtı değildir.'
      : 'TURAN strateji kataloğu doğrulanamadı.';
    set('learn-trend',archive+' · '+strategyStatus);
    const lessonBox=clear($('lessons'));
    const lessons=window.UzayXLessonEngine?.analyze(db.review,db.spark);
    if(!lessons?.hypotheses?.length)lessonBox.append(el('div','','Yeterli incelenebilir geçmiş yok. Yeni kapanışlar bekleniyor.'));
    else lessons.hypotheses.slice(0,5).forEach(h=>{
      const item=el('div');
      item.append(el('b','',h.id.replaceAll('_',' ')+' · '+num(h.closed,0)+' kapanış · '+usd(h.mean,4)+' / işlem'));
      item.append(el('small','',h.originalState==='NEGATIVE_OBSERVED'
        ? 'Özgün kuralda negatif gözlem. Ters strateji ve işlem yapmama alternatifleri bağımsız test gerektiriyor.'
        : 'Özgün kuralda kârlılık kanıtı yok; yeni dönem verisinde yeniden karşılaştırılacak.'));
      lessonBox.append(item);
    });
    const keys=['TÜMÜ','GELDI_OTOMATIK_GIRIS','LONG','SHORT','AŞAMA_1','AŞAMA_2','AŞAMA_3','RSI_4H_50_70','RSI_4H_30_50','BB_4H_SIKIŞMA'];
    const grid=clear($('cohort-table'));
    if(!all){grid.append(el('p','muted','Kohort raporu okunamadı. Öğrenme sonucu gösterilmiyor.'));return;}
    const header=el('div','cohort');
    header.append(el('b','','Grup'),el('b','','Kapanan'),el('b','','Pozitif pay'),el('b','value','Net PnL'));
    grid.append(header);
    keys.forEach(k=>{const x=c[k];if(!x)return;const n=el('div','cohort');
      const title=el('div','name',k.replaceAll('_',' '));title.append(el('small','','Ek inceleme sürüyor'));
      const amount=el('span','value',num(x.closed,0));
      const rate=el('div','rate');const r=x.closed?100*(x.positive||0)/x.closed:0;
      rate.append(el('span','',x.closed?num(r,1)+'%':'—'));
      const meter=el('div','meter');const fill=el('span');fill.style.width=Math.max(0,Math.min(100,r))+'%';meter.append(fill);rate.append(meter);
      n.append(title,amount,rate,el('span','value '+(Number(x.realized_total_usdt)<0?'negative':'positive'),usd(x.realized_total_usdt)));
      grid.append(n);
    });
  }
  function renderFunds() {
    const p=db.paper||{},s=db.spark||{},c=s.summary||{};
    set('strict-balance',usd(p.equity_usdt));
    set('strict-info','Başlangıç '+usd(p.starting_balance_usdt)+' · Gerçekleşen '+usd(p.realized_pnl_usdt)+' · Açık işlem '+num(p.open_positions?.length,0)+' · Fonlama '+str(p.funding_state));
    set('spark-balance',usd(c.virtual_equity_usdt));
    const cohort=db.review?.cohorts?.['TÜMÜ'];
    const closedNet=Number(cohort?.realized_total_usdt),accountNet=Number(c.realized_net_usdt);
    const partialNet=Number.isFinite(closedNet)&&Number.isFinite(accountNet)?accountNet-closedNet:null;
    set('spark-info',num(c.counts?.CLOSED,0)+' kapanan · '+num(c.counts?.OPEN,0)+' açık · Paper toplam realize '+usd(c.realized_net_usdt)+' · Tam kapanan kohort '+usd(closedNet)+' · Açık bilet kısmi çıkışları '+usd(partialNet)+' · deneysel, kâr kanıtı değil');
  }
  function renderLeverage() {
    const lev=Number($('leverage').value),capital=100,notional=capital*lev,roundTrip=2*(0.0006+0.0003)*notional;
    set('levlabel',lev+'x');set('lev-win','+'+usd(notional*0.01-roundTrip));
    set('lev-loss',usd(-notional*0.01-roundTrip));
  }
  function renderResearch() {
    const modules=db.support?.modules||[];
    set('research-time','Kaynak: '+time(db.support?.generated_at_utc));
    const grid=clear($('module-grid'));
    if(!modules.length){grid.append(el('div','empty','MAKİNE destek verisi ulaşılamıyor; modüller doğrulanmadan değerlendirme yapılmaz.'));return;}
    modules.forEach(m=>{
      const card=el('article','module');card.append(el('span','id',str(m.id)),el('h3','',str(m.name||m.title)));
      const state=str(m.state||m.strategy_state);
      card.append(el('span','chip '+(state==='OBSERVING'?'':'amber'),state),el('p','',str(m.blocker||m.purpose||'Kaynak denetleniyor')));
      grid.append(card);
    });
    set('module-source','Kaynak: makine-core / site/data/support.json · '+str(db.support?.state)+' · yeni emir yok');
  }
  function renderSystem(){
    const n=clear($('system-rows'));const m=db.manifest||{},h=db.health||{},p=db.paper||{},sp=db.spark||{};
    [['Ürün kimliği','UzayX · Piyasa Terminali'],
     ['Kaynak taraması',str(m.scan_id)],
     ['Kaynak commit',sourceCommit||'Doğrulanamadı; en güncel RAW kullanıldı'],
     ['Commit doğrulaması',sourceError?'Sınırlı: '+sourceError:'Sabit commit üzerinden okundu'],
     ['Piyasa kaynağı',str(m.provider)],
     ['Tarama tamamlanma (TR)',time(m.finished_at_utc)],
     ['Son sağlık kontrolü (TR)',time(h.updated_at)],
     ['Uygulama kontrol saati (TR)',lastCheckedAt?time(lastCheckedAt):'—'],
     ['Ekran kontrol aralığı','1 dakika (sayfa açıkken; yeni kayıt varsa yeniden yükler)'],
     ['Arka plan işletimi','Zamanlanmış tarama + gecikmede bağımsız sağlık gözcüsü'],
     ['Sağlık raporu',h.status==='DEGRADED_SCHEDULE_GAP'?'Tarama var; zamanlama aralığı kaçırıldı':h.status==='OK'?'Son tarama doğrulandı':str(h.status)],
     ['Veri doğrulaması',num(m.candidate_counts?.verified,0)+' / '+num(m.candidate_counts?.attempted,0)],
     ['Son tetikleyici',str(m.trigger)],
     ['Zamanlama geçmişi',num(h.observed_real_scheduled_runs,0)+' gözlenen zamanlanmış çalışma (geçmiş kanıt)'],
     ['Sanal kasa fonlama',str(p.funding_state)],
     ['Araştırma sürümü',str(db.review?.model_version)],
     ['Araştırma modülü',str(db.support?.state||'ULAŞILAMIYOR')],
     ['Gerçek emir',m.no_real_orders===true?'KAPALI':'DOĞRULANAMADI'],
     ['Kıvılcım sanal biletleri',num(sp.all_events_count,0)+' kayıt · '+num(sp.summary?.counts?.OPEN,0)+' açık · '+num(sp.summary?.counts?.WAITING_FUTURE_BAR,0)+' bekliyor'],
     ['Veri uyumu (erken kaynak)',db.early?.scan_id===m.scan_id?'Aynı tarama':'DOĞRULANAMADI'],
     ['Başarısız kaynak',faults.length?faults.join(', '):'Yok']].forEach(([a,b])=>n.append(row(a,b)));
  }
  async function getJson(path){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{const r=await fetch(path,{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);return await r.json();}finally{clearTimeout(timer);}
  }
  function renderConnection(){
    const stamp=age(db.manifest?.finished_at_utc);
    const healthy=currentGroups().valid&&db.health?.status==='OK'&&!faults.includes('SCAN_ID_MISMATCH');
    const failed=faults.includes('minute_check');
    set('connection',failed?'Bağlantı kontrol edilemedi':healthy?'Veri güncel':stamp===null?'Kaynak eksik':stamp>25?'Veri gecikmiş':'Kontrol gerekli');
    $('connection').className='status '+(healthy&&!failed?'ok':'bad');
  }
  function renderReleaseMeta(){
    const release=db.release||{},pnl=db.pnl||{},window48=pnl.rolling_48h;
    const releaseAt=release.production_deployed_at_utc||release.updated_at_utc;
    set('product-release',release.product_version&&Date.parse(releaseAt)
      ?release.product_version+' · '+dateTime(releaseAt)+' TSİ':'Doğrulanamadı');
    // Fail closed: mixed scans, unpinned HEAD, stale timestamps and unreconciled
    // paper balances cannot be presented as the latest 48-hour result.
    const manifest=db.manifest||{};
    const finished=Date.parse(manifest.finished_at_utc||'');
    const fresh=Number.isFinite(finished)&&Date.now()>=finished-120000&&Date.now()-finished<=25*60000;
    const pinned=/^[a-f0-9]{40}$/.test(sourceCommit||'');
    const aligned=Boolean(pinned&&fresh&&manifest.publication_valid===true&&
      manifest.no_real_orders===true&&pnl.scan_id===manifest.scan_id&&
      pnl.no_real_orders===true&&pnl.reconciled===true&&
      pnl.not_realized_exchange_pnl===true&&pnl.source_at_utc&&
      Math.abs(Date.parse(pnl.source_at_utc)-finished)<=120000);
    const validWindow=Boolean(window48&&typeof window48.realized_net_usdt==='number'&&
      Number.isFinite(window48.realized_net_usdt)&&Number.isInteger(window48.exit_count)&&
      window48.exit_count>=0&&Number.isInteger(window48.positive_exits)&&
      Number.isInteger(window48.negative_exits)&&window48.positive_exits>=0&&
      window48.negative_exits>=0&&window48.positive_exits+window48.negative_exits<=window48.exit_count&&
      window48.attribution_basis==='DESCRIPTIVE_ONLY'&&window48.causal_conclusion===false&&
      Number.isFinite(Date.parse(window48.to_utc||''))&&
      Math.abs(Date.parse(window48.to_utc)-finished)<=120000);
    if(!aligned||!validWindow){
      set('paper-48h','Henüz ölçülmedi');
      set('paper-48h-count','Güncel, aynı taramadan ve mutabakatlı 48 saatlik sanal kapanış doğrulanamadı');
      set('paper-48h-insight','Betimleyici gruplar; nedensel kök neden analizi değildir.');
      return;
    }
    const value=Number(window48.realized_net_usdt);
    set('paper-48h',(value>0?'+':'')+num(value,2)+' USDT · tahmini');
    set('paper-48h-count',num(window48.exit_count,0)+' kapanış · '+num(window48.positive_exits,0)+' artı / '+num(window48.negative_exits,0)+' eksi · '+dateTime(window48.from_utc)+'–'+dateTime(window48.to_utc)+' TSİ · gerçek emir yok');
    $('paper-48h').className=value<0?'negative':value>0?'positive':'';
    const worst=(rows)=>Array.isArray(rows)?rows.find(x=>Number(x.realized_net_usdt)<0):null;
    const format=(row)=>row?row.key+' ('+num(row.realized_net_usdt,2)+' USDT)':'negatif grup yok';
    const outside=(Array.isArray(window48.by_strategy)?window48.by_strategy:[]).find(x=>x.key==='UNATTRIBUTED');
    const strategyRows=Array.isArray(window48.by_strategy)?window48.by_strategy.filter(x=>x.key!=='UNATTRIBUTED'):[];
    const ready=true; // validated by validWindow above; group breakdown is descriptive only.
    const note=ready?('Betimleyici gruplar; nedensel kök neden analizi değildir. Çıkış: '+format(worst(window48.by_exit_kind))+
      ' · Coin: '+format(worst(window48.by_symbol))+' · Yön: '+format(worst(window48.by_side))+
      ' · Atfedilmiş strateji grubu: '+format(worst(strategyRows))+
      ' · Strateji atfı dışı: '+num(outside?.exit_count,0)+' kapanış.'):
      'Yeni ayrıştırılmış tarama bekleniyor; neden analizi yapılmadı.';
    set('paper-48h-insight',note);
  }
  function redrawMarket(){
    renderConnection();renderTop();renderRadar();renderSystem();
    const valid=currentGroups().valid;
    const event=publishedValidity!==valid?'uzayx:loaded':'uzayx:source-check';
    publishedValidity=valid;
    window.dispatchEvent(new CustomEvent(event,{detail:{db,sourceCommit,faults:[...faults]}}));
  }
  async function reload(){
    if($('reload').disabled)return;
    $('reload').disabled=true;set('connection','Yükleniyor…');$('connection').className='status';faults=[];
    try{
    try{sourceCommit=await currentHead();sourceError=null;}catch(e){
      sourceCommit=null;sourceError=String(e.message||e);faults.push('commit pin');
      db={strategyMode:true};lastCheckedAt=new Date().toISOString();renderReleaseMeta();renderConnection();
      renderTop();renderRadar();renderLearn();renderFunds();renderResearch();renderSystem();renderLeverage();
      publishedValidity=false;window.dispatchEvent(new CustomEvent('uzayx:loaded',{detail:{db,sourceCommit,faults:[...faults]}}));return;
    }
    const releaseRoot=sourceCommit?'https://raw.githubusercontent.com/'+OWNER_REPO+'/'+sourceCommit+'/web/':'https://raw.githubusercontent.com/'+OWNER_REPO+'/main/web/';
    const entries=[...Object.entries(FILES).map(([key,fn])=>[key,dataUrl(fn)]),['release',releaseRoot+'release.json'],['support',MAKINE+'?ts='+Date.now()]];
    const results=await Promise.allSettled(entries.map(([,url])=>getJson(url)));
    const updated={};
    results.forEach((r,i)=>{const key=entries[i][0];if(r.status==='fulfilled')updated[key]=r.value;else{faults.push(key);updated[key]=null;}});
    db=updated;
    db.strategyMode=true; // Strict TURAN200 feed; legacy signals never fall back into home.
    const stamp=age(db.manifest?.finished_at_utc);
    const id=db.manifest?.scan_id;
    const feeds=[db.radar,db.paper,db.spark,db.review,db.early];
    if(!db.strategyBank||db.strategyBank.policy!=='TURAN200_ONLY'||db.strategyBank.registry_count!==200||db.strategyBank.no_real_orders!==true||db.strategyBank.source_mtf_at!==db.spark?.source_mtf_at)faults.push('STRATEGY_200_SOURCE_MISMATCH');
    if(!id || (db.health?.publication_scan_id??db.health?.last_scan_id)!==id || feeds.some(f=>!f || f.scan_id!==id)){faults.push('SCAN_ID_MISMATCH');db.radar=null;}
    renderReleaseMeta();
    renderConnection();
    lastCheckedAt=new Date().toISOString();
    renderTop();renderRadar();renderLearn();renderFunds();renderResearch();renderSystem();renderLeverage();
    publishedValidity=currentGroups().valid;
    window.dispatchEvent(new CustomEvent('uzayx:loaded',{detail:{db,sourceCommit,faults:[...faults]}}));
    }finally{$('reload').disabled=false;}
  }
  document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.goto)));
  document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>go(b.dataset.tab)));
  $('reload').addEventListener('click',reload);
  ['motor-check','system-check'].forEach(id=>$(id)?.addEventListener('click',reload));
  $('system-archive')?.addEventListener('click',()=>go('learn'));
  $('search').addEventListener('input',e=>{search=e.target.value.trim().toUpperCase();renderRadar();});
  $('direction').addEventListener('change',e=>{mode=e.target.value;renderRadar();});
  $('stage').addEventListener('change',e=>{stage=e.target.value;renderRadar();});
  $('leverage').addEventListener('input',renderLeverage);
  if(['overview','radar','chart','learn','funds','turan','research','system'].includes(location.hash.slice(1)))go(location.hash.slice(1));
  reload();
  // One-minute source scan check; avoid exhausting GitHub HEAD rate limits.
  // A changed raw manifest triggers a FULL immutable-commit reload and scan-ID checks.
  let checking=false;
  async function minuteCheck(){
    if(document.hidden||$('reload').disabled||checking)return;
    checking=true;
    if(!currentGroups().valid)redrawMarket();
    try{
      const latest=await getJson('https://raw.githubusercontent.com/'+OWNER_REPO+'/main/web/data/v4-manifest.json?poll='+Date.now());
      if(!sourceCommit||!db.radar||(latest.scan_id && latest.scan_id!==db.manifest?.scan_id)){await reload();return;}
      lastCheckedAt=new Date().toISOString();
      faults=faults.filter(x=>x!=='minute_check');
      redrawMarket();
    }catch(err){
      if(!faults.includes('minute_check'))faults.push('minute_check');
      redrawMarket();
    }finally{checking=false;}
  }
  setInterval(minuteCheck,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)minuteCheck();});
  window.addEventListener('online',minuteCheck);
  window.addEventListener('pageshow',minuteCheck);
})();
