"""Turn raw OpenStreetMap JSON into the game's map: data/main.js (whole-map basics) and data/s/<i>_<j>.js (one file per sector).

Run:  tools/.venv/Scripts/python tools/build_map.py      (about two minutes)
World units are metres, x east, y north, centred on ORIGIN. Sectors are SZ metres square; the game loads the ones near the car.
Sector files store coordinates as whole decimetres from the sector's south-west corner.
To grow the map: widen the box in extract_osm.py and BBOX below, then run both.
"""
import json, math, random, re
import rails as railroad
from pathlib import Path
from shapely.geometry import Polygon, LineString, Point, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union, polygonize
from shapely.prepared import prep
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
ORIGIN = (42.7265, -84.4810)
BBOX = (42.7085, -84.5660, 42.7700, -84.3830)
FIRST = (42.7075, -84.5675, 42.7500, -84.4035)       # the map before Lake Lansing. Its features are read first, so its buildings keep their looks
CAMPUS = (42.7160, -84.4980, 42.7375, -84.4600)       # where the campus-only name rules below apply
SZ = 640                                             # must be a multiple of the 64 m ground tiles in game.js
KY = 111132.0
KX = 111320.0 * math.cos(math.radians(ORIGIN[0]))
random.seed(1855)

def xy(p): return ((p['lon'] - ORIGIN[1]) * KX, (p['lat'] - ORIGIN[0]) * KY)
WORLD = box(*xy({'lat': BBOX[0], 'lon': BBOX[1]}), *xy({'lat': BBOX[2], 'lon': BBOX[3]}))

els = json.load(open(ROOT / 'data/raw/area.osm.json', encoding='utf8'))['elements']
def early(e): p = e if e['type'] == 'node' else next((q for m in e.get('members', [e]) for q in m.get('geometry') or [] if q), None); return bool(p) and FIRST[0] <= p['lat'] <= FIRST[2] and FIRST[1] <= p['lon'] <= FIRST[3]
els.sort(key=lambda e: not early(e))
CAMPUS_BOX = box(*xy({'lat': CAMPUS[0], 'lon': CAMPUS[1]}), *xy({'lat': CAMPUS[2], 'lon': CAMPUS[3]}))
extras = json.load(open(ROOT / 'data/extras.osm.json', encoding='utf8'))['elements']

def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for p in getattr(g, 'geoms', []) for p in polys(p)]

def lines(g):
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    return [p for p in getattr(g, 'geoms', []) for p in lines(p)]

def flat(coords): return [round(c, 1) for p in coords for c in p]

def rings(p):
    """Exterior counter-clockwise, holes clockwise, no repeated last point."""
    p = orient(p, 1)
    return [flat(list(r.coords)[:-1]) for r in [p.exterior, *p.interiors]]

def geom(e):
    if e['type'] == 'way':
        pts = [xy(p) for p in e.get('geometry', []) if p]
        if len(pts) > 3 and pts[0] == pts[-1]: return Polygon(pts).buffer(0)
        return LineString(pts) if len(pts) > 1 else None
    if e['type'] == 'relation':
        parts = {'outer': [], 'inner': []}
        for m in e.get('members', []):
            if m['type'] == 'way' and m.get('geometry'):
                pts = [xy(p) for p in m['geometry'] if p]
                if len(pts) > 1: parts['inner' if m['role'] == 'inner' else 'outer'].append(LineString(pts))
        o = unary_union(list(polygonize(unary_union(parts['outer'])))) if parts['outer'] else Polygon()
        i = unary_union(list(polygonize(unary_union(parts['inner'])))) if parts['inner'] else Polygon()
        return o.difference(i)

def num(s):
    m = re.match(r'\s*([\d.]+)', s or '')
    return float(m[1]) if m else None

# ---------------------------------------------------------------- ground
roads, paths, areas, spans = [], [], [], []      # spans: footbridges, [width, points]
names = []
def name_id(n):
    if not n: return -1
    if n not in names: names.append(n)
    return names.index(n)

WIDTH = dict(motorway=11, motorway_link=5.5, trunk=9, primary=7.4, secondary=8, tertiary=9, residential=7.6, service=5, primary_link=5, secondary_link=5,
             tertiary_link=5, unclassified=7, construction=6, busway=6)
RANK = dict(motorway=5, motorway_link=2, trunk=4, primary=4, secondary=3, tertiary=2, residential=1, primary_link=2, secondary_link=2, tertiary_link=2)
FOOT = dict(footway=2, path=1.8, cycleway=2.6, steps=2.2, pedestrian=5, track=2.5)
road_shapes = []
for e in els:
    t = e.get('tags', {})
    h = t.get('highway')
    if e['type'] != 'way' or not h: continue
    pts = [xy(p) for p in e['geometry']]
    if len(pts) < 2: continue
    if h in WIDTH:
        one = t.get('oneway') == 'yes' or h == 'motorway' or t.get('junction') == 'roundabout'; lay = int(num((t.get('layer') or '0').lstrip('-')) or 0) * (-1 if (t.get('layer') or '').startswith('-') else 1) if t.get('bridge') or t.get('tunnel') else 0
        lanes = num(t.get('lanes'))
        w = WIDTH[h]
        # lanes each way and whether there is a centre turn lane, where the map says so: [forward, backward, middle]
        f_, b_, m_ = (int(num(t.get('lanes:' + q)) or 0) for q in ('forward', 'backward', 'both_ways'))
        split = [[f_, b_, m_]] if not one and lanes and f_ and b_ and f_ + b_ + m_ == int(lanes) else []
        if h not in ('service', 'residential') and lanes: w = max(5, lanes * 3.5 + .6)
        if h == 'service' and t.get('service') in ('parking_aisle', 'driveway'): w = 5.5 if t['service'] == 'parking_aisle' else 3.4
        for l in lines(LineString(pts).intersection(WORLD)):
            roads.append([RANK.get(h, 0), round(w, 1), name_id(t.get('name')), int(one), int(lanes or 0), flat(l.coords), lay] + split)
            road_shapes.append(l.buffer(w / 2))
    elif h in FOOT:
        if t.get('tunnel') or t.get('indoor') == 'yes': continue
        if t.get('area') == 'yes' and len(pts) > 3:
            areas += [['plaza', rings(p)] for p in polys(Polygon(pts).buffer(0).intersection(WORLD))]
            continue
        for l in lines(LineString(pts).intersection(WORLD)):
            up = bool(t.get('bridge')) and t['bridge'] != 'no'
            if up: spans.append([FOOT[h], flat(l.coords)])
            paths.append([3 if up else 1 if h == 'steps' else 2 if 'crossing' in (t.get('footway'), t.get('path'), t.get('cycleway')) else 0, FOOT[h], flat(l.coords)])      # 3: a footbridge, drawn by heights.js
roads_u = unary_union(road_shapes)

ballpark = next(geom(e) for e in els if e['tags'].get('name') == 'Jackson Field' and e['tags'].get('leisure') == 'stadium')
def in_ballpark(e):
    g = geom(e); return g is not None and ballpark.contains(g.centroid)
