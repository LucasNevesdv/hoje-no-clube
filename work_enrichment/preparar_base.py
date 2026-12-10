"""Preparação de dados do FUTEBAS; não é o motor do jogo.
Python 3.10+, somente biblioteca padrão. Consulte LEIA_ME.md.
"""
import collections, csv, datetime as dt, hashlib, json, math, random, statistics, sys, zipfile
from pathlib import Path
from match_reference import Reference, norm

ROOT=Path(__file__).resolve().parent
INPUT=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT.parent/'upload/futebas_paises_unificados.json'
OUT=Path(sys.argv[2]) if len(sys.argv)>2 else ROOT.parent/'entrega_futebas'
OUT.mkdir(parents=True,exist_ok=True)
DATA_BASE=dt.date(2026,1,1)
SEED='futebas-dados-v2-2026-12-07'
def rng(key):return random.Random(int.from_bytes(hashlib.sha256((SEED+'|'+key).encode()).digest()[:8],'big'))
def uid(prefix,*parts):return prefix+'_'+hashlib.sha256('|'.join(map(str,parts)).encode()).hexdigest()[:16]
def clamp(v,lo=1,hi=99):return max(lo,min(hi,int(round(v))))
def money(x,step=100):return max(0,int(round(x/step))*step)
def avg(v):return statistics.mean(v) if v else 0
def numeric(s,default=0):
    try:return float(s)
    except (ValueError,TypeError):return default

# Parâmetros de design, não indicadores econômicos observados nem cotações reais.
# overall médio, mercado TV anual por clube da elite (milhões BRL-jogo), ingresso, influência.
NATIONS={}
def nations(names,quality,tv,ticket,influence=.90):
    for name in names.split('|'):NATIONS[norm(name)]=(quality,tv,ticket,influence)
nations('Inglaterra',77,360,145,.98)
nations('Espanha',76,175,100,.98);nations('Alemanha',75,170,100,.98)
nations('Itália',75,165,95,.98);nations('França',73,105,85,.90)
nations('Brasil',71,70,65,1.00);nations('Argentina',68,27,45,1.00)
nations('Portugal',69,33,65,.98);nations('Holanda (Países Baixos)',68,35,70,.95)
nations('Bélgica',67,26,65,.90);nations('Turquia',68,45,65,.98)
nations('Arábia Saudita',66,100,70,.87);nations('Estados Unidos',66,65,95,.65)
nations('México',67,55,65,.95);nations('Japão',64,31,70,.78)
nations('Coreia do Sul',62,23,55,.72);nations('China',60,24,45,.60)
nations('Austrália',61,15,70,.55);nations('Catar',61,35,45,.75)
nations('Emirados Árabes Unidos',61,28,45,.75)
nations('Áustria|Dinamarca|Suíça',65,19,65,.85)
nations('Escócia|Grécia|Polônia|República Tcheca',64,16,55,.92)
nations('Croácia|Sérvia|Ucrânia',63,10,40,.92)
nations('Suécia|Noruega',63,12,60,.85)
nations('Colômbia|Equador|Chile|Uruguai|Paraguai',63,12,35,.97)
nations('Egito|Marrocos|Argélia|Tunísia',61,9,25,.97)
nations('África do Sul',60,12,30,.80);nations('Irã',61,8,25,.95)
nations('Peru|Bolivia|Venezuela',59,6,25,.90)
nations('Romênia|Hungria|Israel|Chipre',60,8,40,.85)
nations('Eslováquia|Eslovênia|Bulgária|Bósnia e Herzegovina',57,4,30,.85)
nations('Armênia|Azerbaijão|Bielorrússia|Geórgia|Cazaquistão|Uzbequistão',55,3,25,.78)
nations('Costa Rica|Panamá|El Salvador',56,3,25,.85)
nations('Índia|Indonésia|Tailândia',54,5,25,.70)
nations('Iraque|Jordânia|Kuwait|Líbano|Síria',53,2.5,20,.83)
nations('Angola|Camarões|Gana|Costa do Marfim|Nigéria|Senegal',54,2.4,18,.94)
nations('Albânia|Kosovo|Macedônia do Norte|Montenegro|Moldávia',53,1.9,25,.83)
nations('Irlanda|Finlândia|Islândia|Letônia|Lituânia',52,2.5,35,.70)
nations('Estônia|Irlanda do Norte',49,1.4,25,.65)
nations('Malta|Luxemburgo|Ilhas Faroé|País de Gales',48,1.0,25,.70)
nations('Nova Zelândia|Haiti|Filipinas',48,1.1,20,.55)

CLUB_BOOST={norm(k):v for k,v in {
 'Real Madrid':8,'FC Barcelona':7,'Barcelona':7,'Manchester City':7,'Liverpool':6,
 'Arsenal':6,'Bayern Munich':8,'Bayern München':8,'FC Bayern München':8,
 'Paris Saint-Germain':8,'Paris Saint Germain':8,'PSG':8,'Inter':6,'Inter Milan':6,
 'Internazionale':6,'Juventus':4,'AC Milan':4,'Milan':4,'Napoli':4,
 'Atlético de Madrid':5,'Borussia Dortmund':4,'Bayer Leverkusen':4,'Chelsea':4,
 'Manchester United':3,'Tottenham Hotspur':3,'Newcastle United':3,
 'Flamengo':6,'Palmeiras':6,'Atlético Mineiro':4,'Botafogo':5,'Fluminense':3,
 'Corinthians':3,'São Paulo':3,'Santos':2,'Cruzeiro':3,'Grêmio':3,'Internacional':3,
 'River Plate':5,'Boca Juniors':5,'Racing Club':3,'Benfica':6,'SL Benfica':6,
 'FC Porto':5,'Sporting CP':6,'Ajax':5,'PSV':5,'PSV Eindhoven':5,'Feyenoord':4,
 'Al-Hilal':8,'Al-Nassr':7,'Al-Ahli':6,'Al-Qadsiah':6,'Al-Ittihad':7,
 'Galatasaray':6,'Fenerbahçe':5,'Celtic':6,'Rangers':5,'Olympiacos':5,
 'Al Ahly':7,'Zamalek':4,'Wydad AC':4,'Raja Casablanca':4,'Mamelodi Sundowns':6,
 'Inter Miami CF':5,'Los Angeles FC':3,'LA Galaxy':3,'Club América':5,
}.items()}

