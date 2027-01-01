"""Second pre-specified research round; same snapshot, costs, timing and split."""
import importlib.util
from pathlib import Path
import gzip,json,math,datetime,hashlib
from collections import Counter,defaultdict
spec=importlib.util.spec_from_file_location('round1',Path(__file__).with_name('bottom-backtest.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)

def loose_wedge(i,hs,ls,c):
    hs=[p for p in hs if p[0]>=i-50][-2:]
    ls=[p for p in ls if p[0]>=i-50][-2:]
    if len(hs)!=2 or len(ls)!=2 or hs[0][1]<=hs[1][1] or ls[0][1]<=ls[1][1]:return None
    u,d=r.fit(hs),r.fit(ls)
    if not u or not d or not u[0]<d[0]<0:return None
    start=max(hs[0][0],ls[0][0])
    if i-start<10 or i-max(hs[-1][0],ls[-1][0])>15:return None
    initial=r.at(u,start)-r.at(d,start);width=r.at(u,i)-r.at(d,i)
    if not 0<width<=initial*.85 or r.at(d,i)<=0:return None
    if sum(r.at(d,k)*.97<=c[k]<=r.at(u,k)*1.03 for k in range(start,i))/(i-start)<.85:return None
    return u,d

def main():
    raw=open('seed.json.gz','rb').read();snapshot=json.loads(gzip.decompress(raw))
    marketraw=open('market-overview-seed.json','rb').read();marketdata=json.loads(marketraw)
    market={}
    for item in marketdata['items']:
        if item['code'] not in ('TWII','TWO'):continue
        bars=sorted((v for v in item['bars'] if isinstance(v.get('close'),(int,float)) and v['close']>0),key=lambda b:b['date'])
        market[item['code']]={b['date']:{'close':b['close'],'ma20':r.avg([x['close'] for x in bars[i-19:i+1]]) if i>=19 else None,'prev5':bars[i-5]['date'] if i>=5 else None,'ret5':b['close']/bars[i-5]['close']-1 if i>=5 else None} for i,b in enumerate(bars)}
    stocks=[s for s in snapshot['stocks'] if str(s.get('code','')).isdigit() and len(str(s['code']))==4 and s.get('market') in ('上市','上櫃')]
    valid=lambda b: all(isinstance(b.get(k),(int,float)) and math.isfinite(b[k]) and b[k]>0 for k in ('open','high','low','close')) and b['low']<=min(b['open'],b['close'])<=max(b['open'],b['close'])<=b['high'] and isinstance(b.get('volume'),(int,float)) and math.isfinite(b['volume']) and b['volume']>=0
    calendar=sorted({b['date'] for s in stocks for b in s['bars'] if valid(b)})
    dayidx={d:i for i,d in enumerate(calendar)}
    last=calendar[-1];start=(datetime.date.fromisoformat(last)-datetime.timedelta(days=365)).isoformat();split='2026-07-01'
    results=defaultdict(list);signals=Counter();skips=Counter();coverage=Counter()
    names=['ma5','ma5_market','ma5_market_rs','higher','higher_market','higher_market_rs','loose_wedge','loose_wedge_market','loose_wedge_market_rs','loose_retest','loose_retest_market','loose_retest_market_rs','ma20_pullback','ma20_pullback_market_rs']
    for s in stocks:
        b=sorted({x['date']:x for x in s['bars'] if valid(x)}.values(),key=lambda x:x['date'])
        if len(b)<66:continue
        c=[x['close'] for x in b];h=[x['high'] for x in b];l=[x['low'] for x in b];v=[x['volume'] for x in b]
        highs=[];lows=[];pending=None;lastsignal={};used=False
        for i in range(6,len(b)-5):
            k=i-3
            if r.pivot(h,k,'hi'):highs.append((k,h[k]))
            if r.pivot(l,k,'lo'):lows.append((k,l[k]))
            if i<60:continue
            if dayidx[b[i+5]['date']]-dayidx[b[i-60]['date']]!=65:
                pending=None;continue
            date=b[i]['date'];board='TWII' if s['market']=='上市' else 'TWO'
            m=market.get(board,{}).get(date);a=market.get('TWII',{}).get(date);o=market.get('TWO',{}).get(date)
            market_ok=bool(m and a and o and all(x['ma20'] and x['close']>=x['ma20'] for x in (a,o)))
            rs_ok=bool(m and m['ret5'] is not None and m['prev5']==b[i-5]['date'] and c[i]/c[i-5]-1>m['ret5'])
            ma5=r.avg(c[i-4:i+1]);prevma5=r.avg(c[i-5:i]);ma20=r.avg(c[i-19:i+1]);prevma20=r.avg(c[i-20:i]);ma60=r.avg(c[i-59:i+1])
            slope=ma5>=prevma5
            if date>=start:
                used=True;coverage['eligible_stock_days']+=1
                if m and a and o and a['ma20'] and o['ma20']:coverage['market_available']+=1
                if market_ok:coverage['both_market_above20']+=1
            prevavg=r.avg(v[i-5:i])
            if prevavg<=0:continue
            peak=max(h[i-60:i]);recentlow=min(l[i-19:i+1]);drop=1-recentlow/peak
            basic=c[i]>=20 and v[i]>=500 and drop>=.15 and c[i]<=peak*.95
            vol=v[i]/prevavg;found=[]
            def emit(name):
                found.append(name)
                if market_ok:found.append(name+'_market')
                if market_ok and rs_ok and slope:found.append(name+'_market_rs')
            if basic and c[i]>=ma5 and c[i-1]<prevma5:emit('ma5')
            hl=r.higher(i,lows,h,c)
            if basic and hl and c[i-1]<=hl[0]<c[i]<=hl[0]*1.03 and c[i]>=ma5 and vol>=1.5:emit('higher')
            if pending:
                j,level,burst=pending
                if i-j>5 or c[i]<level*.98:pending=None
                elif i>j and basic and level*.98<=l[i]<=level*1.015 and c[i]>=level and c[i]>=ma5 and v[i]<burst:
                    emit('loose_retest');pending=None
            if basic and c[i]>=ma5 and vol>=1.2:
                w=loose_wedge(i,highs,lows,c)
                if w and c[i-1]<=r.at(w[0],i-1) and r.at(w[0],i)<c[i]<=r.at(w[0],i)*1.03:
                    emit('loose_wedge');pending=(i,r.at(w[0],i),v[i])
            # Separate positive-trend pullback (not a deep reversal): MA20 above MA60 and rising.
            # Yesterday a controlled pullback near MA20, then close recovers MA5 and prior high.
            if c[i]>=20 and v[i]>=500 and ma20>ma60 and ma20>=prevma20 and .98*prevma20<=c[i-1]<=1.02*prevma20 and l[i-1]>=prevma20*.97 and c[i]>max(ma5,h[i-1]) and c[i]<=ma20*1.04 and v[i-1]<r.avg(v[i-6:i-1]) and vol>=1:
                found.append('ma20_pullback')
                if market_ok and rs_ok and slope:found.append('ma20_pullback_market_rs')
            if date<start:continue
            for name in found:
                if i-lastsignal.get(name,-100)<5:continue
                lastsignal[name]=i;signals[name]+=1
                if b[i+1]['high']==b[i+1]['low'] or b[i+1]['volume']<=0 or b[i+1]['open']>c[i]*1.03:
                    skips[name]+=1;continue
                results[name].append((date,s['code'],r.returns(b,i,3),r.returns(b,i,5),r.returns(b,i,5,True)))
        if used:coverage['stocks_with_eligible_days']+=1
    print('BT2_META '+json.dumps({'stock_sha256':hashlib.sha256(raw).hexdigest(),'index_sha256':hashlib.sha256(marketraw).hexdigest(),'signal_start':start,'signal_end':calendar[-6],'split':split,'coverage':dict(coverage)},ensure_ascii=True))
    for name in names:
        rows=results[name];out={'strategy':name,'signals':signals[name],'skips':skips[name],'stocks':len({x[1] for x in rows}),'three':r.stats([x[2] for x in rows]),'five':r.stats([x[3] for x in rows]),'five_stop':r.stats([x[4] for x in rows]),'early_five':r.stats([x[3] for x in rows if x[0]<split]),'late_five':r.stats([x[3] for x in rows if x[0]>=split])}
        print('BT2_RESULT '+json.dumps(out,ensure_ascii=True))
if __name__=='__main__':main()
