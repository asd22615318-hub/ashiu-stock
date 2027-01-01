const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{},document:{getElementById:()=>null}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('stock-diagnosis.js','utf8'),ctx);
const {assess,monthlyStreak}=ctx.window.stockDiagnosisModel;
const dates=['2026-12-23','2026-12-24','2026-12-28','2026-12-29','2026-12-30'];
const bars=Array.from({length:60},(_,i)=>({date:dates[Math.max(0,i-55)],close:100,low:99,volume:1000}));
const s={code:'0000',t:bars.at(-1),prev:bars.at(-2),bars,score:12,known:12,missing:0};
const weeks=[{date:'2026-12-17',stocks:{'0000':{'400':40}}},{date:'2026-12-24',stocks:{'0000':{'400':42.5}}}];
const revenue={month:'2026-11',yoy:25,previous_month:'2026-10',previous_yoy:10,yoy_history:{'2026-09':-3}};
const flows={date:'2026-12-30',total:500},flow={net:2000,dates:[...dates].reverse()};
const a=assess(s,{revenue,weeks,institution:flows,flow,groups:new Map([['測試',new Set(['0000'])]]),valuation:{date:'2026-12-29',pe:10},relative:{status:'ready'}});
assert.equal(a.score,12);assert.equal(a.monthBias,0);assert.equal(a.quarterBias,0);assert.equal(a.threeLow,99);assert.equal(a.delta,2.5);
assert.equal(a.streak.count,2);assert.equal(a.streak.complete,true);assert.equal(a.up,4);assert.equal(a.status,'偏強');assert.equal(a.membership[0],'測試');
assert.equal(a.valuation.pe,10);assert.equal(a.valuationAligned,false);assert.equal(a.relative,null);
const b=assess({...s,score:null,bars:[],t:{date:'2026-12-30'}},{});
assert.equal(b.score,null);assert.equal(b.monthBias,null);assert.equal(b.holding,null);assert.equal(b.daily,null);assert.equal(b.status,'資料待齊');
const c=assess({...s,score:0},{revenue,institution:{date:'2026-12-29',total:100},flow,weeks});
assert.equal(c.score,0);assert.equal(c.signals[3].v,null);assert.equal(c.available,3);
assert.equal(monthlyStreak({month:'2026-11',yoy:5}).complete,false);
assert.equal(monthlyStreak({month:'2026-11',yoy:0}).count,0);
const html=fs.readFileSync('index.html','utf8'),build=fs.readFileSync('build.py','utf8');
assert.ok(html.indexOf('id="stock-diagnosis"')<html.indexOf('型態篩選清單'));
assert.ok(html.includes('stock-diagnosis.css')&&html.includes('stock-diagnosis.js'));
assert.ok(build.includes("('stock-diagnosis.js','stock-diagnosis.js')")&&build.includes("'app.js','stock-diagnosis.js','stock-diagnosis.css'"));
console.log('Stock diagnosis: existing scores, stale and missing data, signs, streak, placement and both build paths passed.');
const {defensePlan}=ctx.window.stockDiagnosisModel;
// Fixtures: older 3rd candle is far away, not a high-score requirement.
const ds={...s,score:0,bars:bars.map((b,i)=>({...b,close:106,low:i===57?95:i===58?100:i===59?102:99}))};
ds.t=ds.bars.at(-1);ds.prev=ds.bars.at(-2);
const actual=assess(ds);assert.equal(actual.ma5,106);
const dd={...actual,ma5:94,ma10:93,ma20:92,ma60:91};
assert.equal(dd.twoLow,100);assert.equal(dd.threeLow,95);assert.equal(dd.defenseAligned,true);
const far=defensePlan(dd);
assert.equal(far.primary.label,'2K 低');assert.equal(far.primary.price,100);assert.equal(far.backup.label,'3K 低');assert.equal(far.gap,5);
const tight=defensePlan({...dd,threeLow:98,score:15});
assert.equal(tight.primary.label,'3K 低');assert.equal(tight.primary.price,98);
assert.equal(defensePlan({...dd,threeLow:97}).primary.label,'2K 低');
assert.equal(defensePlan({...dd,threeLow:97.01}).primary.label,'3K 低');
assert.equal(defensePlan({...dd,threeLow:null}).primary.label,'2K 低');
assert.equal(defensePlan({...dd,twoLow:null,threeLow:null,ma5:104}).primary.label,'MA5');
assert.equal(defensePlan(dd,{stale:true}).primary,null);
assert.equal(defensePlan({...dd,defenseAligned:false}).primary,null);
assert.equal(defensePlan({...dd,twoLow:107,threeLow:107,ma5:107,ma10:107,ma20:108}).primary,null);
const smc={dailyDate:dd.t.date,hasMinutes:true,minuteDate:dd.t.date,close:110,dailyReferenceClose:106,dailyReferenceSupport:[{low:96,high:99,periods:['15','60']}],displaySupport:[{low:108,high:109,periods:['5']}]};
assert.equal(defensePlan(dd,{smc}).smc.price,96);
assert.equal(defensePlan(dd,{smc:{...smc,dailyDate:'2026-12-29'}}).smc,null);
assert.equal(defensePlan(dd,{smc:{...smc,dailyReferenceSupport:[{low:107,high:110,periods:['5']}]}}).smc,null);
assert.equal(defensePlan(dd,{smc:{...smc,dailyReferenceSupport:[{low:103,high:110,periods:['5']}]}}).smc.price,103);
const noDaily={...dd,twoLow:null,threeLow:null,ma5:null,ma10:null,ma20:null,ma60:null};
assert.equal(defensePlan(noDaily,{smc}).primary,null);
assert.equal(defensePlan(noDaily,{smc}).smcRanked[0].label,'SMC 支撐下緣');
const sdSource=fs.readFileSync('stock-diagnosis.js','utf8');
assert.ok(sdSource.includes('建議防守位置')&&sdSource.includes('近 2K 低')&&sdSource.includes('近 3K 低')&&sdSource.includes('sd-defense-content'));
console.log('Defense: 2K/3K distance threshold independent of MA score, valid prices, actual daily lows, SMC date alignment, missing and stale data passed.');

