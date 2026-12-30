"""Loopback-only rehearsal server. Run with python3 server.py."""
import re, base64, hashlib, hmac, json, os, secrets, sqlite3, sys
from contextlib import closing
from datetime import datetime, timezone
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import uuid4
from urllib.parse import urlsplit
from siena import install as install_siena
import pricing
import concierge
import availability as av
from seed import route, LOCALES

ROOT=Path(__file__).resolve().parent
DATA=Path(os.environ.get('TOUR_DATA',ROOT/'.local'))
PORT=int(os.environ.get('TOUR_PORT','8765'))
PHOTO_ROOT=ROOT/'public'/'photos'
FORM_PATHS={'/contattaci/','/iscriviti/'}
PHOTO_CATALOG=json.loads((PHOTO_ROOT/'credits.json').read_text())
PHOTO_NAMES={name for photo in PHOTO_CATALOG.values() for name in photo['places']}
def has_photo(stop):
    return bool(stop.get('photo')) or any(c.get('title') in PHOTO_NAMES for c in stop['content'].values())
def now(): return datetime.now(timezone.utc).isoformat()
def uid(): return str(uuid4())
def connect():
    db=sqlite3.connect(DATA/'tour.db',timeout=10)
    db.row_factory=sqlite3.Row
    db.execute('pragma foreign_keys=on')
    return db
def derive(password,salt): return hashlib.scrypt(password.encode(),salt=salt,n=16384,r=8,p=1).hex()
def init(*, strong_accounts=False, demo_password=None):
    DATA.mkdir(mode=0o700,parents=True,exist_ok=True)
    with closing(connect()) as db,db:
        db.executescript((ROOT/'schema.sql').read_text())
        for old in db.execute("select e.* from calendar_entries e left join quotes q on q.booking=e.id where q.booking is null and e.status!='blocked'").fetchall():
            pricing.initialize(db,old['id'],old['theme'],old['party'])
            if old['status']=='accepted':db.execute('update calendar_entries set expires=? where id=?',(int(datetime.now().timestamp())+86400,old['id']))
        # Existing reservations get previews without inventing an acceptance timestamp.
        db.execute("""insert or ignore into booking_notifications(booking,event,created)
            select booking,'request_received',created from quotes where version=1""")
        db.execute("""insert or ignore into booking_notifications(booking,event)
            select id,'payment_ready' from calendar_entries where status in ('accepted','confirmed')""")
        db.execute("""insert or ignore into booking_notifications(booking,event,created)
            select booking,'booking_confirmed',min(created) from demo_payments where success=1 group by booking""")
        if db.execute('select count(*) from users').fetchone()[0]:
            install_siena(db,now())
            return
        credentials=[]
        for role in ['manager','editor','guide']:
            name={'manager':'shawn','guide':'rafey'}.get(role,role)
            pw=demo_password
            if pw is None:
                pw='123' if not strong_accounts and role in ('manager','guide') else secrets.token_urlsafe(12)
            salt=secrets.token_bytes(16)
            db.execute('insert into users values(?,?,?,?,?,?,?)',(role,'siena',role,name,salt,derive(pw,salt),''))
            credentials.append(name+' '+pw)
        (DATA/'demo-accounts.txt').write_text('\n'.join(credentials)+'\n')
        (DATA/'demo-accounts.txt').chmod(0o600)
        body=json.dumps(route())
        db.execute('insert into tours values(?,?,?,1)',('walk','siena',body))
        db.execute('insert into versions values(?,?,1,?)',('first','walk',body))
        db.execute('insert into assignments values(?,?,?,?,?,?)',('rehearsal','first','guide',now(),8,'en'))
        install_siena(db,now())

class Problem(Exception):
    def __init__(self,status): self.status=status
def require(ok,status=400):
    if not ok: raise Problem(status)
def valid_route(b):
    require(isinstance(b,dict) and isinstance(b.get('stops'),list) and 1<=len(b['stops'])<=100)
    require(b.get('language') in LOCALES and isinstance(b.get('approved'),list) and set(b['approved'])<=set(LOCALES))
    require(isinstance(b.get('titles'),dict) and isinstance(b.get('meeting'),str) and isinstance(b.get('access'),str))
    ids=set(); total=0
    for s in b['stops']:
        require(isinstance(s['id'],str) and s['id'] and s['id'] not in ids); ids.add(s['id'])
        require(-90<=s['lat']<=90 and -180<=s['lng']<=180 and type(s['minutes']) is int and s['minutes']>0)
        total+=s['minutes']
        if s.get('photo'):
            photo=s['photo']
            require(isinstance(photo,str) and len(photo)<=100000 and photo.startswith('data:image/jpeg;base64,'))
            binary=base64.b64decode(photo[23:],validate=True)
            require(binary.startswith(b'\xff\xd8\xff') and binary.endswith(b'\xff\xd9'))

        for l in b['approved']:
            require(b['titles'].get(l,'').strip() and all(isinstance(s['content'][l][k],str) for k in ['title','cue','script','question','answer','safety','directions','sources']))
            require(all(s['content'][l][k].strip() for k in ['title','cue','script']))
    require(total<=180)