woods = []
for e in els:
    t = e.get('tags', {})
    if 'building' in t or 'highway' in t or e['type'] == 'node': continue
    k = None
    if t.get('natural') == 'water': k = 'water'
    elif t.get('natural') == 'wood' or t.get('landuse') == 'forest': k = 'wood'
    elif t.get('amenity') == 'parking' and t.get('parking', 'surface') in ('surface', 'lane', 'street_side'): k = 'parking'
    elif t.get('leisure') == 'pitch': k = 'turf' if in_ballpark(e) else 'pitch:' + t.get('sport', '')
    elif t.get('leisure') == 'track': k = 'track'
    elif t.get('leisure') == 'garden': k = 'garden'
    elif t.get('leisure') == 'swimming_pool': k = 'pool'
    elif t.get('leisure') == 'bleachers': k = 'bleachers'
    elif t.get('landuse') in ('grass', 'recreation_ground') or t.get('leisure') == 'park': k = 'grass'
    elif t.get('landuse') in ('construction', 'brownfield'): k = 'dirt'
    elif t.get('landuse') == 'farmland': k = 'farm'
    elif t.get('railway') == 'rail' and not t.get('tunnel'):
        areas += [['rail', [flat(l.coords)]] for l in lines(geom(e).intersection(WORLD))]
        continue
    if not k: continue
    g = geom(e)
    if g is None or g.geom_type == 'LineString': continue
    for p in polys(g.intersection(WORLD)):
        if p.area < 4: continue
        p = p.simplify(.15)
        areas.append([k, rings(p)])
        if k == 'wood': woods.append(p)
ORDER = ['grass', 'farm', 'wood', 'garden', 'dirt', 'parking', 'plaza', 'water', 'pool', 'track', 'pitch', 'turf', 'bleachers', 'rail']
areas.sort(key=lambda a: ORDER.index(a[0].split(':')[0]))

# ------------------------------------------------------------- buildings
# Styles understood by the wall shader in game.js
GOTHIC, BRICK, STONE, GLASS, HOUSE, STEEL, SHOP, RAMP, GREENHOUSE, PLAIN = range(10)
# Floors / look for named halls that OSM has no height for. Floor counts are ESTIMATES
# from general knowledge of campus; correct them here and re-run.  name: (floors, style, pitched roof?)
HALLS = {
    'Alice B. Cowles House': (2, STONE, 1), 'Alumni Memorial Chapel': (2, GOTHIC, 1), 'Anthony Hall': (4, BRICK, 0),
    'Angell': (1, BRICK, 0), 'Auditorium and Fairchild Theater': (5, GOTHIC, 0), 'Bessey Hall': (4, BRICK, 0),
    'Biochemistry': (6, BRICK, 0), 'Brody Hall': (3, GLASS, 0), 'Chemistry': (6, BRICK, 0),
    'Communication Arts and Sciences': (5, BRICK, 0), 'Conrad Hall': (2, BRICK, 0),
    'Edward J. Minskoff Pavilion': (4, GLASS, 0), 'Engineering Building': (4, BRICK, 0), 'Erickson Hall': (5, BRICK, 0),
    'Eugene C. Eppley Center': (4, BRICK, 0), 'North Business Building': (5, BRICK, 0),
    'Facility for Rare Isotope Beams': (3, GLASS, 0), 'Floyd W. Owen Hall': (8, BRICK, 0),
    'Farrall Agricultural Engineering': (3, BRICK, 0), 'Food Safety and Toxicology': (4, BRICK, 0),
    'Frederick Cowles Jenison Gymnasium & Field House': (5, GOTHIC, 1), 'Giltner Hall': (4, GOTHIC, 1),
    'Human Ecology': (3, GOTHIC, 1), 'IM Sports Circle': (3, GOTHIC, 1), 'IM Sports East': (3, BRICK, 0),
    'International Center': (4, BRICK, 0), 'John A. Hannah Administration Building': (5, STONE, 0),
    'Kedzie Hall': (4, GOTHIC, 0), 'Kellogg Hotel and Conference Center': (7, BRICK, 0), 'Kresge Arts Center': (3, BRICK, 0),
    'Law College': (4, BRICK, 0), 'Life Science': (4, BRICK, 0), 'Marshall-Adams Hall': (3, GOTHIC, 1),
    'Michigan State University Main Library': (5, STONE, 0), 'Michigan State University Museum': (4, GOTHIC, 1),
    'Molecular Plant Sciences': (5, GLASS, 0), 'Munn Ice Arena': (4, BRICK, 0), 'Natural Resources': (3, BRICK, 0),
    'Natural Sciences Building': (5, GOTHIC, 1), 'Olin Memorial Health Center': (4, GOTHIC, 0),
    'Plant Biology Laboratories': (4, BRICK, 0), 'Plant and Soil Sciences': (4, BRICK, 0), 'Psychology': (4, GOTHIC, 1),
    'R. E. Olds Hall': (4, GOTHIC, 0), 'Robert S. Shaw Hall': (5, GOTHIC, 0), 'STEM Teaching and Learning Facility': (3, GLASS, 0),
    'Student Services': (4, GOTHIC, 0), 'Sarah Van Hoosen Hall': (3, BRICK, 0), 'Stevens T. Mason Hall': (4, GOTHIC, 1),
    'Theophilus Abbot Hall': (4, GOTHIC, 1), 'T. Glenn Phillips Hall': (4, GOTHIC, 1), 'Jonathan L. Snyder Hall': (4, GOTHIC, 1),
    'Trout Food Science': (3, BRICK, 0), 'Wells Hall': (5, BRICK, 0), 'Wharton Center for Performing Arts': (6, BRICK, 0),
    'Marriott East Lansing at University Place': (7, BRICK, 0), 'Graduate by Hilton East Lansing': (9, BRICK, 0),
    'Physical Plant': (2, BRICK, 0), 'Interdisciplinary Science and Technology Building': (5, GLASS, 0),
    'Student Recreation and Wellness Center': (3, GLASS, 0), 'Skandalaris Football Center': (3, BRICK, 0),
    'Biomedical and Physical Sciences': (6, BRICK, 0), 'Abrams Planetarium': (2, BRICK, 0), 'Spartan Tennis': (2, STONE, 0),
    'McLane Baseball Stadium': (2, BRICK, 0), 'Multicultural Center': (2, BRICK, 0), 'Radiology': (3, BRICK, 0),
    'Harry A. and Jessie T. Fee Hall': (6, BRICK, 0),        # OSM tags it as retail
    'Demonstration Hall': (3, GOTHIC, 1), 'Jack Breslin Student Events Center': (5, BRICK, 0),
}
# These have floors in OSM; this only sets their look
GOTHIC_PITCHED = ['Morrill Hall', 'Campbell', 'Landon', 'Yakeley', 'Mayo', 'Gilchrist', 'Williams Hall', 'Linton', 'Eustace',
                  'Chittenden', 'Cook Hall', 'Old Botany', 'Old Horticulture', 'MSU Union', 'Berkey', 'Geography', 'Music Building',
                  "People's Church", 'Agriculture']
HOUSEY = {'detached', 'house', 'semidetached_house', 'residential', 'terrace', 'allotment_house'}
SMALL = {'garage', 'garages', 'shed', 'toilets', 'service', 'hut'}
OPEN = {'roof', 'carport'}

raw = []
for e in els:
    t = e.get('tags', {})
    if e['type'] == 'node': continue
    if 'building' in t or 'building:part' in t:
        g = geom(e)
        if g is None or g.geom_type == 'LineString' or g.is_empty: continue
        if not WORLD.contains(g.centroid): continue
        raw.append((e, t, g))
whole = []
parts_u = unary_union([g for e, t, g in raw if 'building:part' in t])

rtree = STRtree([g for _, _, g in raw])
def attached(g):
    return any(raw[j][2] is not g and raw[j][2].area > 60 and raw[j][2].distance(g) < .4 for j in rtree.query(g.buffer(.5)))

