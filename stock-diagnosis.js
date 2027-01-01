/* Stock checkup: one view of existing official snapshots; no trade recommendations. */
(() => {
  const finite=Number.isFinite;
  const validPrice=v=>finite(v)&&v>0;
  const average=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
  const bias=(price,mean)=>validPrice(price)&&validPrice(mean)?(price/mean-1)*100:null;
  function monthlyStreak(r){
    if(!r||!/^\d{4}-\d{2}$/.test(r.month||'')||!finite(r.yoy))return null;
    const [y,m]=r.month.split('-').map(Number);let count=0;
    for(let i=0;i<60;i++){
      const x=new Date(Date.UTC(y,m-1-i,1)),key=x.toISOString().slice(0,7);
      const v=i===0?r.yoy:key===r.previous_month&&finite(r.previous_yoy)?r.previous_yoy:r.yoy_history?.[key];
      if(!finite(v))return {count,complete:false};
      if(v<=0)return {count,complete:true};
      count++;
    }
    return {count,complete:false};
  }
  // Report values are cumulative since January; trailing EPS using cumulative differences is approximate.
  function financialMetrics(record,quoteDate){
    const periods=record?.periods||{};
    const keys=Object.keys(periods).filter(k=>/^\d{4}Q[1-4]$/.test(k)&&(!dateOK(quoteDate)||new Date(Date.UTC(Number(k.slice(0,4)),Number(k.at(-1))*3,0)).toISOString().slice(0,10)<=quoteDate)).sort();
    const period=keys.at(-1);
    if(!period)return null;
    const y=Number(period.slice(0,4)),q=Number(period.at(-1));
    const value=(year,quarter,i)=>{const n=periods[year+'Q'+quarter]?.[i];return finite(n)?n:null;};
    const trailing=(year,i)=>{
      const a=value(year,q,i);
      if(q===4)return a;
      const b=value(year-1,4,i),c=value(year-1,q,i);
      return [a,b,c].every(finite)?a+b-c:null;
    };
    const eps=value(y,q,0),revenue=value(y,q,1),operating=value(y,q,2),net=value(y,q,3);
    const ttmEps=trailing(y,0),priorTtmEps=trailing(y-1,0);
    const ttmNet=trailing(y,3),priorTtmNet=trailing(y-1,3),priorNet=value(y-1,q,3);
    let growthCurrent=ttmNet,growthPrior=priorTtmNet,growthBasis='近四季';
    if(!finite(growthCurrent)||!finite(growthPrior)){growthCurrent=net;growthPrior=priorNet;growthBasis='本年累計年比';}
    const growth=finite(growthCurrent)&&finite(growthPrior)&&growthPrior>0?(growthCurrent/growthPrior-1)*100:null;
    const growthStatus=finite(growthCurrent)&&finite(growthPrior)?growthPrior<=0?(growthPrior===0?(growthCurrent>0?'由零轉盈':growthCurrent<0?'由零轉虧':'持平'):growthCurrent>0?'由虧轉盈':growthCurrent===growthPrior?'持平':growthCurrent>growthPrior?'虧損縮小':'虧損擴大'):growthCurrent<0?'由盈轉虧':null:null;
    const margin=finite(revenue)&&revenue>0&&finite(operating)?operating/revenue*100:null;
    return {period,eps,ttmEps,priorTtmEps,margin,growth,growthStatus,growthBasis,ttmApprox:q!==4};
  }
  // Short-swing reference: a distant oldest candle may make the three-day low too wide.
  const TWO_K_GAP=3,DEFENSE_MA_NEAR=2.5,SWORD_GAP=3,TODAY_LOW_NEAR=2.5,DIAGNOSIS_SWORD_WICK=30,DIAGNOSIS_SWORD_VOLUME=1;
  // Diagnosis-only red-sword defense. Never change the screener's stricter sword signal.
  function diagnosisSword(t,bars){
    const {open,high,low,close,volume}=t||{};
    const valid=[open,high,low,close].every(validPrice)&&low<=Math.min(open,close)&&high>=Math.max(open,close)&&high>low;
    const red=valid&&close>open;
    const wick=valid?(high-Math.max(open,close))/(high-low)*100:null;
    const prev=bars.slice(-6,-1).map(b=>b.volume);
    const mean=prev.length===5&&prev.every(v=>finite(v)&&v>=0)?average(prev):null;
    const volumeRatio=finite(volume)&&volume>0&&validPrice(mean)?volume/mean:null;
    const passes=red&&wick+1e-9>=DIAGNOSIS_SWORD_WICK&&volumeRatio!==null&&volumeRatio+1e-9>=DIAGNOSIS_SWORD_VOLUME;
    return {red,wick,volumeRatio,passes};
  }
  function defensePlan(d,{smc=null,stale=false}={}){
    const close=d.t?.close,below=v=>validPrice(v)&&validPrice(close)&&v<=close;
    const candidate=(label,price)=>below(price)?{label,price,distance:(1-price/close)*100}:null;
    const gap=validPrice(d.twoLow)&&validPrice(d.threeLow)&&d.threeLow<=d.twoLow?(d.twoLow-d.threeLow)/d.twoLow*100:null;
    if(stale||!validPrice(close)||!d.defenseAligned)return {primary:null,backup:null,ranked:[],smc:null,smcRanked:[],sword:null,gap,reason:stale?'行情較舊，暫不判定':!validPrice(close)?'收盤價待補':'日線日期／收盤不一致，暫不判定'};
    const today=candidate('當天低點（1K 低）',d.t.low),two=candidate('2K 低',d.twoLow),three=candidate('3K 低',d.threeLow);
    // Only support-side averages qualify, including an exact close on the average.
    const maCandidate=(label,price)=>validPrice(price)&&price<=close?{label,price,distance:Math.max(0,(1-price/close)*100),bias:Math.max(0,(close/price-1)*100)}:null;
    const averages=[maCandidate('MA5',d.ma5),maCandidate('MA10',d.ma10),maCandidate('MA20',d.ma20),maCandidate('MA60',d.ma60)].filter(Boolean);
    const eligibleMA=averages.filter(q=>q.bias<=DEFENSE_MA_NEAR+1e-9);
    // Use the diagnosis-only candidate on the latest completed daily candle.
    const {open,high,low}=d.t;
    const sword=d.swordCandidate&&[open,high,low].every(validPrice)&&low<=open&&open<close&&high>close
      ?{low,handle:close,spread:(close/low-1)*100}:null;
    const swordRef=sword?(sword.spread<=SWORD_GAP+1e-9?candidate('紅劍 · 劍低',sword.low):{label:'紅劍 · 劍柄',price:sword.handle,distance:0}):null;
    // Each rule determines eligibility. Price proximity, not rule category, determines order.
    const eligible=[];
    const add=(q,reason)=>{if(q)eligible.push({...q,reason});};
    if(swordRef)add(swordRef,sword.spread<=SWORD_GAP+1e-9?'紅劍候選，劍柄高於劍低 '+sword.spread.toFixed(2)+'%（3% 內），參考劍低':'紅劍候選，劍柄高於劍低 '+sword.spread.toFixed(2)+'%（超過 3%），參考劍柄（當日收盤）');
    for(const q of eligibleMA)add(q,'收盤在 '+q.label+' 上方或相等，乖離 '+q.bias.toFixed(2)+'%，符合均線接近門檻');
    if(today&&today.distance<=TODAY_LOW_NEAR+1e-9)add(today,'收盤距當天低點 '+today.distance.toFixed(2)+'%，在 '+TODAY_LOW_NEAR+'% 內');
    if(two&&three&&gap!==null&&gap+1e-9>=TWO_K_GAP){
      add(two,'最早一根日 K 低點拉遠 3K 防守，改採近 2K 低');
      add(three,'原 3K 低距離較遠，列為備用參考');
    }else if(three)add(three,'3K 低未達切換門檻，維持三日低點');
    else if(two)add(two,'3K 低資料不足或不在收盤下方，暫以 2K 低參考');
    const aligned=smc?.dailyDate===d.t.date&&smc.dailyReferenceClose===close;
    const zones=aligned&&Array.isArray(smc.dailyReferenceSupport)?smc.dailyReferenceSupport.filter(z=>below(z.low)&&validPrice(z.high)&&z.high>=z.low&&Array.isArray(z.periods)&&z.periods.length).sort((a,b)=>b.low-a.low||b.periods.length-a.periods.length):[];
    const smcRefs=zones.map(z=>({...candidate('SMC 支撐下緣',z.low),high:z.high,periods:z.periods}));
    // SMC is a separate auxiliary timeframe reference; it cannot replace a daily defense.
    // Equal-price rules share one rank; the next distinct price is the backup.
    const ranked=[];
    for(const q of eligible.sort((a,b)=>b.price-a.price)){
      const last=ranked.at(-1);
      if(last&&Math.abs(last.price-q.price)<1e-9){
        if(!last.aliases.includes(q.label))last.aliases.push(q.label);
      }else ranked.push({...q,aliases:[q.label]});
    }
    const primary=ranked[0]||null,backup=ranked[1]||null,smcRef=smcRefs[0]||null;
    return {primary,backup,ranked,smc:smcRef,smcRanked:smcRefs,sword,gap,referenceClose:close,referenceDate:d.t.date,levels:{today,two,three,averages,swordRef},reason:primary?'日線防守價中距收盤最近。'+primary.reason:'尚無符合條件的日線防守位（SMC 另列）'};

  }
  function assess(s,{revenue=null,weeks=[],institution=null,flow=null,groups=new Map(),valuation=null,relative=null}={}){
    const t=s.t||s.bars?.at(-1)||{},prev=s.prev||s.bars?.at(-2)||{},bars=s.bars||[];
    const ma=n=>{const v=bars.slice(-n).map(b=>b.close);return v.length===n&&v.every(validPrice)?average(v):null;};
    const ma5=ma(5),ma10=ma(10),ma20=ma(20),ma60=ma(60),low3=bars.slice(-3).map(b=>b.low);
    const threeLow=low3.length===3&&low3.every(validPrice)?Math.min(...low3):null;
    const low2=bars.slice(-2).map(b=>b.low),twoLow=low2.length===2&&low2.every(validPrice)?Math.min(...low2):null;
    const last=bars.at(-1),defenseAligned=dateOK(t.date)&&last?.date===t.date&&validPrice(t.close)&&last.close===t.close;
    const swordEvidence=diagnosisSword(t,bars);
    const w=weeks.at(-1),p=weeks.at(-2);
    const holdingAt=(week,threshold)=>{const v=week?.stocks?.[s.code]?.[threshold];return dateOK(week?.date)&&!week?.invalid_stocks?.[s.code]&&finite(v)&&v>=0&&v<=100?v:null;};
    const holdingChange=threshold=>{
      const current=holdingAt(w,threshold),prior=holdingAt(p,threshold);
      const delta=current!==null&&prior!==null&&w.date>p.date?Math.round((current-prior)*100)/100:null;
      return {current,prior,delta};
    };
    const holdings400=holdingChange('400'),holdings1000=holdingChange('1000');
    const holding=holdings400.current,delta=holdings400.delta;
    const holdingTrend=delta===null||holdings1000.delta===null?'資料待補':delta>0&&holdings1000.delta>0?'雙增':delta<0&&holdings1000.delta<0?'雙減':delta===0&&holdings1000.delta===0?'雙持平':'增減不一致／部分持平';
    const daily=finite(institution?.total)?institution.total:null;
    const five=finite(flow?.net)&&flow?.dates?.length===5?flow.net:null;
    const dayAligned=!!t.date&&institution?.date===t.date;
    const fiveAligned=!!t.date&&flow?.dates?.[0]===t.date;
    const score=Number.isInteger(s.score)&&s.score>=0&&s.score<=15?s.score:null;
    const yoy=finite(revenue?.yoy)?revenue.yoy:null;
    const signals=[
      {name:'均線',v:score===null?null:score>=12?1:score<=6?-1:0},
      {name:'400 張大戶週增',v:delta===null?null:delta>=2?1:delta<=-2?-1:0},
      {name:'營收年增',v:yoy===null?null:yoy>=20?1:yoy<=-20?-1:0},
      {name:'法人進出',v:!dayAligned||!fiveAligned||daily===null||five===null?null:daily>0&&five>0?1:daily<0&&five<0?-1:0}
    ];
    const usable=signals.filter(x=>x.v!==null),up=usable.filter(x=>x.v===1).length,down=usable.filter(x=>x.v===-1).length;
    const status=usable.length<3?'資料待齊':up-down>=2?'偏強':down-up>=2?'偏弱':'中性';
    const membership=[...groups].filter(([,codes])=>codes.has(s.code)).map(([name])=>name);
    const exactVal=valuation?.date===t.date?valuation:null;
    return {t,prev,ma5,ma10,ma20,ma60,twoLow,threeLow,defenseAligned,swordCandidate:swordEvidence.passes,swordEvidence,monthBias:bias(t.close,ma20),quarterBias:bias(t.close,ma60),
      score,known:s.known,missing:s.missing,holding,delta,holdings400,holdings1000,holdingTrend,week:w?.date,priorWeek:p?.date,
      daily,five,dayDate:institution?.date,fiveDates:flow?.dates,dayAligned,fiveAligned,revenue,streak:monthlyStreak(revenue),
      membership,valuation:valuation||null,valuationAligned:!!exactVal,valuationDate:valuation?.date,relative:exactVal&&relative?.status==='ready'?relative:null,relativeReason:!exactVal?'估值與行情日期未對齊':relative?.reason||'同業比較資料不足',
      status,up,down,available:usable.length,signals,change:finite(s.change)?s.change:validPrice(t.close)&&validPrice(prev.close)?(t.close/prev.close-1)*100:null};
  }
  window.stockDiagnosisModel={assess,monthlyStreak,financialMetrics,defensePlan,diagnosisSword};
  const root=document.getElementById('stock-diagnosis');
  if(!root)return;
  const toggle=root.querySelector('#stock-diagnosis-toggle'),content=root.querySelector('#stock-diagnosis-content');
  if(toggle&&content)toggle.addEventListener('click',()=>{
    const expanded=toggle.getAttribute('aria-expanded')!=='true';
    content.hidden=!expanded;
    toggle.setAttribute('aria-expanded',String(expanded));
    toggle.textContent=expanded?'收合問診 ▴':'展開問診 ▾';
  });
  const form=root.querySelector('form'),input=root.querySelector('input'),out=root.querySelector('.sd-output');
  let activeCode='',submitted='',financialReport=null,financialStatus='idle';
  function loadFinancials(){
    if(!['idle','unavailable'].includes(financialStatus)||typeof fetch!=='function')return;
    financialStatus='loading';
    fetch('financial-data.json?v='+Date.now(),{credentials:'same-origin',cache:'no-store'})
      .then(r=>{if(!r.ok)throw Error('financial data unavailable');return r.json();})
      .then(d=>{if(d?.schema!==1||!d.stocks)throw Error('invalid financial snapshot');financialReport=d;financialStatus='ready';})
      .catch(()=>{financialStatus='unavailable';})
      .finally(()=>{if(submitted)search();});
  }
  const text=x=>esc(x??'—');
  const number=(v,d=2)=>finite(v)?fmt(v,d):'待補';
  const tone=v=>!finite(v)?'sd-muted':v>0?'sd-up':v<0?'sd-down':'sd-neutral';
  const signed=(v,unit='',d=2)=>finite(v)?'<strong class="'+tone(v)+'">'+(v>0?'+':'')+number(v,d)+unit+'</strong>':'<span class="sd-muted">待補</span>';
  const mutedText=(value='待補')=>'<span class="sd-muted">'+text(value)+'</span>';
  const coloredNumber=(value,kind,unit='')=>validPrice(value)?'<strong class="sd-value '+kind+'">'+number(value)+text(unit)+'</strong>':mutedText();
  const relativeValue=(relative,reason)=>{
    if(!relative)return mutedText(reason||'同業比較資料不足');
    const kind=relative.level==='便宜'?'sd-valuation-cheap':relative.level==='昂貴'?'sd-valuation-expensive':relative.level==='合理價'?'sd-valuation-fair':'sd-muted';
    return '<strong class="sd-value '+kind+'">'+text(relative.level)+'</strong> · '+coloredNumber(relative.median,'sd-value-median',' 倍中位數');
  };
  const fact=(label,html)=>'<div class="sd-fact"><span>'+text(label)+'</span><b>'+html+'</b></div>';
  const tile=(title,html,wide=false)=>'<article class="sd-tile'+(wide?' sd-wide':'')+'"><h3>'+text(title)+'</h3>'+html+'</article>';
  const note=s=>'<small class="sd-note">'+text(s)+'</small>';
  const lights=(values,labels,kind)=>'<div class="sd-lights">'+labels.map((label,i)=>'<span class="sd-light '+(values?.[i]===true?kind:values?.[i]===false?'sd-off':'sd-unknown')+'" title="'+text(label+'：'+(values?.[i]===true?'符合':values?.[i]===false?'不符合':'待補'))+'">'+text(label)+'</span>').join('')+'</div>';
  const periodLabel=p=>p==='day'?'日 K':p==='week'?'週 K':p+' 分 K';
  const zonePrice=z=>z?number(z.low)+'～'+number(z.high):'—';
  function defenseHtml(d,stale,smc){
    const plan=defensePlan(d,{stale,smc});
    const closeDistance=q=>q?' · 距收盤 '+number(q.distance,2)+'%':'';
    const closeFact=(value,kind,q)=>coloredNumber(value,kind)+closeDistance(q);
    const tableHead='<div class="sd-defense-row sd-defense-th"><span>防守方式</span><span>防守價</span><span>距收盤</span></div>';
    const mainRows=(plan.ranked||[]).map((q,i)=>'<div class="sd-defense-row '+(i===0?'sd-defense-first':'')+'"><div><small class="sd-defense-rank">'+(i===0?'主要防守':'備用 '+i)+'</small><b>'+text((q.aliases||[q.label]).join('／'))+'</b></div><strong class="sd-defense-num">'+number(q.price,2)+'</strong><strong class="sd-defense-distance">'+number(q.distance,2)+'%</strong></div>').join('');
    const smcRows=(plan.smcRanked||[]).map((q,i)=>'<div class="sd-defense-row"><div><small class="sd-defense-rank">SMC '+(i+1)+' · '+text(q.periods.map(periodLabel).join('、'))+'</small><b>'+number(q.price,2)+'～'+number(q.high,2)+'</b>'+(q.high>plan.referenceClose?'<small class="sd-note">收盤位於區內</small>':'')+'</div><strong class="sd-defense-num">'+number(q.price,2)+'</strong><strong class="sd-defense-distance">'+number(q.distance,2)+'%</strong></div>').join('');
    return '<div class="sd-defense-panel"><h4>建議防守位置</h4>'+fact('判斷基準 · '+text(d.t?.date||'待補'),(validPrice(d.t?.close)?'<strong class="sd-defense-price">'+number(d.t.close)+'</strong> 收盤':mutedText()))+
      '<div class="sd-defense-section sd-defense-daily"><h5>主要防守（日 K）</h5>'+tableHead+(mainRows||'<p class="sd-muted">無符合條件的日線防守位</p>')+note(plan.reason)+'</div>'+
      '<div class="sd-defense-section sd-defense-aux"><h5>輔助防守（SMC）</h5>'+tableHead+(smcRows||'<p class="sd-muted">同日有效區間待補</p>')+'</div>'+
      '<div class="sd-defense-levels">'+fact('當天低點（1K 低）',closeFact(d.t?.low,'sd-value-low1',plan.levels?.today))+fact('近 2K 低',closeFact(d.twoLow,'sd-value-low2',plan.levels?.two))+fact('近 3K 低',closeFact(d.threeLow,'sd-value-low3',plan.levels?.three))+fact('2K／3K 低差距',plan.gap===null?mutedText():number(plan.gap,2)+'%')+'</div>'+
      (plan.sword?'<div class="sd-defense-levels">'+fact('紅劍・劍低',coloredNumber(plan.sword.low,'sd-value-low3'))+fact('紅劍・劍柄',coloredNumber(plan.sword.handle,'sd-value-ma5'))+fact('劍柄／劍低差距',number(plan.sword.spread,2)+'%')+'</div>'+note('問診紅劍候選：上影線占振幅 '+number(d.swordEvidence?.wick,2)+'%，量比 '+number(d.swordEvidence?.volumeRatio,2)+' 倍（前5日）；起漲第一根仍需人工確認。'):d.swordEvidence?.red?note('問診紅劍未符合或日線待齊：上影線 '+number(d.swordEvidence.wick,2)+'%，前5日量比 '+number(d.swordEvidence.volumeRatio,2)+' 倍。'):'')+
      note('統一以最近已完成日 K 收盤為基準（不使用盤中或隔日價格）；日線與 SMC 各自按（收盤−防守）÷收盤由小到大排序。SMC 防守價為區間下緣，不參與日線排名。問診紅劍候選：紅 K、上影線≥'+DIAGNOSIS_SWORD_WICK+'%、量比≥'+DIAGNOSIS_SWORD_VOLUME+'（前5日均量），不影響原型態篩選。劍柄÷劍低−1≤'+SWORD_GAP+'% 守劍低，超過守劍柄。均線：收盤≥MA5／10／20／60 且正乖離≤'+DEFENSE_MA_NEAR+'%。1K：收盤距當天低點≤'+TODAY_LOW_NEAR+'%。3K 低較 2K 低低至少 '+TWO_K_GAP+'% 時改採 2K，3K 列為備用；否則採 3K。門檻未經回測；估算距離不是實際損益，未含成交滑價與成本。')+'</div>';
  }
  function renderDiagnosisSmc(s,el,onModel){
    if(!el)return;
    if(typeof smcDiagnosisModel!=='function'||typeof smcLoadMinutes!=='function'){el.innerHTML=note('SMC 模組尚未載入，請重新整理網頁。');return;}
    function paint(m,message,source,range){
      onModel?.(m);
      const status=m.hasMinutes?'分 K '+m.minuteStart+' ～ '+smcStamp(m.minuteEnd)+' · '+source+(range==='5d'?'（近月來源暫不可用，改用近五日）':''):m.stale?'分 K '+m.minuteDate+' 早於日線 '+m.dailyDate+'，暫不納入共振。':message;
      const zoneCard=(list,side,label)=>'<div class="sd-smc-side '+side+'"><h4>'+label+'</h4>'+ (list.length?list.map(z=>'<div class="sd-smc-zone"><div><strong>'+zonePrice(z)+'</strong><span class="'+(z.periods.length>1?'sd-smc-multi':'sd-smc-single')+'">'+(z.periods.length>1?z.periods.length+' 週期共振':'單週期')+'</span></div><small>'+text(z.periods.map(periodLabel).join('、'))+' · 距參考價 '+number(z.distance)+'%</small><small>'+text(z.sources.map(x=>periodLabel(x.period)+' '+x.type).join('、'))+'</small></div>').join(''):'<p class="sd-muted">'+(m.hasMinutes?'尚無有效區間':'分 K 待補；日／週 K 尚無有效區間')+'</p>')+'</div>';
      const rowZone=(z,insufficient)=>z?'<strong>'+zonePrice(z)+'</strong><small>'+text(z.type)+'</small>':'<span class="sd-muted">'+(insufficient?'資料不足':'未形成')+'</span>';
      const rows=['60','30','15','5','day','week'].map(p=>{
        const r=m.rows.find(x=>x.period===p);
        return '<div class="sd-smc-row"><div><b>'+periodLabel(p)+'</b><small>'+text(r?r.trend+' · '+r.count+(r.count<22?' / 22':'')+' 根':'分 K 待補')+'</small></div><div class="sd-smc-support-text">'+rowZone(r?.support,!r||r.count<22)+'</div><div class="sd-smc-pressure-text">'+rowZone(r?.pressure,!r||r.count<22)+'</div></div>';
      }).join('');
      el.innerHTML='<div class="sd-smc-ref"><span>參考價 <b>'+number(m.close)+'</b> · '+text(m.hasMinutes?'最新完整 5 分 K 收盤':'最近日 K 收盤 '+m.dailyDate)+'</span>'+note(status)+'</div>'+
        '<div class="sd-smc-columns">'+zoneCard(m.displaySupport,'sd-smc-support','支撐區間')+zoneCard(m.displayPressure,'sd-smc-pressure','壓力區間')+'</div>'+
        '<details class="sd-smc-details"><summary>查看各週期最近有效區間</summary><div class="sd-smc-row sd-smc-head"><b>週期</b><b>支撐</b><b>壓力</b></div>'+rows+'</details>'+
        note('沿用結構高低點、OB、FVG。僅列已確認且未失效的區間。距參考價 15% 內、至少兩種分 K 重疊者優先；其餘以最近的單週期有效區間補足，各最多 3 區。沒有有效分 K 區間時，以日／週 K 作參考（週 K 含本週截至日線），不算分 K 共振。優先取近一個月 5 分 K，至少 22 根完整 K 棒才確認結構；各分 K 同源合成，並非獨立訊號。')+
        (m.hasMinutes?'':'<button type="button" class="ghost sd-smc-retry" data-smc-retry>重新載入分 K</button>');
      el.querySelector('[data-smc-retry]')?.addEventListener('click',()=>renderDiagnosisSmc(s,el,onModel));
    }
    const cache=typeof smcMinuteCache!=='undefined'?smcMinuteCache.get(s.code+':'+s.market):null;
    if(cache&&Date.now()-cache.loaded<120000){paint(smcDiagnosisModel(s,cache.bars),'分 K 待補',cache.source,cache.range);return;}
    paint(smcDiagnosisModel(s,null),'正在載入分 K…','');
    if(!['上市','上櫃'].includes(s.market)){paint(smcDiagnosisModel(s,null),'此市場尚無分 K 來源。','');return;}
    const current=()=>activeCode===s.code&&out.querySelector('.sd-smc-content')===el;
    smcLoadMinutes(s).then(data=>{if(current())paint(smcDiagnosisModel(s,data.bars),'分 K 尚無完整 K 棒。',data.source,data.range);})
      .catch(()=>{if(current())paint(smcDiagnosisModel(s,null),'分 K 暫時無法取得，日／週 K 仍可查看。','');});
  }
  function renderStock(s){
    const report=window.getStockRevenueReport?.();
    const d=assess(s,{revenue:report?.stocks?.[s.code],weeks:ownership?.weeks||[],institution:institutional?.stocks?.[s.code],
      flow:institutionalFlow(s.code,5),groups:window.getHotSectorGroups?.()||new Map(),
      valuation:valuationSnapshot?.stocks?.[s.code],relative:valuationAssessment(s,valuationSnapshot,analyses)});
    const latest=analyses.reduce((date,row)=>row.t?.date>date?row.t.date:date,'');
    const stale=latest&&d.t.date!==latest;
    const score=d.score===null?(finite(d.known)?text(d.known)+' / 15（'+text(d.missing)+' 項待補）':'待補'):d.score+' / 15';
    const patterns=TYPES.filter(([key])=>s.signals?.[key]).map(([,name])=>name);
    const r=d.revenue,v=d.valuation,relative=d.relative;
    const price='<div class="sd-price"><strong>'+number(d.t.close)+'</strong>'+signed(d.change,'%')+'</div>';
    const statusClass=d.status==='偏強'?'sd-up':d.status==='偏弱'?'sd-down':d.status==='中性'?'sd-amber':'sd-muted';
    const summary='<div class="sd-overview"><div><span class="sd-code">'+text(s.code)+' · '+text(s.market||'未分類')+'</span><h3>'+text(s.name)+'</h3></div>'+price+'<p>'+text(d.t.date)+' 收盤 · 昨收 '+number(d.prev.close)+' · 成交 '+number(d.t.volume,0)+' 張'+(stale?' · 行情較舊':'')+'</p><button class="ghost" type="button" data-sd-detail>完整個股資訊</button></div>';
    const status=tile('綜合問診','<div class="sd-summary"><strong class="'+statusClass+'">'+text(d.status)+'</strong><span><b class="sd-up">偏多 '+d.up+'</b> · <b class="sd-down">偏空 '+d.down+'</b> · 有效 '+d.available+'/4</span></div><div class="sd-defense-content">'+defenseHtml(d,stale,null)+'</div>'+note('本站四項摘要：均線≥12／≤6；大戶週增≥+2／≤−2 個百分點；營收年增≥+20%／≤−20%；同日與近5日法人同向。每項偏多、偏空或中性，至少3項有效；多空數差≥2為偏強／偏弱，其餘中性。非原圖評分，也不代表買賣訊號。'),true);
    const maTile=tile('均線與乖離','<div class="sd-big sd-amber">'+score+'</div>'+fact('月線乖離',signed(d.monthBias,'%'))+fact('季線乖離',signed(d.quarterBias,'%'))+
      '<small class="sd-note">站上均線</small>'+lights(s.stand,['5','10','20','60','120','240'],'sd-gold')+
      '<small class="sd-note">收盤創高</small>'+lights(s.fresh,['5','10','20','60','120','360'],'sd-red')+
      '<small class="sd-note">均線排列</small>'+lights(s.order,['20>60','60>120','120>360'],'sd-purple'));
    const holdingBlock=(label,h)=>'<div class="sd-holding-block"><b>'+text(label)+'</b>'+fact('本週持股',h.current===null?'待補':number(h.current)+'%')+fact('前週持股',h.prior===null?'待補':number(h.prior)+'%')+fact('週增減',signed(h.delta,' pp'))+'</div>';
    const holdings=tile('集保大戶增減','<div class="sd-holding-status '+(d.holdingTrend==='雙增'?'sd-up':d.holdingTrend==='雙減'?'sd-down':'sd-amber')+'">'+text(d.holdingTrend)+'</div>'+holdingBlock('400 張以上',d.holdings400)+holdingBlock('1,000 張以上',d.holdings1000)+note(d.week?'集保 '+(d.priorWeek?d.priorWeek+' → ':'')+d.week+'；pp＝百分點。兩級距有重疊，不能加總；綜合問診維持原 400 張週增計分。':'集保週資料尚未齊'));
    const inst=tile('三大法人',fact(d.dayAligned?'今日淨買賣超':'最近法人日報',signed(d.daily,' 張',0))+fact('近 5 日淨買賣超',signed(d.five,' 張',0))+note((d.dayDate?'日報 '+d.dayDate:'日報待補')+(d.fiveDates?.length?' · 近5日 '+d.fiveDates.at(-1)+' → '+d.fiveDates[0]:'')+((d.dayDate&&!d.dayAligned)||(d.fiveDates?.length&&!d.fiveAligned)?' · 與最新行情未對齊，未列入問診判斷':'')+'；外資、投信、自營商合計。'));
    const rev=tile('營收成長',fact('年增率',signed(r?.yoy,'%'))+fact('月增率',signed(r?.mom,'%'))+fact('累計年增',signed(r?.ytd_yoy,'%'))+fact('連續年增為正',d.streak===null?'待補':(d.streak.complete?'':'至少 ')+d.streak.count+' 個月')+note(r?.month?'營收月份 '+r.month+' · 公開資訊觀測站':'尚無月營收資料'));
    const group=tile('族群與型態',fact('官方產業',text(s.industry||'未分類'))+'<div class="sd-tags">'+(d.membership.length?d.membership.map(g=>'<span>'+text(g)+'</span>').join(''):'<span class="sd-muted">目前未列入細分族群</span>')+'</div><small class="sd-note">現有型態候選</small><div class="sd-tags">'+(patterns.length?patterns.map(p=>'<span>'+text(p)+'</span>').join(''):'<span class="sd-muted">未出現既有型態候選</span>')+'</div>');
    const finRecord=financialReport?.stocks?.[s.code];
    const fin=financialMetrics(finRecord&&finRecord.market===s.market?finRecord:null,d.t.date);
    const finMissing=financialStatus==='loading'?'載入季報中':financialStatus==='ready'?'尚無已驗證季報':'財報暫未取得';
    const epsValue=n=>finite(n)?signed(n,' 元'):mutedText('歷史季報不足');
    const ttmKnown=finite(fin?.ttmEps);
    const peValue=finite(v?.pe)&&v.pe>0?coloredNumber(v.pe,'sd-value-pe',' 倍'):mutedText(v?(ttmKnown&&fin.ttmEps<=0?'近四季估算非正，不適用':'官方未公布／不適用'):'官方估值尚未取得');
    const ttmPe=ttmKnown&&fin.ttmEps>0&&validPrice(d.t.close)?coloredNumber(d.t.close/fin.ttmEps,'sd-value-pe',' 倍'):mutedText(ttmKnown?'近四季 EPS 非正，不適用':'歷史季報不足');
    const growthValue=finite(fin?.growth)?signed(fin.growth,'%')+(fin.growthStatus?' · '+text(fin.growthStatus):''):fin?.growthStatus?'<strong class="'+(fin.growthStatus==='由虧轉盈'||fin.growthStatus==='由零轉盈'||fin.growthStatus==='虧損縮小'?'sd-up':(fin.growthStatus==='虧損擴大'||fin.growthStatus==='由零轉虧')?'sd-down':'sd-neutral')+'">'+text(fin.growthStatus)+'</strong>':mutedText(fin?'歷史同期不足':finMissing);
    const val=tile('估值與獲利',fact('官方本益比',peValue)+fact('官方股價淨值比',v?coloredNumber(v.pb,'sd-value-pb',' 倍'):mutedText('官方估值尚未取得'))+fact('產業相對估值',relativeValue(relative,d.relativeReason))+
      fact('本年累計 EPS',fin?epsValue(fin.eps):mutedText(finMissing))+
      fact('近四季 EPS'+(fin?.ttmApprox?'（估算）':''),fin?epsValue(fin.ttmEps):mutedText(finMissing))+
      fact('前四季 EPS'+(fin?.ttmApprox?'（估算）':''),fin?epsValue(fin.priorTtmEps):mutedText(finMissing))+
      fact('獲利成長'+(fin?' · '+fin.growthBasis:''),growthValue)+
      fact('本年累計營益率',finite(fin?.margin)?signed(fin.margin,'%'):mutedText(fin?'不適用／未公布':finMissing))+
      fact('近四季推算本益比',ttmPe)+note((v?'官方估值日 '+v.date+(d.valuationAligned?'':'（與行情不同，暫不做同業比較）'):'官方估值尚未齊')+'；'+(fin?'財報截至 '+fin.period+'，來源：證交所／櫃買中心官方累計財報。非年度末四季 EPS 以累計差額估算，股本變動可能有差異。':'財報來源：證交所／櫃買中心。')+' 推算 PE 為歷史獲利口徑，非預估本益比。上櫃歷史未驗證時僅顯示當期。'));
    const defense=tile('價格參考線',fact('5 日線',coloredNumber(d.ma5,'sd-value-ma5'))+fact('10 日線',coloredNumber(d.ma10,'sd-value-ma10'))+fact('月線（20 日）',coloredNumber(d.ma20,'sd-value-ma20'))+fact('季線（60 日）',coloredNumber(d.ma60,'sd-value-ma60'))+fact('當天日 K 低點',coloredNumber(d.t?.low,'sd-value-low1'))+fact('近兩根日 K 低點',coloredNumber(d.twoLow,'sd-value-low2'))+fact('近三根日 K 低點',coloredNumber(d.threeLow,'sd-value-low3'))+note('按當日已完成日線計算；只是技術參考位，不是保證支撐或停損指令。'));
    const smcTile=tile('SMC 支撐壓力（含共振）','<div class="sd-smc-content"></div>',true);
    out.innerHTML=summary+'<div class="sd-grid">'+status+maTile+holdings+inst+rev+group+val+defense+smcTile+'</div>';
    const defenseEl=out.querySelector('.sd-defense-content');
    renderDiagnosisSmc(s,out.querySelector('.sd-smc-content'),m=>{if(defenseEl&&out.querySelector('.sd-defense-content')===defenseEl)defenseEl.innerHTML=defenseHtml(d,stale,m);});
    out.querySelector('[data-sd-detail]')?.addEventListener('click',e=>openStockDetail(s,e.currentTarget));
  }
  function search(){
    if(mode!=='live'||!analyses.length){out.innerHTML='<p class="sd-empty">請先載入官方盤後行情，再查詢股票問診。</p>';return;}
    if(activeCode){const s=analyses.find(x=>x.code===activeCode);if(s){renderStock(s);return;}activeCode='';}
    if(!submitted)return;
    const q=submitted.toLowerCase(),matches=analyses.filter(s=>s.code.toLowerCase().includes(q)||String(s.name).toLowerCase().includes(q));
    const exact=matches.find(s=>s.code.toLowerCase()===q||String(s.name).toLowerCase()===q);
    if(exact||matches.length===1){const s=exact||matches[0];activeCode=s.code;renderStock(s);return;}
    out.innerHTML=matches.length?'<p>找到 '+matches.length+' 檔，請選擇'+(matches.length>30?'（前 30 檔）':'')+'：</p><div class="sd-results">'+matches.slice(0,30).map(s=>'<button class="ghost" type="button" data-sd-code="'+text(s.code)+'">'+text(s.code)+' '+text(s.name)+'</button>').join('')+'</div>':'<p class="sd-empty">找不到此股票，請確認代號或名稱。</p>';
    out.querySelectorAll('[data-sd-code]').forEach(b=>b.addEventListener('click',()=>{activeCode=b.dataset.sdCode;search();}));
  }
  form.addEventListener('submit',e=>{e.preventDefault();submitted=input.value.trim();activeCode='';if(submitted){loadFinancials();search();}else out.innerHTML='<p class="sd-empty">請輸入股票代號或名稱。</p>';});
  for(const event of ['stock-data-ready','cb-chip-data-ready','stock-valuation-ready','stock-revenue-ready'])window.addEventListener(event,()=>{if(submitted)search();});
})();

