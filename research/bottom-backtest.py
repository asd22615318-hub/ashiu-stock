"""Research only: point-in-time OHLCV signal comparison on the repository snapshot."""
import gzip,json,math,statistics,datetime,hashlib
from collections import Counter,defaultdict

def avg(x):return sum(x)/len(x)
def fit(points):
    x=avg([i for i,p in points]); y=avg([p for i,p in points])
    den=sum((i-x)**2 for i,p in points)
    if not den:return None
    m=sum((i-x)*(p-y) for i,p in points)/den
    return m, y-m*x
def at(line,i):return line[0]*i+line[1]
def pivot(vals,k,side):
    p=vals[k]
    return all((p>vals[j] if side=='hi' else p<vals[j]) for j in range(k-3,k+4) if j!=k)
def wedge(i,highs,lows,c):
    hs=[p for p in highs if p[0]>=i-60][-3:]
    ls=[p for p in lows if p[0]>=i-60][-3:]
    if len(hs)<3 or len(ls)<2:return None
    if any(a[1]<=b[1] for a,b in zip(hs,hs[1:])) or any(a[1]<=b[1] for a,b in zip(ls,ls[1:])):return None
    u,d=fit(hs),fit(ls)
    if not u or not d or not u[0]<d[0]<0:return None
    start=max(hs[0][0],ls[0][0])
    if i-start<15 or i-max(hs[-1][0],ls[-1][0])>15:return None
    initial=at(u,start)-at(d,start); width=at(u,i)-at(d,i)
    if not (0<width<=initial*.5):return None
    if any(abs(p/at(line,k)-1)>.02 for ps,line in [(hs,u),(ls,d)] for k,p in ps):return None
    if any(at(d,k)<=0 for k in (start,i)):return None
    inside=sum(at(d,k)*.98<=c[k]<=at(u,k)*1.02 for k in range(start,i))
    if inside/(i-start)<.85:return None
    return u,d
def higher(i,lows,h,c):
    ls=[p for p in lows if p[0]>=i-60][-2:]
    if len(ls)<2:return None
    (a,p),(b,q)=ls
    if not (5<=b-a<=30 and 1<q/p<=1.08 and i-b<=15):return None
    if min(c[b:i+1])<q:return None
    neck=max(h[a+1:b])
    if neck/q<1.03:return None
    return neck,q

def stats(values):
    if not values:return {'n':0}
    pos=[x for x in values if x>0]; neg=[x for x in values if x<0]
    return {'n':len(values),'win_pct':round(100*len(pos)/len(values),2),'mean_pct':round(100*avg(values),3),'median_pct':round(100*statistics.median(values),3),'pf':round(sum(pos)/-sum(neg),3) if neg else None}
def returns(b,i,n,stop=False):
    entry=b[i+1]['open']*1.001  # 0.1% each side simulated slippage
    rawexit=b[i+n]['close']
    if stop:
        level=entry*.97
        for j in range(i+1,i+n+1):
            if b[j]['open']<=level:rawexit=b[j]['open'];break
            if b[j]['low']<=level:rawexit=level;break
    return rawexit*.999*(1-.001425-.003)/(entry*(1+.001425))-1

