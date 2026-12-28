"""Private demo schedules. Intervals use Europe/Rome and exclude their end."""
import json, calendar
from pathlib import Path
from datetime import datetime, date, time, timedelta
from zoneinfo import ZoneInfo
ROME=ZoneInfo('Europe/Rome')
# Sample specialties, working days (Monday=0), party limits and shift bounds.
ROSTER=[('1','art history','012345',8,9,17),('2','art','123456',4,10,18),('3','history','023456',10,9,16),('4','art history','01234',6,11,19),('5','history','34560',12,9,17)]
CATALOGUE_PATH=Path(__file__).with_name('public')/'tour-catalogue.json'
LENGTH={key:tour['minutes'] for key,tour in json.loads(CATALOGUE_PATH.read_text()).items()}

PLACES={'campo','gaia','baptistry','facciatone','duomo','scala','domenico','via'}
def duration_for(b):
    if b['theme']!='custom':return LENGTH[b['theme']]
    picks=b.get('places',[])
    if not isinstance(picks,list) or not 1<=len(picks)<=len(PLACES) or any(p not in PLACES for p in picks) or len(set(picks))!=len(picks):raise ValueError()
    return 15+15*len(picks)

def scan(db,b,admin=False):
    month=date.fromisoformat(b['month']+'-01')
    theme=b['theme'];duration=duration_for(b);party=b['party'];guide=b['guide']
    if type(party)!=int or not 1<=party<=99 or guide not in ('','1','2','3','4','5'):raise ValueError()
    now=datetime.now(ROME)
    busy={r[0]:[] for r in ROSTER}
    for r in db.execute("select guide,start,minutes from calendar_entries where status in ('blocked','confirmed') or (status in ('pending','accepted') and expires>?)",(int(now.timestamp()),)):
        start=datetime.fromisoformat(r[1]);busy[r[0]].append((start,start+timedelta(minutes=r[2])))
    for r in db.execute("select a.start,v.body from assignments a join versions v on v.id=a.version where a.guide='guide'"):
        start=datetime.fromisoformat(r[0]);busy['1'].append((start,start+timedelta(minutes=sum(s['minutes'] for s in json.loads(r[1])['stops']))))
    days={}
    for n in range(1,calendar.monthrange(month.year,month.month)[1]+1):
        day=month.replace(day=n); slots={}
        for g,themes,week,limit,first,last in ROSTER:
            if (guide and guide!=g) or (theme not in ('custom','views') and theme not in themes.split()) or party>limit or str(day.weekday()) not in week:continue
            for hour in range(first,last):
                start=datetime.combine(day,time(hour),ROME);end=start+timedelta(minutes=duration)
                if start<=now or end>datetime.combine(day,time(last),ROME) or any(start<z and a<end for a,z in busy[g]):continue
                slots.setdefault(start.strftime('%H:%M'),[]).append(g)
        days[day.isoformat()]=slots
    return days