# ---- what each building is used for (type), and the signs its businesses hang out (icons) ----
CUISINE = [('pizza', 'pizza'), ('mexican|tex-mex|taco', 'taco'), ('burger', 'burger'), ('coffee|tea', 'cup'), ('bagel|donut|bakery|pastry|pancake|breakfast', 'donut'), ('ice_cream|frozen|dessert', 'cone'),
           ('sushi|seafood|fish', 'fish'), ('chicken|wings|barbecue|steak|grill', 'drum'), ('chinese|ramen|thai|noodle|korean|asian|vietnamese|japanese', 'bowl'), ('sandwich|sub', 'sub')]
SHOPS = dict(supermarket='cart', convenience='cart', general='cart', department_store='bag', variety_store='bag', mall='bag', alcohol='bottle', wine='bottle', car='car', car_repair='wrench', tyres='wrench', car_parts='wrench',
             hairdresser='scissors', beauty='scissors', cosmetics='scissors', massage='scissors', tattoo='palette', piercing='gem', jewelry='gem', optician='glasses', clothes='shirt', shoes='shirt', boutique='shirt', tailor='shirt', dry_cleaning='shirt', laundry='shirt',
             books='book', stationery='book', copyshop='book', bakery='donut', pastry='donut', confectionery='cone', popcorn='cone', coffee='cup', bicycle='bike', pet='paw', florist='flower', garden_centre='flower', farm='flower', hardware='hammer', doityourself='hammer',
             paint='palette', art='palette', craft='palette', frame='palette', music='note', musical_instrument='note', mobile_phone='phone', electronics='phone', chemist='pill', medical_supply='pill', hearing_aids='pill', fitness='weight', sports='weight')
def use_of(t, b=''):
    """(type, icon) from map tags, or (None, None)."""
    a, s, tour, cu = t.get('amenity', ''), t.get('shop', ''), t.get('tourism', ''), t.get('cuisine', '')
    if s == 'vacant' or t.get('stripclub') or a in ('stripclub', 'nightclub'): return None, None
    if a == 'place_of_worship' or b in ('church', 'cathedral', 'chapel', 'mosque'):
        r, d = t.get('religion', ''), t.get('denomination', '')
        return ('mosque' if r == 'muslim' or b == 'mosque' else 'temple' if r == 'jewish' else 'dome' if 'orthodox' in d else 'church'), None
    if a in ('restaurant', 'fast_food', 'cafe', 'pub', 'bar', 'ice_cream', 'food_court'):
        ic = next((i for p, i in CUISINE if re.search(p, cu)), None) or dict(cafe='cup', pub='mug', bar='mug', ice_cream='cone', fast_food='burger').get(a, 'fork')
        return dict(fast_food='fast', cafe='cafe', ice_cream='cafe', pub='bar', bar='bar').get(a, 'rest'), 'mug' if a in ('pub', 'bar') else ic
    if t.get('craft') in ('brewery', 'distillery'): return 'bar', 'mug'
    if a == 'fuel': return 'gas', 'pump'
    k = dict(bank=('bank', 'dollar'), hospital=('hospital', 'cross'), clinic=('clinic', 'cross'), doctors=('clinic', 'cross'), dentist=('clinic', 'tooth'), veterinary=('clinic', 'paw'), pharmacy=('clinic', 'pill'), fire_station=('fire', 'flame'), police=('police', 'badge'),
             school=('school', None), kindergarten=('school', None), music_school=('store', 'note'), library=('library', 'book'), theatre=('theatre', 'mask'), cinema=('theatre', 'film'), events_venue=('theatre', 'mask'), arts_centre=('museum', 'palette'), planetarium=('museum', 'star'),
             townhall=('gov', None), courthouse=('gov', None), post_office=('post', 'mail'), car_wash=('wash', 'drop'), social_centre=('frat', None), dojo=('store', 'weight')).get(a)
    if k: return k
    if tour in ('hotel', 'guest_house') or b == 'hotel': return 'hotel', 'bed'
    if tour == 'museum': return 'museum', 'star'
    if tour == 'gallery': return 'museum', 'palette'
    if s in ('car_repair', 'tyres'): return 'garage', 'wrench'
    if s in ('supermarket', 'convenience') or b == 'supermarket': return 'grocery', 'cart'
    if s: return 'store', SHOPS.get(s, 'bag')
    if t.get('leisure') in ('fitness_centre', 'sports_centre', 'sports_hall') or b in ('sports_centre', 'sports_hall'): return 'sport', 'weight'
    if t.get('healthcare'): return 'clinic', 'cross'
    if b == 'hospital': return 'hospital', 'cross'
    if b in ('fire_station',): return 'fire', 'flame'
    if b in ('school', 'kindergarten'): return 'school', None
    if b in ('government', 'civic') or t.get('office') == 'government': return 'gov', None
    if b in ('barn', 'farm_auxiliary', 'stable'): return 'barn', None
    if b in ('industrial', 'warehouse'): return 'works', None
    if b in ('office', 'commercial') or t.get('office'): return 'office', None
    return None, None
BYNAME = [(r'\b(Church|Chapel|Cathedral|Parish|Tabernacle)\b', 'church', None), (r'\b(Elementary|High School|Middle School|Academy|Montessori|School)\b', 'school', None), (r'\b(Credit Union|Bank)\b', 'bank', 'dollar'), (r'\bLibrary\b', 'library', 'book'),
          (r'\bFire (Station|Department)\b', 'fire', 'flame'), (r'\b(Hotel|Inn|Suites|Motel)\b', 'hotel', 'bed'), (r'\b(Hospital)\b', 'hospital', 'cross'), (r'\b(Clinic|Medical|Dental|Health Center)\b', 'clinic', 'cross'), (r'\bMuseum\b', 'museum', 'star'), (r'\b(Theatre|Theater|Cinema)\b', 'theatre', 'mask')]
ONCAMPUS = [(r'Library', 'library'), (r'Museum|Planetarium|Art Museum', 'museum'), (r'Administration|Student Services|Cowles House', 'gov'), (r'Auditorium|Wharton|Music|Theat', 'theatre'), (r'^IM |Gymnasium|Recreation|Tennis|Ice Arena|Football Center|Field House', 'sport'),
            (r'Chemistry|Biochem|Scien|Engineering|Plant|Isotope|Biomedical|Laborator|Food|Cyclotron|Research|Eng\.', 'lab')]
use, signs = {}, {}                                  # by position in raw
COMMERCE = {'rest', 'fast', 'cafe', 'bar', 'grocery', 'store', 'garage', 'wash', 'bank', 'clinic', 'post', 'gas'}
def under(pt, reach):                                # the smallest building at a point, or the closest one within reach
    c = [int(j) for j in rtree.query(pt.buffer(reach))]
    hit = [j for j in c if raw[j][2].contains(pt)]
    if hit: return min(hit, key=lambda j: raw[j][2].area)
    c = [(raw[j][2].distance(pt), j) for j in c if raw[j][1].get('building') not in SMALL]; c = [q for q in c if q[0] < reach]
    return min(c)[1] if c else None
for j, (e, t, g) in enumerate(raw):
    u, ic = use_of(t, t.get('building', '')); nm = t.get('name', '')
    if CAMPUS_BOX.contains(g.centroid) and (t.get('building') in ('university', 'college', 'dormitory') or nm in HALLS): u = next((k for p, k in ONCAMPUS if re.search(p, nm)), None); ic = None
    elif not u or u == 'office':
        for p, k, i in BYNAME:
            if re.search(p, nm) and not re.search(r'School of|Bank of the', nm): u, ic = k, i; break
    if u: use[j] = u
    if ic: c = g.representative_point(); signs[j] = [(ic, c.x, c.y)]
