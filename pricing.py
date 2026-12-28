"""Simulated EUR pricing, in integer cents. Preserve rate snapshots for later edits."""
import json
import secrets
import time
from datetime import datetime, timezone

BASE={'history':25000,'art':20000,'views':15000,'custom':22000}
PER_GUEST=2500
EXTRAS={'lunch':3000,'booklet':1000}

def breakdown(rates,party,extras):
    if type(party)!=int or party<1 or not isinstance(extras,list) or any(x not in rates['extras'] for x in extras) or len(set(extras))!=len(extras):
        raise ValueError()
    items={'baseRate':rates['baseRate'],'guestsRate':party*rates['guestsRate']}
    items.update({x:party*rates['extras'][x] for x in extras})
    return dict(party=party,extras=extras,items=items,total=sum(items.values()),currency='EUR')

def save(db,ref,version,rates,q,actor):
    db.execute('insert into quotes values(?,?,?,?,?,?,?,?)',(ref,version,q['party'],json.dumps(rates),json.dumps(q['extras']),q['total'],actor,datetime.now(timezone.utc).isoformat()))

def mock_rates(theme):
    return dict(baseRate=BASE[theme],guestsRate=PER_GUEST,extras=EXTRAS)

def initialize(db,ref,theme,party):
    rates=mock_rates(theme)
    save(db,ref,1,rates,breakdown(rates,party,[]),None)
    db.execute('insert into checkout_links values(?,?,?)',(ref,secrets.token_urlsafe(32),int(time.time())+30*86400))

def snapshot(db,ref):
    row=db.execute('select * from quotes where booking=? order by version desc limit 1',(ref,)).fetchone()
    rates=json.loads(row['rates'])
    q=breakdown(rates,row['party'],json.loads(row['extras']))
    paid=db.execute('select coalesce(sum(amount),0) from demo_payments where booking=? and success=1',(ref,)).fetchone()[0]
    q.update(version=row['version'],paid=paid,balance=q['total']-paid,deposit=(q['total']*30+50)//100)
    return rates,q
