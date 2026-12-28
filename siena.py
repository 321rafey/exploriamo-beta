"""First-party guide copy, researched for an English-language outdoor rehearsal."""
import json
from urllib.parse import urlencode

CAMPO = 'https://www.visittuscany.com/en/attractions/piazza-del-campo-siena/'
WEEKEND = 'https://www.visittuscany.com/en/itineraries/a-weekend-in-siena-two-days-visiting-the-citys-treasures/'
OPERA = 'https://operaduomo.siena.it/en/'
TITLE = 'Siena in seven stops'
# Coordinates are approximate outdoor meeting points. Directions resolve named places.
STOPS = [
    ('campo', 'Piazza del Campo', 43.31835, 11.33182, 15,
     'Start halfway up the slope. Ask everyone to find the building the square seems to lean towards.',
     'The Palazzo Pubblico at the low edge of the Campo was the seat of Siena’s civic government. Beside it rises the Torre del Mangia. The same square holds the Palio horse race. Begin here because visitors can read three sides of Siena from one spot: how the city governed itself, announced its presence on the skyline and gathered for a shared spectacle.',
     'What belongs in the first photograph?', 'Try a wide frame with the paving in the foreground and the palace beyond. Then turn the camera vertically to see how much of that frame the tower occupies.',
     'Meet on the open paving facing the Palazzo Pubblico.', CAMPO),
    ('gaia', 'Fonte Gaia', 43.31863, 11.33164, 10,
     'Stand to one side of the fountain and invite the group to choose one carved detail.',
     'The fountain on the Campo is a nineteenth-century copy of a fifteenth-century work by Jacopo della Quercia. Some surviving original sculptures are preserved at Santa Maria della Scala, which we will see later. This stop gives art lovers a question to carry across town: what changes when a sculpture moves from a working fountain into a museum?',
     'Are these the original carvings?', 'The fountain here reproduces the earlier work. Look at it as part of the square first, then imagine viewing a single carving at eye level indoors.',
     'Cross towards the fountain on the upper side of the Campo.', CAMPO),
    ('baptistry', 'Battistero di San Giovanni', 43.31800, 11.32959, 15,
     'At the foot of the staircase, look up before anyone climbs.',
     'Siena built its baptistery in the early fourteenth century beside the steps that rise to the cathedral precinct. Inside, several artists contributed to the baptismal font, among them Donatello, Ghiberti and Jacopo della Quercia. Outside, the two levels make Siena’s terrain easy to understand: the next square is above our heads. A low-angle photo can keep the staircase and façade in one frame.',
     'Why did we approach from below?', 'From here the group can see how the hill divides two adjoining religious spaces. The staircase becomes part of the story.',
     'Leave the Campo towards Via di Città and aim for Piazza San Giovanni at the base of the cathedral steps.', OPERA+'baptistry-of-san-giovanni/'),
    ('facciatone', 'Facciatone — Piazza Jacopo della Quercia', 43.31728, 11.32973, 15,
     'Stand in the piazza and trace the outline of the missing church in the air.',
     'In the fourteenth century Siena began an enlargement so ambitious that the existing cathedral would have become the cross-arm of a much larger church. Part of the intended nave occupies what is now open square. The surviving wall, called the Facciatone, gives visitors a rare chance to stand inside a building that was never finished. Frame a patch of sky through an opening to show its scale.',
     'Where would the congregation have stood?', 'Imagine a roof over part of this piazza. The planned nave and aisles would have extended across the space where we are standing.',
     'From the baptistery take the staircase to Piazza Jacopo della Quercia. Regroup in the square, clear of the stair landing.', OPERA+'panorama-and-new-cathedral/'),
    ('duomo', 'Duomo di Siena', 43.31755, 11.32890, 15,
     'Face the cathedral doors. Let everyone inspect the lower façade before asking them to look up.',
     'Giovanni Pisano directed cathedral works from 1284 to 1297, helped shape the lower façade and carved figures for it. Prophets, philosophers and sibyls were part of the sculptural programme. After imagining the unfinished expansion, visitors can now read the completed front at two scales: three great doorways from across the square, then individual figures and carved folds closer up.',
     'How can I photograph so much detail?', 'Take two pictures: one straight-on view of the portals, then a close crop of one figure or arch. Compare what each tells you about the building.',
     'Walk around the cathedral towards its main doors on Piazza del Duomo.', OPERA+'the-cathedral/'),
    ('scala', 'Santa Maria della Scala', 43.31745, 11.32849, 10,
     'Ask everyone to turn away from the cathedral. Who looked after the people who came here?',
     'Across from the cathedral stood a hospital that sheltered travellers on the Via Francigena. Today the complex houses a museum, including original sculpture from the Fonte Gaia. The stop ties the walk together: pilgrims needed a bed and care, while the city also had to care for objects that once stood outdoors. From this side of the square the cathedral front comes back into a single frame.',
     'What connects this hospital to our second stop?', 'Some original sculptures from the fountain survived here. The pair of stops lets us follow the story of an object across the city.',
     'Cross Piazza del Duomo to the former hospital entrance and look back at the cathedral.', WEEKEND),
    ('domenico', 'Basilica di San Domenico — panorama', 43.32022, 11.32767, 25,
     'At Piazza San Domenico, look across the Fontebranda valley and find the cathedral you just left.',
     'San Domenico rises above the valley and is closely associated with Catherine of Siena. Inside the basilica, a fresco by Andrea Vanni portrays her and was painted during her lifetime. End outside: the cathedral that filled the camera at the last stop is now one element of a city built across hills. Ask visitors to line up the near rooftops, the valley and the distant cathedral in a final photograph.',
     'Why finish across the valley?', 'The change of distance reveals what the close-up visits could not: the relationship between the churches, the rooftops and the valley between them.',
     'Head towards Via della Sapienza and Piazza San Domenico. Finish on the public square at the basilica, facing back towards the cathedral.',
     'https://www.visittuscany.com/en/attractions/basilica-san-domenico-in-siena/\nhttps://www.visitsiena.it/en/piazza-san-domenico'),
]
PLACES = ['Piazza del Campo', 'Fonte Gaia', 'Battistero di San Giovanni', 'Piazza Jacopo della Quercia', 'Piazza del Duomo', 'Santa Maria della Scala', 'Piazza San Domenico']