/* One floating return: select the open row currently under the viewport, not a fixed page. */
(() => {
  const button=document.getElementById('page-return');
  if(!button)return;
  const detailReturn=document.getElementById('detail-return');
  const dialog=document.getElementById('detail-modal');
  const selector='main section:not(.heading):not(#screen), main .rv2-panel, main details[open]';
  const preferredTop=56, showAfter=40;
  let frame=0, target=null;
  const activeRow=()=>{
    const rows=document.querySelectorAll(selector);
    let best=null;
    for(const row of rows){
      // Hidden tabs, closed ancestor accordions and empty wrappers must not capture return.
      if(row.closest('[hidden]')||row.closest('details:not([open])'))continue;
      const rect=row.getBoundingClientRect();
      if(rect.width<=0||rect.height<=0||rect.top>preferredTop||rect.bottom<=preferredTop)continue;
      if(!best||best.row.contains(row)||(!row.contains(best.row)&&rect.top>best.rect.top))
        best={row,rect};
    }
    // Across small gaps between rows, only return to a row still on screen.
    if(!best){
      for(const row of rows){
        if(row.closest('[hidden]')||row.closest('details:not([open])'))continue;
        const rect=row.getBoundingClientRect();
        if(rect.width<=0||rect.height<=0||rect.top>0||rect.bottom<=0)continue;
        if(!best||best.row.contains(row)||(!row.contains(best.row)&&rect.top>best.rect.top))
          best={row,rect};
      }
    }
    return best;
  };
  function update(){
    frame=0;
    const current=document.querySelector('dialog[open]')?null:activeRow();
    target=current&&current.rect.top<-showAfter?current.row:null;
    button.hidden=!target;
  }
  function schedule(){
    if(!frame)frame=window.requestAnimationFrame(update);
  }
  button.addEventListener('click',()=>{
    // Recalculate at click time: tabs or sections may have rerendered since the last scroll.
    update();
    if(!target)return;
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    target.scrollIntoView({block:'start',behavior:reduced?'instant':'smooth'});
  });
  detailReturn?.addEventListener('click',()=>{
    if(!dialog?.open)return;
    // Scroll the stock's own dialog, without closing it or resetting expanded cards.
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    dialog.scrollTo({top:0,behavior:reduced?'instant':'smooth'});
  });
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  document.addEventListener('toggle',schedule,true);
  document.addEventListener('click',schedule);
  document.addEventListener('close',schedule,true);
  // Dynamic radar results and disclosure panels can change height without any scroll event.
  const main=document.querySelector('main');
  if(main&&typeof MutationObserver==='function'){
    const observer=new MutationObserver(schedule);
    observer.observe(main,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open','aria-expanded']});
  }
  update();
})();
