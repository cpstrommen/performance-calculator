"""Record normalized application defaults without relabeling modeled inputs as published."""
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
path=ROOT/'data/catalog.json'
catalog=json.loads(path.read_text())
models=json.loads((ROOT/'data/models.json').read_text())
extensions={x['id']:x for x in json.loads((ROOT/'data/airframe-extensions.json').read_text())}
ids=set(extensions)
prefix='AERFEC-MODEL-'
catalog['records']=[r for r in catalog['records'] if not r['id'].startswith(prefix)]
fields={'wingAreaM2':('Wing area','m²'),'spanM':('Wingspan','m'),'maxMassKg':('Maximum reference mass','kg'),'exampleEmptyMassKg':('Example empty mass','kg'),'fuelCapacityM3':('Tank reference','m³'),'cd0Default':('Parasite drag coefficient',''),'defaultPropellerId':('Reference propeller',''),'engineId':('Reference engine',''),'fuelArmM':('Fuel arm','m'),'stations':('Loading station arms',''),'cgEnvelope':('CG reference envelope',''),'reference':('Cruise fitting reference',''),'climbReference':('Climb fitting reference','')}
for a in models['aircraft']:
 if a['id'] not in ids:continue
 for key,(point,unit) in fields.items():
  value=a.get(key)
  if value is None:continue
  if isinstance(value,(list,dict)):value='Multiple'
  elif isinstance(value,(int,float)):value=f'{value:.6g} {unit}'.strip()
  if key=='cd0Default':method='Drag-class model coefficient; no source cruise calibration for this added profile.'
  elif key in ['stations','fuelArmM','cgEnvelope']:
   method='Digitized Van’s W&B quick reference.' if a['loadingBasis']=='published' else 'Mean chord S/span; CG band 15–35%, front seats 23–25%, rear 85%, baggage 110%, fuel 25% of chord. A coordinate model, not a manufacturer loading envelope.'
  elif key=='reference':method='RV-3 brochure: 8000 ft, 1100 lb, 75% of 150 hp, 196 mph. Stock generic propeller thrust fits CD0; 65% / 176 mph is held out.'
  elif key=='climbReference':method='RV-3 brochure 2050 ft/min at 1100 lb. Sea-level ISA assumed; separate effective climb factor fitted.'
  elif key=='exampleEmptyMassKg':method='Representative empty-mass input from brochure/example or class comparison; actual weighing record can override it.'
  else:method='Normalized reference configuration; original units and scope retained in airframe-extensions.json. Source-specific values remain separately identified in the research observations.'
  basis=extensions[a['id']].get('dataBasis','')
  scope=extensions[a['id']].get('dataScope','')
  method=' '.join(x for x in [basis,scope,method] if x)
  catalog['records'].append(dict(id=prefix+a['id']+'-'+key,section='Application model defaults',subject=a['name'],point=point,value=str(value),sources=a['sources'],locator='data/airframe-extensions.json / scripts/build_models.py',status='Calculated',note=method))
# Additional McCauley family references added after the main propeller acquisition pass.
for p in json.loads((ROOT/'data/propellers.json').read_text()):
 rid='AERFEC-PROP-'+p['id']
 if any(r['id']==rid for r in catalog['records']):continue
 catalog['records'].append(dict(id=rid,section='Propellers',subject=p['name'],point='Propeller geometry / control reference',value=f"{p['blades']} blades; {p['diameterM']/.0254:g} in; {p['control']}",sources=p['sources'],locator='Type certificate propeller table',status='Calculated',note='Listed hub/blade diameter and control; generic chord, section polar and pitch-stop defaults.'))