def maps_leg(index):
    destination = PLACES[index]+', Siena, Italy'
    if not index:
        return 'https://www.google.com/maps/search/?'+urlencode(dict(api=1,query=destination))
    return 'https://www.google.com/maps/dir/?'+urlencode(dict(api=1,origin=PLACES[index-1]+', Siena, Italy',destination=destination,travelmode='walking'))

def playbook():
    stops=[]
    for i,(key,title,lat,lng,minutes,cue,script,q,a,directions,sources) in enumerate(STOPS):
        c=dict(title=title,cue=cue,script=script,question=q,answer=a,safety='Keep the staircase and landing clear.' if i in (2,3) else '',directions=directions+'\n'+maps_leg(i),sources=sources)
        stops.append(dict(id='siena-'+key,lat=lat,lng=lng,minutes=minutes,content={'en':c}))
    return dict(titles={'en':TITLE},approved=['en'],language='en',meeting='Piazza del Campo, facing Palazzo Pubblico',access='Outdoor walk with slopes and a staircase between the baptistery and the cathedral precinct. Times include walking and discussion. Interior visits are separate.',stops=stops)

def install(db,start):
    if db.execute('select 1 from tours where id=?',('siena-seven',)).fetchone():
        return
    body=json.dumps(playbook())
    db.execute('insert into tours values(?,?,?,1)',('siena-seven','siena',body))
    db.execute('insert into versions values(?,?,1,?)',('siena-seven-v1','siena-seven',body))
    db.execute('insert into assignments values(?,?,?,?,?,?)',('siena-seven-demo','siena-seven-v1','guide',start,8,'en'))
