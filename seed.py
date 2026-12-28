from datetime import datetime, timezone
from uuid import uuid4

LOCALES = ['en','it','es','pt-PT','fr','de']
PLACES = [('Piazza del Campo',43.3184,11.3318),('Fonte Gaia',43.3188,11.3315),('Via di Città',43.3178,11.3303),('Piazza del Duomo',43.3177,11.3289),('Piazza San Giovanni',43.3184,11.3293)]
TITLES=['Siena on foot','Siena a piedi','Siena a pie','Siena a pé','Sienne à pied','Siena zu Fuß']
# Original rehearsal prompts. No historical or navigation claims.
COPY=[
['Invite the group to notice one detail.','At {p}, give everyone a moment to look around. Ask what caught their eye, then invite two people to compare their observations.','What should we look for?','Choose a shape, a colour or a sound.','Regroup before continuing.'],
['Invita il gruppo a osservare un dettaglio.','A {p}, lascia un momento per guardarsi intorno. Chiedi che cosa ha attirato lo sguardo e invita due persone a confrontare le osservazioni.','Che cosa cerchiamo?','Scegli una forma, un colore o un suono.','Raduna il gruppo prima di proseguire.'],
['Invita al grupo a observar un detalle.','En {p}, deja un momento para mirar alrededor. Pregunta qué les llamó la atención e invita a dos personas a comparar sus observaciones.','¿Qué buscamos?','Elige una forma, un color o un sonido.','Reúne al grupo antes de continuar.'],
['Convida o grupo a observar um pormenor.','Em {p}, dá ao grupo um momento para olhar em volta. Pergunta o que chamou a atenção e convida duas pessoas a comparar observações.','O que devemos procurar?','Escolhe uma forma, uma cor ou um som.','Reúne o grupo antes de continuar.'],
['Invitez le groupe à remarquer un détail.','À {p}, laissez un moment pour observer les lieux. Demandez ce qui attire le regard et invitez deux personnes à comparer leurs observations.','Que faut-il observer ?','Choisissez une forme, une couleur ou un son.','Rassemblez le groupe avant de continuer.'],
['Bitten Sie die Gruppe, ein Detail zu entdecken.','Geben Sie der Gruppe bei {p} einen Moment zum Umschauen. Fragen Sie, was aufgefallen ist, und lassen Sie zwei Personen ihre Beobachtungen vergleichen.','Worauf sollen wir achten?','Wählen Sie eine Form, eine Farbe oder ein Geräusch.','Sammeln Sie die Gruppe vor dem Weitergehen.']]
def route():
    return dict(titles=dict(zip(LOCALES,TITLES)), approved=LOCALES[:], language='en', meeting=PLACES[0][0],access='',stops=[dict(id=str(uuid4()),lat=a,lng=b,minutes=m,content={l:dict(title=p,cue=c[0],script=c[1].format(p=p),question=c[2],answer=c[3],safety=c[4],directions='',sources='') for l,c in zip(LOCALES,COPY)}) for (p,a,b),m in zip(PLACES,[15,10,15,20,10])])