def record_notification(db,ref,event):
    db.execute('insert or ignore into booking_notifications(booking,event,created) values(?,?,?)',(ref,event,now()))

def accept_booking(db,ref):
    stamp=int(datetime.now().timestamp())
    deadline=stamp+int(os.environ.get('TOUR_PAYMENT_WINDOW_MINUTES','1440'))*60
    updated=db.execute("update calendar_entries set status='accepted',expires=? where id=? and status='pending' and expires>?",(deadline,ref,stamp))
    require(updated.rowcount,409)
    record_notification(db,ref,'payment_ready')

def create_request(db,b,actor=None):
    """Called inside the API's immediate write transaction."""
    guest=b['guest'].strip(); email=b['email'].strip().lower(); phone=b.get('phone','').strip()
    require(0<len(guest)<=120 and len(email)<=254 and re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email))
    require(len(phone)<=40 and (not phone or re.fullmatch(r'[+0-9() .-]+',phone)))
    key=b['requestKey']; require(isinstance(key,str) and re.fullmatch(r'[a-zA-Z0-9-]{24,64}',key))
    source=b['source'] if actor else 'web'
    require(source in (['phone','email','whatsapp','agency'] if actor else ['web']))
    plan=b.get('places',[]) if b['theme']=='custom' else []
    signature=json.dumps([actor,source,b['theme'],plan,b['day'],b['time'],b['guide'],b['party'],guest,email,phone],ensure_ascii=False)
    fingerprint=hashlib.sha256(signature.encode()).hexdigest()
    prior=db.execute('select booking,fingerprint from booking_contacts where request_key=?',(key,)).fetchone()
    if prior:
        require(prior['fingerprint']==fingerprint,409)
        return request_result(db,prior['booking'])
    pool=av.scan(db,b).get(b['day'],{}).get(b['time'],[]);require(pool,409)
    start=datetime.fromisoformat(b['day']+'T'+b['time']).replace(tzinfo=av.ROME).isoformat()
    stamp=int(datetime.now().timestamp())
    duplicate=db.execute("""select 1 from booking_contacts c join calendar_entries e on e.id=c.booking
        where c.email=? and e.start=? and (e.status in ('accepted','confirmed') or (e.status='pending' and e.expires>?))""",(email,start,stamp)).fetchone()
    require(not duplicate,409)
    ref=secrets.token_urlsafe(10)
    db.execute('insert into calendar_entries values(?,?,?,?,?,?,?,?)',(ref,pool[0],start,av.duration_for(b),b['theme'],b['party'],'pending',stamp+900))
    db.execute('insert into booking_contacts values(?,?,?,?,?,?,?,?,?)',(ref,guest,email,phone,source,actor,b['guide'],key,fingerprint))
    if plan:db.execute('insert into request_stops values(?,?)',(ref,json.dumps(plan)))
    pricing.initialize(db,ref,b['theme'],b['party'])
    record_notification(db,ref,'request_received')
    return request_result(db,ref)

def request_result(db,ref):
    token=db.execute('select token from checkout_links where booking=?',(ref,)).fetchone()[0]
    return dict(reference=ref,checkout=token)

def revise_quote(db,b,actor,commit):
    ref=b['id'];r=db.execute('select * from calendar_entries where id=?',(ref,)).fetchone()
    require(r and r['status'] in ('accepted','confirmed','pending'),409)
    require(r['status']=='confirmed' or r['expires']>int(datetime.now().timestamp()),409)
    rates,old=pricing.snapshot(db,ref)
    require(old['version']==b['version'] and old['paid']==b['paid'],409)
    party=b['party'];limit=next(entry[3] for entry in av.ROSTER if entry[0]==r['guide'])
    require(type(party)==int and 1<=party<=limit,409)
    proposed=pricing.breakdown(rates,party,b['extras'])
    proposed.update(paid=old['paid'],balance=proposed['total']-old['paid'],delta=proposed['total']-old['total'])
    if commit:
        pricing.save(db,ref,old['version']+1,rates,proposed,actor)
        db.execute('update calendar_entries set party=? where id=?',(party,ref))
    return dict(old=old,proposed=proposed)