PROTECTED={}
def protect(club,names):PROTECTED[norm(club)]={norm(n) for n in names.split('|')}
protect('Atlético Mineiro','Éverson|Gabriel Delfim|Lyanco|Léo Duarte|Renan Lodi|Ángelo Preciado|Ruan Tressoldi|Natanael|Iván Román|Rômulo|Pedro Henrique|Vitão|Luis Gustavo|Vitor Hugo|Gustavo Scarpa|Maycon|Daniel Penha|Fausto Vera|Igor Gomes|Alan Franco|Gabriel Menino|Reinier|Tomás Pérez|Patrick|Alan Minda|Mamady Cissé|Alexsander|Kevin Castaño|Mateo Cassierra|Tomás Cuello|Thiago Borbas|Júnior Santos|Cadu|Dudu|Bernard')
protect('Coritiba','Keiller|Pedro Rangel|Joao Victor Benassi|Rafael William|Pedro Morisco|Thiago Santos|Fabricio Bustos|Jamerson Bahia|Felipe Jonatan|Bruno Melo|Thalisson Gabriel|Tiago Coser|Rodrigo Gelado|Tinga|Maicon|Rodrigo Moledo|Nicolás Fonseca|Jacy|Richard|Sebastián Gómez|Matheus Bianqui|Vini Paulista|Geovane Meurer|Matheus Dias|Josué|Pedro Rocha|Iury Castilho|Brian Ocampo|Breno Lopes|Joaquín Lavega|Renato Marques|Lucas Ronier|Enzo Vagner|Keno')
protect('Red Bull Bragantino','Cleiton|Tiago Volpi|Agustín Sant’Anna|Agustín Sant\'Anna|Juninho Capixaba|Luan Cândido|Guzmán Rodríguez|Eduardo Santos|Andrés Hurtado|Vanderlan|Sergio Palacios|Gustavo Marques|Alix Vinicius|Nathan|Matheus Fernandes|Eric Ramires|Bruno Gonçalves|Wallace Yan|Patrick|Ignacio Sosa|Rodriguinho|Gustavinho|Gabriel Girotto|Gabriel Novaes|Thiago Borbas|Ignacio Laquintana|Isidro Pitta|Arthur Sousa|Lucas Barbosa|José María Herrera|Henry Mosquera|Eduardo Sasha')
protect('Santos','João Paulo|Gabriel Brazão|Diógenes|Luan Peres|Hayner|Zé Ivaldo|Lucas Veríssimo|Igor Vinícius|Gonzalo Escobar|Alexis Duarte|Nathan Santos|Kevyson|Gustavo Henrique|Rodinei|Thaciano|Lima|Arthur|Gabriel Menino|Gustavo Caballero|Christian Oliva|Miguel Terceros|Gabriel Bontempo|Patrick|Philippe Coutinho|Tomás Rincón|Willian Arão|João Schmidt|Rony|Benjamín Rollheiser|Álvaro Barreal|Moisés|Mateus Xavier|Everton Cebolinha|Neymar|Robinho Jr.|Gabigol')
protect('São Paulo','Carlos Coronel|Jandrei|Young Moraes|Rafael|Lucas Ramon|Robert Arboleda|Aurélio Buta|Alan Franco|Enzo Díaz|Sabino|Patryck Lanza|Maílton|Matheus Belém|Igor Felisberto|Maik|Pedro Lima|Domingos Duarte|Rafael Tolói|Cédric Soares|Wendell|Cauly|Marcos Antônio|Damián Bobadilla|Felipe Negrucci|Pablo Maia|Alisson|Victor Sá|Artur|André Silva|Gonzalo Tapia|Ferreirinha|Ryan Francisco|Luciano|Lucas Moura|Jonathan Calleri')
protect('Vasco da Gama','Léo Jardim|Daniel Fuzato|Carlos Cuesta|Puma Rodríguez|Lucas Piton|Gabriel Pereira|Lucas Freitas|Cuiabano|Paulo Henrique|Riquelme|Robert Renan|Alan Saldivia|Jair|Danilo Neves|Santiago Sosa|Juan Sforza|Mateus Carvalho|Cauan Barros|Johan Rojas|Alan Lescano|Guilherme Estrella|Thiago Mendes|David|Nuno Moreira|Facundo Colidio|Benjamín Garré|Marino Hinestroza|Bruno Duarte|Loide Augusto|Brenner|Claudio Spinelli|Andrés Gómez|Adson|Diego Campos')
protect('Vitória','Yuri Sena|Lucas Arcanjo|Fintelman|Lepu|Zé Marcos|Cacá|Luan Cândido|Riccieli|Claudinho|Fabiano|Camutanga|Ramon|Jamerson Bahia|Wanderson|Nathan|Darlan|Mateusinho|Gean Soares|Emanuel Brítez|Emmanuel Martínez|Matheuzinho|Pepê|Eduardo|Gabriel Baralhas|Dudu|Léo Naldi|Zé Vitor|Rúben Ismael|Diego Tarzia|Edenilson|Walace|Tomás Pochettino|Caique Gonçalves|Renato Kayzer|Erick|Ignacio Laquintana|Wellington Rato|Mário Sérgio|Osvaldo')
protect('Botafogo','Warleson|Gabriel Batista|Léo Linck|Cristhian Loor|Nahuel Ferraresi|Vitinho|Lucas Monzón|Caio Roque|Arthur Chaves|Mateo Ponte|Jhoan Hernández|Fernando Marçal|Alex Telles|Domingos Andrade|Matías Segovia|Cristian Medina|Danilo|Álvaro Montoro|Lucas Villalba|Jordan Barrera|Victor Hugo|Allan|Edenílson|Hakim Ziyech|Tiquinho Soares|Artur|Chris Ramos|Danilo Barbosa|Júnior Santos|Arthur Cabral|Kadir Barría|Matheus Martins|Rwan Cruz|Nathan Fernandes')
protect('Liaoning Tieren','Han Rongze|Zhang Yan|Pan Ximing|Dilmurat Mawlanyaz|Li Peng|Felipe|Yuan Mincheng|Gao Jiarun|Xu Dong|Mao Kaiyu|Yan Dinghao|Takahiro Kunimoto|Chen Binbin|Zang Yifeng|Li Tixiang|Tian Yinong|Zheng Zhiyun|Guy Mbenza|Lei Yongchi|Hui Jiakang|Tian Yuda|Liu Guobo|Jeffinho')
protect('Al Ittifaq','Patric|Daniele Baselli|Douglas Costa|Mario Balotelli|Davide Mariani|Jacopo Da Riva|Enock Barwuah')
# Protection combines recognisable senior names and players listed in the consulted squads.
protect('Polissya-2 Zhytomyr','Oleksiy Avramenko|Rostyslav Babych|Sviatoslav Bandylo|Maksym Braharu|Vladyslav Veleten|Mykola Havrysh|Mykola Haiduchyk|Vladyslav Halii|Maksym Hryshchenko|Maksym Dykyi|Artur Drobot|Lindon Emerllahu|Bohdan Kovalenko|Mykyta Kravchenko|Vladyslav Kramar|Ihor Krasnopir|Oleh Kudryk|Giorgi Maisuradze|Yevheniy Mykytiuk|Bohdan Panchyshyn|José Valiffer Pires Correia Lima|Mykhailo Rasko|Ivan Romanchuk|Ihnat Spoda|Artem Somka|Borel Beliada Tomandzoto|Demian Tretiak|Oleh Fedor|Sviatoslav Cherchukan|Rostyslav Chovhalenko|Volodymyr Shepeliev')
protect('Viimsi JK','Cristopher Lahe|Rasmus Armas|Paul Lille|Paul Jakob Strus|Abdul Latif|Markus Allast|Rauno Otsasoo|Robin Kane|Robert Laidvee|Krister Milk|Oliver Vaks|Martin Jälle|Markus Valkna|Antti Arulaane|Joonas Luts|Mihkel Jürimäe|Rassel Rait Rumma|James Gachago Murage|Yeremy Santiago Angulo Hurtado|Aleksander Ojamets|Karl Erich Kaljuvere|Rasmus Lode|Johann Kõre|Oskar Mägi|Rasmus Laidvee|Roden Vahe|Robert Lehtmets|Ma Anta Seye|Markus Vaherna|Ken-Marten Tammeveski|Dinars Ekharts|Nevil Krimm|Oscar Ollik|Rannar Küttis|Karl Mägi|Markus Kaalma|Moses Junior Razak Fofana|Janar Toomet')
protect('FC Tallinn','Ilja Kassjantšuk|Aleksei Osipenko|Nikita Salamatov|Nikita Savenkov|Sven Loginov|Platon Ell Mitin|Vladimir Avilov|Andrei Kalimullin|Tihhon Šišov|Kirill Nesterov|Igor Mohhov|Vadim Aksjonov|Leonid Arhipov|David Fomin|Nikita Ševšuk|Ismail Soroka|Mihhail Hansman|Artjom Dmitrijev|Eduard Golovljov|Peeter Klein|Viktor Plotnikov|Marat Šesterikov')

