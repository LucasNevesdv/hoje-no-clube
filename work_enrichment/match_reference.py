import csv, re, unicodedata, collections
from difflib import SequenceMatcher
from pathlib import Path

ROOT=Path(__file__).resolve().parent
def norm(s):
    s=str(s).translate(str.maketrans({'ø':'o','Ø':'O','ł':'l','Ł':'L','đ':'d','Đ':'D','ð':'d','ß':'ss'}))
    s=unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+',' ',s).strip()
STOP={'de','da','do','dos','das','del','van','von','der','den','di','la','le','el'}
CLUBSTOP=STOP|{'fc','cf','afc','sc','ac','fk','sk','kf','ks','cd','club','football','futebol','calcio','clube','sport','sporting','united'}
def tokens(s):return [t for t in norm(s).split() if t not in STOP and len(t)>1]
def club_tokens(s):return {t for t in norm(s).split() if t not in CLUBSTOP}
def club_score(a,b):
    aa,bb=club_tokens(a),club_tokens(b)
    if not aa or not bb:return 0
    if aa==bb:return 1
    inter=len(aa&bb)
    if inter and min(len(aa),len(bb))==inter:return .90
    return max(inter/len(aa|bb),SequenceMatcher(None,' '.join(sorted(aa)),' '.join(sorted(bb))).ratio()*.8)

class Reference:
    def __init__(self):
        self.rows=list(csv.DictReader((ROOT/'fc26_reference.csv').open(encoding='utf-8-sig')))
        self.aliases=collections.defaultdict(set);self.words=collections.defaultdict(set)
        self.byid={}
        for r in self.rows:
            rid=r['player_id'];self.byid[rid]=r
            for k in ['short_name','long_name']:
                self.aliases[norm(r[k])].add(rid)
                for t in tokens(r[k]):self.words[t].add(rid)
            # First name plus the unabbreviated portion of EA's short name.
            sh=r['short_name'];ln=r['long_name'].split()
            m=re.match(r'^(?:[A-Za-zÀ-ž]\.\s*)+(.+)$',sh)
            if m and ln:self.aliases[norm(ln[0]+' '+m.group(1))].add(rid)
        named={
          'vinicius junior':'Vini Jr.','vinicius jr':'Vini Jr.',
          'lionel messi':'L. Messi','rodrigo de paul':'R. De Paul',
          'gabriel magalhaes':'Gabriel','marcos aoas correa':'Marquinhos',
          'matheus cunha':'Matheus Cunha','bruno guimaraes':'Bruno Guimarães',
          'heung min son':'H. Son','son heung min':'H. Son',
          'kim min jae':'M. Kim','lee kang in':'K. Lee',
          'hwang hee chan':'H. Hwang',
        }
        for a,b in named.items():
            ids=self.aliases.get(norm(b),set())
            if len(ids)==1:self.aliases[norm(a)].update(ids)
    def match(self,name,club):
        key=norm(name);ts=tokens(name)
        # Two common Portuguese name components do not establish identity across clubs.
        common_first={'joao','jose','lucas','luis','luiz','pedro','paulo','gabriel','rafael','guilherme','gustavo','matheus','mateus','victor','vitor','davi','david','thiago','tiago','bruno','diego','samuel','carlos','andre','felipe','fabio','leonardo'}
        common_last={'silva','souza','sousa','santos','oliveira','pereira','rodrigues','gomes','alves','ferreira','lima','costa','pires','guimaraes','henrique','hugo','martins','fernandes','emanuel','eduardo','augusto','rocha','lopes','carvalho','moreira','correia','duarte','cavalcante'}
        risky=len(ts)==2 and ts[0] in common_first and ts[1] in common_last
        ids=set(self.aliases.get(key,[]));method='nome_normalizado'
        if not ids and len(ts)>=2 and all(t in self.words for t in ts):
            ids=set.intersection(*(self.words[t] for t in ts));method='componentes_nome'
        if not ids:return None,None
        if len(ids)==1 and len(ts)>=2 and not risky:
            return self.byid[next(iter(ids))],method
        scores=sorted([(club_score(club,self.byid[i]['club_name']),i) for i in ids],reverse=True)
        if scores and scores[0][0]>=.70 and (len(scores)==1 or scores[0][0]-scores[1][0]>=.20):
            return self.byid[scores[0][1]],method+'_clube'
        return None,None

if __name__=='__main__':
    import json
    ref=Reference()
    d=json.loads((ROOT.parent/'upload/futebas_paises_unificados.json').read_text())
    cnt=collections.Counter();countries=collections.Counter();examples=[];occ=collections.defaultdict(list)
    for p in d['paises']:
      for div in p['divisoes']:
       for c in div['clubes']:
        for n in c['jogadores']:
         r,m=ref.match(n,c['clube'])
         cnt[m or 'estimado']+=1
         if r:
          countries[p['pais']]+=1;occ[r['player_id']].append((n,c['clube'],p['pais']))
         if p['pais'] in ['Brasil','Inglaterra','Espanha'] and n in ['Neymar','Lionel Messi','Jude Bellingham','Vinícius Júnior','Rodri','Gabriel Magalhães','Erling Haaland']:
          examples.append((n,c['clube'],r['short_name'] if r else None,m))
    print(json.dumps({'counts':cnt,'country_matches':countries,'examples':examples,'reference_ids_repeated':sum(len(v)>1 for v in occ.values())},ensure_ascii=False,indent=2))
