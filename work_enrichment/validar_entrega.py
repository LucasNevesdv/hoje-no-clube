"""Verificações independentes de preservação e proteção de jogadores."""
import collections, copy, json
from pathlib import Path
from preparar_base import trim_club, norm, PROTECTED

ROOT=Path(__file__).resolve().parent.parent
src=json.loads((ROOT/'upload/futebas_paises_unificados.json').read_text())
out=ROOT/'entrega_futebas'
d=json.loads((out/'futebas_base_completa.json').read_text())
a=json.loads((out/'futebas_auditoria_enriquecimento.json').read_text())
clubs=[c for p in d['paises'] for v in p['divisoes'] for c in v['clubes']]
old=[c for p in src['paises'] for v in p['divisoes'] for c in v['clubes']]
frees=d['jogadores_livres']
for before,c in zip(old,clubs):
    former=[j for j in frees if j['clube_anterior_id']==c['id']]
    assert collections.Counter(before['jogadores'])==collections.Counter(j['nome'] for j in c['jogadores']+former)
    assert c['treinador']==before['treinador']
    assert c['estadio']['nome']==before['estadio']['nome']
    assert c['estadio']['capacidade_estimada']==before['estadio']['capacidade_estimada']
    assert all(norm(j['nome']) not in PROTECTED.get(norm(c['clube']),set()) for j in former)
    assert all(j['origem_dados']['tipo']=='estimativa_contextual' for j in former)
    assert len(former)==max(0,len(before['jogadores'])-50)
    assert c['perfil_treinador']['salario_mensal']==c['financeiro']['despesas_mensais_previstas']['treinador']
    assert all(1<=x<=99 for x in c['perfil_treinador']['atributos'].values())
for j in frees:
    assert j['clube_id'] is None and j['contrato']['situacao']=='livre'
    assert j['financeiro']['salario_mensal']==0
# Concrete regression: Kane is the 55th name, while 54 expendable profiles precede him.
kane=next(j for c in clubs for j in c['jogadores'] if j['nome']=='Harry Kane')
fixture=[]
for i in range(54):
    fixture.append({'id':f'test{i:02}','nome':f'Reserva de teste {i}',
      'posicao':['GK','CB','CM','ST'][i%4],'overall':45+i%5,'idade_base_2026':28,
      'potencial':{'intervalo':{'min':49,'max':54}},'_protegido':False})
k=copy.deepcopy(kane);k['_protegido']=True;fixture.append(k)
keep,removed=trim_club(fixture)
assert k in keep and k not in removed and len(removed)==5
_,reverse=trim_club(list(reversed(fixture)))
assert {j['id'] for j in reverse}=={j['id'] for j in removed}
a['validacao'].update({'kane_na_posicao_55_preservado':True,'nomes_vinculos_e_estadios_preservados_salvo_liberacoes':True,'total_excedente_exato_por_clube':True,'livres_sem_salario_ativo':True})
(out/'futebas_auditoria_enriquecimento.json').write_text(json.dumps(a,ensure_ascii=False,separators=(',',':')))
print(json.dumps({'validacao_adicional':'aprovada','kane_55':True,'goleiros_pendentes':a['clubes_com_posicoes_estimadas'],'contagens':a['contagens']},ensure_ascii=False,indent=2))
