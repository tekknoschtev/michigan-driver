"""The railroad in the map's basics (data/main.js): "under" holds the places where a street goes under the tracks.

build_map.py calls under(). To redo only this part, in a few seconds:  tools/.venv/Scripts/python tools/rails.py
One entry: dict(n=street, x, y=middle of the bridge, h=heading of the tracks, w=width of the deck, clear=posted clearance in metres, t=[each track's distance from the middle])
"""
import json, math, re

STREETS = ('primary', 'secondary', 'tertiary', 'residential', 'unclassified')

def metres(s):                                       # "12'0\\"" to 3.66
    m = re.match(r"\s*(\d+)'\s*(\d+)?", s or '')
    return round((int(m[1]) + int(m[2] or 0) / 12) * .3048, 2) if m else None

def under(els, xy, bounds):
    ways = [(e['tags'], [xy(p) for p in e['geometry'] if p]) for e in els if e['type'] == 'way' and e.get('geometry') and ('highway' in e.get('tags', {}) or e.get('tags', {}).get('railway') == 'rail')]
    tracks = [(t, p) for t, p in ways if t.get('railway') == 'rail' and t.get('bridge')]
    streets = [(t, p) for t, p in ways if t.get('highway') in STREETS and not t.get('bridge')]
    hits = []
    for t, p in tracks:
        for s, q in streets:
            for a, b in zip(p, p[1:]):
                for c, d in zip(q, q[1:]):
                    ux, uy, vx, vy = b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]; k = ux * vy - uy * vx
                    if not k: continue
                    wx, wy = c[0] - a[0], c[1] - a[1]; f, g = (wx * vy - wy * vx) / k, (wx * uy - wy * ux) / k
                    if 0 <= f <= 1 and 0 <= g <= 1: hits.append((a[0] + ux * f, a[1] + uy * f, math.atan2(uy, ux) % math.pi, s, q))
    out = []
    while hits:                                      # tracks side by side share one bridge
        x, y, h, s, q = hits[0]; same = [o for o in hits if math.hypot(o[0] - x, o[1] - y) < 12]; hits = [o for o in hits if o not in same]
        x, y = (sum(o[i] for o in same) / len(same) for i in (0, 1))
        if not (bounds[0] < x < bounds[2] and bounds[1] < y < bounds[3]): continue
        off = sorted(round(-(o[0] - x) * math.sin(h) + (o[1] - y) * math.cos(h), 2) for o in same)
        posted = [metres(t.get('maxheight')) for t, p in ways if t.get('name') == s.get('name') and t.get('maxheight') and min(math.hypot(a - x, b - y) for a, b in p) < 160]
        out.append(dict(n=s.get('name', ''), x=round(x, 1), y=round(y, 1), h=round(h, 4), w=round(off[-1] - off[0] + 5, 1), clear=posted[0] if posted else 4.4, t=off))
    return sorted(out, key=lambda u: u['x'])

def widen(roads, names, unders):
    """The map leaves out the number of lanes on some pieces of a street, which made it narrower right at the bridge. They get their neighbour's."""
    for u in unders:
        near = [r for r in roads if r[2] >= 0 and names[r[2]] == u['n'] and not r[3] and min(math.hypot(x - u['x'], y - u['y']) for x, y in zip(r[5][::2], r[5][1::2])) < 14]; best = max(near, key=lambda r: r[1], default=None)
        for r in near:
            if not r[4] and best[4]: r[1], r[4] = best[1], best[4]

if __name__ == '__main__':
    from pathlib import Path
    ROOT = Path(__file__).resolve().parent.parent; LAT, LON = 42.7265, -84.4810; KX = 111320.0 * math.cos(math.radians(LAT))
    els = json.load(open(ROOT / 'data/raw/area.osm.json', encoding='utf8'))['elements']
    f = ROOT / 'data/main.js'; head, body = f.read_text(encoding='utf8').split('window.MAP=', 1); M = json.loads(body.rstrip().rstrip(';'))
    M['under'] = under(els, lambda p: ((p['lon'] - LON) * KX, (p['lat'] - LAT) * 111132.0), M['bounds'])
    widen(M['roads'], M['names'], M['under'])
    f.write_text(head + 'window.MAP=' + json.dumps(M, separators=(',', ':'), ensure_ascii=False) + ';\n', encoding='utf8', newline='\n')
    for u in M['under']: print(u)