tenants = {}
for e in els:                                        # businesses marked as points
    if e['type'] != 'node': continue
    u, ic = use_of(e.get('tags', {}))
    if not u: continue
    pt = Point(xy(e))
    if not WORLD.contains(pt): continue
    j = under(pt, 9)
    if u == 'gas':
        for q in rtree.query(pt.buffer(45)):
            if raw[q][1].get('building') == 'roof' and raw[q][2].distance(pt) < 40: use[int(q)] = 'canopy'
        if j is not None and raw[j][1].get('building') == 'roof' or j is None: j = under(pt, 0.1) if j is None else None
    if j is None: continue
    tenants.setdefault(j, []).append(u)
    if ic: signs.setdefault(j, []).append((ic, pt.x, pt.y))
for j, us in tenants.items():
    if j in use and use[j] not in ('office', 'store'): continue
    big = raw[j][2].area
    if len(us) == 1 and (big < 1600 or us[0] not in COMMERCE) and raw[j][1].get('building') not in ('apartments', 'dormitory', 'university', 'parking'): use[j] = us[0]
    elif any(u in COMMERCE for u in us): use[j] = 'mixed'
for e in els:                                        # grounds marked as a whole: schools, churches, hospitals, gas stations
    t = e.get('tags', {})
    if e['type'] == 'node' or 'building' in t or 'building:part' in t: continue
    u, ic = use_of(t)
    if u not in ('school', 'church', 'mosque', 'temple', 'dome', 'hospital', 'fire', 'gas', 'library', 'hotel', 'police', 'wash'): continue
    a = geom(e)
    if a is None or a.geom_type == 'LineString' or a.is_empty: continue
    hit = [int(j) for j in rtree.query(a) if a.contains(raw[j][2].centroid)]
    if u == 'gas':
        for j in hit:
            if raw[j][1].get('building') == 'roof': use[j] = 'canopy'
    hit = [j for j in hit if raw[j][1].get('building') not in SMALL | HOUSEY | OPEN and raw[j][2].area > 90 and not CAMPUS_BOX.contains(raw[j][2].centroid) and use.get(j) in (None, 'office', 'mixed')]
    if u not in ('school', 'hospital'): hit = sorted(hit, key=lambda j: -raw[j][2].area)[:1]
    for j in hit:
        use[j] = u
        if ic and j not in signs: c = raw[j][2].representative_point(); signs[j] = [(ic, c.x, c.y)]

buildings = []
custom = {}
def shades(style, name):
    return random.random()

def hip(p, wall, slope, maxrise, step=.55):
    """Shrinking slices: a hipped roof for any footprint."""
    out, z, d = [], wall, -.45     # small eave overhang
    while z - wall < maxrise:
        q = p.buffer(-d, join_style=2)
        ps = [r for r in polys(q) if r.area > .6]
        if not ps: break
        out.append([round(z, 2), [rings(r.simplify(.05)) for r in ps]])
        d += step; z += step * slope
    return out

