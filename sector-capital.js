/* Relative sector activity from the site's existing official market, institutional and TDCC snapshots. */
(() => {
  let dailyRankingOpen = true, hotRankingOpen = true;
  const hotMemberOpen = new Set();
  let stockQuery='', stockDraft='', latestHotRows=[], selectedGroup='';
  function hotGroups() {
    const custom = name => STOCK_GROUPS.filter(g => g.theme === '自訂族群' && g.sub === name);
    const sub = (...names) => STOCK_GROUPS.filter(g => names.includes(g.sub));
    const codes = (...values) => [{codes:values}];
    const industry = name => [{codes:records.filter(s=>s.industry===name).map(s=>s.code)}];
    // 2026-12-28 membership review: core companies and relevant supply chain only.
    // TPEX industry value chain: https://ic.tpex.org.tw/introduce.php?ic=K000 (connectors)
    // https://ic.tpex.org.tw/introduce.php?ic=F000&stk_code=6599 (industrial computers)
    // https://ic.tpex.org.tw/introduce.php?ic=T000 (shipping)
    // https://ic.tpex.org.tw/company_chain.php?stk_code=6672 (CCL)
    // https://nweb.tpex.org.tw/tpex160/newstar_2.html (machine tools)
    // https://ieknet.iek.org.tw/ieknews/news_open.aspx?nsl_id=be2f014b68a4403386e84d8055a6b2bc (CNC)
    // https://money.udn.com/money/story/124512/9807393 (advanced packaging/chemicals/automation)
    // Codes added in this review were checked against the official MOPS revenue snapshot.
    const definitions = [
      ['散熱', custom('散熱').concat(sub('液冷散熱','風扇散熱'))],
      ['航運', sub('貨櫃航運','散裝航運').concat(codes('2612','2617','5608','2641'))],
      ['被動元件', custom('被動元件').concat(STOCK_GROUPS.filter(g => g.theme === '被動元件產業' && !g.sub.startsWith('上游材料') && !g.sub.startsWith('石英、'))) ],
      ['石英', custom('石英題材')],
      ['矽晶圓', STOCK_GROUPS.filter(g => g.theme === '半導體產業' && g.sub === '矽晶圓')],
      ['記憶體', custom('記憶體').concat(sub('DRAM 製造','DRAM 模組','NAND Flash 控制晶片','NOR Flash','記憶體 IC 設計','工業級記憶體')).concat(codes('8277','8088'))],
      ['PCB 製板', sub('PCB 製板族群','AI 伺服器 PCB','高速網通 PCB','HDI 高密度板','FPC 軟板')],
      ['PCB鑽孔鑽針頭概念', codes('8021','5498','3167','4526','1528','4577','2406','6706','8074')],
      ['PCB 載板', sub('IC 載板族群','ABF 載板','BT 載板')],
      ['PTFE（聚四氟乙烯）概念股', codes('8039','4939','6672','1303','6269')],
      ['台塑四寶', sub('塑化四寶')],
      ['銅箔基板 CCL', sub('CCL 銅箔基板與高階材料').concat(codes('6672'))],
      ['玻纖布', custom('玻纖布')],
      ['AI 伺服器', sub('AI 伺服器 ODM','伺服器機殼／機櫃','伺服器滑軌').concat(codes('2356','3706'))],
      ['矽光子／CPO', custom('矽光子CPO').concat(sub('CPO 共封裝光學','矽光子 PIC','光收發模組'))],
      ['重電', sub('重電／變壓器').concat(codes('1514'))],
      ['太陽能概念', codes('3576','6443','6244','5483','2406','3691','4934','6477','6538')],
      ['電池模組', custom('電池模組')],
      ['車用電子', sub('車用電子','車用二極體','車用鏡頭','車用 PCB')],
      ['軍工', sub('航太軍工').concat(codes('2208','2630','2645','3718','5222','4541','4572','3004','4566','6829','8222','4916','6680','7402','7812','3597')).concat(codes('5314'))],
      ['光學鏡頭', custom('光學鏡頭')],
      ['低軌衛星', custom('低軌衛星')],
      ['工具機', codes('4526','1583','1530','4510','4513','4563','6609','1540','4533','6606','7750','7709','4561').concat(codes('1528','4562','8092','1515','4538','8021','1597','2049','4540')).concat(codes('4576','8234'))],
      ['機器人／自動化', sub('機器人關節／減速機','工業自動化','機器視覺').concat(codes('4585','6188','2356','2324','2317','1504','4576','4583','2233','4571','4590','8234','6166','6922','3019','2374','3227','5474','2464','6215','8374','3379')).concat(codes('6438'))],
      ['特用化學', custom('特化').concat(sub('特用化學','半導體特用材料')).concat(codes('1773','1711','4768'))],
      ['化學股', industry('化學工業')],
      ['鋼鐵', industry('鋼鐵工業')],
      ['LED', custom('光通訊led').concat(sub('Mini LED／Micro LED','LED 封裝'))],
      ['玻璃基板', codes('3149','4768','3583')],
      ['FOPLP 扇出型封裝', custom('扇形封裝').concat(codes('3481','6239'))],
      ['CoWoS', sub('先進封裝 CoWoS').concat(codes('2467','6640','5443','4542','3680')).concat(codes('7734','6438','2464','3711'))],
      ['功率半導體', custom('功率元件').concat(sub('功率半導體','第三代半導體 SiC／GaN'))],
      ['PMIC（電源管理IC）', custom('PMIC')],
      ['MCU（微控制器）', custom('MCU概念')],
      ['矽智財', custom('IP股').concat(sub('IP 矽智財'))],
      ['連接器', custom('連接器').concat(sub('高速連接器')).concat(codes('3023','3501','6115','6133','4943','3217','3322','3492','3511','3710','5457','6126','6158','6185','6279','6290','6418','6913','8147'))],
      ['金融', industry('金融保險業')],
      ['電子通路', industry('電子通路業')],
      ['ASIC（特定應用積體電路）', sub('ASIC 客製化晶片')],
      ['半導體探針卡', sub('探針卡／測試介面')],
      ['鈣鈦礦', custom('鈣鈦礦')],
      ['工業電腦', sub('工業電腦').concat(codes('6166','6206','8234','6579')).concat(codes('2397','2405','3022','3416','6928','7710','3088','3479','3577','3594','6245','6570','6680','6922','8050','8076'))],
      ['安全監控', custom('安全監控')],
      ['資訊服務', custom('資訊').concat(codes('6690','3029','6214','6811','6689','6221'))],
      ['面板', custom('面板').concat(sub('面板製造','面板驅動 IC'))],


    ];
    return new Map(definitions.map(([name,groups]) => [name,new Set(groups.flatMap(g => g.codes))]));
  }
  const signed = (value, digits = 1) => value == null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(digits)}`;
  // Use the existing screener's 15-point score, including zero; never use market rank.
  function sectorScore(analysis,marketDate){
    return !!marketDate&&analysis?.t?.date===marketDate&&Number.isInteger(analysis?.score)&&analysis.score>=0&&analysis.score<=15?analysis.score:null;
  }
  function sectorScoreHtml(analysis,marketDate){
    const score=sectorScore(analysis,marketDate);
    const tier=score===null?'missing':score>=12?'high':score>=7?'mid':'low';
    return `<span class="sector-ma-rank sector-ma-rank-${tier}" title="沿用選股工作台原有15分制：站上均線、收盤創高、均線排列；完整日線不足則待補">${score===null?'均線 —':'均線 '+score+'/15'}</span>`;
  }
  const sectorRankStyles=`<style>
    #sectors .sector-stock-statline{display:inline-flex;align-items:center;justify-content:flex-end;gap:8px;white-space:nowrap;min-width:0;font-variant-numeric:tabular-nums}
    #sectors .sector-stock .sector-ma-rank{font-size:13px;font-weight:700;color:#ffcf75;white-space:nowrap;text-align:right}
    #sectors .sector-stock .sector-ma-rank-high{color:#ffcf75}
    #sectors .sector-stock .sector-ma-rank-mid{color:#9cdbff}
    #sectors .sector-stock .sector-ma-rank-low{color:#b3bdcd}
    #sectors .sector-stock .sector-ma-rank-missing{color:#a8b5c4;font-weight:500}
    #sector-hot-strength .sector-stock .sector-stock-statline{flex:0 0 auto}
    #sector-weekly-strength .sector-stock{grid-template-columns:minmax(0,1fr) auto;align-items:center}
    #sector-weekly-strength .sector-stock strong{min-width:0;overflow-wrap:anywhere}
    @media(max-width:400px){#sectors .sector-stock-statline{gap:5px}#sectors .sector-stock .sector-ma-rank{font-size:12px}#sector-weekly-strength .sector-stock{grid-template-columns:minmax(0,1fr)}#sector-weekly-strength .sector-stock-statline{justify-self:end}}
  </style>`;
  const valid = value => Number.isFinite(value);
  const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

  function renderDailyStrength(root, hot = false) {
    const panelId=hot?'sector-hot-strength':'sector-daily-strength', title=hot?'熱門細分族群排名':'每日強勢族群排名';
    let panel = root.querySelector('#'+panelId);
    if (!panel) {
      panel = document.createElement('section');
      panel.id = panelId;
      panel.className = 'sector-capital sector-daily-strength';
      (root.querySelector('#sector-stock-search')||root.querySelector('.sector-heading')).after(panel);
    }
    if (mode !== 'live' || !records.length) {
      if(hot)latestHotRows=[];
      panel.innerHTML = `<h2>${title}</h2><p>請先載入官方盤後行情。</p>`;
      return;
    }
    const marketDate = records.map(stock => stock.bars.at(-1)?.date).filter(Boolean).sort().at(-1);
    const stocks = new Map(records.filter(stock => stock.bars.at(-1)?.date === marketDate).map(stock => [stock.code, stock]));
    const themes = hot ? hotGroups() : new Map();
    for (const group of hot ? [] : STOCK_GROUPS) {
      if (group.theme === '自訂族群') continue;
      if (!themes.has(group.theme)) themes.set(group.theme, new Set());
      group.codes.forEach(code => themes.get(group.theme).add(code));
    }
    const rows = [...themes].map(([theme, codes]) => {
      const members = [...codes].map(code => stocks.get(code)).filter(stock => {
        const bars = stock?.bars;
        return bars?.length >= 2 && valid(bars.at(-1).close) && valid(bars.at(-2).close) && bars.at(-2).close > 0;
      });
      const changes = members.map(stock => (stock.bars.at(-1).close / stock.bars.at(-2).close - 1) * 100);
      const volumeMembers = members.filter(stock => stock.bars.length >= 6 && stock.bars.slice(-6).every(bar => valid(bar.volume) && bar.volume > 0));
      const priorVolume = volumeMembers.reduce((sum, stock) => sum + average(stock.bars.slice(-6, -1).map(bar => bar.volume)), 0);
      const volumeRatio = priorVolume > 0 ? volumeMembers.reduce((sum, stock) => sum + stock.bars.at(-1).volume, 0) / priorVolume : null;
      return {
        theme: theme.replace(' 印刷電路板產業', '').replace(/產業$/, ''),
        count: members.length,
        total: codes.size,
        volumeCount: volumeMembers.length,
        members,
        missing: [...codes].filter(code => !members.some(stock => stock.code === code)),
        maMembers: members.filter(s=>s.bars.length>=20 && s.bars.slice(-20).every(b=>valid(b.close)&&b.close>0)),
        change: changes.length ? average(changes) : null,
        breadth: changes.length ? changes.filter(change => change > 0).length / changes.length * 100 : null,
        volumeRatio,
        leaders: members.map((stock, index) => ({stock, change: changes[index]})).sort((a, b) => b.change - a.change).slice(0, 3)
      };
    }).filter(row => row.count >= 3 && valid(row.volumeRatio) && (!hot || row.volumeCount / row.count >= .8));
    for (const key of ['change', 'breadth', 'volumeRatio']) {
      const sorted = [...rows].sort((a, b) => b[key] - a[key]);
      sorted.forEach(row => { const first=sorted.findIndex(other=>other[key]===row[key]),last=sorted.findLastIndex(other=>other[key]===row[key]);row[key + 'Rank'] = sorted.length === 1 ? 100 : (sorted.length - (first+last)/2 - 1) / (sorted.length - 1) * 100; });
    }
    rows.forEach(row => { row.score = row.changeRank * .5 + row.breadthRank * .3 + row.volumeRatioRank * .2; });
    rows.sort((a, b) => b.score - a.score || b.change - a.change);
    if(hot)latestHotRows=rows;
    panel.innerHTML = `<details class="sector-capital-details" ${(hot ? hotRankingOpen : dailyRankingOpen) ? 'open' : ''}><summary class="sector-capital-head"><div><h2>${title}</h2><p>行情日期 ${esc(marketDate)} · ${rows.length} 個可比較族群</p></div><small class="sector-expand-hint">${(hot ? hotRankingOpen : dailyRankingOpen) ? '收合 −' : '展開 ＋'}</small></summary><p class="sector-capital-note">依族群成員等權平均漲幅 50%、上漲家數比例 30%、今日成交量／前 5 日均量 20% 的名次百分位排序。至少 3 檔有當日及前日價格、且可計算量能才列入；族群成員可能重疊。${hot ? '熱門細分排名至少 80% 有效成員須具完整量能。本表為當日相對熱度，不代表全部族群都在上漲；石英另列，PCB 製板與載板分開比較。金融、化學股、鋼鐵與電子通路採官方產業分類，其餘為主題及相關供應鏈名單；玻璃基板含材料與設備，資訊服務合併系統整合與資安，FOPLP 與 CoWoS 分開觀察。' : ''}</p>${hot ? `<div class="sector-search-form sector-group-filter"><label for="sector-group-select">族群篩選</label><select id="sector-group-select"><option value="">全部族群</option>${[...hotGroups()].map(([name,codes])=>`<option value="${esc(name)}" ${selectedGroup===name?'selected':''}>${esc(name)}（${codes.size} 檔）</option>`).join('')}</select></div>` : ''}<div class="sector-capital-list">${(hot ? rows.filter(row=>!selectedGroup||row.theme===selectedGroup) : rows.slice(0, 10)).map((row, index) => `<article class="sector-capital-row"><div class="sector-capital-title"><b>${rows.indexOf(row) + 1}</b><strong><button type="button" class="sector-group-toggle" data-toggle-group="${esc(row.theme)}" aria-expanded="${hotMemberOpen.has(row.theme)}">${esc(row.theme)} <span aria-hidden="true">${hotMemberOpen.has(row.theme)?'−':'＋'}</span></button></strong><small>強度 ${row.score.toFixed(0)} 分</small></div><div class="sector-capital-metrics sector-daily-metrics"><span><small>平均漲幅</small><strong class="${row.change >= 0 ? 'positive' : 'negative'}">${signed(row.change, 2)}%</strong></span><span><small>上漲比例</small><strong>${fmt(row.breadth, 0)}%</strong></span><span><small>量／前 5 日</small><strong>${fmt(row.volumeRatio, 2)} 倍</strong></span><span><small>有效／名單</small><strong>${row.count} / ${row.total} 檔</strong></span></div><p class="hot-leaders">領漲：${row.leaders.map(({stock, change}) => `${esc(stock.name || stock.code)} ${signed(change, 1)}%`).join(' · ')}</p>${hot ? hotMembersHtml(row) : ''}</article>`).join('') || (hot&&selectedGroup?'<p>此族群目前沒有足夠的當日行情可排名，請選擇其他族群。</p>':'<p>目前沒有足夠的當日行情可排名。</p>')}</div></details>`;
    panel.querySelector('#sector-group-select')?.addEventListener('change', event=>{selectedGroup=event.target.value;window.renderSectorFlow();});
    const details=panel.querySelector('.sector-capital-details');
    panel.querySelector('.sector-capital-head')?.addEventListener('click', event=>{
      event.preventDefault();details.open=!details.open;
      if(hot)hotRankingOpen=details.open;else dailyRankingOpen=details.open;
      const hint=panel.querySelector('.sector-expand-hint');if(hint)hint.textContent=details.open?'收合 −':'展開 ＋';
    });
    details.addEventListener('toggle', event => {
      if(!event.target.isConnected)return;
      if(hot)hotRankingOpen=event.target.open;else dailyRankingOpen=event.target.open;
      const hint=panel.querySelector('.sector-expand-hint');if(hint)hint.textContent=event.target.open?'收合 −':'展開 ＋';
    });
  }


  function renderWeeklyStrength(root) {
    let panel=root.querySelector('#sector-weekly-strength');
    if(!panel){panel=document.createElement('section');panel.id='sector-weekly-strength';panel.className='sector-capital';root.querySelector('#sector-stock-search').after(panel);}
    if(mode!=='live'||!records.length){panel.innerHTML='<h2>本週平均漲跌%</h2><p>請先載入官方盤後行情。</p>';return;}
    const end=records.map(s=>s.bars.at(-1)?.date).filter(Boolean).sort().at(-1);
    const day=new Date(end+'T00:00:00Z'),offset=(day.getUTCDay()+6)%7;day.setUTCDate(day.getUTCDate()-offset);
    const monday=day.toISOString().slice(0,10);
    const dates=[...new Set(records.flatMap(s=>s.bars.filter(b=>b.date<monday).map(b=>b.date)))].sort();
    const start=dates.at(-1),stocks=new Map(records.map(s=>[s.code,s]));
    if(!start){panel.innerHTML='<h2>本週平均漲跌%</h2><p>缺少前週收盤資料。</p>';return;}
    const rows=[...hotGroups()].map(([name,codes])=>{
      const members=[...codes].map(code=>stocks.get(code)).filter(Boolean).flatMap(s=>{
        const previous=s.bars.find(b=>b.date===start),last=s.bars.at(-1);
        return last?.date===end&&valid(previous?.close)&&previous.close>0&&valid(last.close)?[{code:s.code,name:s.name,change:(last.close/previous.close-1)*100}]:[];
      });
      return {name,total:codes.size,members,change:members.length?average(members.map(s=>s.change)):null};
    }).filter(r=>r.members.length>=3).sort((a,b)=>b.change-a.change||a.name.localeCompare(b.name));
    const scale=Math.max(1,...rows.map(r=>Math.abs(r.change)));
    panel.innerHTML=`<details open><summary class="sector-capital-head"><div><h2>本週平均漲跌%</h2><p>${esc(start)} 收盤 → ${esc(end)} 收盤</p></div><small>展開／收合</small></summary><p class="sector-capital-note">本週以週一至最新交易日計算，基準為前週最後交易日收盤；族群成員漲跌幅採等權平均，至少 3 檔具有起訖價格才排名。停牌或缺價個股不計，族群可能重疊。這是股價報酬，未還原除權息。</p><div>${rows.map((r,index)=>`<div style="padding:12px 0;border-bottom:1px solid #344052"><div style="display:flex;align-items:center;gap:12px"><span style="width:clamp(100px,25%,220px);flex-shrink:0;color:#ffe298">${index+1}. ${esc(r.name)}</span><span style="flex:1;min-width:20px;background:#192b3b;border-radius:4px;overflow:hidden"><i style="display:block;height:20px;width:${Math.abs(r.change)/scale*100}%;background:${r.change>=0?'#ff647b':'#4dd5bd'}"></i></span><strong style="min-width:80px;text-align:right;color:${r.change>=0?'#ff647b':'#4dd5bd'}">${signed(r.change,2)}%</strong></div><details style="margin-top:8px"><summary style="cursor:pointer;color:#f3f4f6">有效／名單 ${r.members.length} / ${r.total} 檔 · 查看本週表現（依均線分數）</summary><div class="sector-members">${r.members.sort((a,b)=>(sectorScore(analyses.find(x=>x.code===b.code),end)??-1)-(sectorScore(analyses.find(x=>x.code===a.code),end)??-1)||b.change-a.change||a.code.localeCompare(b.code)).map(s=>`<button type="button" class="sector-stock" data-hot-stock="${esc(s.code)}"><strong>${esc(s.name||s.code)} ${esc(s.code)}</strong><span class="sector-stock-statline"><span style="color:${s.change>=0?'#ff647b':'#4dd5bd'}">${signed(s.change,2)}%</span>${sectorScoreHtml(analyses.find(a=>a.code===s.code),end)}</span></button>`).join('')}</div></details></div>`).join('')||'<p>目前沒有足夠的同期行情。</p>'}</div></details>`;
  }

  const supplyNotes = {
    "工具機": "含加工設備、鑄件、刀具、數控控制器與精密傳動零件。",
    "機器人／自動化": "含整機、關節傳動、機器視覺、控制器與自動化系統整合。",
    "軍工": "含國防造艦、軍機維修、無人機、航太零件及軍規電子，含透過子公司參與的企業。"
};
  function hotMembersHtml(row) {
    const eligible=row.maMembers, above=eligible.filter(s=>s.bars.at(-1).close>average(s.bars.slice(-20).map(b=>b.close))).length;
    return `${row.theme==='PCB鑽孔鑽針頭概念'?'<p>尖點、凱崴：鑽針／加工；大量、東台、恩德、達航：鑽孔設備／加工；惠特：雷射鑽孔；國碩：鑽針鍍膜；鉅橡：鑽孔墊板。</p>':''}${row.theme==='半導體探針卡'?'<p>旺矽、精測：探針卡；穎崴：測試座／介面；中探針：IC 測試探針。含相關測試介面供應鏈。</p>':''}${row.theme==='PTFE（聚四氟乙烯）概念股'?'<p>台虹、亞電、騰輝電子-KY、南亞：PTFE／含氟基板材料；台郡：相關電路板應用。各公司產品及驗證階段不同，概念名單不代表均已量產 AI 用 PTFE 材料。</p>':''}<p class="hot-ma20-status">站上 20MA：${eligible.length ? fmt(above/eligible.length*100,0)+'%（'+above+'/'+eligible.length+' 檔）' : '歷史不足'} · 有效日線 ${eligible.length}/${row.count} 檔</p><details class="sector-subgroup" data-hot-group="${esc(row.theme)}" ${hotMemberOpen.has(row.theme)?'open':''}><summary>相關個股 · 行情 ${row.count}／名單 ${row.total} 檔（均線分數由高到低）</summary>${supplyNotes[row.theme]?`<p>${esc(supplyNotes[row.theme])}</p>`:''}${row.missing.length?`<p>本日缺少有效價格，已列入名單但未計入熱度：${esc(row.missing.join("、"))}</p>`:''}<div class="sector-members">${[...row.members].sort((a,b)=>{const aa=analyses.find(s=>s.code===a.code),bb=analyses.find(s=>s.code===b.code);return (sectorScore(bb,b.bars.at(-1)?.date)??-1)-(sectorScore(aa,a.bars.at(-1)?.date)??-1)||a.code.localeCompare(b.code);}).map(s=>{const t=s.bars.at(-1),change=(t.close/s.bars.at(-2).close-1)*100,analysis=analyses.find(a=>a.code===s.code);return `<div class="sector-member"><button type="button" class="sector-stock" data-hot-stock="${esc(s.code)}"><strong>${esc(s.name||s.code)}</strong><small>${esc(s.code)} · 收盤 ${fmt(t.close)}</small><span class="sector-stock-statline"><span class="hot-stock-change ${change>0?'hot-change-up':change<0?'hot-change-down':'hot-change-flat'}">${signed(change,2)}%</span>${sectorScoreHtml(analysis,t.date)}</span></button></div>`;}).join('')}</div></details>`;
  }

  function renderStockSearch(root){
    const target=root.querySelector('#sector-stock-search-results');
    if(!target)return;
    const query=stockQuery.trim().toLowerCase();
    if(!query){target.innerHTML='<p class="sector-capital-note">輸入個股代號或名稱後按確認，查看所屬細分族群與排名。</p>';return;}
    const groups=hotGroups(),matches=analyses.filter(s=>(s.code+' '+s.name).toLowerCase().includes(query)).sort((a,b)=>(a.code===query?-1:b.code===query?1:0)||a.code.localeCompare(b.code));
    target.innerHTML=matches.map(stock=>{
      const memberships=[...groups].filter(([,codes])=>codes.has(stock.code)).map(([name])=>{const rank=latestHotRows.findIndex(row=>row.theme===name);return {name,rank};}).sort((a,b)=>(a.rank<0?Infinity:a.rank)-(b.rank<0?Infinity:b.rank));
      return `<article class="sector-capital-row"><button type="button" class="sector-search-stock" data-hot-stock="${esc(stock.code)}">${esc(stock.name)} ${esc(stock.code)} ↗</button><p>收盤 ${fmt(stock.t.close)} · 行情日期 ${esc(stock.t.date)}</p><p class="sector-search-ma">均線分數 ${sectorScore(stock,stock.t.date)===null?'待補資料':stock.score+' / 15'}</p><div class="sector-search-groups">${memberships.map(({name,rank})=>`<p><strong>${esc(name)}</strong> · ${rank<0?'族群資料不足，未排名':'族群熱度第 '+(rank+1)+' / '+latestHotRows.length+' 名 · 強度 '+latestHotRows[rank].score.toFixed(0)+' 分'}</p>`).join('')||'<p>尚未納入目前細分族群名單。</p>'}</div></article>`;
    }).join('')||'<p class="sector-capital-note">找不到符合的個股，請確認代號或名稱；行情未載入時請稍後重試。</p>';
  }

  window.getHotSectorGroups = hotGroups;

  window.renderSectorFlow = function renderSectorFlow() {
    const root = $("sectors");
    if (!root || root.hidden) return;
    renderDailyStrength(root,true);
    renderStockSearch(root);
    renderWeeklyStrength(root);
    root.querySelectorAll('[data-hot-group]').forEach(el=>el.addEventListener('toggle',()=>{
      if(!el.isConnected)return;
      if(el.open)hotMemberOpen.add(el.dataset.hotGroup);else hotMemberOpen.delete(el.dataset.hotGroup);
      const button=[...root.querySelectorAll('[data-toggle-group]')].find(b=>b.dataset.toggleGroup===el.dataset.hotGroup);
      if(button){button.setAttribute('aria-expanded',String(el.open));button.querySelector('span').textContent=el.open?'−':'＋';}
    }));
    root.querySelectorAll('[data-toggle-group]').forEach(button=>button.addEventListener('click',()=>{
      const detail=[...root.querySelectorAll('[data-hot-group]')].find(el=>el.dataset.hotGroup===button.dataset.toggleGroup);
      if(!detail)return;detail.open=!detail.open;
      if(detail.open)hotMemberOpen.add(detail.dataset.hotGroup);else hotMemberOpen.delete(detail.dataset.hotGroup);
      button.setAttribute('aria-expanded',String(detail.open));button.querySelector('span').textContent=detail.open?'−':'＋';
    }));
    root.querySelectorAll('[data-hot-stock]').forEach(button=>button.addEventListener('click',()=>{const stock=analyses.find(s=>s.code===button.dataset.hotStock);if(stock)openStockDetail(stock,button);}));
  };
  renderSectors = function () {
    const root=$('sectors');
    root.innerHTML=`${sectorRankStyles}<div class="sector-heading"><h1>族群輪動雷達</h1><p>依每日價量追蹤熱門細分族群，展開可查看相關個股。</p></div><section class="sector-capital" id="sector-stock-search"><h2>個股族群查詢</h2><form id="sector-stock-search-form" class="sector-search-form"><label for="sector-stock-query">搜尋代號／名稱</label><input id="sector-stock-query" type="search" placeholder="例如 2330、台積電" value="${esc(stockDraft)}"><button type="submit">確認</button></form><div id="sector-stock-search-results" class="sector-capital-list" aria-live="polite"></div></section>`;
    window.renderSectorFlow();
    const form=root.querySelector('#sector-stock-search-form'),input=root.querySelector('#sector-stock-query');
    if(form&&input){input.addEventListener('input',()=>{stockDraft=input.value;});form.addEventListener('submit',event=>{event.preventDefault();stockDraft=input.value;stockQuery=stockDraft;window.renderSectorFlow();});}
  };
})();