# Editorial estimates for recognised profiles missing from the FC26 snapshot.
# These are game-design estimates, not alleged EA ratings or verified birth dates.
MANUAL={}
def manual(club,items):
    for item in items.split('|'):
        name,pos,ovr,age=item.split(':');MANUAL[(norm(club),norm(name))]=(pos,int(ovr),int(age))
manual('Santos','Neymar:LW:84:33|Gabigol:ST:77:29|Philippe Coutinho:CAM:78:33|Everton Cebolinha:LW:77:29|Gabriel Brazão:GK:76:25|João Paulo:GK:75:30|Robinho Jr.:LW:64:18|Gabriel Bontempo:CM:70:20|Lucas Veríssimo:CB:76:30|Rodinei:RB:77:33|Tomás Rincón:CDM:72:37|Willian Arão:CDM:75:33|Rony:ST:74:30|Benjamín Rollheiser:CAM:77:25|Álvaro Barreal:LM:75:25|João Schmidt:CDM:74:32')
manual('Atlético Mineiro','Éverson:GK:80:35|Gustavo Scarpa:CAM:78:31|Dudu:LW:76:33|Bernard:CAM:76:33|Lyanco:CB:75:28|Fausto Vera:CDM:75:25|Igor Gomes:CM:74:26|Gabriel Menino:CM:74:25|Reinier:CAM:72:23|Mateo Cassierra:ST:77:28|Tomás Cuello:LW:76:25|Thiago Borbas:ST:73:23|Júnior Santos:ST:75:31')
manual('São Paulo','Lucas Moura:CAM:81:33|Jonathan Calleri:ST:78:32|Rafael:GK:78:36|Luciano:ST:77:32|Pablo Maia:CDM:76:23|Ryan Francisco:ST:67:19|Ferreirinha:LW:75:28|Robert Arboleda:CB:76:34|Cauly:CAM:76:30')
manual('Coritiba','Keno:LW:74:36|Pedro Morisco:GK:72:21|Lucas Ronier:RW:72:21|Josué:CAM:74:35|Breno Lopes:LW:72:29|Pedro Rocha:LW:72:31|Maicon:CB:71:37')
manual('Red Bull Bragantino','Eduardo Sasha:ST:75:33|Cleiton:GK:75:28|Tiago Volpi:GK:75:35|Juninho Capixaba:LB:76:28|Isidro Pitta:ST:75:26|Eric Ramires:CM:73:25|Matheus Fernandes:CDM:74:27|Lucas Barbosa:RW:73:24|Henry Mosquera:LW:72:24|Wallace Yan:ST:69:20')
manual('Vasco da Gama','Léo Jardim:GK:79:30|Thiago Mendes:CDM:76:33|Lucas Piton:LB:77:25|Adson:RW:74:25|Nuno Moreira:LW:75:26|Cuiabano:LB:74:22|Jair:CDM:74:31|Brenner:ST:74:25|Paulo Henrique:RB:73:29')
manual('Vitória','Osvaldo:RW:69:38|Lucas Arcanjo:GK:73:27|Edenilson:CM:73:36|Walace:CDM:74:30|Wellington Rato:RW:72:33|Renato Kayzer:ST:72:29|Gabriel Baralhas:CM:73:27|Tomás Pochettino:CAM:74:29')
manual('Botafogo','Alex Telles:LB:77:33|Allan:CDM:76:34|Danilo:CDM:77:24|Arthur Cabral:ST:77:27|Tiquinho Soares:ST:76:34|Júnior Santos:ST:75:31|Matheus Martins:LW:73:22|Álvaro Montoro:CAM:71:18|Léo Linck:GK:73:24|Vitinho:RB:74:26|Artur:RW:75:29|Nathan Fernandes:RW:69:20')
manual('Al Ittifaq','Mario Balotelli:ST:73:35|Douglas Costa:RW:74:35|Davide Mariani:CAM:65:34')
manual('Liaoning Tieren','Jeffinho:LW:73:26|Takahiro Kunimoto:CAM:65:28')

POSITIONS=['GK','CB','LB','RB','LWB','RWB','CDM','CM','CAM','LM','RM','LW','RW','CF','ST']
MAP={
 'cruzamento':'attacking_crossing','finalizacao':'attacking_finishing','cabeceio':'attacking_heading_accuracy',
 'passe_curto':'attacking_short_passing','voleio':'attacking_volleys','drible':'skill_dribbling','curva':'skill_curve',
 'falta':'skill_fk_accuracy','passe_longo':'skill_long_passing','controle_bola':'skill_ball_control',
 'aceleracao':'movement_acceleration','velocidade':'movement_sprint_speed','agilidade':'movement_agility',
 'reacao':'movement_reactions','equilibrio':'movement_balance','forca_chute':'power_shot_power',
 'impulsao':'power_jumping','folego':'power_stamina','forca':'power_strength','chute_longe':'power_long_shots',
 'agressividade':'mentality_aggression','interceptacao':'mentality_interceptions','posicionamento_ataque':'mentality_positioning',
 'visao':'mentality_vision','penalti':'mentality_penalties','compostura':'mentality_composure',
 'marcacao':'defending_marking_awareness','desarme':'defending_standing_tackle','carrinho':'defending_sliding_tackle',
 'gk_elasticidade':'goalkeeping_diving','gk_manejo':'goalkeeping_handling','gk_reposicao':'goalkeeping_kicking',
 'gk_posicionamento':'goalkeeping_positioning','gk_reflexos':'goalkeeping_reflexes'}
WEIGHTS={
 'GK':{'gk_elasticidade':.22,'gk_manejo':.20,'gk_reposicao':.10,'gk_posicionamento':.22,'gk_reflexos':.26},
 'CB':{'marcacao':.24,'desarme':.23,'interceptacao':.16,'cabeceio':.12,'forca':.10,'reacao':.08,'passe_curto':.07},
 'LB':{'marcacao':.18,'desarme':.18,'velocidade':.15,'folego':.15,'cruzamento':.15,'passe_curto':.10,'interceptacao':.09},
 'CDM':{'interceptacao':.22,'desarme':.20,'passe_curto':.18,'marcacao':.12,'folego':.10,'passe_longo':.10,'reacao':.08},
 'CM':{'passe_curto':.24,'visao':.18,'passe_longo':.16,'controle_bola':.14,'folego':.10,'drible':.10,'reacao':.08},
 'CAM':{'visao':.22,'passe_curto':.20,'controle_bola':.18,'drible':.16,'posicionamento_ataque':.12,'finalizacao':.12},
 'LM':{'cruzamento':.22,'drible':.20,'passe_curto':.16,'velocidade':.16,'folego':.14,'controle_bola':.12},
 'LW':{'drible':.24,'aceleracao':.18,'velocidade':.16,'controle_bola':.14,'finalizacao':.16,'cruzamento':.12},
 'CF':{'finalizacao':.22,'controle_bola':.20,'posicionamento_ataque':.20,'visao':.14,'drible':.14,'passe_curto':.10},
 'ST':{'finalizacao':.30,'posicionamento_ataque':.22,'forca_chute':.14,'cabeceio':.12,'compostura':.12,'reacao':.10}}
