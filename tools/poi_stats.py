"""Counts what the raw map says about places, to help choose building types."""
import json, collections
E = json.load(open('data/raw/area.osm.json', encoding='utf8'))['elements']
for k in ('building', 'amenity', 'shop', 'tourism', 'leisure', 'religion', 'cuisine', 'healthcare', 'office', 'craft', 'denomination', 'emergency'):
    for kind in ('area', 'node'):
        c = collections.Counter(e['tags'][k] for e in E if k in e.get('tags', {}) and (e['type'] == 'node') == (kind == 'node'))
        print(k, kind, sum(c.values()), c.most_common(70))