// Nearby averages qualify and usually rank closer than the K-low rule. Resistance above the close never qualifies.
assert.equal(defensePlan({...dd,ma5:105}).primary.label,'MA5');
assert.equal(defensePlan({...dd,ma5:107,ma10:105}).primary.label,'MA10');
assert.equal(defensePlan({...dd,ma5:107,ma10:108,ma20:105}).primary.label,'MA20');
assert.equal(defensePlan({...dd,ma5:107,ma10:108,ma20:109,ma60:105}).primary.label,'MA60');
assert.equal(defensePlan({...dd,ma5:104,ma10:105}).primary.label,'MA10');
assert.equal(defensePlan({...dd,ma5:105,ma10:105}).primary.label,'MA5');
assert.equal(defensePlan({...dd,ma5:106}).primary.distance,0);
assert.equal(defensePlan({...dd,ma5:106/1.025}).primary.label,'MA5');
assert.equal(defensePlan({...dd,ma5:106/1.0251}).primary.label,'2K 低');
assert.equal(defensePlan({...dd,ma5:107}).primary.label,'2K 低');
assert.equal(defensePlan(noDaily).primary,null);
assert.equal(defensePlan({...noDaily,ma5:90}).primary,null);
console.log('Nearby support-side MA5/10/20/60, equality, exact 2.5% threshold, closest and tie order; K-low and SMC fallback passed.');

// Red sword determines its own eligible price; closest eligible defense ranks first.
const swordBar={...dd.t,open:104,high:111,low:103,close:106};
const swordStock={...ds,t:swordBar,bars:[...ds.bars.slice(0,-1),swordBar],signals:{sword:true}};
const swordData={...assess(swordStock),ma10:94,ma20:93,ma60:92};
assert.equal(swordData.swordCandidate,true);
const swordNear=defensePlan({...swordData,ma5:105});
assert.equal(swordNear.primary.label,'MA5');assert.equal(swordNear.backup.label,'紅劍 · 劍低');assert.equal(swordNear.backup.price,103);
const swordExact=defensePlan({...swordData,ma5:94,t:{...swordBar,low:106/1.03}});
assert.equal(swordExact.primary.label,'紅劍 · 劍低');
const swordFar=defensePlan({...swordData,t:{...swordBar,low:100}});
assert.equal(swordFar.primary.label,'紅劍 · 劍柄');assert.equal(swordFar.primary.price,106);assert.equal(swordFar.primary.distance,0);
assert.equal(defensePlan({...swordData,swordCandidate:false,ma5:105}).primary.label,'MA5');
assert.equal(defensePlan({...swordData,t:{...swordBar,high:106},ma5:105}).primary.label,'MA5');
assert.equal(defensePlan({...swordData,t:{...swordBar,low:null},ma5:105}).primary.label,'MA5');
assert.equal(defensePlan(swordData,{stale:true}).primary,null);
console.log('Red sword: existing candidate, exact 3% threshold, sword low/handle, valid OHLC, missing data and nearer MA ranking passed.');