def gable(p, wall, slope, maxrise, step=.55):
    """Shrinking slices across the short side only: a ridge with a wall at each end."""
    m = list(p.minimum_rotated_rectangle.exterior.coords); (ax, ay), (bx, by), (cx, cy) = m[0], m[1], m[2]
    if math.hypot(bx - ax, by - ay) < math.hypot(cx - bx, cy - by): (ax, ay), (bx, by), (cx, cy) = m[1], m[2], m[3]
    L, w = math.hypot(bx - ax, by - ay), math.hypot(cx - bx, cy - by); ux, uy, vx, vy = (bx - ax) / L, (by - ay) / L, (cx - bx) / w, (cy - by) / w
    mx, my = ax + ux * L / 2 + vx * w / 2, ay + uy * L / 2 + vy * w / 2; body = p.buffer(.45, join_style=2)
    out, z, h = [], wall, w / 2 + .45; slope = min(slope, maxrise / (w / 2))
    while h > .3 and z - wall < maxrise:
        rect = Polygon([(mx + ux * i * (L / 2 + 1) + vx * j * h, my + uy * i * (L / 2 + 1) + vy * j * h) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        ps = [r for r in polys(body.intersection(rect)) if r.area > .4]
        if not ps: break
        out.append([round(z, 2), [rings(r.simplify(.05)) for r in ps]]); h -= step; z += step * slope
    return out

DORMS = ('Wonders', 'Wilson Hall', 'Fee Hall', 'Hubbard')
DOWN = {     # named places away from campus: (floors, style, pitched roof?). Floors here are ESTIMATES too.
    'Michigan State Capitol': (5, STONE, 0), 'Michigan Hall of Justice': (6, STONE, 0), 'Ottawa State Office Building': (8, GLASS, 0), 'State of Michigan Grand Tower': (11, BRICK, 0),
    'Capitol Commons Center': (5, BRICK, 0), 'Michigan Library and Historical Center': (4, STONE, 0), 'Romney Building': (14, BRICK, 0), 'Boji Tower': (16, BRICK, 0),
    'Meridian Mall': (2, SHOP, 0), 'Impression 5 Science Center': (3, BRICK, 0), 'Accident Fund': (6, BRICK, 0),
}
def kind_of(name, b, t, style, area):
    """What the building is, for choosing its look in game.js."""
    if t.get('generator:source') == 'solar': return 'solar'
    if b == 'dormitory' or campus and any(d in name for d in DORMS): return 'dorm'
    if b == 'apartments': return 'apt'
    if b in SMALL: return 'shed'
    if style == HOUSE: return 'house'
    if style == SHOP: return 'shop'
    if b in ('university', 'college', 'school') or name in HALLS: return 'univ'
    if b == 'industrial': return 'ind'
    return ''

whole = [g for e, t, g in raw if t.get('name') in DOWN and 'building' in t]
for num_, (e, t, g) in enumerate(raw):
    name = t.get('name', '')
    b = t.get('building', 'part')
    if name not in DOWN and 'building' in t and 'building:part' not in t and g.intersection(parts_u).area > .7 * g.area: continue
    if 'building:part' in t and any(w.contains(g.centroid) for w in whole): continue        # these are modelled by hand
    if name in ('Spartan Stadium', 'John W. Beaumont Memorial Tower'):
        custom[name] = g; continue
    area = g.area
    lv, ht = num(t.get('building:levels')), num(t.get('height'))
    style, pitched = BRICK, 0; campus = CAMPUS_BOX.contains(g.centroid)
    if name in DOWN: fl, style, pitched = DOWN[name]; lv = lv or fl
    elif name in HALLS: fl, style, pitched = HALLS[name]; lv = lv or fl
    elif campus and any(k in name for k in GOTHIC_PITCHED): style, pitched = GOTHIC, 1
    elif 'Broad Art' in name: style, lv = STEEL, 4
    elif re.search(r'\b(Ramp|Parking Garage)\b', name) or campus and 'Garage' in name or b == 'parking' or t.get('parking') == 'multi-storey': style = RAMP; lv = lv or 5
    elif 'reenhouse' in name or b == 'greenhouse': style = GREENHOUSE; lv = lv or 1
    elif b in HOUSEY or b in SMALL: style, pitched = HOUSE, 1
    elif b == 'church' or t.get('amenity') == 'place_of_worship': style, pitched, lv = GOTHIC, 1, lv or 2.2
    elif b in ('government', 'public', 'civic'): style = STONE if round(area) % 2 else BRICK
    elif b == 'office' and (lv or 0) > 3 or b == 'hotel': style = GLASS if round(area) % 3 == 0 else BRICK
    elif b in ('retail', 'commercial', 'office', 'supermarket'): style = SHOP
    elif t.get('man_made') in ('storage_tank', 'tower') or b == 'storage_tank': style = PLAIN; ht = ht or 9
    elif b == 'yes' and area < 900 and attached(g): style, lv = SHOP, lv or 2      # storefront rows
    elif b == 'yes' and area < 260: style, pitched = HOUSE, 1
    elif b in ('industrial', 'warehouse') or b in OPEN: style = PLAIN
    u = use.get(num_); was = style            # was: the look before its use was known, which still decides the yard trees
    if u in COMMERCE and style in (HOUSE, BRICK) and b not in HOUSEY | SMALL | OPEN and area < 6000 and not name in DOWN and not campus: style, pitched, lv = SHOP, 0, lv or 1.3
    elif u in ('church', 'dome') and style in (HOUSE, BRICK, SHOP) and b not in HOUSEY: style, pitched, lv = GOTHIC, 1, lv or 2.2
    elif u in ('mosque', 'temple') and style == GOTHIC: pitched = 0
    elif u in ('school', 'hospital', 'hotel', 'fire', 'police', 'library', 'museum', 'theatre') and style in (HOUSE, SHOP) and b not in HOUSEY: style, pitched = BRICK, 0
    elif u == 'barn': style, pitched, lv = HOUSE, 1, lv or 2.2
    if not lv:
        lv = dict(government=4, hospital=5, school=2, hotel=4, carport=.6, apartments=3, dormitory=4, university=3, retail=1.4, commercial=2, industrial=2, roof=1, office=2, church=2).get(b) \
             or (1.7 if b in HOUSEY else .7 if b in SMALL else 1.4 if area < 260 else 2 if area < 1500 else 3)
    wall = ht or lv * (3.0 if style == HOUSE else 3.9 if style == GOTHIC else 3.7) + (.8 if style != HOUSE else .2)
    if wall > 30: wall = 30 + (wall - 30) * .6          # towers are drawn shorter than life, or they would hide whole blocks behind them
    for p in polys(g):
        p = p.simplify(.12 if campus else .25)
        if p.area < 3: continue
        roof = []
        if 'Breslin' in name: roof = hip(p, wall, .32, 9, 1.4)
        elif 'Munn' in name: roof = hip(p, wall, .25, 5, 1.6)
        elif pitched and p.area / p.minimum_rotated_rectangle.area > .8 and (t.get('roof:shape') == 'gabled' or style == HOUSE and round(p.area * 7) % 10 < 6):
            roof = gable(p, wall, .9 if style == HOUSE else 1.0, 4.2 if style == HOUSE else 6)
        elif pitched: roof = hip(p, wall, .8 if style == HOUSE else .95, 4.2 if style == HOUSE else 6)
        elif b not in OPEN and p.area > 500 and style in (BRICK, STONE, GLASS):
            q = p.buffer(-max(3.5, math.sqrt(p.area) * .16), join_style=2)       # rooftop mechanical level
            for r in polys(q):
                if r.area > 60: roof += [[round(wall + z, 2), [rings(r)]] for z in (.4, .8, 1.2, 1.6, 2.0, 2.4)]
        buildings.append(dict(n=name, h=round(wall, 1), s=style, c=round(random.random(), 2), r=rings(p),
                              roof=roof, pit=pitched, open=int(b in OPEN), a=round(p.area), k=kind_of(name, b, t, style, area), u=u, was=was, i=[[i, round(x, 1), round(y, 1)] for i, x, y in signs.get(num_, []) if len(polys(g)) < 2 or p.buffer(9).contains(Point(x, y))]))

# ------------------------------------------------- hand-made landmarks
# layer = [z, polygons, topcolour, edgecolour]
landmarks = []
def find0(n): return max((b for b in buildings if b['n'] == n), key=lambda b: b['a'])
def poly0(b): f = b['r'][0]; return Polygon([f[i:i + 2] for i in range(0, len(f), 2)])
def hexs(*c): return '#%02x%02x%02x' % tuple(int(max(0, min(255, v))) for v in c)

g = custom['Spartan Stadium']
outer = Polygon(max(polys(g), key=lambda p: p.area).exterior)
inner = Polygon(max(max(polys(g), key=lambda p: p.area).interiors, key=lambda r: Polygon(r).area))
x0, y0, x1, y1 = outer.bounds
cx, cy = inner.centroid.x, inner.centroid.y
ix0, iy0, ix1, iy1 = inner.bounds
print('stadium', [round(v) for v in (x1 - x0, y1 - y0, ix1 - ix0, iy1 - iy0)])
L = []
z, i = .0, 0
while z < 33:
    reg = outer
    if z > 15:    # upper decks on the east and west sides only
        reg = outer.intersection(unary_union([box(x0, iy0 - 4, ix0 - 14, iy1 + 4), box(ix1 + 14, iy0 - 4, x1, iy1 + 4)]))
    hole = inner.buffer(1 + z * 1.55 if z < 15 else 1 + 15 * 1.55 + (z - 15) * 1.35)
    band = reg.difference(hole)
    seat = hexs(*( (170, 176, 174) if i % 2 else (138, 146, 144) )) if z < 15 else hexs(*((34, 104, 74) if i % 2 else (26, 84, 60)))
    wall = '#8c4a37' if (i // 4) % 3 else '#d9d2c3'
    ps = [p for p in polys(band) if p.area > 5]
    if z == 15: seat = '#b5afa2'      # open concourse behind the lower bowl
    if ps: L.append([round(z, 2), [rings(p.simplify(.2)) for p in ps], seat, wall])
    z += .5; i += 1
west = polys(outer.intersection(box(x0, iy0 + 6, x0 + 20, iy1 - 6)))       # press box / suites tower
for k in range(int((46 - 20) / .5)):
    zz = 20 + k * .5
    L.append([zz, [rings(p) for p in west if p.area > 40], '#c9cdca', '#31424a' if k % 7 < 4 else '#b5553d'])
for sy, w, top in ((y0 + 5, 27, 34), (y1 - 9, 19, 30)):                     # scoreboards behind both end zones
    for k in range(int((top - 14) / .4)):
        zz = 14 + k * .4
        L.append([round(zz, 2), [rings(box(cx - w, sy, cx + w, sy + 3))], '#20362c', '#0c1512' if 3 < zz - 14 < top - 17 else '#18453b'])
landmarks.append(dict(n='Spartan Stadium', layers=L, r=rings(Polygon(outer.exterior, [inner.exterior])), h=20))
field = dict(x=round(cx, 1), y=round(cy, 1), ring=rings(inner)[0])

g = custom['John W. Beaumont Memorial Tower']
rect = g.minimum_rotated_rectangle
c = list(rect.exterior.coords)
ang = math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])
bx, by = g.centroid.x, g.centroid.y
def rbox(ox, oy, hw, hh):
    ca, sa = math.cos(ang), math.sin(ang)
    return Polygon([(bx + (ox + dx) * ca - (oy + dy) * sa, by + (ox + dx) * sa + (oy + dy) * ca)
                    for dx, dy in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh))])
