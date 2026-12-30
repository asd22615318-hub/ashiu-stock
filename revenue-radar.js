/* Official monthly revenue, grouped by the site's existing stock taxonomy. */
(() => {
  let report = null;
  window.getStockRevenueReport=()=>report;
  let error = '';
  let positiveOnly = true;
  let market = 'all';
  let query = '';
  let leadersOpen = true;
  let rvVolumeMin=500;
  const rvVolumeOptions=[500,1000,1500,2000,3000,5000];
  const percent = value => value == null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
  const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const stockCard = stock => `<button class="revenue-stock" type="button" data-code="${esc(stock.code)}" ${stock.quote ? '' : 'disabled'}><span class="revenue-stock-name"><strong>${esc(stock.name)}</strong><small>${esc(stock.code)} · ${esc(stock.revenue.market)} · 當日量 ${rvVolumeValue(stock.quote)}</small></span><span class="revenue-stock-metric revenue-stock-score"><small>均線分數</small>${rvValue(stock.quote?.score,'ma',stock.quote?.score==null?'待補':stock.quote.score+'/15')}</span><span class="revenue-stock-metric revenue-stock-yoy"><small>年增</small>${rvValue(stock.revenue.yoy)}</span><span class="revenue-stock-metric revenue-stock-mom"><small>月增</small>${rvValue(stock.revenue.mom)}</span><span class="revenue-stock-metric"><small>累計年增</small>${rvValue(stock.revenue.ytd_yoy)}</span></button>`;
  const searchCard = (stock,latestDate) => `<article class="revenue-stock revenue-search-card"><span class="revenue-stock-name">${stock.quote ? `<button type="button" class="revenue-stock-open" data-code="${esc(stock.code)}">${esc(stock.name)} ↗</button>` : `<strong>${esc(stock.name)}</strong>`}<small>${esc(stock.code)} · ${esc(stock.revenue.market)}${stock.quote ? ' · 點名稱看完整個股資訊' : ' · 暫無日線個股資訊'}</small><small>行情量 ${rvVolumeValue(stock.quote)} · ${esc(stock.quote?.bars?.at(-1)?.date||'待補')} · <span class="rv2-tone-${rvVolumePass(stock.quote,latestDate,rvVolumeMin)?'cool':'warning'}">${rvVolumeStatus(stock.quote,latestDate,rvVolumeMin)}</span></small></span><span class="revenue-stock-metric revenue-stock-score"><small>均線分數</small>${rvValue(stock.quote?.score,'ma',stock.quote?.score==null?'待補':stock.quote.score+'/15')}</span><span class="revenue-stock-metric revenue-stock-yoy"><small>年增</small>${rvValue(stock.revenue.yoy)}</span><span class="revenue-stock-metric revenue-stock-mom"><small>月增</small>${rvValue(stock.revenue.mom)}</span><span class="revenue-stock-metric"><small>累計年增</small>${rvValue(stock.revenue.ytd_yoy)}</span></article>`;


  function revenueMonthOffset(month,offset){
    if(!/^\d{4}-\d{2}$/.test(month||''))return '';
    const [year,m]=month.split('-').map(Number);
    if(m<1||m>12)return '';
    const date=new Date(Date.UTC(year,m-1+offset,1));
    return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0');
  }
  // 2.0: explicit missing values, contiguous calendar months, no estimates.
  const rvFinite = Number.isFinite;
  const rvMean = xs => xs.length && xs.every(rvFinite) ? average(xs) : null;
  const rvMedian = xs => { const v=xs.filter(rvFinite).sort((a,b)=>a-b); return v.length?(v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2:null; };
  const rvYoy = (r,m) => m===r.month&&rvFinite(r.yoy)?r.yoy:r.previous_month===m&&rvFinite(r.previous_yoy)?r.previous_yoy:r.yoy_history?.[m]??null;
  const rvAmount = (r,m) => {const v=r.amount_history?.[m];return rvFinite(v)&&v>=0?v:null;};
  const rvMonths = (r,n,offset=0) => Array.from({length:n},(_,i)=>revenueMonthOffset(r.month,offset-i));
  function rvMetrics(r,q){
    const ys=rvMonths(r,6).map(m=>rvYoy(r,m)),[a,b,c]=ys;
    let streak=0;while(streak<60&&rvYoy(r,revenueMonthOffset(r.month,-streak))>0)streak++;
    const before=rvYoy(r,revenueMonthOffset(r.month,-streak));
    const turn=streak>=1&&streak<=3&&rvFinite(before)&&before<0;
    const accel=ys.slice(0,3).every(rvFinite)&&a>=20&&a>b&&b>c;
    const stable=streak>=6&&ys.slice(0,3).every(v=>rvFinite(v)&&v>=15);
    const amounts=rvMonths(r,3).map(m=>rvAmount(r,m)),yearAgo=rvMonths(r,3,-12).map(m=>rvAmount(r,m));
    const mean=rvMean(amounts),base=rvMean(yearAgo),three=mean!==null&&base>0?(mean/base-1)*100:null;
    const bars=q?.bars||[],close=bars.at(-1)?.close;
    const gap=n=>{const xs=bars.slice(-n).map(b=>b.close);return xs.length===n&&xs.every(v=>rvFinite(v)&&v>0)&&rvFinite(close)&&close>0?(close/average(xs)-1)*100:null;};
    const gap240=gap(240),gap20=gap(20);
    const highs=[12,36,60].filter(n=>{const values=rvMonths(r,n).map(m=>rvAmount(r,m));return values.every(rvFinite)&&values[0]>Math.max(...values.slice(1));});
    const lastYear=rvAmount(r,revenueMonthOffset(r.month,-11));
    return {ys,streak,turn,accel,stable,three,mean,gap240,gap20,highs,lastYear,
      nextMonth:revenueMonthOffset(r.month,1),divergence:(turn||accel||stable)&&rvFinite(gap240)&&Math.abs(gap240)<=15};
  }
  function rvSector(members,month){
    const valid=members.filter(s=>s.revenue.month===month&&rvFinite(s.revenue.yoy));
    const paired=valid.filter(s=>rvFinite(rvYoy(s.revenue,revenueMonthOffset(month,-1))));
    const med=rvMedian(valid.map(s=>s.revenue.yoy));
    return {median:med,delta:paired.length>=5?rvMedian(paired.map(s=>s.revenue.yoy))-rvMedian(paired.map(s=>rvYoy(s.revenue,revenueMonthOffset(month,-1)))):null,
      paired:paired.length,coverage:valid.length,positiveShare:valid.length?100*valid.filter(s=>s.revenue.yoy>0).length/valid.length:null,
      turns:valid.filter(s=>rvMetrics(s.revenue,null).turn).length};
  }
  function rvScore(r,q,m,sector,chip){
    const parts=[];
    const add=(name,max,value)=>parts.push({name,max,points:rvFinite(value)?Math.max(0,Math.min(max,value)):null});
    const tier=(v,limits)=>!rvFinite(v)?null:limits.find(([threshold])=>v>=threshold)?.[1]??0;
    add('最新年增',10,tier(r.yoy,[[30,10],[20,8],[10,6],[0.000001,3]]));
    add('近三月營收年增',10,tier(m.three,[[30,10],[20,8],[10,6],[0.000001,3]]));
    add('連續加速',10,m.ys.slice(0,3).every(rvFinite)?(m.accel?10:0):null);
    const streakKnown=m.streak>=5||rvFinite(rvYoy(r,revenueMonthOffset(r.month,-m.streak)));
    add('正成長連續月',5,streakKnown?Math.min(5,m.streak):null);
    add('累計年增',5,tier(r.ytd_yoy,[[20,5],[10,4],[0.000001,2]]));
    const pricePoints=g=>rvFinite(g)?(Math.abs(g)<=15?10:Math.abs(g)<=30?5:0):null;
    add('年線位置',10,pricePoints(m.gap240));add('月線位置',10,pricePoints(m.gap20));
    // No quarterly profitability source in this repository; reserve these weights.
    add('營益率改善',10,null);add('毛利率改善',5,null);
    add('既有均線分數',10,rvFinite(q?.score)?q.score/15*10:null);
    add('法人近五日淨流向',3,rvFinite(chip?.flow)?(chip.flow>0?3:0):null);
    add('400張大戶週變化',2,rvFinite(chip?.holders)?(chip.holders>0?2:0):null);
    add('族群營收中位數',10,sector?.coverage>=5?tier(sector.median,[[30,10],[20,8],[10,6],[0.000001,3]]):null);
    const known=parts.filter(p=>p.points!==null);
    return {parts,earned:known.reduce((sum,p)=>sum+p.points,0),available:known.reduce((sum,p)=>sum+p.max,0)};
  }
  function rvThreshold(m,target=20){
    const base=m.lastYear>0?m.lastYear:null,goal=base===null?null:Math.ceil(base*(1+target/100)-1e-9);
    return {base,goal,combined:goal!==null&&m.mean!==null?Math.ceil(Math.max(goal,m.mean)):null};
  }
  function rvChartRows(r,q,n=12){
    const bars=q?.bars||[],lastMonth=bars.at(-1)?.date?.slice(0,7);
    const prices=new Map();
    for(const b of bars){const month=b.date?.slice(0,7);if(month&&month<lastMonth&&rvFinite(b.close)&&b.close>0)prices.set(month,b.close);}
    return rvMonths(r,n).reverse().map(month=>({month,yoy:rvYoy(r,month),amount:rvAmount(r,month),price:prices.get(month)??null}));
  }
  // Observation checklist; independent of the existing 100-point revenue score.
  function rvConfluence(metrics,quote,chip,heat,latestDate){
    const current=!!latestDate&&quote?.bars?.at(-1)?.date===latestDate;
    const check=(v,test)=>rvFinite(v)?test(v):null;
    const dateGap=(later,earlier)=>later&&earlier?(Date.parse(later)-Date.parse(earlier))/86400000:NaN;
    const holderAge=dateGap(latestDate,chip?.holderDate),holderInterval=dateGap(chip?.holderDate,chip?.holderPriorDate);
    const holderFresh=holderAge>=0&&holderAge<=14&&holderInterval>=4&&holderInterval<=10;
    const checks=[
      {name:'均線≥10／15',pass:current?check(quote.score,v=>v>=10):null},
      {name:'族群綜合熱度≥65',pass:current&&heat&&heat.date===latestDate?check(heat.all,v=>v>=65):null},
      {name:'法人近5日淨流向為正',pass:current?check(chip?.flow,v=>v>0):null},
      {name:'400張大戶週增為正',pass:current&&holderFresh?check(chip?.holders,v=>v>0):null},
    ];
    const confirmed=checks.filter(c=>c.pass===true).length,known=checks.filter(c=>c.pass!==null).length;
    const stretch=rvFinite(metrics.gap20)?metrics.gap20>10:null;
    const eligible=current&&metrics.divergence;
    const level=!eligible?'none':stretch===true?'extended':confirmed===4?'four':known<4?'pending':confirmed>=2?'partial':'watch';
    return {eligible,confirmed,known,checks,stretch,level};
  }
  // Taiwan market convention: positive red, negative green; risk and missing are separate.
  function rvColorTone(kind,value){
    if(!rvFinite(value))return 'missing';
    if(kind==='signed')return value>0?'positive':value<0?'negative':'neutral';
    if(kind==='heat')return value>=65?'positive':value>=45?'gold':'cool';
    if(kind==='ma')return value>=10?'gold':value>=5?'cool':'neutral';
    if(kind==='yearGap')return Math.abs(value)>15?'warning':'cool';
    if(kind==='monthGap')return value>10?'warning':'cool';
    return kind==='score'?'gold':'cool';
  }
  // Official daily bar volume is already in lots (張), never shares.
  function rvVolumePass(quote,latestDate,minVolume){
    const bar=quote?.bars?.at(-1);
    return !!latestDate&&bar?.date===latestDate&&rvFinite(bar.volume)&&rvFinite(minVolume)&&minVolume>=500&&bar.volume>=minVolume;
  }
  function rvVolumeStatus(quote,latestDate,minVolume){
    const bar=quote?.bars?.at(-1);
    if(!latestDate||bar?.date!==latestDate||!rvFinite(bar.volume))return '未納入：最新交易日成交量待補';
    if(!rvVolumePass(quote,latestDate,minVolume))return '未納入：成交量低於門檻';
    return '成交量符合門檻';
  }
  window.revenueRadarModel={rvMetrics,rvSector,rvScore,rvThreshold,rvChartRows,rvConfluence,rvColorTone,revenueCycleCard,rvOldTurnCard,rvVolumePass,rvVolumeStatus};
  function revenueGrowthHistory(revenue){
    if(!revenue||!revenueMonthOffset(revenue.month,0))return null;
    const prior=revenueMonthOffset(revenue.month,-1),before=revenueMonthOffset(revenue.month,-2);
    const current=revenue.yoy;
    const previous=revenue.previous_month===prior&&Number.isFinite(revenue.previous_yoy)?revenue.previous_yoy:revenue.yoy_history?.[prior];
    const earlier=revenue.yoy_history?.[before];
    if(!Number.isFinite(current)||!Number.isFinite(previous))return null;
    return {current,previous,earlier,prior,before};
  }
  function revenueEarlyBase(quote){
    const last=quote?.bars?.at(-1);
    return last&&Number.isFinite(last.volume)&&last.volume>=500?{}:null;
  }
  function revenueLeaderSignal(revenue,quote){
    const history=revenueGrowthHistory(revenue),base=revenueEarlyBase(quote);
    if(!history||!base||!Number.isFinite(history.earlier)||!Number.isFinite(revenue.mom))return null;
    const {current,previous,earlier}=history;
    if(!(current>0&&current>previous&&previous>earlier&&revenue.mom>0&&(current>=20||revenue.mom>=10)))return null;
    return {...base,...history};
  }
  function revenuePeerConfirmation(groups,stocks,revenues,strength,month,latestDate,minVolume){
    const confirmed=new Map();
    for(const [name,codes] of groups){
      const ranking=[...codes].flatMap(code=>strength.members.get(code)||[]).find(g=>g.name===name&&Number.isFinite(g.rank));
      if(!ranking||ranking.bucket!=='strong'||ranking.value<=0)continue;
      const peers=[...new Set(codes)].filter(code=>{
        const revenue=revenues[code],quote=stocks.get(code),h=revenueGrowthHistory(revenue);
        return rvVolumePass(quote,latestDate,minVolume)&&quote?.bars?.at(-1)?.date===strength.end&&revenue?.month===month&&h&&h.current>0&&h.current>h.previous&&Number.isFinite(revenue.mom)&&revenue.mom>0;
      });
      if(peers.length>=2)confirmed.set(name,{...ranking,peers});
    }
    return confirmed;
  }
  function revenueEarlySignal(revenue,quote,confirmations,strength){
    const history=revenueGrowthHistory(revenue),base=revenueEarlyBase(quote);
    if(!history||!base||!Number.isFinite(revenue.mom)||!(history.current>=-10&&history.current>history.previous&&revenue.mom>0))return null;
    if(revenueLeaderSignal(revenue,quote))return null;
    const groups=(strength.members.get(quote.code)||[]).flatMap(g=>{
      const confirmed=confirmations.get(g.name);
      if(!confirmed)return [];
      const peers=confirmed.peers.filter(code=>code!==quote.code);
      return peers.length>=2?[{...confirmed,peers}]:[];
    }).sort((a,b)=>a.rank-b.rank);
    return groups.length?{...base,...history,group:groups[0]}:null;
  }
  function rvOldCard(stock,body){
    return `<article class="rv-old-card"><button type="button" class="revenue-stock-open" data-code="${esc(stock.code)}">${esc(stock.code)} ${esc(stock.name)} ↗</button>${body}</article>`;
  }
  const rvOldMetric=(label,value,kind='signed',display=percent(value))=>`<span>${esc(label)} ${rvValue(value,kind,display)}</span>`;
  const rvOldScore=stock=>rvOldMetric('均線',stock.quote?.score,'ma',stock.quote?.score==null?'待補':stock.quote.score+'/15');
  const rvOldPrice=(label,value)=>rvOldMetric(label,value,'price',rvFinite(value)?fmt(value):'待補');
  function revenueCycleCard(stock){
    const r=stock.revenue,h=stock.result,t=stock.quote.bars.at(-1);
    return rvOldCard(stock,`<p class="rv-old-date">營收月份 ${esc(r.month)} · 行情 ${esc(t.date)}</p><div class="rv2-metrics rv-old-metrics">${rvOldMetric('年增',r.yoy)}${rvOldMetric('月增',r.mom)}${rvOldMetric('前月年增',h.previous)}${Number.isFinite(h.earlier)?rvOldMetric('前兩月年增',h.earlier):''}${rvOldPrice('收盤',t.close)}${rvOldMetric('成交量',t.volume,'amount',rvVolumeText(t.volume))}${rvOldScore(stock)}</div>${h.group?`<p class="rv2-tone-gold">${esc(h.group.name)} · 其他 ${h.group.peers.length} 檔營收改善</p>`:''}`);
  }
  function rvOldTurnCard(stock,sustained=false){
    const r=stock.revenue,h=stock.result,t=stock.quote.t;
    const tag=sustained?`${esc(h.turned)} 轉正 · 連續 ${h.streak} 個月年增為正`:esc(h.route);
    return rvOldCard(stock,`<p class="rv-old-date">營收月份 ${esc(r.month)} · 行情 ${esc(t.date)}</p><p><span class="rv2-tag rv2-tag-growth">${tag}</span></p><div class="rv2-metrics rv-old-metrics">${sustained?'':rvOldMetric('前月年增',r.previous_yoy)}${rvOldMetric('最新年增',r.yoy)}${rvOldPrice('收盤',t.close)}${rvOldPrice('MA240',h.annual)}${rvOldMetric('年線乖離',h.gap*100,'yearGap')}${rvOldMetric('成交量',t.volume,'amount',rvVolumeText(t.volume))}${rvOldScore(stock)}</div>`);
  }
  function revenueCyclePanel(title,rows,rules,strength){
    return '<details class="revenue-turns" open><summary style="color:#ffe298;font-size:20px;font-weight:800;line-height:1.5">'+title+' <small>'+rows.length+' 檔</small></summary><details style="margin:10px 0;color:#dce5ef"><summary style="cursor:pointer">查看篩選條件</summary><p>'+rules+'</p><p>共同條件：最新交易日成交量≥'+rvNumber(rvVolumeMin)+'張；不限制股價、均線位置或近期漲幅。缺少必要資料不列入。依最新已載入月報觀察，非歷史勝率回測；營收月份不代表當時已公告。</p></details><div class="revenue-members">'+(rows.length?revenueGroupedCards(rows,revenueCycleCard,strength):'<p>目前沒有資料齊全且符合條件的個股。</p>')+'</div></details>';
  }

  function revenueTurnaround(revenue,quote){
    if(!revenue||!quote||!Number.isFinite(revenue.yoy)||!Number.isFinite(revenue.previous_yoy))return null;
    const [year,month]=revenue.month.split('-').map(Number),expected=(month===1?year-1:year)+'-'+String(month===1?12:month-1).padStart(2,'0');
    const turnaround=revenue.previous_yoy<0&&revenue.yoy>0;
    const acceleration=revenue.previous_yoy>0&&revenue.yoy>revenue.previous_yoy;
    if(revenue.previous_month!==expected||!(turnaround||acceleration))return null;
    const bars=quote.bars;if(!Number.isFinite(bars.at(-1)?.volume)||bars.at(-1).volume<500)return null;
    if(bars.length<240||bars.slice(-240).some(b=>!Number.isFinite(b.close)||b.close<=0))return null;
    const annual=bars.slice(-240).reduce((sum,b)=>sum+b.close,0)/240,gap=bars.at(-1).close/annual-1;
    return Math.abs(gap)<=.10+1e-9?{annual,gap,route:turnaround?'由負轉正':'正成長加速'}:null;
  }
  function sustainedPositive(revenue,quote){
    if(!revenue||!quote)return null;
    const [year,month]=revenue.month.split('-').map(Number),history=revenue.yoy_history||{};
    let streak=0,first=month;
    for(let m=month;m>=1;m--){
      const key=year+'-'+String(m).padStart(2,'0');
      if(!Number.isFinite(history[key])||history[key]<=0)break;
      streak++;first=m;
    }
    if(streak<2)return null;
    const before=first===1?(year-1)+'-12':year+'-'+String(first-1).padStart(2,'0');
    if(!Number.isFinite(history[before])||history[before]>=0)return null;
    const bars=quote.bars;
    if(bars.length<240||!Number.isFinite(bars.at(-1).volume)||bars.at(-1).volume<500||bars.slice(-240).some(b=>!Number.isFinite(b.close)||b.close<=0))return null;
    const annual=bars.slice(-240).reduce((sum,b)=>sum+b.close,0)/240,gap=bars.at(-1).close/annual-1;
    return Math.abs(gap)<=.10+1e-9?{annual,gap,streak,turned:year+'-'+String(first).padStart(2,'0')}:null;
  }
  function revenueSectorStrength(groups,stocks){
    const dates=[...new Set([...stocks.values()].flatMap(s=>s.bars.slice(-6).map(b=>b.date)))].sort().slice(-6),end=dates.at(-1),start=dates[0];
    const members=new Map(),ranked=[];
    for(const [name,codes] of groups){
      const returns=[];
      for(const code of new Set(codes)){
        if(!members.has(code))members.set(code,[]);
        const stock=stocks.get(code),bars=stock?.bars||[],first=bars.find(b=>b.date===start),last=bars.at(-1);
        if(dates.length===6&&last?.date===end&&Number.isFinite(first?.close)&&first.close>0&&Number.isFinite(last.close)&&last.close>0)returns.push(last.close/first.close-1);
      }
      if(returns.length>=3)ranked.push({name,value:average(returns),coverage:returns.length});
    }
    ranked.sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name));
    ranked.forEach((g,i)=>{
      const same=ranked.filter(t=>Math.abs(t.value-g.value)<1e-12),first=ranked.findIndex(t=>t===same[0]),rank=first+(same.length+1)/2;
      const position=ranked.length>1?(rank-1)/(ranked.length-1):.5;
      Object.assign(g,{rank,total:ranked.length,bucket:position<=.2?'strong':position>=.8?'weak':'normal'});
    });
    const ranking=new Map(ranked.map(g=>[g.name,g]));
    for(const [name,codes] of groups)for(const code of new Set(codes)){
      if(!members.has(code))members.set(code,[]);
      members.get(code).push(ranking.get(name)||{name,bucket:'unknown'});
    }
    // Unranked stocks use their official exchange industry only.
    for(const [code,stock] of stocks){
      if(members.get(code)?.length)continue;
      members.set(code,[{name:stock.industry||'官方分類待補',bucket:'unknown',classification:'官方產業'}]);
    }
    return {members,start,end};
  }
  function revenueGroupedCards(rows,card,strength){
    const buckets=[['strong','強勢族群','#ffd66e'],['normal','一般族群','#8ed8ff'],['weak','弱勢族群','#75e3b0'],['unknown','官方分類／強弱待補','#b9c4d0']];
    const entries=rows.map(stock=>{
      let all=(strength.members.get(stock.code)||[]).slice().sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity));
      if(!all.some(g=>Number.isFinite(g.rank)))all=[{name:stock.quote?.industry||'官方分類待補',bucket:'unknown',classification:'官方產業'}];
      return {stock,all,bucket:all.find(g=>Number.isFinite(g.rank))?.bucket||'unknown'};
    });
    const entryHtml=({stock,all})=>`<div style="min-width:0">${card(stock)}<p class="rv-old-group">${all.length?all.map(g=>`<span class="rv-old-sector rv-old-sector-${esc(g.bucket||'unknown')}">${esc(g.name)}${Number.isFinite(g.rank)?' #'+Number(g.rank.toFixed(1))+'/'+g.total+' · 5日 '+rvValue(g.value*100):' · '+esc(g.classification||'族群強弱資料不足')}</span>`).join(''):'尚無對應細分族群'}</p></div>`;
    return '<p style="color:#dce5ef">族群近5日漲幅排名 · '+esc(strength.start||'—')+'～'+esc(strength.end||'—')+'</p>'+
      buckets.map(([key,label,color])=>{
        const selected=entries.filter(e=>e.bucket===key);
        let content=selected.map(entryHtml).join('');
        if(key==='unknown'){
          const categories=new Map();
          for(const entry of selected){
            const name=entry.stock.quote?.industry||'官方分類待補';
            if(!categories.has(name))categories.set(name,[]);
            categories.get(name).push(entry);
          }
          content=[...categories].map(([name,members])=>'<details open style="grid-column:1/-1;min-width:0;border:1px solid #344052;border-radius:8px;padding:10px"><summary style="font-weight:800;color:#ffe298;cursor:pointer">'+esc(name)+' · '+members.length+' 檔</summary><div class="revenue-members" style="margin-top:10px">'+members.map(entryHtml).join('')+'</div></details>').join('');
        }
        return '<details open style="grid-column:1/-1;min-width:0;border:1px solid #746346;border-radius:10px;padding:12px;margin-top:10px"><summary style="color:'+color+';font-size:17px;font-weight:800;cursor:pointer">'+label+' · '+selected.length+' 檔<span style="font-size:13px;margin-left:10px;color:#dce5ef">展開／收合</span></summary><div class="revenue-members" style="margin-top:12px">'+content+'</div></details>';
      }).join('');
  }
  let rvFilter='gap',rvOrder='confluence',rvLimit='30',rvSectorFilter='all',rvConfirmation='all',rvZone='v2';
  const rvNumber = n => rvFinite(n)?n.toLocaleString('zh-TW',{maximumFractionDigits:0}):'待補';
  const rvScoreText = v => v.available ? v.earned.toFixed(1)+'／100（已評 '+v.available+' 分）':'待補';
  const rvGapLabel = g => !rvFinite(g)?'年線待補':g< -15?'年線下方逾15%':g<0?'年線下方0–15%':g<=15?'年線上方0–15%':g<=30?'年線上方15–30%':g<=50?'年線上方30–50%':'年線上方逾50%';
  function rvChip(code,q){
    if(typeof mode==='undefined'||mode!=='live'||!q)return {};
    let flow=null,holders=null;
    if(typeof institutionalFlow==='function'){
      const result=institutionalFlow(code,5);
      if(result?.dates?.[0]===q.bars.at(-1)?.date)flow=result.percent;
    }
    if(typeof ownership!=='undefined'){
      const weeks=ownership?.weeks||[],last=weeks.at(-1),prior=weeks.at(-2);
      const a=last?.stocks?.[code]?.['400'],b=prior?.stocks?.[code]?.['400'];
      if(rvFinite(a)&&rvFinite(b)&&!last.invalid_stocks?.[code]&&!prior.invalid_stocks?.[code])holders=a-b;
    }
    return {flow,holders,holderDate:typeof ownership!=='undefined'?ownership?.weeks?.at(-1)?.date:null,holderPriorDate:typeof ownership!=='undefined'?ownership?.weeks?.at(-2)?.date:null};
  }
  function rvTags(m){
    return [m.turn?'營收近1–3月轉正':'',m.accel?'加速成長':'',m.stable?'穩定成長':'',m.divergence?'營收股價落差':'',...m.highs.map(n=>n+'月營收新高')].filter(Boolean);
  }
  const rvValue = (value,kind='signed',label=percent(value))=>`<b class="rv2-value rv2-tone-${rvColorTone(kind,value)}">${esc(String(label))}</b>`;
  const rvVolumeText=v=>rvFinite(v)?v.toLocaleString('zh-TW',{maximumFractionDigits:3})+' 張':'待補';
  const rvVolumeValue = quote=>{const v=quote?.bars?.at(-1)?.volume;return rvValue(v,'amount',rvVolumeText(v));};
  const rvTagHtml = m => rvTags(m).length?rvTags(m).map(tag=>`<span class="rv2-tag ${tag==='營收股價落差'?'rv2-tag-gap':'rv2-tag-growth'}">${esc(tag)}</span>`).join(''):'<span class="rv2-tag rv2-tag-neutral">一般觀察</span>';
  const rvLevelNames={four:'四項共振',partial:'部分共振',pending:'資料待補',watch:'一般觀察',extended:'月線乖離偏高',none:'非落差名單'};
  function rvConfluenceHtml(s,detail=false){
    const c=s.confluence,heat=s.heat,chip=s.chip;
    if(!c)return '';
    return `<div class="rv2-confirm"><div class="rv2-title"><strong class="rv2-level rv2-level-${c.level}">${rvLevelNames[c.level]} · ${c.confirmed}/4 項符合</strong><small>資料齊備 ${c.known}/4</small></div><div class="rv2-metrics"><span>族群熱度 ${rvValue(heat?.all,'heat',rvFinite(heat?.all)?heat.all.toFixed(1):'待補')}</span><span>起漲熱度 ${rvValue(heat?.early,'heat',rvFinite(heat?.early)?heat.early.toFixed(1):'待補')}</span><span>法人5日 ${rvValue(chip?.flow)}</span><span>大戶週增 ${rvValue(chip?.holders,'signed',rvFinite(chip?.holders)?(chip.holders>0?'+':'')+chip.holders.toFixed(2)+' pp':'待補')}</span><span>月線乖離 ${rvValue(s.metrics.gap20,'monthGap')}</span></div><small>熱度族群：${esc(heat?.name||'待補')} · ${esc(heat?.date||'日期待補')} · 集保 ${esc(chip?.holderDate||'待補')}</small>${detail?`<ul>${c.checks.map(k=>`<li>${esc(k.name)}：${rvValue(k.pass===null?null:k.pass?1:-1,'signed',k.pass===null?'待補':k.pass?'符合':'不符合')}</li>`).join('')}</ul>`:''}</div>`;
  }
  function rvCard(s){
    const m=s.metrics;
    return `<article class="rv2-card rv2-card-${s.confluence?.level||'none'}"><div class="rv2-title"><button type="button" class="revenue-v2-open" data-code="${esc(s.code)}">${esc(s.code)} ${esc(s.name)} ↗</button><strong class="rv2-rating">${rvScoreText(s.rating)}</strong></div><p class="rv2-tags">${rvTagHtml(m)} <span class="rv2-tone-${rvColorTone('yearGap',m.gap240)}">${esc(rvGapLabel(m.gap240))}</span></p><div class="rv2-metrics"><span>年增 ${rvValue(s.revenue.yoy)}</span><span>三月年增 ${rvValue(m.three)}</span><span>年線乖離 ${rvValue(m.gap240,'yearGap')}</span><span>均線 ${rvValue(s.quote?.score,'ma',rvFinite(s.quote?.score)?s.quote.score+'/15':'待補')}</span><span>成交量 ${rvVolumeValue(s.quote)}</span></div><small>${esc(s.sector?.name||'族群有效樣本待補')} · 行情 ${esc(s.quote?.bars?.at(-1)?.date||'待補')}</small>${rvConfluenceHtml(s)}</article>`;
  }
  function rvPlot(rows,key,title,unit){
    const valid=rows.map(r=>r[key]).filter(rvFinite),seriesColor=key==='yoy'?'#ff929b':key==='amount'?'#fadd87':'#79d6ed';
    if(!valid.length)return `<p>${title}：資料待補。</p>`;
    let min=Math.min(...valid),max=Math.max(...valid);
    if(key==='yoy'){min=Math.min(0,min);max=Math.max(0,max);}
    if(min===max){min-=1;max+=1;}
    const x=i=>47+i*300/Math.max(1,rows.length-1),y=v=>12+(max-v)/(max-min)*94;
    const lines=rows.map((r,i)=>i&&rvFinite(r[key])&&rvFinite(rows[i-1][key])?`<line x1="${x(i-1)}" y1="${y(rows[i-1][key])}" x2="${x(i)}" y2="${y(r[key])}" stroke="${seriesColor}" stroke-width="2"/>`:'').join('');
    const dots=rows.map((r,i)=>rvFinite(r[key])?`<circle cx="${x(i)}" cy="${y(r[key])}" r="3" fill="${seriesColor}"><title>${esc(r.month)}：${r[key].toFixed(1)} ${unit}</title></circle>`:'').join('');
    return `<figure style="margin:12px 0"><figcaption style="color:${seriesColor};font-weight:700">${title}（${unit}）</figcaption><svg role="img" aria-label="${title}" viewBox="0 0 360 126" style="width:100%;display:block"><text x="2" y="15" fill="currentColor" font-size="10">${Number(max.toPrecision(3))}</text><text x="2" y="106" fill="currentColor" font-size="10">${Number(min.toPrecision(3))}</text><path d="M47 12V106H347" fill="none" stroke="#65778b"/>${key==='yoy'?`<line x1="47" x2="347" y1="${y(0)}" y2="${y(0)}" stroke="#65778b" stroke-dasharray="3 3"/>`:''}${lines}${dots}${rows.map((r,i)=>i===0||i===rows.length-1||i%3===0?`<text x="${x(i)}" y="121" text-anchor="middle" fill="currentColor" font-size="10">${esc(r.month.slice(5))}月</text>`:'').join('')}</svg></figure>`;
  }
  function rvDetail(s,root){
    const dialog=root.querySelector('#rv2-dialog'),m=s.metrics,rows=rvChartRows(s.revenue,s.quote);
    const amount=n=>rvFinite(n)?rvNumber(n)+' 千元':'待補';
    const updateThreshold=target=>{const t=rvThreshold(m,target);dialog.querySelector('#rv2-threshold').innerHTML=`年增0%基準：${rvValue(t.base,'amount',amount(t.base))}（轉正需高於）<br>年增+${target}%門檻：${rvValue(t.goal,'score',amount(t.goal))}<br>近三月平均：${rvValue(m.mean,'amount',amount(m.mean))}<br>綜合門檻（兩者較高）：${rvValue(t.combined,'score',amount(t.combined))}`;};
    dialog.querySelector('#rv2-detail-body').innerHTML=`<h2>${esc(s.code)} ${esc(s.name)}</h2><p>營收 ${esc(s.revenue.month)} · <strong class="rv2-rating">${rvScoreText(s.rating)}</strong></p><p class="rv2-tags">${rvTagHtml(m)} · 已知連續正成長 ${m.streak?'至少 '+m.streak+' 月':'未確認'}</p>${rvConfluenceHtml(s,true)}<h3>下月營收門檻：${esc(m.nextMonth)}</h3><label>目標年增 <select id="rv2-target"><option value="10">10%</option><option value="20" selected>20%</option><option value="30">30%</option></select></label><p id="rv2-threshold"></p><small>僅為數學門檻，不是營收預測；無官方金額則不推估。</small><h3>個股營收與月末股價</h3><p>${esc(rows[0].month)}～${esc(rows.at(-1).month)} · 只用已完成月份的日線末筆收盤；原始價格未必還原權息，營收月份不等於公告日。</p>${rvPlot(rows,'yoy','營收年增率','%')}${rvPlot(rows,'amount','月營收','千元')}${rvPlot(rows,'price','月末收盤','元')}<details><summary>逐月數值</summary><div class="rv2-history">${rows.map(r=>`<div><strong>${esc(r.month)}</strong><span>年增 ${rvValue(r.yoy)}</span><span>營收 ${rvValue(r.amount,'amount',amount(r.amount))}</span><span>收盤 ${rvValue(r.price,'price',rvFinite(r.price)?r.price.toFixed(2):'待補')}</span></div>`).join('')}</div></details><details><summary>100分評分明細（含待補項）</summary>${s.rating.parts.map(p=>`<p>${esc(p.name)}：${rvValue(p.points,'score',p.points===null?'待補':p.points.toFixed(1))}／${p.max}</p>`).join('')}</details>${s.quote?'<button type="button" id="rv2-legacy">開啟原有完整個股資訊</button>':''}`;
    updateThreshold(20);
    dialog.querySelector('#rv2-target').onchange=e=>updateThreshold(Number(e.target.value));
    const legacy=dialog.querySelector('#rv2-legacy');
    if(legacy)legacy.onclick=()=>{dialog.close();openStockDetail(s.quote,root.querySelector('#revenue-search-confirm'));};
    if(!dialog.open)dialog.showModal();
  }
  function rvPanel(rows,sectors){
    const matches=rows.filter(s=>{
      const m=s.metrics;
      return (rvSectorFilter==='all'||sectors.find(g=>g.name===rvSectorFilter)?.members.some(x=>x.code===s.code))
        &&(rvConfirmation==='all'||s.confluence.level===rvConfirmation)
        &&(rvFilter==='all'||rvFilter==='turn'&&m.turn||rvFilter==='accel'&&m.accel||rvFilter==='stable'&&m.stable||rvFilter==='gap'&&s.confluence.eligible||rvFilter==='high'&&m.highs.length);
    });
    const sortValue=s=>rvOrder==='confluence'?({four:5,partial:4,pending:3,watch:2,extended:1,none:0}[s.confluence.level]*10+s.confluence.confirmed):rvOrder==='yoy'?s.revenue.yoy:rvOrder==='gap'?(rvFinite(s.metrics.gap240)?-Math.abs(s.metrics.gap240):-Infinity):s.rating.earned;
    matches.sort((a,b)=>sortValue(b)-sortValue(a)||b.rating.earned-a.rating.earned||b.rating.available-a.rating.available||a.code.localeCompare(b.code));
    return `<style>
      #revenue .rv2-volume-note{font-size:13px;color:#b6cbe0;margin:8px 0;line-height:1.6}
      #revenue .rv-zone-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:14px 0;min-width:0}
      #revenue .rv-zone-nav button{min-width:0;white-space:normal;line-height:1.4;padding:12px 6px;font:inherit;font-weight:800;color:#cbd7e6;border:1px solid #536779;background:#1b293c;border-radius:9px;cursor:pointer}
      #revenue .rv-zone-nav button[aria-pressed=true]{color:#ffe298;background:#39412c;border-color:#e5bc60;box-shadow:inset 0 -3px #e5bc60}
      #revenue .rv-zone[hidden]{display:none!important}
      #revenue .rv-zone{min-width:0;max-width:100%}
      #revenue .rv-zone-directory-title{font-size:18px;color:#ffe298;margin:0}
      #revenue .rv2-panel{margin:12px 0;padding:12px;border:1px solid #40556b;border-radius:10px;min-width:0}
      #revenue .rv2-controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(144px,1fr));gap:8px;margin:10px 0}
      #revenue .rv2-controls label{display:grid;gap:4px;min-width:0}
      #revenue .rv2-controls select{width:100%;max-width:100%;min-width:0}
      #revenue .rv2-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:8px}
      #revenue .rv2-card{border:1px solid #40556b;border-radius:8px;padding:10px;min-width:0;overflow-wrap:anywhere}
      #revenue .rv2-title{display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:space-between}
      #revenue .rv2-title button{font-weight:700;color:#ffe298;white-space:normal;text-align:left}
      #revenue .rv2-card p{margin:8px 0;color:#cbd9e6}
      #revenue .rv2-metrics{display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:14px}
      #revenue .rv2-card small{display:block;margin-top:8px}
      #revenue .rv2-confirm{border-top:1px solid #40556b;margin-top:10px;padding-top:9px;min-width:0}
      #revenue .rv2-level-four{color:#ffdc85} #revenue .rv2-level-partial{color:#8ed8ff} #revenue .rv2-level-extended{color:#ffad78}
      #revenue .rv2-level-pending{color:#b9c4d0}
      #revenue .rv2-controls{grid-template-columns:repeat(auto-fit,minmax(min(144px,100%),1fr))}
      #revenue .rv2-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
      #revenue .rv2-metrics span{overflow-wrap:anywhere}
      #revenue #rv2-dialog{box-sizing:border-box;width:min(680px,96vw);max-width:96vw;max-height:90dvh;overflow:auto;background:#152235;color:#e4edf7;border:1px solid #536978;border-radius:12px;padding:14px}
      #revenue .rv2-history>div{display:flex;gap:8px;flex-wrap:wrap;padding:6px;border-bottom:1px solid #40556b}
      #revenue .rv2-panel h2,#revenue #rv2-dialog h2{color:#ffdb80}
      #revenue #rv2-dialog h3{color:#87d9fa}
      #revenue .rv2-value{font-weight:800;font-variant-numeric:tabular-nums}
      #revenue .rv2-tone-positive{color:#ff8d98}
      #revenue .rv2-tone-negative{color:#75e3b0}
      #revenue .rv2-tone-gold,#revenue .rv2-rating{color:#ffdb80}
      #revenue .rv2-tone-cool{color:#87d9fa}
      #revenue .rv2-tone-warning{color:#ffb27c}
      #revenue .rv2-tone-neutral{color:#d0d9e5}
      #revenue .rv2-tone-missing{color:#95a3b5;font-weight:500}
      #revenue .rv2-metrics>span{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:3px 6px;padding:6px 8px;background:#1a293a;border-radius:6px;color:#becbda;min-width:0}
      #revenue .rv2-metrics>span b{white-space:normal}
      #revenue .rv2-tags{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
      #revenue .rv2-tag{display:inline-block;padding:3px 7px;border-radius:5px;font-size:13px;font-weight:700}
      #revenue .rv2-tag-growth{color:#ff9aa3;background:#432631}
      #revenue .rv2-tag-gap{color:#8edbff;background:#193c51}
      #revenue .rv2-tag-neutral{color:#b9c4d0;background:#293543}
      #revenue .rv2-card{background:#142133;border-left-width:4px}
      #revenue .rv2-card-four{border-left-color:#ffdc85}
      #revenue .rv2-card-partial{border-left-color:#8ed8ff}
      #revenue .rv2-card-pending{border-left-color:#95a3b5}
      #revenue .rv2-card-extended{border-left-color:#ffad78}
      #revenue .rv2-level-watch,#revenue .rv2-level-none{color:#bdc9d8}
      #revenue .rv2-legend{display:flex;flex-wrap:wrap;gap:5px 12px;font-size:13px;margin:8px 0;color:#bdc9d8}
      #revenue .rv2-legend b{font-weight:700}
      #revenue .rv-old-card{border:1px solid #46586a;border-left:4px solid #d8af60;border-radius:9px;padding:12px;background:#142133;min-width:0;overflow-wrap:anywhere}
      #revenue .rv-old-card .revenue-stock-open{color:#ffe298;font-weight:800}
      #revenue .rv-old-date{color:#a9bacc;font-size:13px;margin:7px 0}
      #revenue .rv-old-card p{margin:8px 0}
      #revenue .rv-old-group{display:flex;flex-wrap:wrap;gap:5px;overflow-wrap:anywhere;margin:6px 0 12px}
      #revenue .rv-old-sector{padding:4px 7px;border-radius:5px;background:#243346;font-size:13px;color:#b9c4d0}
      #revenue .rv-old-sector-strong{color:#ffdb80;background:#393321}
      #revenue .rv-old-sector-normal{color:#87d9fa;background:#193c51}
      #revenue .rv-old-sector-weak{color:#75e3b0;background:#193b36}
      #revenue #rv-zone-old .revenue-stock:disabled{opacity:1;cursor:default}
      #revenue .revenue-stock .rv2-tone-positive{color:#ff8d98}
      #revenue .revenue-stock .rv2-tone-negative{color:#75e3b0}
      #revenue .revenue-stock .rv2-tone-gold{color:#ffdb80}
      #revenue .revenue-stock .rv2-tone-cool{color:#87d9fa}
      #revenue .revenue-stock .rv2-tone-neutral{color:#d0d9e5}
      #revenue .revenue-stock .rv2-tone-missing{color:#95a3b5}

      #revenue .rv2-confirm .rv2-title small{margin:0}
      @media(max-width:600px){#revenue .rv2-controls{grid-template-columns:1fr 1fr}#revenue .rv2-grid{grid-template-columns:1fr}}
      </style><section class="rv2-panel"><h2>營收成長雷達 2.0</h2><details><summary>營收股價落差・共振觀察條件</summary><p>預設：營收轉正、加速或穩定成長，年線乖離±15%，且行情為最新交易日。四項共振：均線≥10/15、當日族群綜合熱度≥65、法人近5日淨流向為正、400張大戶週增為正（最近集保14日內、前後週相距4～10日）。缺資料標待補；月線乖離超過10%另列偏高提醒。熱度沿用熱度圖當日綜合值，多族群取最高並標名，並非新增評分。</p></details><p>分數為已證實得分，缺項不補零、不重新換算；已評權重不同的股票不宜直接比較。族群分數採全市場有效族群中位數（多族群取最高）。排序預設依共振分級，非買進訊號或實證勝率。</p>
      <div class="rv2-legend" aria-label="顏色說明"><b class="rv2-tone-positive">紅：正成長／正流向／高熱度</b><b class="rv2-tone-negative">綠：負值</b><b class="rv2-tone-gold">金：分數／中熱度</b><b class="rv2-tone-cool">藍：位置／低熱度</b><b class="rv2-tone-warning">橘：乖離偏高</b><b class="rv2-tone-missing">灰：待補</b></div><div class="rv2-controls"><label>策略<select id="rv2-filter"><option value="all">全部</option><option value="turn">近1–3月轉正</option><option value="accel">加速成長</option><option value="stable">穩定成長</option><option value="gap">營收股價落差</option><option value="high">營收新高</option></select></label><label>排序<select id="rv2-order"><option value="confluence">共振優先</option><option value="score">已證實分數</option><option value="yoy">最新年增率</option><option value="gap">接近年線</option></select></label><label>族群<select id="rv2-sector"><option value="all">全部族群</option>${sectors.map(s=>`<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('')}</select></label><label>共振<select id="rv2-confirmation"><option value="all">不限</option><option value="four">四項共振</option><option value="partial">部分共振</option><option value="pending">資料待補</option><option value="watch">一般觀察</option><option value="extended">月線乖離偏高</option></select></label><label>顯示<select id="rv2-limit"><option value="30">前30檔</option><option value="100">前100檔</option><option value="all">全部</option></select></label></div><p>${matches.length} 檔符合 · 點股名看營收、股價與分數明細</p><div class="rv2-grid">${matches.slice(0,rvLimit==='all'?matches.length:Number(rvLimit)).map(rvCard).join('')||'<p>目前無符合名單，可能為成交量不足、策略未符合或最新行情／年線尚未載入。可透過搜尋查詢個股營收。</p>'}</div></section>`;
  }
  window.renderRevenue = function renderRevenueRadar() {
    const root = $('revenue');
    if (!root || root.querySelector('#rv2-dialog')?.open || root.querySelector('#revenue-search-dialog')?.open) return;
    const groups = window.getHotSectorGroups?.() || new Map();
    const stockIndex = new Map(analyses.map(stock => [stock.code, stock]));
    const marketQuotes=typeof records!=='undefined'&&records.length?records:analyses;
    const latestDate=mode==='live'?marketQuotes.reduce((latest,stock)=>{const d=stock.bars?.at(-1)?.date;return d&&(!latest||d>latest)?d:latest;},null):null;
    const passesVolume=quote=>rvVolumePass(quote,latestDate,rvVolumeMin);

    const turns=Object.entries(report?.stocks||{}).filter(([,r])=>market==='all'||r.market===market).map(([code,revenue])=>({code,revenue,quote:stockIndex.get(code),name:revenue.name,result:revenueTurnaround(revenue,stockIndex.get(code))})).filter(s=>s.result&&passesVolume(s.quote)&&(!query|| (s.code+' '+s.name).toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>(b.quote.score??-1)-(a.quote.score??-1)||a.code.localeCompare(b.code));
    const sustained=Object.entries(report?.stocks||{}).filter(([,r])=>market==='all'||r.market===market).map(([code,revenue])=>({code,revenue,quote:stockIndex.get(code),name:revenue.name,result:sustainedPositive(revenue,stockIndex.get(code))})).filter(s=>s.result&&passesVolume(s.quote)&&(!query||(s.code+' '+s.name).toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>(b.quote.score??-1)-(a.quote.score??-1)||a.code.localeCompare(b.code));
    const sectorStrength=revenueSectorStrength(groups,stockIndex);
    const peerConfirmation=revenuePeerConfirmation(groups,stockIndex,report?.stocks||{},sectorStrength,report?.month,latestDate,rvVolumeMin);
    const cycleRows=Object.entries(report?.stocks||{}).filter(([,r])=>r.month===report.month&&(market==='all'||r.market===market)).map(([code,revenue])=>({code,revenue,quote:stockIndex.get(code),name:revenue.name})).filter(s=>passesVolume(s.quote)&&s.quote?.bars?.at(-1)?.date===sectorStrength.end&&(!query||(s.code+' '+s.name).toLowerCase().includes(query.toLowerCase())));
    const cycleSort=(a,b)=>(b.quote.score??-1)-(a.quote.score??-1)||a.code.localeCompare(b.code);
    const revenueLeaders=cycleRows.map(s=>({...s,result:revenueLeaderSignal(s.revenue,s.quote)})).filter(s=>s.result).sort(cycleSort);
    const revenueEarly=cycleRows.map(s=>({...s,result:revenueEarlySignal(s.revenue,s.quote,peerConfirmation,sectorStrength)})).filter(s=>s.result).sort(cycleSort);
    const sectors = [...groups].map(([name, codes]) => {
      const members = [...codes].map(code => {
        const quote = stockIndex.get(code);
        const revenue = report?.stocks?.[code];
        return { code, name: quote?.name || revenue?.name || code, quote, revenue };
      }).filter(stock => stock.revenue && stock.revenue.month===report?.month && (market === 'all' || stock.revenue.market === market));
      return { name, members, ...rvSector(members,report?.month), total: codes.size };
    }).sort((a,b)=>(b.coverage>=5?b.median:-Infinity)-(a.coverage>=5?a.median:-Infinity)||a.name.localeCompare(b.name));
    const term = query.trim().toLowerCase();
    const matchingStocks = term && report ? Object.entries(report.stocks)
      .filter(([code, revenue]) => `${code} ${revenue.name}`.toLowerCase().includes(term))
      .map(([code, revenue]) => ({ code, name: revenue.name || stockIndex.get(code)?.name || code, revenue, quote: stockIndex.get(code) }))
      .sort((a, b) => a.code.localeCompare(b.code, 'zh-Hant')) : [];
    const visible = sectors.filter(sector => !term || sector.name.toLowerCase().includes(term)
      || sector.members.some(stock => `${stock.name} ${stock.code}`.toLowerCase().includes(term)));
    const ranked = sectors.filter(sector => sector.coverage >= 5).slice(0, 5);
    const bestSector=new Map();
    // Scores remain comparable when a user changes the market filter.
    const scoreSectors=[...groups].map(([name,codes])=>({name,members:[...new Set(codes)].filter(code=>report?.stocks?.[code]).map(code=>({code,revenue:report.stocks[code]}))}))
      .map(g=>({...g,...rvSector(g.members,report?.month)})).filter(g=>g.coverage>=5).sort((a,b)=>b.median-a.median||a.name.localeCompare(b.name));
    for(const sector of scoreSectors)for(const member of sector.members)if(!bestSector.has(member.code))bestSector.set(member.code,sector);
    const heatSnapshot=window.getSectorHeatSnapshot?.()||{date:null,groups:new Map()};
    const heatByCode=new Map();
    for(const [name,codes] of groups){
      const heat=heatSnapshot.groups.get(name);
      if(!rvFinite(heat?.all))continue;
      for(const code of codes){const old=heatByCode.get(code);if(!old||heat.all>old.all)heatByCode.set(code,{...heat,date:heatSnapshot.date});}
    }
    const allRows=Object.entries(report?.stocks||{}).filter(([,r])=>r.month===report.month).map(([code,revenue])=>{
      const quote=stockIndex.get(code),metrics=rvMetrics(revenue,quote),sector=bestSector.get(code);
      const chip=rvChip(code,quote),heat=heatByCode.get(code),confluence=rvConfluence(metrics,quote,chip,heat,sectorStrength.end);
      return {code,revenue,quote,name:quote?.name||revenue.name||code,metrics,sector,chip,heat,confluence,rating:rvScore(revenue,quote,metrics,sector,chip)};
    });
    const rvIndex=new Map(allRows.map(s=>[s.code,s]));
    const rvVisible=allRows.filter(s=>passesVolume(s.quote)&&(market==='all'||s.revenue.market===market)&&(!term||`${s.code} ${s.name} ${s.revenue.name}`.toLowerCase().includes(term)||sectors.some(g=>g.name.toLowerCase().includes(term)&&g.members.some(x=>x.code===s.code))));
    root.innerHTML = `<div class="sector-heading"><h1>營收成長雷達</h1><p>最新官方月報 ${esc(report?.month || '載入中')} · 沿用族群輪動雷達的細分族群 · 按成員營收年增中位數排序</p></div>
      <div class="revenue-note">${report ? `涵蓋 ${Object.keys(report.stocks).length} 檔上市、上櫃公司；比較同一資料月份。族群中位數採同月已公布成員，至少5家才參與排名，同一族群內的個股代號只計一次；同股可屬於不同主題。金額歷史已成功補齊 ${report.history_completed?.length||0} 份市場月報，未補齊者維持待補。` : esc(error || '正在讀取官方月營收…')}</div>
      <div class="revenue-toolbar"><label>市場 <select id="revenue-market"><option value="all">上市＋上櫃</option><option value="上市">上市</option><option value="上櫃">上櫃</option></select></label><label>最低成交量 <select id="revenue-volume-min">${rvVolumeOptions.map(n=>`<option value="${n}">≥ ${rvNumber(n)} 張</option>`).join('')}</select></label><form id="revenue-search-form" class="revenue-search-form"><label for="revenue-search">搜尋</label><input id="revenue-search" type="search" placeholder="族群、股號或名稱" value="${esc(query)}"><button type="submit" id="revenue-search-confirm">確認</button></form></div>
      <p class="rv2-volume-note">當日成交量門檻：≥ ${rvNumber(rvVolumeMin)} 張 · 行情 ${esc(latestDate||'待補')}。兩區個股名單共用門檻；營收族群中位數不因量門檻改變，個股搜尋仍可查詢未納入名單的公司。</p>
      <div class="rv-zone-nav" role="group" aria-label="營收策略區域">
        <button type="button" id="rv-zone-v2-btn" aria-controls="rv-zone-v2" aria-pressed="${rvZone==='v2'}">營收成長雷達 2.0</button>
        <button type="button" id="rv-zone-old-btn" aria-controls="rv-zone-old" aria-pressed="${rvZone==='old'}">原有營收策略</button>
      </div>
      <section id="rv-zone-v2" class="rv-zone" aria-labelledby="rv-zone-v2-btn" ${rvZone==='v2'?'':'hidden'}>
      ${rvPanel(rvVisible,sectors)}
      ${report ? `<details class="revenue-leaders" ${leadersOpen ? 'open' : ''}><summary>營收成長前五名族群 <small>依年增中位數排序（至少5家）</small></summary><div class="revenue-leader-grid">${ranked.map((sector, rank) => `<div><small>第 ${rank + 1} 名</small><button type="button" class="rv2-sector-jump" data-sector="${esc(sector.name)}"><strong>${esc(sector.name)} ↗</strong></button><span>年增中位數 ${rvValue(sector.median)}</span><span>同樣本中位數月變化 ${rvValue(sector.delta,'signed',sector.delta===null?'待補':(sector.delta>0?'+':'')+sector.delta.toFixed(1)+' pp')}</span><span>${sector.coverage} 家公布 · ${sector.positiveShare.toFixed(0)}% 年增為正 · 近1–3月轉正 ${sector.turns} 家</span></div>`).join('')}</div></details>` : ''}
      </section>
      <section id="rv-zone-old" class="rv-zone" aria-labelledby="rv-zone-old-btn" ${rvZone==='old'?'':'hidden'}>
      <div class="rv2-panel"><h2>原有營收策略</h2><div class="rv2-legend" aria-label="顏色說明"><b class="rv2-tone-positive">紅：正成長／上漲</b><b class="rv2-tone-negative">綠：負成長／下跌</b><b class="rv2-tone-gold">金：分數／強勢族群</b><b class="rv2-tone-cool">藍：股價／一般族群</b><b class="rv2-tone-warning">橘：乖離偏高</b><b class="rv2-tone-missing">灰：待補</b></div>
      ${revenueCyclePanel('營收加速領先股',revenueLeaders,'最新月年增＞前月＞前兩月、最新月年增＞0且月增＞0，另須年增≥20%或月增≥10%。',sectorStrength)}
      ${revenueCyclePanel('族群轉強觀察股',revenueEarly,'最新月年增較前月改善且≥−10%、月增＞0；所屬族群近5日漲幅＞0且排名前20%，並至少有2檔其他成員達成交量門檻且在同一營收月年增＞0、年增改善且月增＞0。已列入營收加速領先股者不重複列入。族群行情至少3檔具完整起訖價格。',sectorStrength)}
      <details class="revenue-turns" open><summary style="color:#ffe298;font-size:20px;font-weight:800;line-height:1.5">營收轉強・年線附近 <small>${turns.length} 檔</small></summary><div class="revenue-members">${turns.length?revenueGroupedCards(turns,rvOldTurnCard,sectorStrength):'<p>目前沒有資料齊全且符合的個股；缺少前月營收或240日線不列入。</p>'}</div></details>
      <details class="revenue-turns" open><summary style="color:#ffe298;font-size:20px;font-weight:800;line-height:1.5">今年轉正後持續正成長 <small>${sustained.length} 檔</small></summary><div class="revenue-members">${sustained.length?revenueGroupedCards(sustained,s=>rvOldTurnCard(s,true),sectorStrength):'<p>目前沒有資料齊全且符合的個股；須今年曾由負轉正、連續至少2個月直到最新月年增率皆＞0、年線±10%、成交量須達上方門檻。缺月不跨月補算。</p>'}</div></details>
      </div>
      <div class="revenue-toolbar"><h2 class="rv-zone-directory-title">族群個股明細</h2><button type="button" id="revenue-positive" class="${positiveOnly ? 'active' : ''}">${positiveOnly ? '族群成員：只看年增為正' : '族群成員：顯示全部已公布'}</button></div>
      ${visible.map((sector, index) => {
        const stocks = sector.members.filter(stock => passesVolume(stock.quote)&&(!positiveOnly || stock.revenue.yoy > 0))
          .filter(stock => !term || sector.name.toLowerCase().includes(term) || `${stock.name} ${stock.code}`.toLowerCase().includes(term))
          .sort((a, b) => b.revenue.yoy - a.revenue.yoy);
        return `<details class="sector-theme revenue-theme" ${index < 2 || term ? 'open' : ''}><summary>${esc(sector.name)} <small>${sector.median == null ? '尚無營收' : `年增中位數 ${rvValue(sector.median)}${sector.coverage<5?'（不排名）':''} · 同樣本月變化 ${rvValue(sector.delta,'signed',sector.delta===null?'待補':(sector.delta>0?'+':'')+sector.delta.toFixed(1)+' pp')} · 正成長 ${rvValue(sector.positiveShare,'amount',sector.positiveShare.toFixed(0)+'%')} · 轉正 ${rvValue(sector.turns,'score',sector.turns+' 家')} · ${sector.coverage}/${sector.total} 家公布`}</small></summary>
          <div class="revenue-members">${stocks.length ? stocks.map(s=>`<div>${stockCard(s)}<button type="button" class="revenue-v2-open" data-code="${esc(s.code)}">營收股價圖與評分</button></div>`).join('') : '<p>此條件下沒有已公布且成交量達門檻的成員。</p>'}</div></details>`;
      }).join('')}
      </section>
      <dialog id="rv2-dialog" aria-label="個股營收與股價"><button type="button" id="rv2-close">× 返回</button><div id="rv2-detail-body"></div></dialog>
      <dialog id="revenue-search-dialog" class="revenue-search-dialog" aria-labelledby="revenue-search-title"><div class="revenue-search-dialog-head"><div><h2 id="revenue-search-title">個股營收資訊</h2><p>官方月報 ${esc(report?.month || '—')} · ${matchingStocks.length} 筆結果</p></div><button type="button" id="revenue-search-close" aria-label="關閉營收資訊">× 返回</button></div><div class="revenue-members">${matchingStocks.length ? matchingStocks.map(s=>`<div>${searchCard(s,latestDate)}<button type="button" class="revenue-v2-open" data-code="${esc(s.code)}">營收股價圖與評分</button></div>`).join('') : `<p>${report ? `目前官方月報沒有符合「${esc(query)}」的營收資料。` : '正在讀取官方月營收…'}</p>`}</div></dialog>
      <p class="revenue-source">資料來源：<a href="https://data.gov.tw/dataset/18420" target="_blank" rel="noopener">上市月營收</a>、<a href="https://data.gov.tw/dataset/56510" target="_blank" rel="noopener">上櫃月營收</a>。月報更新時間可能晚於個別公司的公告，未公布或缺漏不當作零。<a href="https://mopsov.twse.com.tw/nas/t21/sii/t21sc03_114_12_0.html" target="_blank" rel="noopener">歷史月報</a>由更新程式分批補齊；金額為新台幣千元。</p>`;
    function switchRevenueZone(zone){
      rvZone=zone;
      for(const name of ['v2','old']){
        const active=name===zone;
        root.querySelector('#rv-zone-'+name).hidden=!active;
        root.querySelector('#rv-zone-'+name+'-btn').setAttribute('aria-pressed',String(active));
      }
    }
    root.querySelector('#rv-zone-v2-btn').onclick=()=>switchRevenueZone('v2');
    root.querySelector('#rv-zone-old-btn').onclick=()=>switchRevenueZone('old');
    for(const [id,value,set] of [['rv2-filter',rvFilter,v=>{rvFilter=v;rvConfirmation='all';}],['rv2-order',rvOrder,v=>rvOrder=v],['rv2-sector',rvSectorFilter,v=>rvSectorFilter=v],['rv2-limit',rvLimit,v=>rvLimit=v],['rv2-confirmation',rvConfirmation,v=>rvConfirmation=v]]){
      const el=root.querySelector('#'+id);el.value=value;el.onchange=e=>{set(e.target.value);renderRevenue();};
    }
    root.querySelectorAll('.rv2-sector-jump').forEach(button=>button.onclick=()=>{
      rvSectorFilter=button.dataset.sector;rvFilter='all';rvConfirmation='all';query='';renderRevenue();
      root.querySelector('#rv2-filter')?.scrollIntoView?.({block:'start',behavior:'smooth'});
    });
    root.querySelector('#rv2-close').onclick=()=>root.querySelector('#rv2-dialog').close();
    root.querySelectorAll('.revenue-v2-open').forEach(button=>button.onclick=()=>{
      const stock=rvIndex.get(button.dataset.code);if(stock){const search=root.querySelector('#revenue-search-dialog');if(search.open)search.close();rvDetail(stock,root);}
    });
    root.querySelector('#revenue-positive').onclick = () => { positiveOnly = !positiveOnly; renderRevenue(); };
    root.querySelector('.revenue-leaders')?.addEventListener('toggle', event => { leadersOpen = event.target.open; });
    root.querySelector('#revenue-volume-min').value=String(rvVolumeMin);
    root.querySelector('#revenue-volume-min').onchange=event=>{
      const value=Number(event.target.value);
      if(rvVolumeOptions.includes(value)){rvVolumeMin=value;renderRevenue();}
    };
    root.querySelector('#revenue-market').value = market;
    root.querySelector('#revenue-market').onchange = event => { market = event.target.value; renderRevenue(); };
    root.querySelector('#revenue-search-form').onsubmit = event => {
      event.preventDefault();
      query = root.querySelector('#revenue-search').value.trim();
      renderRevenue();
      root.querySelector('#revenue-search-dialog').showModal();
    };
    root.querySelector('#revenue-search-close').onclick = () => root.querySelector('#revenue-search-dialog').close();
    root.querySelectorAll('.revenue-stock-open').forEach(button => button.onclick = () => {
      const stock = stockIndex.get(button.dataset.code);
      root.querySelector('#revenue-search-dialog').close();
      if (stock) openStockDetail(stock, root.querySelector('#revenue-search-confirm'));
    });
    root.querySelectorAll('.revenue-stock:not(:disabled)').forEach(button => button.onclick = () => {
      const stock = stockIndex.get(button.dataset.code);
      if (stock) openStockDetail(stock, button);
    });
  };

  if(typeof window.addEventListener==='function')window.addEventListener('sector-heat-ready',()=>{if(!$('revenue').hidden)renderRevenue();});
  fetch('revenue-data.json?v=' + Date.now(), { cache: 'no-store' })
    .then(response => { if (!response.ok) throw Error('營收快照尚未建立'); return response.json(); })
    .then(data => { if (!data.stocks || !data.month) throw Error('營收資料格式錯誤'); report = data; })
    .catch(cause => { error = `營收讀取失敗：${cause.message}`; })
    .finally(() => { if (!$('revenue').hidden) renderRevenue(); window.dispatchEvent?.(new Event('stock-revenue-ready')); });
})();