for dest,src in [('RB','LB'),('LWB','LB'),('RWB','LB'),('RM','LM'),('RW','LW')]:WEIGHTS[dest]=WEIGHTS[src]
ADJ={'GK':[],'CB':['CDM'],'LB':['LWB','LM'],'RB':['RWB','RM'],'LWB':['LB','LM'],'RWB':['RB','RM'],
 'CDM':['CM','CB'],'CM':['CDM','CAM'],'CAM':['CM','CF'],'LM':['LW','CM'],'RM':['RW','CM'],
 'LW':['LM','RW','CF'],'RW':['RM','LW','CF'],'CF':['ST','CAM'],'ST':['CF']}

def level_for(country,index,name):
    if country=='Inglaterra':return min(index+1,6)
    if country=='Itália':return min(index+1,3)
    if country=='Espanha':return min(index+1,3)
    if country=='Bósnia e Herzegovina':return min(index+1,2)
    if country=='Argentina':return [1,2,3,3][index]
    return index+1

def estimated_position(index,n,r):
    if index<max(2,min(4,round(n*.08))):return 'GK'
    f=index/n
    if f<.39:return r.choice(['CB','CB','CB','LB','RB'])
    if f<.72:return r.choice(['CDM','CM','CM','CAM','LM','RM'])
    return r.choice(['ST','ST','LW','RW','CF'])

def generated_attributes(target,pos,age,r):
    # Position-specific correlated attributes; not one random number copied across fields.
    a={k:clamp(target+r.gauss(-7,7),15,96) for k in MAP}
    for k in a:
        if k.startswith('gk_'):a[k]=r.randint(4,19) if pos!='GK' else clamp(target+r.gauss(0,4),25,94)
    if pos=='GK':
        for k in ['finalizacao','cruzamento','drible','voleio','chute_longe','penalti']:a[k]=r.randint(8,35)
        for k in ['aceleracao','velocidade','agilidade']:a[k]=clamp(target-24+r.gauss(0,8),20,75)
        a['forca']=clamp(target+3+r.gauss(0,6),30,92)
    elif pos in ['CB','CDM']:
        for k in ['marcacao','desarme','interceptacao','forca','cabeceio']:a[k]=clamp(target+r.gauss(3,5),20,95)
        for k in ['finalizacao','drible','cruzamento']:a[k]=clamp(target-20+r.gauss(0,9),12,85)
        a['velocidade']=clamp(target-7+r.gauss(0,10),20,90)
    elif pos in ['LW','RW','LM','RM','LB','RB','LWB','RWB']:
        for k in ['aceleracao','velocidade','agilidade','folego']:a[k]=clamp(target+9+r.gauss(0,7),30,96)
        if pos in ['LW','RW','LM','RM']:
            for k in ['marcacao','desarme','interceptacao']:a[k]=clamp(target-30+r.gauss(0,7),10,75)
    elif pos in ['ST','CF','CAM']:
        for k in ['finalizacao','posicionamento_ataque','controle_bola']:a[k]=clamp(target+r.gauss(4,5),20,95)
        for k in ['marcacao','desarme','carrinho']:a[k]=clamp(target-35+r.gauss(0,7),8,70)
    if age>=31 and pos!='GK':
        for k in ['velocidade','aceleracao','folego']:a[k]=clamp(a[k]-(age-30)*1.4,20,96)
        a['compostura']=clamp(a['compostura']+(age-30)*.5)
    # Calibrate the weighted overall while retaining position-specific variation.
    for _ in range(4):
        delta=target-sum(a[k]*w for k,w in WEIGHTS[pos].items())
        for k in WEIGHTS[pos]:a[k]=clamp(a[k]+delta,10,96)
    return a

def summary(a):
    return {'ritmo':clamp((a['aceleracao']+a['velocidade'])/2),
      'chute':clamp(.45*a['finalizacao']+.25*a['forca_chute']+.20*a['chute_longe']+.1*a['voleio']),
      'passe':clamp(.4*a['passe_curto']+.25*a['visao']+.2*a['passe_longo']+.15*a['cruzamento']),
      'drible':clamp(.4*a['drible']+.3*a['controle_bola']+.15*a['agilidade']+.15*a['equilibrio']),
      'defesa':clamp(.35*a['marcacao']+.3*a['desarme']+.2*a['interceptacao']+.15*a['carrinho']),
      'fisico':clamp(.4*a['forca']+.35*a['folego']+.15*a['impulsao']+.1*a['agressividade'])}

def make_player(name,club,country,level,index,n,club_target,ref):
    pid=uid('j',country,club['clube'],norm(name),index)
    r=rng(pid);rr,method=ref.match(name,club['clube'])
    custom=MANUAL.get((norm(club['clube']),norm(name)))
    protected=norm(name) in PROTECTED.get(norm(club['clube']),set())
    estimated_pos=estimated_position(index,n,r)
    if custom:
        pos,target,age=custom;sec=[];a=generated_attributes(target,pos,age,r)
        ovr=clamp(sum(a[k]*v for k,v in WEIGHTS[pos].items()));dob=dt.date(2026-age-1,7,1)
        potential=clamp(ovr+max(0,27-age)*.8+r.randint(0,3),ovr,94)
        origin={'tipo':'estimativa_editorial','biografia_estimada':True,'protecao_editorial':True}
        h=clamp(r.gauss(181 if pos not in ['GK','CB'] else 188,5),163,203);w=clamp((h-100)*.91+r.gauss(0,4),52,105)
        foot=r.choices(['direito','esquerdo'],[.75,.25])[0];weak=r.choice([2,3,3,4]);skill=4 if ovr>77 and pos in ['LW','CAM','RW'] else 3
    elif rr:
        pp=[x.strip() for x in rr['player_positions'].split(',')];pos=pp[0];sec=[x for x in pp[1:] if x in POSITIONS]
        if pos not in POSITIONS:pos=estimated_pos
        ovr=int(rr['overall']);potential=max(ovr,int(rr['potential']))
        dob=dt.date.fromisoformat(rr['dob']);age=DATA_BASE.year-dob.year-((DATA_BASE.month,DATA_BASE.day)<(dob.month,dob.day))
        a={k:clamp(numeric(rr[v],ovr)) for k,v in MAP.items()}
        h=int(rr['height_cm']);w=int(rr['weight_kg']);foot='esquerdo' if rr['preferred_foot']=='Left' else 'direito'
        weak=int(rr['weak_foot']);skill=int(rr['skill_moves'])
        origin={'tipo':'referencia_fc26','fonte':'fc26_csv_20250919','id_externo':rr['player_id'],'correspondencia':method,'biografia_estimada':False}
        if protected:origin['protecao_editorial']=True
    else:
        pos=estimated_pos
        if protected:
            age=r.randint(22,33);target=clamp(club_target+r.gauss(0,3),38,84)
        else:
            young=r.random()<(.38 if n>32 else .22)
            age=r.randint(16,22) if young else r.randint(23,35)
            target=clamp(club_target+r.gauss(-7 if young else -2,5.5),32,83)
        ovr=target;dob=dt.date(2026-age-1,r.randint(2,12),r.randint(1,28))
        a=generated_attributes(target,pos,age,r);ovr=clamp(sum(a[k]*v for k,v in WEIGHTS[pos].items()))
        potential=clamp(ovr+(r.randint(4,17) if age<23 else r.randint(0,7) if age<28 else r.randint(0,2)),ovr,94)
        # Rare exceptional prospect, not a common consequence of merely being young.
        if age<=21 and r.random()<.0015:potential=clamp(max(potential,r.randint(88,95)),ovr,95)
        sec=[];h=clamp(r.gauss(188 if pos=='GK' else 187 if pos=='CB' else 179,5),160,204)
        w=clamp((h-100)*.91+r.gauss(0,4),50,108);foot=r.choices(['direito','esquerdo'],[.76,.24])[0]
        weak=r.choices([1,2,3,4,5],[.02,.2,.53,.23,.02])[0]
        skill=clamp((ovr-35)/15+(1 if pos in ['LW','RW','CAM'] else 0),1,5)
        origin={'tipo':'estimativa_contextual','biografia_estimada':True,'posicao_estimada':True}
        if protected:origin['protecao_editorial']=True
    if not sec and pos!='GK' and not rr and r.random()<.65:sec=r.sample(ADJ[pos],min(len(ADJ[pos]),r.choice([1,1,2])))
    intervals={'min':max(ovr,potential-(3 if rr else 5)),'max':min(99,potential+(3 if rr else 6))}
    if age>=29:intervals={'min':ovr,'max':min(99,ovr+3)}
    apt={}
    for p in POSITIONS:
        if p==pos or p in sec:apt[p]=ovr
        elif rr and not custom and rr.get(p.lower()):
            val=sum(int(x) for x in rr[p.lower()].split('+') if x)
            apt[p]=max(1,min(ovr-1,val))
        else:
            val=sum(a[k]*v for k,v in WEIGHTS[p].items())
            penalty=.90 if p in ADJ.get(pos,[]) else .77
            apt[p]=clamp(min(ovr-2,val*penalty))
    sm=summary(a)
    if rr and not custom and pos!='GK':
        for dest,key in [('ritmo','pace'),('chute','shooting'),('passe','passing'),('drible','dribbling'),('defesa','defending'),('fisico','physic')]:
            if rr[key]:sm[dest]=clamp(numeric(rr[key]))
    # Price is a calibrated game value, independent of transfer fee (zero for free agents).
    market=NATIONS[norm(country)][1]
    market_factor=max(.30,min(1.20,(market/50)**.14))
    agefactor=1.4 if age<=23 else 1.0 if age<=28 else .72 if age<=31 else .42 if age<=34 else .20
    value=money(150000*math.exp((ovr-50)/5.3)*agefactor*market_factor*(1+(potential-ovr)*.025),1000)
    rawwage=max(900,2200*math.exp((ovr-45)/7.6)*market_factor*(.70 if age<21 else 1))
    prestige=clamp((ovr-40)*1.6+(12 if protected else 0),1,99)
    return {'id':pid,'nome':name,'clube_id':club['id'],'indice_origem':index,
      'data_nascimento':dob.isoformat(),'idade_base_2026':age,'altura_cm':h,'peso_kg':w,
      'pe_preferido':foot,'perna_ruim':weak,'habilidade_drible_estrelas':skill,
      'posicao':pos,'posicoes_secundarias':sec,'overall':ovr,'atributos':a,'resumo_atributos':sm,
      'overall_por_posicao':apt,'potencial':{'intervalo':intervals,'dinamico':True,'confianca':.72 if rr and not custom else .38},
      'perfil':{'reputacao':prestige,'lideranca':clamp(40+(age-18)*1.5+r.gauss(0,12)),
       'profissionalismo':clamp(r.gauss(67,13),25,95),'adaptabilidade':r.randint(40,90),'propensao_lesao':r.randint(8,38)},
      'estado_inicial':{'moral':70,'condicao_fisica':100,'forma':65,'lesionado':False},
      'financeiro':{'valor_mercado':value,'salario_mensal':0,'pretensao_salarial_mensal':money(rawwage,50)},
      'contrato':{'situacao':'vinculado','anos_restantes_padrao':r.choice([2,3,4])},
      'origem_dados':origin,'_peso_salario':rawwage,'_protegido':protected or bool(rr),'_r':r}

