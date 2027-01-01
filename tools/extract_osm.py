"""Cut the game's area out of a Geofabrik extract and save it as data/raw/area.osm.json (same shape as Overpass 'out body geom').

1. curl -L -A "hobby-map-builder/1.0" https://download.geofabrik.de/north-america/us/michigan-latest.osm.pbf -o data/raw/michigan.osm.pbf
2. tools/.venv/Scripts/python tools/extract_osm.py          (the .pbf can be deleted afterwards)
"""
import json, osmium
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
S, W, N, E = 42.7075, -84.5675, 42.7710, -84.3815
SRC = str(ROOT / 'data/raw/michigan.osm.pbf')
KEYS = ('highway', 'building', 'building:part', 'natural', 'waterway', 'landuse', 'leisure', 'amenity', 'railway', 'man_made', 'tourism', 'historic', 'shop', 'emergency', 'place', 'aeroway', 'bridge')
want = lambda t: any(k in t for k in KEYS)
inside = lambda lat, lon: S <= lat <= N and W <= lon <= E
rels, need = [], set()
for r in osmium.FileProcessor(SRC, osmium.osm.RELATION):
    t = dict(r.tags)
    if t.get('type') in ('multipolygon', 'building') and want(t):
        m = [(x.type, x.ref, x.role) for x in r.members if x.type == 'w']; rels.append((r.id, t, m)); need.update(x[1] for x in m)
print(len(rels), 'relations of interest in the state')
out, geo = [], {}
fp = osmium.FileProcessor(SRC, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(osmium.filter.EmptyTagFilter().enable_for(osmium.osm.NODE))
for o in fp:
    if o.is_node():
        if inside(o.location.lat, o.location.lon) and want(o.tags): out.append(dict(type='node', id=o.id, lat=o.location.lat, lon=o.location.lon, tags=dict(o.tags)))
    else:
        keep = o.id in need
        if not keep and not want(o.tags): continue
        g = [dict(lat=round(n.location.lat, 7), lon=round(n.location.lon, 7)) for n in o.nodes if n.location.valid()]
        if not any(inside(p['lat'], p['lon']) for p in g): continue
        if keep: geo[o.id] = g
        if want(o.tags): out.append(dict(type='way', id=o.id, tags=dict(o.tags), nodes=[n.ref for n in o.nodes], geometry=g))
# a relation that only partly reaches the area still needs all its member ways
hit = [r for r in rels if any(m[1] in geo for m in r[2])]
miss = {m[1] for r in hit for m in r[2]} - set(geo)
if miss:
    for o in osmium.FileProcessor(SRC, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(osmium.filter.EmptyTagFilter().enable_for(osmium.osm.NODE)):
        if o.is_way() and o.id in miss: geo[o.id] = [dict(lat=n.location.lat, lon=n.location.lon) for n in o.nodes if n.location.valid()]
for i, t, m in hit: out.append(dict(type='relation', id=i, tags=t, members=[dict(type='way', ref=w, role=r, geometry=geo[w]) for _, w, r in m if w in geo]))
json.dump(dict(elements=out), open(ROOT / 'data/raw/area.osm.json', 'w', encoding='utf8'))
from collections import Counter
print(Counter(e['type'] for e in out), sum('building' in e['tags'] for e in out), 'buildings')
