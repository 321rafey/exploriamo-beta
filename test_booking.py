import concurrent.futures, tempfile, threading, unittest
from pathlib import Path
from uuid import uuid4
import server
import availability as av

class Reservations(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        server.DATA=Path(tmp.name);server.init()
        day=av.datetime.now(av.ROME).date()+av.timedelta(days=7)
        while day.weekday()!=0:day+=av.timedelta(days=1)
        self.body=dict(month=day.strftime('%Y-%m'),day=str(day),time='11:00',guide='1',party=2,
                       theme='history',guest='Test Visitor',email='visitor@example.test',phone='',requestKey=str(uuid4()))
    def write(self,fn):
        db=server.connect()
        try:
            with db:
                db.execute('begin immediate')
                return fn(db)
        finally:db.close()
    def test_simultaneous_requests(self):
        def race(b):
            gate.wait()
            try:return self.write(lambda db:server.create_request(db,b))['reference']
            except server.Problem as e:return e.status
        for identical in (True,False):
            gate=threading.Barrier(2)
            b=dict(self.body,time='11:00' if identical else '14:00',requestKey=str(uuid4()))
            other=b if identical else dict(b,requestKey=str(uuid4()),email='second@example.test')
            with concurrent.futures.ThreadPoolExecutor(2) as pool:results=list(pool.map(race,[b,other]))
            if identical:self.assertEqual(results[0],results[1])
            else:self.assertEqual(results.count(409),1)
    def test_manual_transfer_decline(self):
        b=dict(self.body,source='whatsapp')
        ref=self.write(lambda d:server.create_request(d,b,'manager'))['reference']
        other=dict(b,guide='3',time='12:00',email='other@example.test',requestKey=str(uuid4()))
        self.write(lambda d:server.create_request(d,other,'manager'))
        move=dict(id=ref,fromGuide='1',fromStatus='pending',target='3',reason='Requested by guest',consent=True)
        with self.assertRaises(server.Problem):self.write(lambda d:server.change_booking(d,move,'manager','transfer'))
        self.assertEqual(self.write(lambda d:d.execute('select guide from calendar_entries where id=?',(ref,)).fetchone()[0]),'1')
        with self.assertRaises(server.Problem):self.write(lambda d:server.change_booking(d,dict(move,target='4',consent=False),'manager','transfer'))
        self.write(lambda d:server.change_booking(d,dict(move,target='4'),'manager','transfer'))
        self.write(lambda d:server.change_booking(d,dict(move,fromGuide='4'),'manager','decline'))
        self.assertIn('4',self.write(lambda d:av.scan(d,dict(b,guide='4')))[b['day']][b['time']])
        self.assertEqual(self.write(lambda d:d.execute('select count(*) from booking_changes where booking=?',(ref,)).fetchone()[0]),2)
    def test_any_guide_duplicate(self):
        b=dict(self.body,guide='')
        self.write(lambda d:server.create_request(d,b))
        with self.assertRaises(server.Problem):self.write(lambda d:server.create_request(d,dict(b,requestKey=str(uuid4()))))