const anchored=defensePlan(dd,{smc});
assert.equal(anchored.referenceClose,106);assert.equal(anchored.referenceDate,dd.t.date);
assert.equal(anchored.primary.distance,(1-100/106)*100);
assert.equal(anchored.levels.three.distance,(1-95/106)*100);
assert.equal(anchored.smc.distance,(1-96/106)*100);
assert.equal(defensePlan(dd,{smc:{...smc,dailyReferenceClose:110}}).smc,null);
assert.equal(defensePlan({...dd,twoLow:106,threeLow:106}).primary.distance,0);
assert.ok(sdSource.includes('不使用盤中或隔日價格'));
console.log('Closing-price anchor: all distances use same completed daily close, SMC uses daily reference not intraday price, exact touch allowed.');

// Today's low competes with all eligible positions based on distance.
const nearToday={...dd,t:{...dd.t,low:105}};
const one=defensePlan(nearToday);
assert.equal(one.primary.label,'當天低點（1K 低）');assert.equal(one.primary.price,105);
assert.equal(one.levels.today.distance,(1-105/106)*100);
assert.equal(defensePlan({...dd,t:{...dd.t,low:106*.975}}).primary.label,'當天低點（1K 低）');
assert.equal(defensePlan({...dd,t:{...dd.t,low:106*.9749}}).primary.label,'2K 低');
assert.equal(defensePlan({...dd,t:{...dd.t,low:106}}).primary.distance,0);
assert.equal(defensePlan({...dd,t:{...dd.t,low:107}}).levels.today,null);
assert.equal(defensePlan({...dd,t:{...dd.t,low:null}}).primary.label,'2K 低');
assert.equal(defensePlan({...nearToday,ma5:105.5}).primary.label,'MA5');
assert.equal(defensePlan({...nearToday,ma5:105.5}).backup.label,'當天低點（1K 低）');
assert.equal(defensePlan(nearToday,{stale:true}).primary,null);
assert.ok(sdSource.includes('當天低點（1K 低）'));
console.log('1K defense: daily low price, 2.5% closing-distance cutoff, exact touch, priority, backup and invalid/stale data passed.');

// Rank all eligible categories using one close. No fixed category priority; same-price positions share a rank.
const rankInput={...swordData,ma5:104,ma10:105};
const rankSmc={dailyDate:dd.t.date,dailyReferenceClose:106,dailyReferenceSupport:[{low:99,high:100,periods:['15','60']},{low:105.5,high:106,periods:['5']},{low:107,high:108,periods:['5']}]};
const rank=defensePlan(rankInput,{smc:rankSmc});
assert.equal(rank.primary.label,'MA10');assert.equal(rank.primary.price,105);
assert.equal(rank.backup.label,'MA5');
assert.equal(rank.smcRanked[0].price,105.5);assert.equal(rank.smcRanked[1].price,99);
assert.ok(rank.ranked.every(q=>!q.label.includes('SMC')));
assert.ok(rank.ranked.every((q,i)=>i===0||q.distance>=rank.ranked[i-1].distance));
assert.ok(rank.ranked.every(q=>q.price<=106));
const oneBeatsMA=defensePlan({...nearToday,ma5:104});
assert.equal(oneBeatsMA.primary.label,'當天低點（1K 低）');
const kBeatsMA=defensePlan({...dd,twoLow:105,threeLow:101,ma5:104});
assert.equal(kBeatsMA.primary.label,'2K 低');
const tie=defensePlan({...nearToday,ma5:105,ma10:105});
assert.equal(tie.ranked.filter(q=>q.price===105).length,1);
assert.ok(tie.primary.aliases.includes('MA5')&&tie.primary.aliases.includes('MA10')&&tie.primary.aliases.includes('當天低點（1K 低）'));
const noSwitch=defensePlan({...dd,twoLow:101,threeLow:100});
assert.ok(!noSwitch.ranked.some(q=>q.label==='2K 低'));
assert.equal(defensePlan(nearToday,{stale:true}).ranked.length,0);
console.log('Defense ranking: closest eligible daily price first across MA, 1K, 2K/3K and sword; separate SMC ranking, same-price grouping and backup order passed.');

