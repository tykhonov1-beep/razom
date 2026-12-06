import json,re
from wordfreq import top_n_list
cfg={'uk':'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя','en':'abcdefghijklmnopqrstuvwxyz','ru':'абвгдеёжзийклмнопрстуфхцчшщъыьэюя','es':'abcdefghijklmnñopqrstuvwxyzáéíóúü','pl':'aąbcćdeęfghijklłmnńoóprsśtuwyzźż'}
for l,al in cfg.items():
    allw=top_n_list(l,200000)
    out={}
    for n in range(3,8):
        pat=re.compile('^['+al+']{%d}$'%n)
        ws=[w for w in allw if pat.match(w) and len(set(w))>=2][:(1200 if n<5 else 2500)]
        out[str(n)]=ws
    json.dump({'alphabet':al,'w':out},open(f'public/fw/{l}.json','w'),ensure_ascii=False,separators=(',',':'))
    print(l,{k:len(v) for k,v in out.items()},out['4'][:8])