L, dz = [], .3
corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
brick, brick2, lime = '#94503c', '#87442f', '#dccfb2'
for k in range(int(31.7 / dz)):
    zz = round(k * dz, 2)
    if zz < 24.5:
        s = 3.3 - .012 * zz
        shp = [rbox(0, 0, s, s)] + [rbox(a * s, b * s, .85, .85) for a, b in corners]
        edge = lime if zz < 1.2 or 12 < zz < 12.5 or 23.4 < zz else (brick if k % 2 else brick2)
        if 14 < zz < 22.5:      # tall belfry openings: solid corners, dark louvred core
            L.append([zz, [rings(rbox(0, 0, s - .7, s - .7))], '#2a2624', '#2a2624'])
            shp = [rbox(a * (s - .7), b * (s - .7), 1.35, 1.35) for a, b in corners] + \
                  [rbox(a * (s - .35), b * (s - .35), .28, .28) for a, b in ((0, -1), (0, 1), (1, 0), (-1, 0))]
        L.append([zz, [rings(p) for p in polys(unary_union(shp))], lime if zz > 23 else edge, edge])
    else:
        r = 3.0 - (zz - 24.5) * .42
        if r > .15: L.append([zz, [rings(rbox(0, 0, r, r))], '#6f7f78', '#5f6f69'])
        q = .8 - (zz - 24.5) * .2       # corner pinnacles
        if q > .1: L.append([zz, [rings(rbox(a * 3, b * 3, q, q)) for a, b in corners], lime, lime])
landmarks.append(dict(n='Beaumont Tower', layers=L, r=rings(rbox(0, 0, 4, 4)), h=26))

def pt(i):
    e = next(e for e in extras if e['id'] == i); return xy(e.get('center', e))
def ngon(x, y, r, n=16, sx=1, sy=1, a0=0):
    return Polygon([(x + r * sx * math.cos(a0 + 2 * math.pi * k / n), y + r * sy * math.sin(a0 + 2 * math.pi * k / n)) for k in range(n)])
# Sparty: pedestal, legs, torso, shoulders, helmet with crest, a bit larger than life so it reads
sx, sy = pt(280887439)
L = []
for k in range(40):
    zz = round(k * .15, 2)
    if zz < 1.9: shp, col = [box(sx - 1.5, sy - 1.5, sx + 1.5, sy + 1.5)], '#b9ab95'
    elif zz < 3.2: shp, col = [ngon(sx - .32, sy, .27), ngon(sx + .32, sy + .2, .27)], '#7c6a4c'
    elif zz < 4.6: shp, col = [ngon(sx, sy, .42 + (zz - 3.2) * .16, 12, 1.25, .8), ngon(sx + .95, sy, .2), ngon(sx - .95, sy - .1, .2)], '#8a7654'
    elif zz < 4.9: shp, col = [ngon(sx, sy, .2)], '#7c6a4c'
    elif zz < 5.5: shp, col = [ngon(sx, sy, .34)], '#93805c'
    else: shp, col = [box(sx - .1, sy - .55, sx + .1, sy + .45)], '#a08c66'
    L.append([zz, [rings(p) for p in shp], col, col])
landmarks.append(dict(n='The Spartan statue', layers=L, r=rings(box(sx - 1.5, sy - 1.5, sx + 1.5, sy + 1.5)), h=3))
# The Rock: repainted constantly, here in green with a white band
rx, ry = pt(285617568)
L = [[round(k * .15, 2), [rings(ngon(rx, ry, 1.9 * math.sqrt(max(.02, 1 - (k / 13) ** 2.4)), 9, 1.15, .85, .3))],
      '#1f6b50', '#f2f2ea' if 5 <= k <= 7 else '#18453b'] for k in range(13)]
