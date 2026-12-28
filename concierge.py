"""Public recommendations from the same catalogue, calendar and rates as booking."""
from datetime import date, datetime, timedelta

import availability
import pricing


def recommend(db, query):
    day = date.fromisoformat(query['day'])
    today = datetime.now(availability.ROME).date()
    months_ahead = (day.year - today.year) * 12 + day.month - today.month
    interest, party, guide = query['interest'], query['party'], query['guide']
    if (day.isoformat() != query['day'] or day < today or months_ahead > 24
            or interest not in ('any', *availability.LENGTH)
            or type(party) is not int or not 1 <= party <= 99
            or guide not in ('', *(guide[0] for guide in availability.ROSTER))):
        raise ValueError('Invalid concierge filters')

    week = [day + timedelta(days=offset) for offset in range(7)]
    week = [candidate for candidate in week
            if (candidate.year - today.year) * 12 + candidate.month - today.month <= 24]
    days = [candidate.isoformat() for candidate in week]
    months = dict.fromkeys(candidate[:7] for candidate in days)
    recommendations = []
    for theme, minutes in availability.LENGTH.items():
        calendar = {}
        for month in months:
            calendar.update(availability.scan(db, dict(month=month, theme=theme, party=party, guide=guide)))
        available_day = next((candidate for candidate in days if calendar[candidate]), None)
        if available_day:
            estimate = pricing.breakdown(pricing.mock_rates(theme), party, [])
            recommendations.append(dict(theme=theme, minutes=minutes, day=available_day,
                                        times=sorted(calendar[available_day]), total=estimate['total'],
                                        currency=estimate['currency']))
    return sorted(recommendations, key=lambda offer: (offer['day'] != day, offer['theme'] != interest, offer['day']))