def checkout(db,b,pay):
    row=db.execute('select e.* from calendar_entries e join checkout_links l on e.id=l.booking where l.token=? and l.expires>?',(b['token'],int(datetime.now().timestamp()))).fetchone()
    require(row,404);ref=row['id'];_,q=pricing.snapshot(db,ref)
    notifications=[r['event'] for r in db.execute(
        "select event from booking_notifications where booking=? and event!='request_received'",(ref,))]
    result=dict(reference=ref,status=row['status'],quote=q,start=row['start'],theme=row['theme'],
                minutes=row['minutes'], notifications=notifications)
    if not pay:return result
    key=b['attempt'];choice=b['choice'];success=b['success']
    require(isinstance(key,str) and re.fullmatch(r'[a-zA-Z0-9-]{24,64}',key) and choice in ('deposit','full') and type(success)==bool)
    prior=db.execute('select * from demo_payments where booking=? and attempt=?',(ref,key)).fetchone()
    if prior:
        require((prior['version'],prior['choice'],prior['success'])==(b['version'],choice,success),409)
        return dict(result,success=success)
    require(row['status'] in ('accepted','confirmed') and (row['status']=='confirmed' or row['expires']>int(datetime.now().timestamp())),409)
    require(b['version']==q['version'] and b['paid']==q['paid'],409)
    amount=q['balance'] if choice=='full' else q['deposit']-q['paid']
    require(amount>0 and (choice=='full' or row['status']=='accepted'),409)
    db.execute('insert into demo_payments values(?,?,?,?,?,?,?)',(ref,key,q['version'],choice,amount,success,now()))
    if success:
        db.execute("update calendar_entries set status='confirmed' where id=?",(ref,))
        record_notification(db,ref,'booking_confirmed')
    return dict(checkout(db,b,False),success=success)

def change_booking(db,b,actor,action):
    row=db.execute("""select e.*, c.preferred,s.places from calendar_entries e
        left join booking_contacts c on c.booking=e.id left join request_stops s on s.request_id=e.id where e.id=?""",(b['id'],)).fetchone()
    require(row,404)
    stamp=int(datetime.now().timestamp())
    require(row['guide']==b['fromGuide'] and row['status']==b['fromStatus'],409)
    require(row['status'] in ('accepted','confirmed') or (row['status']=='pending' and row['expires']>stamp),409)
    reason=b['reason'].strip(); require(0<len(reason)<=500)
    target=None
    if action=='decline':
        require(row['status']=='pending',409)
        db.execute("update calendar_entries set status='declined' where id=?",(row['id'],))
    else:
        target=b['target'];require(target!=row['guide'] and target in ('1','2','3','4','5'))
        require(row['preferred']=='' or b.get('consent') is True,409)
        start=datetime.fromisoformat(row['start']).astimezone(av.ROME)
        query=dict(month=start.strftime('%Y-%m'),party=row['party'],guide=target,theme=row['theme'],places=json.loads(row['places'] or '[]'))
        free=av.scan(db,query).get(start.date().isoformat(),{}).get(start.strftime('%H:%M'),[])
        require(target in free,409)
        db.execute('update calendar_entries set guide=? where id=?',(target,row['id']))
    db.execute('insert into booking_changes(booking,actor,action,old_guide,new_guide,reason,at) values(?,?,?,?,?,?,?)',
               (row['id'],actor,action,row['guide'],target,reason,now()))
    return {}