# PT6 controls/torque are explicit defaults, distinguished from the source rating.
catalog['records']=[r for r in catalog['records'] if not r['id'].startswith('AERFEC-PT6-')]
for e in models['engines']:
 if not e['id'].startswith('pt6'):continue
 for key,point,unit,method in [
  ('defaultPropRPM','Default governed output-shaft RPM','rpm','2000 RPM for -27/-34; 1900 for -112. Cruise control choice below or at the source-rated output-shaft RPM, not gas-generator RPM.'),
  ('defaultPowerFraction','Default requested power fraction','','65% of selected engine rating; resets previous engine control/objective inputs.'),
  ('preferredPropellerId','Default propeller reference','','96-inch four-blade Hartzell PC-6/-27 application used as the generic PT6 reference. No documented -34/-112 pairing or installation approval inferred.'),
  ('maxShaftTorqueNm','Reference output-shaft torque ceiling','N m','Rated continuous shaft power divided by rated output angular speed. Derived ceiling, not a manufacturer off-design torque curve.'),
 ]:
  value=e[key]
  catalog['records'].append(dict(id='AERFEC-PT6-'+e['id']+'-'+key,section='Application model defaults',subject=e['name'],point=point,value=f'{value:.6g} {unit}'.strip() if isinstance(value,(int,float)) else value,sources=e['sources']+(['HARTZELL_PC6'] if key=='preferredPropellerId' else []),locator='scripts/build_models.py; PT6 TCDS output-shaft ratings',status='Calculated',note=method))
catalog['records']=[r for r in catalog['records'] if not r['id'].startswith('AERFEC-ENGINE-')]
engine_inputs={x['id']:x for x in json.loads((ROOT/'data/engine-extensions.json').read_text())}
for e in models['engines']:
 if e['id'] not in engine_inputs:continue
 for key,label,unit in [('ratedPowerW','Engine reference shaft rating','W'),('ratedRPM','Reference shaft RPM','rpm'),('criticalAltitudeM','Power-curve critical-altitude parameter','m'),('reductionRatio','Shaft / propeller reduction ratio',''),('defaultBSFC','Default fuel coefficient','lb/(hp h)'),('fuelDensityKgM3','Default fuel density','kg/m³'),('turboNormalizer','RAJAY continuous operating bands','')]:
  if key not in e:continue
  value=e[key]
  display='Multiple' if isinstance(value,dict) else f'{value:.6g} {unit}'.strip()
  method=e.get('notes','')+' Reference rating/shaft speed is scoped by the linked engine or installed-aircraft reference. Fuel coefficients, generic torque and density-lapse curves are explicit model defaults; no full operating map is claimed.'
  if key=='turboNormalizer':method+=' AFMS SA1411WE: turbo off below 3500 ft; 27 inHg / 2500 RPM through 20000 ft, then 25 inHg / 2500 RPM through 25000 ft. Shaft power uses MAP×RPM scaled from 200 hp / 29.92 inHg / 2700 RPM. The 28.5 inHg / 2700 RPM takeoff limit is three minutes, not continuous.'
  catalog['records'].append(dict(id='AERFEC-ENGINE-'+e['id']+'-'+key,section='Application model defaults',subject=e['name'],point=label,value=display,sources=e['sources'],locator='data/engine-extensions.json / scripts/build_models.py',status='Calculated',note=method.strip()))
for r in catalog['records']:
 if r['id'].startswith('AERFEC-PROP-'):
  p=next((p for p in json.loads((ROOT/'data/propellers.json').read_text()) if r['id']=='AERFEC-PROP-'+p['id']),None)
  if p and p.get('notes'):r['note']=p['notes']+' Generic chord, section polar and governor/pitch-stop defaults are not measured manufacturer maps.'
 if r['id'].startswith('AERFEC-PROP-hartzell-pt6-'):
  r['locator']='Hartzell PC-6 product page, Specifications / Replaces'
  r['note']='Manufacturer blade count, diameter and PT6A-20/-27 application. Chord/section polar and pitch/governor settings remain generic model defaults.'
generated=[r for r in catalog['records'] if r['id'].startswith('AERFEC-')]
catalog['records']=[r for r in catalog['records'] if not r['id'].startswith('AERFEC-')]+sorted(generated,key=lambda r:r['id'])
path.write_text(json.dumps(catalog,indent=2,ensure_ascii=False)+'\n')
print(f'Registered {len(ids)} added airframe profiles with explicit default methods.')
