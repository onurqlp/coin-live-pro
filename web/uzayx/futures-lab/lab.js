'use strict';
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else api.start(root.document);})(globalThis,function(){
const arms={ORIGINAL:'Orijinal',INVERSE:'Ters',WAIT:'Bekle',NO_TRADE:'İşlem yok'};
const labels={trade:'İşlem mumları',mark:'Mark mumları',book:'Emir defteri',funding_now:'Funding takvimi',mark_now:'Mark fiyatı',oi_now:'Open Interest',recent_trades:'Son işlemler',instrument:'Sözleşme',tier:'Teminat',funding_history:'Funding geçmişi'};
const int=x=>Number.isSafeInteger(x)&&x>=0;
const dec=x=>x===null||typeof x==='string'&&/^-?\d+(\.\d+)?$/.test(x)&&x.length<=48&&Number.isFinite(Number(x));
const num=x=>Number.isFinite(x)?x.toLocaleString('tr-TR',{maximumFractionDigits:6}):'—';
const money=x=>x===null?'Ölçülmedi':num(Number(x))+' USDT';
const date=x=>int(x)?new Date(x).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):'—';
function model(x,now=Date.now()){
 if(!x||x.schema!=='uzayx.highx.public.v3'||!int(x.generated_ms)||x.real_orders!==false||x.auto_promote!==false||x.profit_verified!==false||x.complete_net_usdt!==null||!int(x.common_matched)||!int(x.signals)||!int(x.pending)||!int(x.excluded_events)||x.common_matched+x.pending+x.excluded_events!==x.signals||!int(x.historical_scenarios)||!['OBSERVATION_ONLY','FORWARD_PAPER_ONLY'].includes(x.mode)||!x.arms||Object.keys(x.arms).sort().join()!==Object.keys(arms).sort().join())throw Error('Geçersiz özet');
 const active=x.mode==='FORWARD_PAPER_ONLY';
 if(active){if(!['SCHEDULED_START','COLLECTING','REVIEW_ONLY'].includes(x.forward_state)||!int(x.forward_start_ms)||x.forward_end_ms-x.forward_start_ms!==60*86400000||x.checkpoint_ms-x.forward_start_ms!==30*86400000||!x.collector||!int(x.collector.heartbeat_ms))throw Error('İleri protokol uyuşmuyor')}
 else if(x.forward_state!=='NOT_ACTIVATED'||x.forward_start_ms!==null||x.forward_end_ms!==null||x.checkpoint_ms!==null||x.signals!==0)throw Error('Aktif olmayan hesap');
 for(const a of Object.values(x.arms)){
  if(a.starting_usdt!=='10000'||!int(a.open)||typeof a.halted!=='boolean'||!['cash_usdt','reserve_usdt','common_modeled_net_usdt','max_stress_drawdown_usdt'].every(k=>dec(a[k]))||(!active&&a.cash_usdt!==null)||(!x.common_matched&&a.common_modeled_net_usdt!==null))throw Error('Portföy sözleşmesi');
 }
 const o=x.observer;if(o){if(!int(o.captured_ms)||!int(o.source_count)||!int(o.passed)||!int(o.received)||o.passed>o.received||o.received>o.source_count||!o.symbols)throw Error('Gözlem sözleşmesi')}
 const age=(now-x.generated_ms)/1000;
 return {...x,active,age,recent:age>=-2&&age<=4500,observerAge:o?(now-o.captured_ms)/1000:null};
}
async function getStatus(){
 if(['127.0.0.1','localhost'].includes(location.hostname)){const r=await fetch('./status.json',{cache:'no-store'});if(!r.ok)throw Error('Yerel veri yok');return r.json()}
 const id=globalThis.HIGHX_GIST_ID;
 if(typeof id!=='string'||!/^[a-f0-9]{20,64}$/.test(id))throw Error('Yayın kaynağı yapılandırılmadı');
 const r=await fetch('https://api.github.com/gists/'+id,{cache:'no-store',headers:{Accept:'application/vnd.github+json'}});
 if(!r.ok)throw Error('Yayın kaynağı alınamadı');
 const g=await r.json(),f=g.files?.['status.json'];
 if(g.id!==id||g.public!==true||Object.keys(g.files||{}).length!==1||!f||f.truncated!==false||typeof f.content!=='string'||!/^[a-f0-9]{40}$/.test(g.history?.[0]?.version||''))throw Error('Yayın kaynağı doğrulanamadı');
 return JSON.parse(f.content);
}
function start(doc){
 const st=doc.getElementById('status'),out=doc.getElementById('content');
 function el(tag,text,cls){const x=doc.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
 function title(t){out.append(el('h2',t));}
 function grid(items,cls='grid'){const g=el('div',undefined,cls);for(const [k,v] of items){const t=el('div',undefined,'tile');t.append(el('small',k),el('strong',v));g.append(t);}out.append(g);}
 async function refresh(){
 try{const x=model(await getStatus());out.replaceChildren();
 st.dataset.state=x.recent?'fresh':'stale';st.textContent=(x.recent?'Saatlik özet':'Eski / doğrulanamayan özet')+' • '+(x.active?'Sanal ileri doğrulama: '+x.forward_state:'Sanal ileri doğrulama BAŞLAMADI')+' • Son yayın: '+date(x.generated_ms);
 grid([['Tarihsel senaryo',num(x.historical_scenarios)],['İleri sinyal',num(x.signals)],['Ortak dört kollu sonuç',num(x.common_matched)],['Eksik / bekleyen',num(x.excluded_events)+' / '+num(x.pending)]]);
 if(x.collector)out.append(el('p','Son aktarımdaki motor durumu: '+x.collector.state+' | Son işaret: '+date(x.collector.heartbeat_ms)+' | Abonelik: '+num(x.collector.ack_count)+'/9'));
 title('60 günlük ileri doğrulama');out.append(el('p',x.active?'Başlangıç: '+date(x.forward_start_ms)+' • Ara kontrol: '+date(x.checkpoint_ms)+' • Bitiş: '+date(x.forward_end_ms):'Aktivasyon yok. Başlangıç ve bitiş tarihi yok. Kârlılık doğrulanmadı.'));
 const g=el('div',undefined,'grid');for(const [a,n] of Object.entries(arms)){const z=x.arms[a],t=el('div',undefined,'tile');t.append(el('small',n),el('strong',x.active?money(z.cash_usdt):'10.000 USDT'),el('small',x.active?'Ortak modellenmiş PnL: '+money(z.common_modeled_net_usdt):'Sanal başlangıç / henüz aktif değil'),el('small','Açık: '+num(z.open)+(z.halted?' • Risk durdurdu':'')),el('small','Rezerv: '+money(z.reserve_usdt)),el('small','Maks. stres düşüşü: '+money(z.max_stress_drawdown_usdt)));g.append(t)}out.append(g);
 title('Kaynak kalitesi');if(x.observer){const o=x.observer;out.append(el('p','Son gözlem: '+date(o.captured_ms)+' • '+o.passed+'/'+o.source_count+' • '+(x.observerAge>=0&&x.observerAge<=360?'Taze gözlem':'Eski gözlem; anlık kaynak durumu değil')));const r=el('div',undefined,'grid sources');
 for(const [sym,vals] of Object.entries(o.symbols)){const t=el('div',undefined,'tile');t.append(el('strong',sym));for(const [k,v] of Object.entries(vals.quality)){const row=el('div',undefined,'source');row.append(el('span',labels[k]||k),el('span',v?'Geçti':'Bloke',v?'ok':'blocked'));t.append(row)}t.append(el('small','Funding yaşı: '+num(vals.funding_age_ms)+' ms / 15.000 ms'));r.append(t)}out.append(r)}
 title('Risk ve doğrulama');grid([['Kârlılık kanıtı','Hayır'],['Tam ekonomik net PnL','Ölçülmedi'],['Gerçek emir','0'],['Otomatik terfi','Kapalı']]);
 }catch(e){out.replaceChildren();st.dataset.state='stale';st.textContent='Veri doğrulanamadı — '+String(e.message||e);}
 }
 refresh();setInterval(refresh,300000);
}
return {model,start};
});