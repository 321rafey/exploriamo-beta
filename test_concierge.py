import unittest

import availability
import concierge
import server
import test_booking


class Concierge(unittest.TestCase):
    setUp = test_booking.Reservations.setUp
    write = test_booking.Reservations.write

    def recommend(self, **filters):
        query = dict(day=self.body['day'], party=2, guide='1', interest='history')
        return self.write(lambda db: concierge.recommend(db, dict(query, **filters)))

    def test_calendar_and_checkout_match(self):
        offer = self.recommend()[0]
        self.assertEqual((offer['theme'], offer['total'], offer['day']), ('history', 30000, self.body['day']))
        self.assertEqual(set(offer), {'theme', 'minutes', 'day', 'times', 'total', 'currency'})
        self.assertIn(self.body['time'], offer['times'])
        result = self.write(lambda db: server.create_request(db, self.body))
        checkout = self.write(lambda db: server.checkout(db, {'token': result['checkout']}, False))
        self.assertEqual(checkout['quote']['total'], offer['total'])
        # An overlapping hold removes both its start and an earlier 105-minute tour.
        history = self.recommend()[0]
        self.assertNotIn('10:00', history['times'])
        self.assertNotIn('11:00', history['times'])

    def test_blocked_day_and_large_party(self):
        start = self.body['day'] + 'T00:00:00'
        local_start = availability.datetime.fromisoformat(start).replace(tzinfo=availability.ROME)
        self.write(lambda db: db.execute('insert into calendar_entries values(?,?,?,?,?,?,?,?)',
                   ('blocked-test', '1', local_start.isoformat(), 1440, '', 0, 'blocked', 0)))
        self.assertTrue(all(offer['day'] > self.body['day'] for offer in self.recommend()))
        self.assertEqual(self.recommend(party=99), [])
        with self.assertRaises(ValueError):
            self.recommend(interest='private_booking')