// Regression from the previously verified 2026-12-31 daily values for 8050.
// Auxiliary SMC levels below are synthetic test inputs, not market quotes.
const ibpBars=[{date:'2026-12-24',open:73,high:75.2,low:69,close:69},{date:'2026-12-28',open:70.5,high:74.4,low:69,close:73.3},{date:'2026-12-29',open:73,high:79.5,low:71.5,close:78.5},{date:'2026-12-30',open:79,high:81.7,low:77.1,close:78},{date:'2026-12-31',open:76,high:78.3,low:74,close:76.2}];
const ibp=assess({code:'8050',bars:ibpBars,signals:{sword:false}});
const ibpPlan=defensePlan(ibp,{smc:{dailyDate:ibp.t.date,dailyReferenceClose:76.2,dailyReferenceSupport:[{low:75.8,high:76,periods:['5','15']},{low:75.5,high:75.6,periods:['60']}] }});
assert.equal(ibpPlan.primary.label,'MA5');assert.equal(ibpPlan.primary.price,75);
assert.equal(ibpPlan.smcRanked[0].price,75.8);assert.equal(ibpPlan.smcRanked[1].price,75.5);
assert.ok(sdSource.includes('主要防守（日 K）')&&sdSource.includes('輔助防守（SMC）')&&sdSource.includes('sd-defense-row'));
console.log('8050 verified daily fixture: MA5 remains first while nearer synthetic SMC is independently ranked.');

// Regression: actual 3715 DAILY OHLCV, publicly verified for 2026-12-31 and prior five sessions.
// The strict screener flag remains false, while diagnosis has a separate candidate.
const dyBars=[
 {date:'2026-12-23',open:148,high:156,low:139.5,close:151.5,volume:25061673},
 {date:'2026-12-24',open:155,high:160.5,low:148,close:159.5,volume:31391697},
 {date:'2026-12-28',open:155,high:159.5,low:146.5,close:149,volume:16852811},
 {date:'2026-12-29',open:152,high:157.5,low:151.5,close:154.5,volume:11757940},
 {date:'2026-12-30',open:153.5,high:160,low:150.5,close:157.5,volume:12728655},
 {date:'2026-12-31',open:154,high:169,low:154,close:163.5,volume:20757186}];
const dy={code:'3715',bars:dyBars,signals:{sword:false}};
const dyData=assess(dy),dyPlan=defensePlan(dyData);
assert.equal(dy.signals.sword,false);
assert.equal(dyData.swordCandidate,true);
assert.ok(Math.abs(dyData.swordEvidence.wick-36.6666666667)<.000001);
assert.ok(Math.abs(dyData.swordEvidence.volumeRatio-1.06128422)<.000001);
assert.equal(dyPlan.primary.label,'紅劍 · 劍柄');assert.equal(dyPlan.primary.price,163.5);
const {diagnosisSword}=ctx.window.stockDiagnosisModel;
const prior=Array.from({length:5},()=>({volume:100}));
function check(t){return diagnosisSword(t,[...prior,t]);}
assert.equal(check({open:100,high:110,low:100,close:107,volume:100}).passes,true);
assert.equal(check({open:100,high:110,low:100,close:107.1,volume:100}).passes,false);
assert.equal(check({open:100,high:110,low:100,close:107,volume:99}).passes,false);
assert.equal(check({open:108,high:110,low:100,close:107,volume:100}).passes,false);
assert.equal(check({open:100,high:110,low:100,close:107,volume:null}).passes,false);
assert.equal(diagnosisSword(dyBars.at(-1),dyBars.slice(-5)).passes,false);
assert.equal(diagnosisSword(dyBars.at(-1),dyBars.map((b,i)=>i===0?{...b,volume:null}:b)).passes,false);
assert.ok(fs.readFileSync('app.js','utf8').includes('volPeriod:5,shrinkRatio:1,burstRatio:2,tolerance:2.5,highPeriod:20,wick:40'));
console.log('Diagnosis-only red sword thresholds, 3715 actual OHLCV, strict screener unchanged, missing data and edge conditions passed.');