def main():
    raw=open('seed.json.gz','rb').read()
    snapshot=json.loads(gzip.decompress(raw))
    stocks=[s for s in snapshot['stocks'] if str(s.get('code','')).isdigit() and len(str(s['code']))==4 and s.get('market') in ('上市','上櫃')]
    valid=lambda b: all(isinstance(b.get(k),(int,float)) and math.isfinite(b[k]) and b[k]>0 for k in ('open','high','low','close')) and b['low']<=min(b['open'],b['close'])<=max(b['open'],b['close'])<=b['high'] and isinstance(b.get('volume'),(int,float)) and math.isfinite(b['volume']) and b['volume']>=0
    calendar=sorted({b['date'] for s in stocks for b in s['bars'] if valid(b)})
    dayidx={d:i for i,d in enumerate(calendar)}
    last=calendar[-1];start=(datetime.date.fromisoformat(last)-datetime.timedelta(days=365)).isoformat()
    split=(datetime.date.fromisoformat(start)+datetime.timedelta(days=182)).isoformat()
    result=defaultdict(list); counts=Counter(); sample=Counter(); spans={}
    strategies=['baseline','wedge','wedge_retest','higher_low_break','wedge_retest_higher_low']
    for s in stocks:
        b=sorted({x['date']:x for x in s['bars'] if valid(x)}.values(),key=lambda x:x['date'])
        if len(b)<66:continue
        c=[x['close'] for x in b];h=[x['high'] for x in b];l=[x['low'] for x in b];v=[x['volume'] for x in b]
        highs=[];lows=[];pending=None;lastsignal={}; used=False
        for i in range(6,len(b)-5):
            k=i-3
            if pivot(h,k,'hi'):highs.append((k,h[k]))
            if pivot(l,k,'lo'):lows.append((k,l[k]))
            if i<60:continue
            # Avoid treating suspension/missing dates as ordinary consecutive trading sessions.
            if dayidx[b[i+5]['date']]-dayidx[b[i-60]['date']]!=65:
                pending=None;continue
            date=b[i]['date']
            if date>=start:used=True;sample['eligible_stock_days']+=1
            ma=avg(c[i-4:i+1]); prevavg=avg(v[i-5:i])
            if prevavg<=0:continue
            peak=max(h[i-60:i]);recentlow=min(l[i-19:i+1]);drop=1-recentlow/peak
            basic=c[i]>=20 and v[i]>=500 and drop>=.15 and c[i]<=peak*.95
            vol=v[i]/prevavg
            signals=[]
            if basic and c[i]>=ma and c[i-1]<avg(c[i-5:i]):signals.append('baseline')
            hl=higher(i,lows,h,c)
            if basic and hl and c[i-1]<=hl[0]<c[i]<=hl[0]*1.03 and c[i]>=ma and vol>=1.5:signals.append('higher_low_break')
            if pending:
                j,level,burst=pending
                if i-j>5 or c[i]<level*.98:pending=None
                elif i>j and basic and level*.98<=l[i]<=level*1.01 and c[i]>=level and c[i]>=ma and v[i]<burst:
                    signals.append('wedge_retest')
                    if hl:signals.append('wedge_retest_higher_low')
                    pending=None
            if basic and c[i]>=ma and vol>=1.5:
                w=wedge(i,highs,lows,c)
                if w:
                    u,d=w
                    if c[i-1]<=at(u,i-1) and at(u,i)<c[i]<=at(u,i)*1.03:
                        signals.append('wedge')
                        pending=(i,at(u,i),v[i])
            if date<start:continue
            for name in signals:
                # fixed common 5-session cooldown, one signal per stock/strategy at a time
                if i-lastsignal.get(name,-100)<5:continue
                lastsignal[name]=i;counts[name]+=1
                # no fills on locked-limit up / flat sessions; conservative flat session filter
                if b[i+1]['high']==b[i+1]['low'] or b[i+1]['volume']<=0:
                    sample[name+'_no_fill']+=1;continue
                # A next-open entry is not chased if gap exceeds 3% above the signal close.
                if b[i+1]['open']>c[i]*1.03:
                    sample[name+'_gap_skip']+=1;continue
                result[name].append((date,s['code'],returns(b,i,3),returns(b,i,5),returns(b,i,5,True)))
        if used: sample['stocks_with_eligible_days']+=1
    print('BACKTEST_META '+json.dumps({'snapshot_sha256':hashlib.sha256(raw).hexdigest(),'updated_at':snapshot.get('updated_at'),'universe':len(stocks),'date_min':calendar[0],'date_max':last,'signal_start':start,'signal_end':calendar[-6],'split':split,'coverage':dict(sample)},ensure_ascii=True))
    for name in strategies:
        rr=result[name]
        out={'strategy':name,'signals':counts[name],'stocks':len({x[1] for x in rr}),'three':stats([x[2] for x in rr]),'five':stats([x[3] for x in rr]),'five_stop':stats([x[4] for x in rr]),'early_five':stats([x[3] for x in rr if x[0]<split]),'late_five':stats([x[3] for x in rr if x[0]>=split])}
        print('BACKTEST_RESULT '+json.dumps(out,ensure_ascii=True))
if __name__=='__main__':main()
