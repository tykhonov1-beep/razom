import json, re
from wordfreq import top_n_list
cfg={'uk':'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя','en':'abcdefghijklmnopqrstuvwxyz','ru':'абвгдеёжзийклмнопрстуфхцчшщъыьэюя','es':'abcdefghijklmnñopqrstuvwxyzáéíóúü','pl':'aąbcćdeęfghijklłmnńoóprsśtuwyzźż'}
for l,al in cfg.items():
    pat=re.compile('^['+al+']{5}$')
    ws=[w for w in top_n_list(l,120000) if pat.match(w) and max(w.count(c) for c in set(w))<4]
    if l=='es': ws=[w for w in ws]
    valid=ws[:12000]; ans=ws[:2500]
    json.dump({'alphabet':al,'valid':valid,'answers':ans},open(f'words/{l}.json','w'),ensure_ascii=False)
    print(l,len(ws),len(valid),ws[:15])
