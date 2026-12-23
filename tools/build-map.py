"""Turns an Overpass (OpenStreetMap) JSON dump into src/campus.json.
usage: python -I tools/build-map.py osm.json src/campus.json
Coordinates: metres, x = east, z = south, origin 36.7125N 3.18E."""
import json,sys,re
src,dst=sys.argv[1:3]
E=json.load(open(src))['elements']
def P(g):
    o=[]
    for p in g:
        q=(round((p['lon']-3.18)*89250,1),round(-(p['lat']-36.7125)*111000,1))
        if not o or o[-1]!=q:o.append(q)
    return o
flat=lambda p:[c for q in p for c in q]
def area(p): return sum(p[i][0]*p[(i+1)%len(p)][1]-p[(i+1)%len(p)][0]*p[i][1] for i in range(len(p)))/2
def cen(p): return sum(a for a,_ in p)/len(p),sum(b for _,b in p)/len(p)
X0,X1,Z0,Z1=-900,980,-1060,850
W={'motorway':14,'trunk':14,'primary':10,'secondary':9,'tertiary':8,'residential':6.5,'unclassified':6.5,'service':5.5,'living_street':6,'primary_link':6,'secondary_link':6,'trunk_link':7,'motorway_link':7,'tertiary_link':6,'track':4,'pedestrian':5,'footway':2.6,'path':2.2,'steps':2.6,'cycleway':2.4,'corridor':2.4}
out=dict(buildings=[],roofs=[],amphis=[],roads=[],areas=[],rails=[],benches=[],bounds=[])
def ring(p):
    if p[0]==p[-1]:p=p[:-1]
    return p[::-1] if area(p)<0 else p
for e in E:
    if e['type']=='node':continue
    t=e.get('tags',{});gs=[]
    if e.get('geometry'):gs=[e['geometry']]
    elif e['type']=='relation':gs=[m['geometry'] for m in e.get('members',[]) if m.get('role')!='inner' and m.get('geometry')]
    for g in gs:
        g=[p for p in g if p]
        p=P(g)
        if len(p)<2:continue
        cx,cz=cen(p)
        if t.get('highway') and t.get('area')!='yes':
            if t['highway'] not in W or not any(X0<a<X1 and Z0<b<Z1 for a,b in p):continue
            k=t['highway'];foot=k in('footway','path','steps','cycleway','pedestrian','corridor')
            out['roads'].append(dict(p=flat(p),w=W[k],k='f' if foot else ('m' if W[k]>=8 else 's'),o=1 if t.get('oneway')=='yes' else 0));continue
        if t.get('railway') in('tram','rail') :
            out['rails'].append(dict(p=flat(p),k=t['railway']));continue
        nm=t.get('name','')
        if t.get('amenity')=='university' and len(p)>50: out['bounds']=flat(ring(p));continue
        if not(X0<cx<X1 and Z0<cz<Z1) or len(p)<4:continue
        p=ring(p)
        if len(p)<3:continue
        a=abs(area(p));b=t.get('building')
        m=re.match(r'Amphith..tre ([A-Z])$',nm)
        if m: out['amphis'].append(dict(l=m[1],p=flat(p)))
        elif b=='roof' or t.get('amenity')=='shelter': out['roofs'].append(dict(p=flat(p),n=nm))
        elif t.get('amenity')=='bench': out['benches'].append([round(cx,1),round(cz,1)])
        elif b:
            if nm.startswith('futur'):continue
            campus=b in('university','college') or 'Facult' in nm or nm in('Rectorat','Auditorium','Salle omnisport')
            k='fac' if campus else 'ind' if b in('industrial','warehouse','commercial') else 'res'
            if nm=='Auditorium':k='aud'
            elif 'uvette' in nm or t.get('amenity')=='fast_food':k='buv'
            elif 'prière' in nm or t.get('amenity')=='place_of_worship':k='mosq'
            elif 'Bibl' in nm and campus:k='lib'
            elif nm=='Rectorat':k='rec'
            lv=t.get('building:levels');h=0
            try:h=round(float(lv)*3.1+.6,1)
            except:pass
            if not h:
                h={'fac':10.8 if a>900 else 7,'aud':8,'buv':3.4,'mosq':7,'lib':11,'rec':17.5,'ind':9}.get(k) or (4 if a<60 else 7+(int(abs(cx*7+cz*3))%3)*3 if a<260 else 16)
            out['buildings'].append(dict(p=flat(p),h=h,k=k,**({'n':nm} if nm and re.search('[a-z]',nm) else {})))
        elif t.get('amenity')=='parking':out['areas'].append(dict(p=flat(p),k='parking'))
        elif t.get('leisure') in('pitch','garden','park','track'):out['areas'].append(dict(p=flat(p),k=t['leisure']+(':'+t['sport'] if t.get('sport') in('basketball','soccer') else '')))
json.dump(out,open(dst,'w'),separators=(',',':'),ensure_ascii=False)
print({k:len(v) for k,v in out.items()},sorted(a['l'] for a in out['amphis']))
from collections import Counter
print(Counter(b['k'] for b in out['buildings']))
for r in out['rails'][:4]:print(r['k'],len(r['p'])//2,r['p'][:4])
print([(b['n'],b['k'],b['h']) for b in out['buildings'] if b['k'] not in('res','ind') and 'n' in b])
