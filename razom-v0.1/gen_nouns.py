import json,re,sys
from wordfreq import zipf_frequency,top_n_list
cfg={'uk':'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя','en':'abcdefghijklmnopqrstuvwxyz','ru':'абвгдеёжзийклмнопрстуфхцчшщъыьэюя','es':'abcdefghijklmnñopqrstuvwxyzáéíóúü','pl':'aąbcćdeęfghijklłmnńoóprsśtuwyzźż'}
BAD={'sexo','sex','porn','pene','sexy','хуй','пизда','пис','сука','сран','срак','kurw','pizd','pisz','дура','дурак','блядь','бляд','попа','жопа','jebi','cipa','dupa','dupe','cock','shit','piss','tits','whore','slut','rape','nazi'}
def hunspell(l,al):
    raw=open(f'node_modules/dictionary-{l}/index.dic',encoding='utf-8',errors='ignore').read().split('\n')[1:]
    s=set()
    for line in raw:
        w=line.split('/')[0].strip()
        if w and w==w.lower() and re.fullmatch('['+al+']{3,7}',w): s.add(w)
    return s
def cands(l,al,hs):
    pat=re.compile('^['+al+']{3,7}$')
    ws=[w for w in top_n_list(l,400000) if pat.match(w) and w in hs and w not in BAD and re.search('[aeiouyаеєиіїоуюяыэёąęóáéíúü]',w)]
    return ws
def finish(l,al,good):
    out={}
    for n in range(3,8):
        c=sorted([(zipf_frequency(w,l),w) for w in good if len(w)==n],reverse=True)
        c=[w for z,w in c if z>=2.3][:2200]
        out[str(n)]=c
    json.dump({'alphabet':al,'w':out},open(f'/home/claude/razom-git/razom-v0.1/public/fw/{l}.json','w'),ensure_ascii=False,separators=(',',':'))
    print(l,{k:len(v) for k,v in out.items()});
    for n in ('3','4','5','6'):print('  ',n,out[n][:8],out[n][len(out[n])//2:len(out[n])//2+6])
which=sys.argv[1:]
for l in which:
    al=cfg[l];hs=hunspell(l,al);ws=cands(l,al,hs);good=set()
    if l in('uk','ru'):
        import pymorphy3;m=pymorphy3.MorphAnalyzer(lang=l)
        for w in ws:
            if not m.word_is_known(w):continue
            p=m.parse(w)[0];t=p.tag
            if p.normal_form==w and t.POS=='NOUN' and t.case=='nomn' and ('plur' not in t) and not({'Name','Surn','Patr','Abbr','Geox','Orgn','Trad'}&set(str(t).replace(',',' ').split())):good.add(w)
    elif l=='en':
        nouns=set()
        for line in open('node_modules/wordnet-db/dict/index.noun',encoding='utf-8'):
            if not line.startswith(' '):nouns.add(line.split(' ')[0])
        good={w for w in ws if w in nouns and not w.endswith('ing') and not (w.endswith('s') and w[:-1] in nouns and zipf_frequency(w,'en')<zipf_frequency(w[:-1],'en')+.3 and len(w)>3)}
    else:
        import spacy;nlp=spacy.load(f'{l}_core_news_sm',disable=['ner'])
        fr={'es':'Esto es {}.','pl':'To jest {}.'}[l]
        docs=nlp.pipe([fr.format(w) for w in ws],batch_size=256)
        for w,d in zip(ws,docs):
            t=[x for x in d if x.text==w]
            if not t:continue
            t=t[0];mo=t.morph
            if t.pos_=='NOUN' and t.lemma_.lower()==w and 'Plur' not in mo.get('Number',[]) and (l=='es' and not re.search('(ar|er|ir)$',w) or l=='pl' and 'Nom' in mo.get('Case',['Nom'])):good.add(w)
    if l in('uk','ru','en'):
        import spacy;nlp=spacy.load({'uk':'uk_core_news_sm','ru':'ru_core_news_sm','en':'en_core_web_sm'}[l],disable=['ner'])
        frames={'uk':['Це {}.','Мій {} тут.'],'ru':['Это {}.','Мой {} здесь.'],'en':['The {} is here.','I see my {} now.']}[l]
        gl=sorted(good);keep=set(gl)
        for fr in frames:
            docs=nlp.pipe([fr.format(w) for w in gl],batch_size=256)
            for w,d in zip(gl,docs):
                t=[x for x in d if x.text==w]
                if not t or t[0].pos_ not in('NOUN','PROPN') : keep.discard(w)
        good=keep
    finish(l,al,good)