def retention_score(j):
    age=j['idade_base_2026'];pot=j['potencial']['intervalo']['max']
    return j['overall']+.25*max(0,pot-j['overall'])+(2 if age<=23 else 0)

def trim_club(players):
    if len(players)<=50:return players,[]
    protect_ids={j['id'] for j in players if j['_protegido']}
    protect_ids.update(j['id'] for j in sorted(players,key=lambda j:(-retention_score(j),j['id']))[:26])
    youth=sorted([j for j in players if j['idade_base_2026']<=23],key=lambda j:(-j['potencial']['intervalo']['max'],j['id']))
    protect_ids.update(j['id'] for j in youth[:3])
    keep=list(players);removed=[]
    for j in sorted(players,key=lambda j:(retention_score(j),-j['idade_base_2026'],j['id'])):
        if len(keep)==50:break
        if j['id'] in protect_ids:continue
        # Goalkeeper and formation coverage must survive the removal.
        group=lambda x:'GK' if x['posicao']=='GK' else 'DEF' if x['posicao'] in ['CB','LB','RB','LWB','RWB'] else 'MID' if x['posicao'] in ['CDM','CM','CAM','LM','RM'] else 'ATT'
        minimum={'GK':2,'DEF':5,'MID':5,'ATT':3}
        g=group(j)
        if sum(group(q)==g for q in keep)<=minimum[g]:continue
        keep.remove(j);removed.append(j)
    if len(keep)>50:raise RuntimeError('Não há excedentes seguros suficientes: exige revisão editorial, nunca liberar um protegido.')
    return keep,removed

STYLES=['posse_controle','proposicao_ofensiva','vertical','contra_ataque','reativo_defensivo','equilibrado']
KNOWN_STYLE={norm(k):v for k,v in {'Pep Guardiola':'posse_controle','Mikel Arteta':'posse_controle','Hansi Flick':'proposicao_ofensiva','Luis Enrique':'posse_controle','Diego Simeone':'reativo_defensivo','Carlo Ancelotti':'equilibrado','José Mourinho':'reativo_defensivo','Abel Ferreira':'contra_ataque','Fernando Diniz':'posse_controle','Jorge Jesus':'proposicao_ofensiva','Simone Inzaghi':'vertical','Unai Emery':'contra_ataque','Antonio Conte':'vertical'}.items()}
def coach_profile(name,clubid,target):
    r=rng('treinador|'+norm(name));style=KNOWN_STYLE.get(norm(name),r.choice(STYLES))
    quality=clamp(target+r.gauss(0,5)+7,35,94)
    vals={s:clamp(quality-r.randint(5,22),25,94) for s in STYLES};vals[style]=quality
    form={'posse_controle':['4-3-3','4-2-3-1'],'proposicao_ofensiva':['4-3-3','4-2-3-1'],
      'vertical':['3-5-2','4-4-2'],'contra_ataque':['4-2-3-1','4-4-2'],
      'reativo_defensivo':['5-3-2','4-4-2'],'equilibrado':['4-2-3-1','4-3-3']}[style]
    return {'id':uid('t',clubid,norm(name)),'nome':name,'overall':quality,'estrelas':clamp(1+(quality-35)/14,1,5),
      'estilo_preferido':style,'formacao_preferida':r.choice(form),'dominio_estilos':vals,
      'atributos':{k:clamp(quality+r.gauss(0,7),25,96) for k in ['leitura_tatica','gestao_elenco','motivacao','desenvolvimento_jovens','ajuste_substituicoes','treino_defensivo','treino_ofensivo','adaptabilidade']},
      'salario_mensal':0,'origem_perfil':'criacao_editorial_para_o_jogo'}

