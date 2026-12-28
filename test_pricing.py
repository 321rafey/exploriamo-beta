import unittest
from uuid import uuid4
import server
import test_booking

class Pricing(unittest.TestCase):
    setUp=test_booking.Reservations.setUp
    write=test_booking.Reservations.write

    def test_quote_and_payment(self):
        r=self.write(lambda d:server.create_request(d,self.body));ref=r['reference']
        payload=dict(token=r['checkout'],choice='deposit',version=1,paid=0,success=True,attempt=str(uuid4()))
        def pay(**args):return self.write(lambda d:server.checkout(d,dict(payload,**args),True))
        with self.assertRaises(server.Problem):pay()
        self.write(lambda d:d.execute("update calendar_entries set status='accepted' where id=?",(ref,)))
        with self.assertRaises(server.Problem):pay(token=ref)
        self.assertEqual(pay(success=False,attempt=str(uuid4()))['quote']['paid'],0)
        first=pay()
        self.assertEqual((first['status'],first['quote']['total'],first['quote']['paid'],first['quote']['balance']),('confirmed',30000,9000,21000))
        self.assertEqual(pay()['quote']['paid'],9000)
        pay(choice='full',paid=9000,attempt=str(uuid4()))
        change=dict(id=ref,version=1,party=1,extras=[],paid=30000)
        def revise(b,commit):return self.write(lambda d:server.revise_quote(d,b,'manager',commit))
        with self.assertRaises(server.Problem):revise(dict(change,party=99),True)
        preview=revise(change,False)
        self.assertEqual(preview['proposed']['balance'],-2500)
        self.assertEqual(revise(change,True),preview)
        with self.assertRaises(server.Problem):revise(change,True)
        updated=revise(dict(change,version=2,party=3,extras=['lunch']),True)
        self.assertEqual(updated['proposed']['total'],41500)
        with self.assertRaises(server.Problem):pay(choice='full',attempt=str(uuid4()))
    def test_notifications_follow_successful_lifecycle_once(self):
        request=self.write(lambda d:server.create_request(d,self.body))
        self.assertEqual(self.write(lambda d:server.create_request(d,self.body)),request)
        ref=request['reference']
        read=lambda d:server.checkout(d,{'token':request['checkout']},False)['notifications']
        self.assertEqual(self.write(read),[])
        self.write(lambda d:server.accept_booking(d,ref))
        self.assertEqual(self.write(read),['payment_ready'])
        with self.assertRaises(server.Problem):
            self.write(lambda d:server.accept_booking(d,ref))
        pay=dict(token=request['checkout'],choice='deposit',version=1,paid=0,success=False,attempt=str(uuid4()))
        self.write(lambda d:server.checkout(d,pay,True))
        self.assertEqual(self.write(read),['payment_ready'])
        pay.update(success=True,attempt=str(uuid4()))
        self.write(lambda d:server.checkout(d,pay,True))
        self.write(lambda d:server.checkout(d,pay,True))
        self.assertEqual(set(self.write(read)),{'payment_ready','booking_confirmed'})
        count=self.write(lambda d:d.execute('select count(*) from booking_notifications where booking=?',(ref,)).fetchone()[0])
        self.assertEqual(count,3)

    def test_full_and_expired(self):
        r=self.write(lambda d:server.create_request(d,self.body))
        b=dict(token=r['checkout'],choice='full',version=1,paid=0,success=True,attempt=str(uuid4()))
        for deadline in [0,2**32]:
            self.write(lambda d:d.execute("update calendar_entries set status='accepted',expires=? where id=?",(deadline,r['reference'])))
            if deadline==0:
                with self.assertRaises(server.Problem):self.write(lambda d:server.checkout(d,b,True))
            else:self.assertEqual(self.write(lambda d:server.checkout(d,b,True))['quote']['paid'],30000)