class Handler(BaseHTTPRequestHandler):
    def reply(self,status,data,mime='application/json',cookie=None):
        raw=data if isinstance(data,bytes) else json.dumps(data).encode()
        self.send_response(status);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
        if cookie:self.send_header('Set-Cookie',cookie)
        self.end_headers();self.wfile.write(raw)
    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/contact/whatsapp':
            number=os.environ.get('TOUR_WHATSAPP_NUMBER','393508480484')
            if not re.fullmatch(r'[1-9][0-9]{7,14}',number):
                return self.reply(503,{'error':503})
            self.send_response(302)
            self.send_header('Location','https://wa.me/'+number)
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            return
        names={'/':'index.html','/app.js':'app.js','/locale.js':'locale.js','/design.css':'design.css','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg'}
        for asset in ('countryside.webp','logo.png','partners.png','hatton.otf','hatton-bold.otf'):
            names['/brand/'+asset]='brand/'+asset
        names.update({'/photos/'+k+'.webp':'photos/'+k+'.webp' for k in PHOTO_CATALOG})
        names['/photos/credits.json']='photos/credits.json'
        names['/tour-catalogue.json']='tour-catalogue.json'
        names['/editorial.js']='editorial.js'
        if path in FORM_PATHS:
            names[path]='editorial.html'
        if path in names:
            import mimetypes
            p=ROOT/'public'/names[path];return self.reply(200,p.read_bytes(),mimetypes.guess_type(p)[0] or 'application/octet-stream')
        if path.startswith('/api/'):
            self.handle_api(False)
        else:
            self.reply(404,{'error':404})
    def do_POST(self):self.handle_api(True)
    def request_origin(self):
        host=self.headers.get('Host')
        require(host in [f'localhost:{self.server.server_port}',f'127.0.0.1:{self.server.server_port}'],403)
        return 'http://'+host
    def handle_api(self,post):
        try:
            origin=self.request_origin()
            b={}
            if post:
                require(self.headers.get('Content-Type')=='application/json',415)
                require(self.headers.get('Origin',origin)==origin,403)
                n=int(self.headers.get('Content-Length',0))
                max_length=2048 if self.path=='/api/concierge' else 12000000
                require(0<n<=max_length,413);b=json.loads(self.rfile.read(n));require(isinstance(b,dict))
            with closing(connect()) as db,db:
                if post:
                    db.execute('begin' if self.path=='/api/concierge' else 'begin immediate')
                result,cookie=self.api(db,b,post)
            status=HTTPStatus.CREATED if post and self.path=='/api/bookings' else HTTPStatus.OK
            self.reply(status,result,cookie=cookie)
        except Problem as e:self.reply(e.status,{'error':e.status})
        except (ValueError,TypeError,KeyError,AttributeError,sqlite3.IntegrityError):self.reply(400,{'error':400})
    def api(self,d,b,post):
        path=self.path
        one=lambda q,*args:d.execute(q,args).fetchone()
        rows=lambda q,*args:[dict(x) for x in d.execute(q,args)]
        if post and path in ('/api/contact-form','/api/newsletter'):
            name=b['name'].strip()
            email=b['email'].strip().lower()
            require(0<len(name)<=120 and len(email)<=254 and re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email))
            if path=='/api/contact-form':
                subject,message=b['subject'].strip(),b['message'].strip()
                require(0<len(subject)<=160 and 0<len(message)<=4000)
                d.execute('insert into contact_messages values(?,?,?,?,?,?)',(uid(),name,email,subject,message,now()))
            else:
                require(b.get('consent') is True)
                d.execute('insert or ignore into newsletter_subscribers values(?,?,?)',(email,name,now()))
            return {},None
        if post and path=='/api/concierge':
            return concierge.recommend(d,b),None
        if post:
            d.execute("update calendar_entries set status='expired' where status in ('accepted','pending') and expires<=?",(int(datetime.now().timestamp()),))
        if post and path in ('/api/checkout','/api/demo-payment'):
            return checkout(d,b,path=='/api/demo-payment'),None
        if post and path=='/api/bookings':
            return create_request(d,b),None
        if post and path=='/api/availability':
            return {k:sorted(v) for k,v in av.scan(d,b).items()},None
        if post and path=='/api/login':
            u=one('select * from users where name=?',b['name']); require(u and hmac.compare_digest(derive(b['password'],u['salt']),u['hash']),401)
            token=secrets.token_urlsafe(32)
            d.execute("insert into tokens values(?,?,datetime('now','+1 day'))",(token,u['id']))
            return {},f'sid={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400'
        cookies=SimpleCookie(self.headers.get('Cookie',''));token=cookies['sid'].value if 'sid' in cookies else ''
        u=one("select u.* from users u join tokens t on t.user=u.id where t.token=? and t.expires>datetime('now')",token);require(u,401)
        org,user,role=u['org'],u['id'],u['role']
        aq='from assignments a join versions v on v.id=a.version join tours t on t.id=v.tour where t.org=? and (? != \'guide\' or a.guide=?)'
        if post and path=='/api/notification-read':
            require(org=='siena' and role=='manager',403)
            require(d.execute("""update booking_notifications set read_at=coalesce(read_at,?)
                where booking=? and event='request_received'""",(now(),b['id'])).rowcount,404)
            return {},None
        if not post and path=='/api/bookings':
            require(org=='siena' and role=='manager',403)
            return rows("""select n.booking as reference,n.created,n.read_at,e.theme,e.party,e.start,
                case when e.status in ('pending','accepted') and e.expires<=? then 'expired'
                    else e.status end as status
                from booking_notifications n join calendar_entries e on e.id=n.booking
                where n.event='request_received' order by n.created desc,n.booking""",int(datetime.now().timestamp())),None
        if not post and path=='/api/enquiries':
            require(org=='siena' and role=='manager',403)
            return dict(messages=rows('select * from contact_messages order by created desc'),
                        subscribers=rows('select * from newsletter_subscribers order by consented desc')),None
        if post and path in ('/api/quote-preview','/api/quote-save'):
            require(org=='siena' and role=='manager',403)
            return revise_quote(d,b,user,path=='/api/quote-save'),None
        if post and path in ('/api/manual','/api/decline','/api/transfer'):
            require(org=='siena' and role=='manager',403)
            if path=='/api/manual':return create_request(d,b,user),None
            return change_booking(d,b,user,path.split('/')[-1]),None
        if post and path in ('/api/agenda','/api/block','/api/unblock','/api/accept'):
            require(org=='siena' and role=='manager',403)
            if path=='/api/agenda':
                entries=rows("select calendar_entries.*,request_stops.places,c.guest,c.email,c.phone,c.source,c.preferred from calendar_entries left join booking_contacts c on c.booking=calendar_entries.id left join request_stops on request_id=id where substr(start,1,7)=? and (status!='pending' or expires>?) order by start",b['month'],int(datetime.now().timestamp()))
                for entry in entries:
                    if entry['status']!='blocked':
                        entry['quote']=pricing.snapshot(d,entry['id'])[1]
                        entry['checkout']=request_result(d,entry['id'])['checkout']
                return entries,None
            if path=='/api/block':
                day=av.date.fromisoformat(b['day']);g=b['guide'];require(g in ('1','2','3','4','5'))
                require(not one("select id from calendar_entries where guide=? and substr(start,1,10)=? and (status in ('accepted','confirmed','blocked') or (status='pending' and expires>?))",g,day.isoformat(),int(datetime.now().timestamp())),409)
                if g=='1':
                    for r in rows("select a.start,v.body from assignments a join versions v on v.id=a.version where a.guide='guide'"):
                        begin=datetime.fromisoformat(r['start']).astimezone(av.ROME)
                        end=begin+av.timedelta(minutes=sum(s['minutes'] for s in json.loads(r['body'])['stops']))
                        require(not (begin.date()<=day and end>datetime.combine(day,av.time(),av.ROME)),409)
                d.execute('insert into calendar_entries values(?,?,?,?,?,?,?,?)',(uid(),g,datetime.combine(day,av.time(),av.ROME).isoformat(),1440,'',0,'blocked',0))
            elif path=='/api/unblock':d.execute("delete from calendar_entries where id=? and status='blocked'",(b['id'],))
            else:accept_booking(d,b['id'])
            return {},None
        if not post and path=='/api/state':
            tours=[] if role=='guide' else rows('select * from tours where org=?',org)
            versions=[] if role=='guide' else rows('select v.* from versions v join tours t on t.id=v.tour where t.org=? order by v.number desc',org)
            assignments=rows('select a.*,v.number,v.body '+aq+' order by a.start',org,role,user)
            for a in assignments:
                if role=='guide':
                    body=json.loads(a['body'])
                    approved=set(body['approved'])
                    body['titles']={k:v for k,v in body['titles'].items() if k in approved}
                    for stop in body['stops']:
                        stop['content']={k:v for k,v in stop['content'].items() if k in approved}
                    a['body']=json.dumps(body)
                a['events']=rows('select id,kind,at,stop,note from events where assignment=? order by seq',a['id'])
            return dict(user=user,role=role,locale=u['locale'],tours=tours,versions=versions,assignments=assignments,guides=rows("select id,name from users where org=? and role='guide'",org) if role!='guide' else []),None
        require(post,404)
        if path=='/api/logout':
            d.execute('delete from tokens where token=?',(token,));return {},'sid=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict'
        if path=='/api/locale':
            require(b['locale'] in LOCALES);d.execute('update users set locale=? where id=?',(b['locale'],user))
        elif path=='/api/save':
            require(role in ['manager','editor'],403);body=b['body'];valid_route(body)
            prev=one('select * from tours where id=? and org=?',b['id'],org)
            if prev:
                require(prev['revision']==b['revision'],409);d.execute('update tours set draft=?,revision=revision+1 where id=?',(json.dumps(body),b['id']))
            else:
                require(b['revision']==0,409);d.execute('insert into tours values(?,?,?,1)',(b['id'],org,json.dumps(body)))
        elif path=='/api/delete':
            require(role=='manager',403)
            t=one('select revision from tours where id=? and org=?',b['id'],org);require(t,404)
            require(t['revision']==b['revision'] and not one('select id from versions where tour=?',b['id']),409)
            d.execute('delete from tours where id=?',(b['id'],))
        elif path=='/api/publish':
            require(role=='manager',403);t=one('select * from tours where org=? and id=?',org,b['id']);require(t,404)
            require(t['revision']==b['revision'],409);body=json.loads(t['draft']);require(body['language'] in body['approved']);valid_route(body)
            require(all(has_photo(s) for s in body['stops']))
            d.execute('insert into versions select ?,?,?,?',(uid(),t['id'],1+one('select coalesce(max(number),0) from versions where tour=?',t['id'])[0],t['draft']))
        elif path=='/api/assign':
            require(role=='manager',403)
            v=one('select v.body from versions v join tours t on t.id=v.tour where t.org=? and v.id=?',org,b['version'])
            require(v and one("select id from users where org=? and id=? and role='guide'",org,b['guide']),404)
            require(b['language'] in json.loads(v[0])['approved'] and type(b['size']) is int and 1<=b['size']<=999)
            dt=datetime.fromisoformat(b['start']);require(dt.tzinfo)
            end=dt+av.timedelta(minutes=sum(s['minutes'] for s in json.loads(v[0])['stops']))
            for existing in rows('select a.start,v.body from assignments a join versions v on v.id=a.version where a.guide=?',b['guide']):
                previous=datetime.fromisoformat(existing['start'])
                previous_end=previous+av.timedelta(minutes=sum(s['minutes'] for s in json.loads(existing['body'])['stops']))
                require(not (dt<previous_end and previous<end),409)
            if b['guide']=='guide':
                for r in rows("select start,minutes,status from calendar_entries where guide='1' and (status in ('accepted','confirmed','blocked') or (status='pending' and expires>?))",int(datetime.now().timestamp())):
                    a=datetime.fromisoformat(r['start']).astimezone(av.ROME)
                    z=a+av.timedelta(minutes=r['minutes'])
                    require(not (dt<z and a<end),409)
            d.execute('insert into assignments values(?,?,?,?,?,?)',(uid(),b['version'],b['guide'],dt.astimezone(timezone.utc).isoformat(),b['size'],b['language']))
        elif path=='/api/events':
            a=one('select a.*,v.body '+aq+' and a.id=?',org,role,user,b['id']);require(a and a['guide']==user,403)
            stops=json.loads(a['body'])['stops'];state='ready';pos=0
            def step(kind):
                nonlocal state,pos
                if kind=='start' and state=='ready':state='active'
                elif kind=='pause' and state=='active':state='paused'
                elif kind=='resume' and state=='paused':state='active'
                elif kind in ('visit','skip') and state=='active' and pos<len(stops):pos+=1
                elif kind=='finish' and state=='active' and pos==len(stops):state='completed'
                elif kind=='abort' and state in ('active','paused'):state='aborted'
                else:raise Problem(409)
            for e in rows('select kind from events where assignment=? order by seq',a['id']):step(e['kind'])
            for e in b['events']:
                existing=one('select kind,at,stop,note from events where assignment=? and id=?',a['id'],e['id'])
                values=(e['kind'],e['at'],e['stop'],e['note'])
                if existing:require(tuple(existing)==values,409);continue
                require(isinstance(e['id'],str) and e['id'] and datetime.fromisoformat(e['at']).tzinfo and isinstance(e['note'],str) and len(e['note'])<=4000)
                if e['kind'] in ('visit','skip'):require(pos<len(stops) and e['stop']==stops[pos]['id'],409)
                if e['kind']=='skip':require(e['note'].strip())
                step(e['kind']);d.execute('insert into events(assignment,id,kind,at,stop,note) values(?,?,?,?,?,?)',(a['id'],e['id'],*values))
        else:raise Problem(404)
        return {},None
if __name__=='__main__':
    init();print(f'http://localhost:{PORT} | Demo logins: {DATA}/demo-accounts.txt',flush=True)
    ThreadingHTTPServer(('127.0.0.1',PORT),Handler).serve_forever()
