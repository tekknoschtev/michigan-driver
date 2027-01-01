"""Lists what each building type and sign was given to, from the finished map. Optional argument: an older data folder to compare with."""
import json, glob, collections, sys
def load(d):
    out = {}
    for f in glob.glob(d + '/s/*.js'):
        t = open(f, encoding='utf8').read(); out[f.replace('\\', '/').split('/')[-1]] = json.loads(t[t.index("',") + 2:t.rindex(')')])
    return out
A = load('data'); n = collections.Counter(); names = collections.defaultdict(list); ic = collections.Counter()
for D in A.values():
    for b in D['b']:
        if b.get('u'): n[b['u']] += 1; names[b['u']].append(b['n'] or '-')
        for s in b.get('i', []): ic[s[0]] += 1
print(n.most_common()); print(sum(ic.values()), 'signs', ic.most_common())
for u in names: print(u, '|', '; '.join(sorted({x for x in names[u] if x != '-'})[:14]))
if len(sys.argv) > 1:
    O = load(sys.argv[1])
    for k in 'atly':
        print(k, 'sectors that differ:', sum(A[f].get(k) != O[f].get(k) for f in A))
    print('buildings', sum(len(D['b']) for D in A.values()), sum(len(D['b']) for D in O.values()), 'files', len(A), len(O))