landmarks.append(dict(n='The Rock', layers=L, r=rings(ngon(rx, ry, 1.9, 9, 1.15, .85, .3)), h=2))
for i, hh in ((6433295155, 60), (8846564674, 60)):      # power plant stacks (height is an estimate)
    px, py = pt(i)
    L = [[round(k * .6, 2), [rings(ngon(px, py, 3.2 - k * .012, 14))], '#3a3a3a', '#d8d4cc' if (k // 8) % 2 or k < 70 else '#a33a2e'] for k in range(int(hh / .6))]
    landmarks.append(dict(n='', layers=L, r=rings(ngon(px, py, 3.2, 10)), h=hh))
wx, wy = pt(1059311701)
L = []
for k in range(80):
    zz = k * .5
    r = 1.6 if zz < 26 else 1.6 + 7 * math.sin(math.pi * min(1, (zz - 26) / 14)) ** .6
    L.append([zz, [rings(ngon(wx, wy, r, 18))], '#e8ece9', '#e8ece9' if not 31 < zz < 34 else '#18453b'])
landmarks.append(dict(n='Water tower', layers=L, r=rings(ngon(wx, wy, 2, 10)), h=38))

# ---- Lansing and Okemos. Shapes are modelled by eye, heights are squeezed like the towers above.
cap = find0('Michigan State Capitol'); cap['k'] = 'capitol'; cap['roof'] = []; cap['h'] = 20; m = poly0(cap); cx_, cy_ = m.centroid.x, m.centroid.y; cap['n'] = ''
CREAM, CREAM2, SHADE, IRON = '#f1ead9', '#d9d0ba', '#3a3d55', '#c9cfdb'
L = []
def columns(R, n, w): return [rings(ngon(cx_ + R * math.cos(a * 2 * math.pi / n), cy_ + R * math.sin(a * 2 * math.pi / n), w, 6)) for a in range(n)]
for k in range(int(46 / .25)):
    z = k * .25; zz = round(20 + z, 2)
    if z < 3: L.append([zz, [rings(box(cx_ - 13, cy_ - 13, cx_ + 13, cy_ + 13))], CREAM, CREAM2 if z < 2.4 else CREAM])                       # square base
    elif z < 20:                                                                                                                              # two tall rings of columns
        up = z - 3; low = up < 9; R = 9.2 if low else 7.6; t = up if low else up - 9; H = 9 if low else 8
        if t < 1 or t > H - 1.2: L.append([zz, [rings(ngon(cx_, cy_, R + (1 if t > H - .6 or t < .5 else .5), 32))], CREAM, CREAM])
        else: lit = 2 < t < H - 2.4; L.append([zz, [rings(ngon(cx_, cy_, R - 2, 32))], SHADE, '#ffcf7a' if lit else SHADE, int(lit)]); L.append([zz, columns(R, 14, .75), CREAM, CREAM])
    elif z < 30.5: q = (z - 20) / 10.5; L.append([zz, [rings(ngon(cx_, cy_, 7.3 * math.sqrt(max(.05, 1 - (q * .96) ** 2)), 28))], IRON, IRON if k % 3 else CREAM2])
    elif z < 36.5: lit = 31.5 < z < 35.5; L.append([zz, [rings(ngon(cx_, cy_, 1.5 if lit else 2.1, 12))], CREAM, '#ffd890' if lit else CREAM, int(lit)])      # lit lantern
    elif z < 39.5: L.append([zz, [rings(ngon(cx_, cy_, 1.7 * (1 - (z - 36.5) / 3.4), 10))], IRON, IRON])
    else: L.append([zz, [rings(ngon(cx_, cy_, .25, 6))], CREAM, CREAM])
landmarks.append(dict(n='Michigan State Capitol', layers=L, r=cap['r'], h=46, ghost=1, glow=[38, .42, .34, .22]))
bo = find0('Boji Tower'); m = poly0(bo); bo['n'] = ''; L = []; z = bo['h']; rect = m.minimum_rotated_rectangle
for inset, rise in ((5, 6), (9, 5), (12, 4)):
    q = rect.buffer(-inset, join_style=2)
    if q.is_empty: break
    for k in range(int(rise / .25)): L.append([round(z + k * .25, 2), [rings(q)], '#c8b8a0', '#b08a70' if k % 4 else '#e4d6bc'])
    z += rise
for k in range(36): L.append([round(z + k * .25, 2), [rings(ngon(m.centroid.x, m.centroid.y, 1.1 - k * .026, 8))], '#ff5a4a' if k > 30 else '#9aa2b8', '#ff5a4a' if k > 30 else '#9aa2b8', 1 if k > 30 else 0])
landmarks.append(dict(n='Boji Tower', layers=L, r=bo['r'], h=round(z + 9), ghost=1, glow=[16, .5, .3, .25]))
st = find0('Otto E. Eckert Station'); st['n'] = ''; eck = [xy(e) for e in els if e['type'] == 'node' and e['id'] in (4462521270, 4462521271, 4462521272)]
for b in [b for b in buildings if b['a'] < 700 and any(poly0(b).buffer(3).contains(Point(q)) for q in eck)]: buildings.remove(b)          # OSM's own chimney outlines
L = []
for k in range(118): L.append([round(k * .6, 2), [rings(ngon(px, py, 4.6 - k * .016, 14)) for px, py in eck], '#3a3a3a', '#d9d4cc' if k < 100 or (k // 4) % 2 else '#c0463c'])
landmarks.append(dict(n='Eckert power station', layers=L, r=[r for px, py in eck for r in rings(ngon(px, py, 4.6, 12))], h=70))
bp = max(polys(ballpark), key=lambda p: p.area); L = []           # ballpark: green fence and six light towers
for k in range(8): L.append([k * .3, [rings(bp.difference(bp.buffer(-.8)))], '#1d5c49', '#1d5c49'])
ring_ = bp.buffer(-3).exterior; tw = [ring_.interpolate(i / 6, normalized=True) for i in range(6)]
for k in range(60): L.append([k * .4, [rings(box(q.x - .35, q.y - .35, q.x + .35, q.y + .35) if k < 52 else box(q.x - 2.6, q.y - .4, q.x + 2.6, q.y + .4)) for q in tw], '#eef4ff' if k >= 52 else '#8890a8', '#eef4ff' if k >= 52 else '#8890a8', int(k >= 52)])
landmarks.append(dict(n='Jackson Field', layers=L, r=[r for q in tw for r in rings(box(q.x - .4, q.y - .4, q.x + .4, q.y + .4))], h=24, glow=[75, .42, .46, .50], box=[round(v, 1) for v in bp.bounds]))
ck = next(e for e in els if 'Clock Tower' in e['tags'].get('name', '') and e['type'] != 'node'); m = geom(ck); m = m if m.geom_type == 'Polygon' else m.convex_hull; qx, qy = m.centroid.x, m.centroid.y; L = []
CLOCK = (sum(p['lat'] for p in ck['geometry']) / len(ck['geometry']), sum(p['lon'] for p in ck['geometry']) / len(ck['geometry']))
for k in range(56):
    z = k * .3; w = 2.1 if z < 13.5 else max(.15, 2.5 * (1 - (z - 13.5) / 3.4))
    L.append([round(z, 2), [rings(box(qx - w, qy - w, qx + w, qy + w))], '#8c4a37' if z < 13.5 else '#4f7a6c', '#fff2c8' if 10.2 < z < 12.6 else '#94503c' if z < 13.5 else '#4f7a6c', int(10.2 < z < 12.6)])
landmarks.append(dict(n='Meridian clock tower', layers=L, r=rings(box(qx - 2.1, qy - 2.1, qx + 2.1, qy + 2.1)), h=14, glow=[12, .4, .3, .2]))

# ----------------------------------------------------------------- trees
solid = unary_union([Polygon(b['r'][0][i:i + 2] for i in range(0, len(b['r'][0]), 2)).buffer(0) for b in buildings])
blocked = unary_union([solid.buffer(1.5), roads_u.buffer(1.2), outer.buffer(2)])
pb = prep(blocked)
paved = prep(unary_union([Polygon([a[1][0][i:i + 2] for i in range(0, len(a[1][0]), 2)]).buffer(0) for a in areas if a[0].split(':')[0] in ('parking', 'water', 'pitch', 'track')]))
trees = []
for e in els:
    t = e.get('tags', {})
    if t.get('natural') == 'tree' and e['type'] == 'node':
        x, y = xy(e)
        con = t.get('leaf_type') == 'needleleaved' or t.get('leaf_cycle') == 'evergreen'
        trees.append([round(x, 1), round(y, 1), 1 if con else 0, round(random.uniform(.8, 1.25), 2)])
mapped = len(trees)
for w in woods:
    a, b, c_, d = w.bounds; pw = prep(w)
    for _ in range(int((c_ - a) * (d - b) / 75)):
        x, y = random.uniform(a, c_), random.uniform(b, d); q = Point(x, y)
        if pw.contains(q) and not pb.intersects(q): trees.append([round(x, 1), round(y, 1), int(random.random() < .15), round(random.uniform(.8, 1.4), 2)])
for b in buildings:        # yard trees near houses (not mapped in OSM)
    if b.get('was', b['s']) == HOUSE and b['a'] > 60:
        for _ in range(2):
            a, r = random.uniform(0, 6.283), random.uniform(9, 16)
            x, y = b['r'][0][0] + r * math.cos(a), b['r'][0][1] + r * math.sin(a); q = Point(x, y)
            if not pb.intersects(q) and not paved.intersects(q): trees.append([round(x, 1), round(y, 1), int(random.random() < .2), round(random.uniform(.7, 1.2), 2)])

# ------------------------------------------------- streets under buildings
# Skywalks and building passages: lift the building off the street so you can drive under it
drv = [LineString([r[5][i:i + 2] for i in range(0, len(r[5]), 2)]) for r in roads if r[0] > 0]
tree = STRtree(drv); lifted = 0
for b in buildings:
    if b['open']: continue
    p = Polygon([b['r'][0][i:i + 2] for i in range(0, len(b['r'][0]), 2)]).buffer(-.5)
    if any(drv[j].intersects(p) for j in tree.query(p)): b['open'] = 1; b['h'] = max(b['h'], 7); lifted += 1
print(lifted, 'buildings lifted over a street')

# --------------------------------------------------- starting places
def find(n): return next(b for b in buildings if n in b['n'])
def spot(label, x, y, rad=20, h=6): return dict(l=label, x=round(x, 1), y=round(y, 1), rad=round(rad), h=round(h, 1))
def of(label, n, big=None):
    for l in landmarks:
        if n in l['n']: q = l; break
    else: q = find(n)
    f = sum(q['r'], []); X, Y = f[::2], f[1::2]; return spot(label, (min(X) + max(X)) / 2, (min(Y) + max(Y)) / 2, math.hypot(max(X) - min(X), max(Y) - min(Y)) / 2 + 2, q['h'])
def ll(label, lat, lon): return spot(label, *xy({'lat': lat, 'lon': lon}))
LAKE = [ll('Lake Lansing', 42.7548, -84.4069)]
places = [['Campus', [of('Spartan Stadium', 'Spartan Stadium'), of('Beaumont Tower', 'Beaumont Tower'), of('The Spartan statue', 'The Spartan statue'), of('The Rock on Farm Lane', 'The Rock'),
            of('Breslin Center', 'Breslin'), of('MSU Union and Grand River', 'MSU Union'), of('Broad Art Museum', 'Broad Art'), of('Wells Hall', 'Wells Hall'), of('Main Library', 'Main Library'),
            of('Brody Hall', 'Brody Hall'), of('Hubbard Hall', 'Hubbard Hall'), of('Wharton Center', 'Wharton')]],
          ['Lansing', [of('Michigan State Capitol', 'Michigan State Capitol'), of('Boji Tower', 'Boji Tower'), of('Jackson Field', 'Jackson Field'), ll('Old Town', 42.7474, -84.5485), ll('REO Town', 42.7212, -84.5526),
            of('Eckert power station', 'Eckert'), ll('Potter Park Zoo', 42.7183, -84.5279), ll('Frandor', 42.7357, -84.5117)]],
          ['Okemos', [of('Meridian Mall', 'Meridian Mall'), ll('Downtown Okemos', 42.7222, -84.4275), ll('Meridian clock tower', *CLOCK)]],
          ['Haslett', LAKE]]

# --------------------------------------------------- write the files
def nodes(k, v): return [[round(c, 1) for c in xy(e)] for e in els if e['type'] == 'node' and e['tags'].get(k) == v and WORLD.contains(Point(*xy(e)))]
lamps, hydrants, signals = nodes('highway', 'street_lamp'), nodes('emergency', 'fire_hydrant'), nodes('highway', 'traffic_signals')
bx0, by0, bx1, by1 = WORLD.bounds
I0, I1, J0, J1 = math.floor(bx0 / SZ), math.floor(bx1 / SZ), math.floor(by0 / SZ), math.floor(by1 / SZ)
sec = {(i, j): dict(p=[], a=[], b=[], x=[], m=[], t=[], l=[], y=[], k=[]) for i in range(I0, I1 + 1) for j in range(J0, J1 + 1)}
at = lambda x, y: (min(I1, max(I0, math.floor(x / SZ))), min(J1, max(J0, math.floor(y / SZ))))
def dm(v, o):        # whole decimetres from the sector corner; lists of x, y, x, y
    return [round((c - o[k % 2]) * 10) for k, c in enumerate(v)]
def span(f, pad):
    X, Y = f[::2], f[1::2]
    for i in range(max(I0, math.floor((min(X) - pad) / SZ)), min(I1, math.floor((max(X) + pad) / SZ)) + 1):
        for j in range(max(J0, math.floor((min(Y) - pad) / SZ)), min(J1, math.floor((max(Y) + pad) / SZ)) + 1): yield i, j
org = lambda k: (k[0] * SZ, k[1] * SZ)
def poly_of(rs): return Polygon([rs[0][i:i + 2] for i in range(0, len(rs[0]), 2)], [[r[i:i + 2] for i in range(0, len(r), 2)] for r in rs[1:]]).buffer(0)
def longest(f):      # which way a parking lot runs
    P = [f[i:i + 2] for i in range(0, len(f), 2)]; a, b = max(((P[i - 1], P[i]) for i in range(len(P))), key=lambda e: math.dist(*e)); return round(math.atan2(b[1] - a[1], b[0] - a[0]), 4)
for p in paths:
    L = LineString([p[2][i:i + 2] for i in range(0, len(p[2]), 2)])
    for k in span(p[2], 4):
        o = org(k)
        if L.intersects(box(o[0] - 4, o[1] - 4, o[0] + SZ + 4, o[1] + SZ + 4)): sec[k]['p'].append([p[0], p[1], dm(p[2], o)])
for kind, rs in areas:
    if kind in ('grass', 'farm'): continue           # the same snow as everything else
    ang = longest(rs[0]) if kind == 'parking' else 0
    for k in span(rs[0], 8):
        o = org(k); b = box(o[0] - 8, o[1] - 8, o[0] + SZ + 8, o[1] + SZ + 8)
        if kind == 'rail': sec[k]['a'].append([kind, [dm(rs[0], o)], 0]); continue
        for q in polys(poly_of(rs).intersection(b)):
            if q.area > 3: sec[k]['a'].append([kind, [dm(r, o) for r in rings(q)], ang])
def pack(b, o): return dict(**(dict(u=b['u']) if b.get('u') else {}), **(dict(i=[[i, *dm([x, y], o)] for i, x, y in b['i'][:24]]) if b.get('i') else {}), n=b['n'], h=b['h'], s=b['s'], c=b['c'], r=[dm(r, o) for r in b['r']], f=[[L[0], [[dm(r, o) for r in p] for p in L[1]]] for L in b['roof']], t=b['pit'], o=b['open'], a=b['a'], k=b['k'])
big = []
for b in buildings:
    f = b['r'][0]; cx, cy = (min(f[::2]) + max(f[::2])) / 2, (min(f[1::2]) + max(f[1::2])) / 2; k = at(cx, cy); sec[k]['b'].append(pack(b, org(k)))
    for q in span(f, 4):
        if q != k: sec[q]['x'].append([dm(f, org(q)), b['open']])
    if b['a'] > 350: big.append([1 if b['n'] else 0, [round(c) for c in flat(list(poly_of(b['r'][:1]).minimum_rotated_rectangle.exterior.coords)[:4])]])
for l in landmarks:
    f = sum(l['r'], []); k = at((min(f[::2]) + max(f[::2])) / 2, (min(f[1::2]) + max(f[1::2])) / 2); o = org(k)
    sec[k]['m'].append(dict(n=l['n'], h=l['h'], r=[dm(r, o) for r in l['r']], g=l.get('glow'), d=l.get('ghost', 0), v=[[L[0], [[dm(r, o) for r in p] for p in L[1]], L[2], L[3], *L[4:]] for L in l['layers']]))
for x, y, con, sc in trees:
    if not WORLD.contains(Point(x, y)): continue
    k = at(x, y); sec[k]['t'] += [*dm([x, y], org(k)), con, round(sc * 100)]
racks = []
for e in els:                                        # bicycle racks
    if e.get('tags', {}).get('amenity') != 'bicycle_parking': continue
    c = xy(e) if e['type'] == 'node' else (lambda g: (g.centroid.x, g.centroid.y) if g is not None and not g.is_empty else None)(geom(e))
    if c and WORLD.contains(Point(c)): racks.append(c)
for src, d in ((lamps, 'l'), (hydrants, 'y'), (racks, 'k')):
    for q in src: k = at(*q); sec[k][d] += dm(q, org(k))
out = ROOT / 'data/s'; out.mkdir(exist_ok=True)
for f in out.glob('*.js'): f.unlink()
NOTE = '// Map data (c) OpenStreetMap contributors, ODbL. Generated by tools/build_map.py\n'
sizes = []
for (i, j), d in sec.items():
    t = NOTE + f"MAP.take('{i}_{j}'," + json.dumps(d, separators=(',', ':'), ensure_ascii=False) + ');\n'
    (out / f'{i}_{j}.js').write_text(t, encoding='utf8'); sizes.append(len(t))
water = [[flat(r.coords)[:-2] for r in [q.exterior, *q.interiors]] for k, rs in areas if k == 'water' for q in polys(poly_of(rs).simplify(2)) if q.area > 300]
turf = max((poly_of(rs) for k, rs in areas if k == 'turf'), key=lambda p: p.area)
home = min(turf.exterior.coords, key=lambda p: p[1]); diamond = [round((turf.bounds[0] + turf.bounds[2]) / 2, 1), round(home[1] + 15, 1)]      # home plate, by eye from the field's shape
main = dict(size=SZ, grid=[I0, J0, I1, J1], signals=signals, bounds=[round(v, 1) for v in WORLD.bounds], names=names, roads=roads, spans=spans, water=water, big=big, places=places, field=field, diamond=diamond, under=railroad.under(els, xy, WORLD.bounds), tracks=railroad.tracks(els, xy, WORLD.bounds))
railroad.widen(roads, names, main['under'])
t = json.dumps(main, separators=(',', ':'), ensure_ascii=False)
(ROOT / 'data/main.js').write_text(NOTE + 'window.MAP=' + t + ';\n', encoding='utf8')
print(len(t) // 1024, 'KB main,', len(sizes), 'sectors,', sum(sizes) // 1024, 'KB, largest', max(sizes) // 1024, 'KB')
print(len(roads), 'roads', len(buildings), 'buildings', mapped, 'mapped trees', len(trees), 'total trees')