MASTER='Adidas|Nike|Puma|Samsung|Sony|LG|Toyota|Hyundai|Kia|Honda|Nissan|Ford|Volkswagen|Mercedes-Benz|BMW|Audi|Emirates|Qatar Airways|Turkish Airlines|Etihad Airways|Coca-Cola|Pepsi|Red Bull|Heineken|Budweiser|Mastercard|Visa|American Express|Santander|Itaú|Bradesco|Banco do Brasil|Nubank|HSBC|BNP Paribas|Allianz|AXA|Zurich|Amazon|Microsoft|Google|Apple|Oracle|Salesforce|Lenovo|Dell|HP|Intel|AMD|Qualcomm'.split('|')
COMMON='Decathlon|Asics|Mizuno|New Balance|Under Armour|Umbro|Reebok|Kappa|Fila|Hummel|Castore|Joma|Lotto|Macron|Skechers|Netshoes|Centauro|Mercado Livre|Magazine Luiza|Casas Bahia|Carrefour|Auchan|Lidl|Aldi|Tesco|Walmart|IKEA|Leroy Merlin|Bosch|Siemens|Philips|Panasonic|TCL|Hisense|Xiaomi|Motorola|Nokia|Logitech|Corsair|Kingston|Seagate|Western Digital|DHL|FedEx|UPS|Maersk|Michelin|Pirelli|Bridgestone|Goodyear'.split('|')

