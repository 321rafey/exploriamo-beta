"""API workflow checks using the same dispatcher and schema as the loopback server."""
import json, tempfile, unittest
from pathlib import Path
import server

class Workflow(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        server.DATA=Path(self.tmp.name)
        server.init()
        self.db=server.connect()
        self.addCleanup(self.db.close)
        self.handler=object.__new__(server.Handler)
        with self.db:
            self.db.execute("insert into users select 'outsider','other','manager','outsider',salt,hash,'' from users where id='manager'")
            for role in ['manager','guide','editor','outsider']:
                self.db.execute("insert into tokens values(?,?,datetime('now','+1 day'))",(role,role))
    def call(self,role,path,body=None):
        self.handler.path='/api/'+path
        self.handler.headers={'Cookie':'sid='+role}
        with self.db:
            return self.handler.api(self.db,body or {},body is not None)[0]
    def denied(self,role,path,body,status):
        with self.assertRaises(server.Problem) as ex:self.call(role,path,body)
        self.assertEqual(ex.exception.status,status)
    def test_isolation_and_version(self):
        other=self.call('outsider','state')
        for k in ['assignments','tours','versions','guides']:self.assertEqual(other[k],[])
        body=server.route()
        self.denied('outsider','publish',{'id':'walk','revision':1},404)
        self.denied('outsider','assign',dict(version='first',guide='guide',start=server.now(),size=2,language='en'),404)
        self.denied('outsider','events',{'id':'rehearsal','events':[]},403)
        self.denied('guide','save',dict(id='walk',revision=1,body=body),403)
        self.denied('editor','publish',dict(id='walk',revision=1),403)
        body['titles']['en']='Changed draft'
        self.call('editor','save',dict(id='walk',revision=1,body=body))
        self.denied('editor','save',dict(id='walk',revision=1,body=body),409)
        self.call('manager','publish',dict(id='walk',revision=2))
        a=self.call('guide','state')['assignments'][0]
        self.assertEqual(json.loads(a['body'])['titles']['en'],'Siena on foot')
    def test_replay_and_atomic_failure(self):
        def event(k):return dict(kind=k,id=server.uid(),stop='',note='',at=server.now())
        batch=dict(id='rehearsal',events=[event('start'),event('pause')])
        self.call('guide','events',batch);self.call('guide','events',batch)
        self.denied('guide','events',dict(id='rehearsal',events=[event('resume'),event('finish')]),409)
        events=self.call('manager','state')['assignments'][0]['events']
        self.assertEqual([e['kind'] for e in events],['start','pause'])
if __name__=='__main__':unittest.main()