def financials(club,country,level,nclubs):
    r=rng('financeiro|'+club['id']);players=club['jogadores'];q,tvbase,ticket,influence=NATIONS[norm(country)]
    cap=int(club['estadio']['capacidade_estimada'])
    strength=avg(sorted([j['overall'] for j in players],reverse=True)[:18])
    fame=clamp(45+(strength-60)*1.3+math.log(max(1000,cap)/12000)*6+CLUB_BOOST.get(norm(club['clube']),0),10,98)
    levelfactor={1:1,2:.27,3:.085,4:.035,5:.015,6:.008}.get(level,.006)
    weight=max(.45,min(1.70,.60+fame/100))
    tv=money(tvbase*1e6*levelfactor*weight*influence,1200)
    price=max(8,money(ticket*(.85**(level-1))*(.85+fame/200),1))
    occupancy=round(max(.22,min(.90,.30+fame*.005+r.uniform(-.07,.07))),3)
    # Planning estimate only; not a fabricated competition fixture list.
    home_matches=max(10,min(19,nclubs-1));gate=money(cap*occupancy*price*home_matches,1200)
    master=money((tv*.38+gate*.30)*r.uniform(.85,1.15),1200)
    common=money(master*.23*r.uniform(.85,1.15),1200)
    recurring=tv+gate+master+common
    payroll_target=recurring*r.uniform(.53,.59)/12
    rawtotal=sum(j['_peso_salario'] for j in players)
    for j in players:
        salary=max(200,money(payroll_target*j['_peso_salario']/rawtotal,50))
        j['financeiro']['salario_mensal']=salary;j['financeiro']['pretensao_salarial_mensal']=salary
    payroll=sum(j['financeiro']['salario_mensal'] for j in players)
    coach=max(200,money(payroll*.035,50));club['perfil_treinador']['salario_mensal']=coach
    support=money(payroll*.055,50);ops=money(recurring*.105/12,50)
    youth=money(recurring*.035/12,50);stadium=money(recurring*.035/12,50)
    monthly=payroll+coach+support+ops+youth+stadium
    surplus=recurring-monthly*12
    cash=money(monthly*4+max(0,surplus)*.6,1000)
    club['reputacao']=fame;club['forca_elenco_top18']=round(strength,2)
    brand1=r.choice(MASTER);brand2=r.choice(COMMON)
    contracts=[{'categoria':'master','empresa':brand1,'valor_anual':master,'pagamento':'mensal','valor_mensal':master//12,'duracao_anos':2},
      {'categoria':'comum','empresa':brand2,'valor_anual':common,'pagamento':'mensal','valor_mensal':common//12,'duracao_anos':2}]
    proposals={}
    for category,catalog,base in [('master',MASTER,master),('comum',COMMON,common)]:
        names=r.sample(catalog,3)
        proposals[category]=[{'empresa':n,'valor_anual_base':money(base*mult,1200),'duracao_anos':years,
          'bonus_titulo_percentual':bonus,'pagamento':'mensal'} for n,mult,years,bonus in zip(names,[1.02,.91,.96],[2,2,3],[0,18,8])]
    comfort=clamp(35+fame*.45+r.gauss(0,8),25,90)
    club['estadio'].update({'id':uid('e',country,club['estadio']['nome']),
      'conforto':comfort,'ocupacao_base_estimada':occupancy,'preco_ingresso_base':price,
      'ingressos_por_categoria':{'liga':price,'copa_nacional':money(price*1.08,1),'supercopa':money(price*1.22,1),'continental_secundaria':money(price*1.25,1),'continental_principal':money(price*1.45,1)},
      'melhorias':{'custo_por_assento_adicional':money(max(650,price*25),50),'custo_por_ponto_conforto':money(cap*max(12,price*.4),100),
       'duracao_base_obra_dias':120,'receita_no_fechamento_total':0}})
    return {'moeda':'BRL_JOGO','valores_calibrados_nao_contratos_reais':True,
      'caixa_inicial':cash,'divida_inicial':0,'folha_jogadores_mensal':payroll,
      'despesas_mensais_previstas':{'jogadores':payroll,'treinador':coach,'comissao_complementar':support,'operacao_clube':ops,'base':youth,'estadio':stadium},
      'receitas_anuais_base':{'televisao':tv,'bilheteria_liga_estimada':gate,'patrocinio_master':master,'patrocinio_comum':common},
      'televisao':{'valor_anual':tv,'pagamento':'mensal','valor_mensal':tv//12,'porte_clube':fame,'nivel_divisao':level,'influencia_futebol_pais':influence},
      'patrocinios_iniciais':contracts,'propostas_patrocinio':proposals,
      'projecao_base':{'receita_anual':recurring,'despesa_anual':monthly*12,'sobra_operacional_anual':surplus,'margem_operacional':round(surplus/recurring,4),
       'jogos_liga_em_casa_estimados':home_matches,'premiacoes_e_vendas_incluidas':False},
      'orcamento_informativo_transferencias':money(max(0,cash-monthly*3),1000),
      'reserva_recomendada_caixa':monthly*3,'bloquear_gastos_por_contas_futuras':False}

def competition_finance(clubs,level):
    typical=statistics.median(c['financeiro']['projecao_base']['receita_anual'] for c in clubs)
    n=len(clubs);pool=money(typical*n*.09,1000)
    weights=[(n-i)**.55 for i in range(n)];prizes=[money(pool*w/sum(weights),100) for w in weights]
    return {'moeda':'BRL_JOGO','premiacao_liga_por_colocacao':[{'posicao':i+1,'valor':v} for i,v in enumerate(prizes)],
      'pagamento_liga':'encerramento_competicao','copa_nacional_parametros':{'vitoria':money(typical*.002,100),'avanco_fase':money(typical*.006,100),'titulo':money(typical*.12,100)},
      'supercopa_parametros':{'participacao':money(typical*.015,100),'titulo':money(typical*.035,100)},
      'status':'tabela_financeira_de_referencia_nao_define_formato_ou_participantes'}

def write_json(path,data):
    # Compact UTF-8 keeps a large game data file reasonably sized.
    with path.open('w',encoding='utf-8') as f:json.dump(data,f,ensure_ascii=False,separators=(',',':'),allow_nan=False)

def main():
    d=json.loads(INPUT.read_text());ref=Reference();source_hash=hashlib.sha256(INPUT.read_bytes()).hexdigest()
    assert len(d['paises'])==96
    missing=[p['pais'] for p in d['paises'] if norm(p['pais']) not in NATIONS]
    assert not missing,missing
    audit={'arquivo_origem_sha256':source_hash,'referencia_fc26_sha256':hashlib.sha256((ROOT/'fc26_reference.csv').read_bytes()).hexdigest(),
      'fontes':[{'id':'fc26_csv_20250919','url':'https://github.com/ismailoksuz/EAFC26-DataHub/blob/main/data/players.csv','origem_declarada':'https://www.kaggle.com/datasets/rovnez/fc-26-fifa-26-player-data','edicao':26,'snapshot':'2025-09-19','registros':len(ref.rows)},
       {'id':'consulta_fc_tallinn','url':'https://jalgpall.ee/voistlused/team/4643','uso':'protecao_de_jogadores_na_triagem'},
       {'id':'consulta_polissya','url':'https://www.uefa.com/uefaconferenceleague/clubs/2613172--fc-polissya-zhytomyr/squad/','uso':'protecao_de_jogadores_na_triagem'},
       {'id':'consulta_viimsi','url':'https://en.wikipedia.org/wiki/Viimsi_JK','uso':'protecao_de_jogadores_na_triagem'}],
      'dispensas':[],'contagem_origem_atributos':collections.Counter(),'possiveis_homonimos':[],
      'observacao_identidades':'IDs são por ocorrência preservada no arquivo. Mesmo nome ou referência em clubes diferentes não foi fundido automaticamente.',
      'referencia_nao_e_atualizacao_ao_vivo':True,'clubes_com_posicoes_estimadas':[]}
    free=[];allplayers=[];allclubs=[];namegroups=collections.defaultdict(list);refgroups=collections.defaultdict(list)
    initial_count=sum(len(c['jogadores']) for p in d['paises'] for div in p['divisoes'] for c in div['clubes'])
    for pi,p in enumerate(d['paises']):
      country=p['pais'];p['id']=uid('p',country)
      qual,tv,ticket,influence=NATIONS[norm(country)]
      p['parametros_economicos']={'indice_influencia_futebol':influence,'televisao_base_elite_por_clube':money(tv*1e6),'nivel_qualidade_elite_estimado':qual,'origem':'calibracao_de_jogo'}
      for vi,div in enumerate(p['divisoes']):
        level=level_for(country,vi,div['nome']);div['nivel_piramide']=level;div['id']=uid('d',country,div['nome'])
        for ci,c in enumerate(div['clubes']):
          c['id']=uid('c',country,div['nome'],norm(c['clube']));c['pais_id']=p['id'];c['divisao_id']=div['id']
          basequal=qual-(level-1)*5.0+CLUB_BOOST.get(norm(c['clube']),0)
          if norm(c['clube']).endswith(' ii') or '-2 ' in c['clube'].lower():basequal-=3
          names=c['jogadores'];profiles=[make_player(n,c,country,level,i,len(names),basequal,ref) for i,n in enumerate(names)]
          # Retain at least two goalkeepers without altering a known real position.
          gks=sum(j['posicao']=='GK' for j in profiles)
          if gks<2:
            candidates=[j for j in profiles if j['posicao']!='GK' and j['origem_dados']['tipo']=='estimativa_contextual' and not j['_protegido']]
            for j in candidates[:2-gks]:
              j['posicao']='GK';j['posicoes_secundarias']=[];j['atributos']=generated_attributes(j['overall'],'GK',j['idade_base_2026'],j['_r'])
              j['resumo_atributos']=summary(j['atributos']);j['overall_por_posicao']={pos:(j['overall'] if pos=='GK' else clamp(j['overall']*.4)) for pos in POSITIONS}
          keep,removed=trim_club(profiles)
          # Selection must not depend on whether a star happens to be last in the list.
          if removed:
            k2,r2=trim_club(list(reversed(profiles)))
            assert {j['id'] for j in removed}=={j['id'] for j in r2}
            assert all(not j['_protegido'] for j in removed)
          c['jogadores']=keep;c['perfil_treinador']=coach_profile(c['treinador'],c['id'],basequal)
          c['financeiro']=financials(c,country,level,len(div['clubes']))
          c['base_inicial']={'jogadores':[],'capacidade_maxima':30,'gerar_reposicao_emergencial':True}
          for j in removed:
            j['clube_anterior_id']=c['id'];j['clube_id']=None
            j['contrato']={'situacao':'livre','anos_restantes_padrao':0};j['financeiro']['salario_mensal']=0
            audit['dispensas'].append({'jogador_id':j['id'],'nome':j['nome'],'pais':country,'clube_anterior':c['clube'],
              'indice_original_1_based':j['indice_origem']+1,'overall':j['overall'],'posicao':j['posicao'],
              'potencial_maximo':j['potencial']['intervalo']['max'],'pontuacao_retencao':round(retention_score(j),2),
              'motivo':'Excedente fora do núcleo protegido, sem referência FC26 inequívoca nem proteção editorial, menor prioridade estimada de retenção; preservadas posições e promessas.',
              'minutos_reais_verificados':False})
            free.append(j)
          for j in profiles:
            audit['contagem_origem_atributos'][j['origem_dados']['tipo']]+=1
            namegroups[norm(j['nome'])].append({'id':j['id'],'clube':c['clube'],'pais':country})
            if j['origem_dados'].get('id_externo'):refgroups[j['origem_dados']['id_externo']].append(j['id'])
            j.pop('_peso_salario',None);j.pop('_protegido',None);j.pop('_r',None);allplayers.append(j)
          allclubs.append(c)
        div['parametros_financeiros_competicoes']=competition_finance(div['clubes'],level)
      if (pi+1)%12==0:print('Países preparados:',pi+1,flush=True)
    d['formato']='futebas-paises-enriquecidos-v2';d['jogadores_livres']=free
    d['metadados_preparacao']={'data':'2026-12-07','referencia_biografica':'2026-01-01','moeda':'BRL_JOGO','atributos_escala':[1,99],
      'source_sha256':source_hash,'semente_preparacao':SEED,'quantidade_paises':96,
      'referencia_fc26':{'snapshot':'2025-09-19','distribuicao':'EAFC26-DataHub / Kaggle','atributos_copiados_quando_identidade_corresponde':True},
      'dados_sem_referencia':'estimativas de jogo; posições, biografia e qualidades não são fatos verificados',
      'vinculos_e_temporadas_do_arquivo_preservados':True,'jogo_nao_implementado':True,
      'proveniencia_visivel_na_interface':False,'historico_real_nao_inventado':True,
      'colisoes_identidade':'consulte auditoria; nomes semelhantes não foram fundidos'}
    d['regras_inicializacao']={
      'elenco':{'min':16,'max':50,'relacionados_max':26,'juniores_max':30,'reposicao_automatica_minimo':True},
      'contratos':{'outros_clubes_anos':[2,3,4],'sortear_novamente_por_save':True,
        'clube_usuario':{'anos':[1,2],'metades':True,'sortear_excedente_impar':True,'sobrescreve_anos_padrao_no_clube_escolhido':True},
        'novos_anos_min':1,'novos_anos_max':5,'datas_relativas_ao_inicio_save':True,
        'pre_contrato':{'idade_minima_completa':24,'meses_restantes_max':6,'taxa_transferencia':0,'assinatura_fora_janela':True,'destino_futuro_unico':True},
        'livres':{'idade_minima_pre_contrato_nao_se_aplica':True,'contratar_e_jogar_fora_janela':True},'alertar_meses_restantes':6},
      'potencial':{'dinamico':True,'intervalo_e_estimativa_nao_teto':True,'variacao_por_save':True},
      'simulacao_partida':{'novos_sorteios_por_execucao':True,'usar_semente_preparacao_como_semente_partida':False},
      'financeiro':{'sem_reserva_obrigatoria_de_caixa':True,'premio_liga_no_encerramento':True,'venda_imediata_percentual':80,'venda_imediata_so_janela':True,'emprestimo_salario_destino_percentual':100,
        'financiamento_infraestrutura':{'prazos_meses':[12,24,36,48,60],'juros_mensais_por_prazo':[.006,.007,.008,.009,.010],'sistema':'parcelas_constantes_price','limite_renda_anual_fracao':1.5,'parcela_maxima_receita_mensal_fracao':.20},
        'projecoes_nao_creditar_no_caixa':True,'receitas_por_evento_nao_duplicar_com_totais_anuais':True},
      'disciplina':{'amarelos_suspensao':3,'vermelhos_suspensao':1,'duracao_jogos':1,'por_competicao':True}}
    d['catalogo_patrocinadores']={'master':MASTER,'comum':COMMON,'contratos_simulados_sem_parceria_real':True}
    d['parametros_mercado']={'moeda':'BRL_JOGO','valores_de_jogo_nao_valores_reais':True,'salarios_mensais':True,
      'propostas_calcular_por_orcamento_e_interesse':True,'livre_taxa_transferencia_zero':True,
      'bonus_opcionais_sugeridos':{'por_partida_fracao_salario_mensal':.02,'por_titulo_fracao_salario_anual':.10,'percentual_venda_futura_min':5,'percentual_venda_futura_max':20}}
    d['parametros_continentais_financeiros']={'status':'coeficientes_financeiros_apenas_catalogo_esportivo_ainda_requer_pesquisa',
      'referencia':'mediana da receita anual recorrente dos participantes; aplicar multiplicadores por fase, sem receita garantida no orçamento-base',
      'principal':{'vitoria':.010,'avanco_fase':.025,'titulo':.25},'secundaria':{'vitoria':.005,'avanco_fase':.012,'titulo':.12},'terciaria':{'vitoria':.003,'avanco_fase':.008,'titulo':.08}}
    # Full coverage and finance validation; no claim of live-world or historical verification.
    ids=[j['id'] for j in allplayers];assert len(set(ids))==len(ids)==initial_count
    assert len(free)==57 and len(allclubs)==3326
    assert sum(len(c['jogadores']) for c in allclubs)+len(free)==initial_count
    assert all(16<=len(c['jogadores'])<=50 for c in allclubs)
    for j in allplayers:
        assert j['posicao'] in POSITIONS and 1<=j['overall']<=99
        assert all(isinstance(v,int) and 1<=v<=99 for v in j['atributos'].values())
        assert j['overall']<=j['potencial']['intervalo']['min']<=j['potencial']['intervalo']['max']<=99
        assert all(1<=v<=99 for v in j['overall_por_posicao'].values())
        assert j['overall_por_posicao'][j['posicao']]==j['overall']
    for c in allclubs:
        f=c['financeiro'];assert f['folha_jogadores_mensal']==sum(j['financeiro']['salario_mensal'] for j in c['jogadores'])
        assert sum(f['despesas_mensais_previstas'].values())*12==f['projecao_base']['despesa_anual']
        assert sum(f['receitas_anuais_base'].values())==f['projecao_base']['receita_anual']
        assert f['projecao_base']['sobra_operacional_anual']>0
        if sum(j['posicao']=='GK' for j in c['jogadores'])<2:
            audit['clubes_com_posicoes_estimadas'].append({'clube':c['clube'],'goleiros':sum(j['posicao']=='GK' for j in c['jogadores']),'revisao':'Confirmar goleiros; posições conhecidas foram preservadas.'})
    audit['possiveis_homonimos']=[{'nome_normalizado':k,'ocorrencias':v} for k,v in namegroups.items() if len(v)>1]
    audit['referencias_repetidas']=[{'id_fc26':k,'jogadores_ids':v} for k,v in refgroups.items() if len(v)>1]
    audit['contagens']={'paises':96,'divisoes_grupos':sum(len(p['divisoes']) for p in d['paises']),'clubes':len(allclubs),
      'registros_jogadores_total':initial_count,'jogadores_vinculados':initial_count-len(free),'livres':len(free),
      'perfis_treinadores':len(allclubs),'clubes_ajustados':len({x['clube_anterior'] for x in audit['dispensas']}),
      'grupos_nomes_repetidos':len(audit['possiveis_homonimos']),'referencias_fc26_em_multiplos_registros':len(audit['referencias_repetidas'])}
    margins=[c['financeiro']['projecao_base']['margem_operacional'] for c in allclubs]
    stress=sum(c['financeiro']['projecao_base']['receita_anual']*.70<c['financeiro']['projecao_base']['despesa_anual']*1.10 for c in allclubs)
    # Monthly cash-flow test: TV and sponsors monthly; seasonal gates deliberately uneven.
    belowzero=0;worstmargin=1e100
    for c in allclubs:
        f=c['financeiro'];fixed=f['receitas_anuais_base']['televisao']+f['receitas_anuais_base']['patrocinio_master']+f['receitas_anuais_base']['patrocinio_comum']
        cash=f['caixa_inicial'];expense=f['projecao_base']['despesa_anual']/12
        rrng=rng('fluxo60|'+c['id'])
        for year in range(5):
            weights=[0,0]+[rrng.uniform(.65,1.35) for _ in range(10)];total=sum(weights)
            for weight in weights:
                cash+=fixed/12+f['receitas_anuais_base']['bilheteria_liga_estimada']*weight/total-expense
                worstmargin=min(worstmargin,cash)
                if cash<0:belowzero+=1
    assert belowzero==0
    audit['validacao']={'json_valido':True,'contagem_preservada':True,'ids_unicos':True,'todos_atributos_faixa_1_99':True,
      'salarios_e_totais_conciliados':True,'sem_dispensas_protegidas':True,'selecao_independente_ordem_lista':True,
      'elencos_16_a_50':True,'clubes_com_menos_de_dois_goleiros':len(audit['clubes_com_posicoes_estimadas']),'clubes_margem_base_positiva':len(allclubs),
      'margem_base_min':min(margins),'margem_base_max':max(margins),'margem_base_mediana':statistics.median(margins),
      'teste_fluxo_mensal_meses':60,'teste_fluxo_observacoes':len(allclubs)*60,'saldos_negativos_cenario_base':belowzero,
      'clubes_deficit_no_estresse_receita_menos30_custo_mais10':stress,
      'limite_validacao':'Validação de dados e projeção financeira: não é simulação do motor de partidas/transferências. Pressupõe renovação das receitas e manutenção dos custos; não inclui aquisições, vendas, obras, inflação nem dívidas novas.'}
    audit['estatisticas_atributos']={'overall_min':min(j['overall'] for j in allplayers),'overall_max':max(j['overall'] for j in allplayers),'overall_mediano':statistics.median(j['overall'] for j in allplayers),'posicoes':dict(collections.Counter(j['posicao'] for j in allplayers))}
    write_json(OUT/'futebas_base_completa.json',d)
    write_json(OUT/'futebas_auditoria_enriquecimento.json',audit)
    config={'nacoes':NATIONS,'club_boost':CLUB_BOOST,'pesos_overall_estimados':WEIGHTS,'protecao_editorial':{k:sorted(v) for k,v in PROTECTED.items()},'estimativas_editoriais':{k[0]+'|'+k[1]:v for k,v in MANUAL.items()}}
    write_json(OUT/'futebas_parametros_preparacao.json',config)
    with (OUT/'futebas_jogadores_livres.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(audit['dispensas'][0]));w.writeheader();w.writerows(audit['dispensas'])
    print(json.dumps({'contagens':audit['contagens'],'origens':audit['contagem_origem_atributos'],'validacao':audit['validacao'],'tamanho_json':(OUT/'futebas_base_completa.json').stat().st_size},ensure_ascii=False,indent=2),flush=True)

if __name__=='__main__':main()
