"""Normalize explicitly scoped reference profiles; retain source units in this file.

No missing aircraft-specific weights/positions or operating limits are invented here.
The initial empty CG is a scenario example, not an observed aircraft record.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FT, IN, LB, GAL, MPH, KT, HP = .3048, .0254, .45359237, .003785411784, 1609.344/3600, 1852/3600, 745.6998715822702


def engine(id, name, hp, kind, sources, kg=None, notes=""):
    return dict(id=id, name=name, ratedPowerW=hp*HP, kind=kind, sources=sources, dryMassKg=kg, notes=notes)


engines = [
    engine('io360-a1a', 'Lycoming IO-360-A1A · 200 hp', 200, 'na', ['MOONEY_TCDS', 'LYCOMING_360']),
    engine('o360-a1a', 'Lycoming O-360-A1A · 180 hp', 180, 'na', ['MOONEY_TCDS', 'LYCOMING_360']),
    engine('o320-b2b', 'Lycoming O-320-B2B · 160 hp', 160, 'na', ['LYCOMING_320'], kg=278*LB),
    engine('io360-l2a', 'Lycoming IO-360-L2A · 172S 180-hp rating', 180, 'na', ['CESSNA_172_TCDS']),
    engine('io540-reference', 'Lycoming IO-540 · RV-10 260-hp reference', 260, 'na', ['RV10_BROCHURE'], notes='Brochure reference; exact engine suffix must be confirmed for an installation.'),
    engine('io390-exp119', 'Lycoming IO-390-EXP119 · 215 hp', 215, 'na', ['RV14_EXP119']),
    engine('o200-a', 'Continental O-200-A · 100 hp', 100, 'na', ['CONTINENTAL_200_SHEET'], kg=98),
    engine('io360-cb', 'Continental IO-360-CB · 210 hp', 210, 'na', ['CONTINENTAL_360'], kg=151.8),
    engine('io520-d', 'Continental IO-520-D · 285-hp continuous', 285, 'na', ['CONTINENTAL_520_SHEET', 'CESSNA_185_TCDS'], kg=207.5),
    engine('tsio360-mb', 'Continental TSIO-360-MB · 210 hp', 210, 'turbo', ['CONTINENTAL_360'], kg=205.2),
    engine('rotax912s', 'Rotax 912 S · 69-kW continuous', 69000/HP, 'na', ['ROTAX_TCDS'], notes='69-kW continuous rating, not the 73.5-kW five-minute takeoff rating. Power/BSFC lapse is preliminary.'),
    engine('rotax912isc', 'Rotax 912 iSc Sport · 72-kW continuous', 72000/HP, 'na', ['ROTAX_TCDS']),
    engine('rotax914', 'Rotax 914 F/UL · 73.5-kW continuous', 73500/HP, 'turbo', ['ROTAX_914_OM']),
    engine('rotax915', 'Rotax 915 iSc · 99-kW continuous', 99000/HP, 'turbo', ['ROTAX_TCDS']),
    engine('rotax916', 'Rotax 916 iSc · 101-kW continuous', 101000/HP, 'turbo', ['ROTAX_TCDS']),
    engine('aerovee', 'AeroVee · 80-hp reference', 80, 'na', ['SONEX']),
    engine('jabiru2200', 'Jabiru GEN4 2200 · 80 hp', 80, 'na', ['JABIRU2200'], notes='Manufacturer ramp mass differs from bare dry mass.'),
    engine('jabiru3300', 'Jabiru GEN4 3300 · 120 hp', 120, 'na', ['JABIRU3300']),
    engine('ul350is', 'ULPower UL350iS · 130 hp', 130, 'na', ['UL350IS'], kg=66.1),
    engine('ul520is', 'ULPower UL520iS · 200 hp', 200, 'na', ['UL520IS'], kg=93.3),
    engine('pt6a27', 'Pratt & Whitney PT6A-27 · 680 shp', 680, 'turboprop', ['PT6_TCDS'], kg=142.88),
    engine('tpr150', 'Turbotech TP-R150 · 104-kW maximum', 104000/HP, 'turboprop', ['TPR150'], notes='Advertised maximum rating; continuous installation limits need confirmation.'),
    engine('tj100', 'PBS TJ100 · turbojet (research only)', 0, 'jet', ['PBS_TJ100'], kg=17.6, notes='Thrust engine; shaft-power and propeller modelling are unavailable.'),
]
engines += [
    engine('tsio520-d', 'Continental TSIO-520-D/DB · 285 hp', 285, 'turbo', ['TSIO520_TCDS'], kg=424*LB, notes='Basic dry engine excludes oil cooler and separate 25-lb turbocharger.'),
    engine('tsio550-c', 'Continental TSIO-550-C · 310 hp', 310, 'turbo', ['TSIO550_TCDS'], kg=237, notes='Minimum runnable mass includes turbochargers.'),
    engine('tsio550-g', 'Continental TSIO-550-G · 310 hp', 310, 'turbo', ['TSIO550_TCDS'], kg=251, notes='Minimum runnable mass includes turbochargers.'),
]
engine_extensions=json.loads((ROOT/'data/engine-extensions.json').read_text())
for x in engine_extensions:
    e=engine(x['id'],x['name']+' · '+f"{x['hp']:.0f} hp",x['hp'],x['kind'],x['sources'],notes=x.get('notes',''))
    engines.append(e)
for e in engines:
    e['category']='Electronic Ignition (Rotax et al)' if e['id'].startswith(('rotax','ul')) else 'Other' if e['id'] in ['aerovee','tj100'] else 'Turboprop' if e['kind']=='turboprop' else 'Opposed Turbo' if e['kind']=='turbo' else 'Opposed NA'
    e['defaultBSFC']=.65 if e['id'].startswith('pt6') else .48 if e['id']=='tpr150' else .46 if e['id'].startswith(('rotax','ul')) else .47
    e['fuelDensityKgM3']=800 if e['kind'] in ['turboprop','jet'] else 6*LB/GAL
    if e['kind']=='turboprop':
        e['flatRatingAltitudeM']=0
        e['lapseExponent']=.8
        e['fuelIdleFraction']=.12 if e['id'].startswith('pt6') else 0
    if e['id']=='tpr150':
        e['fuelReference']=dict(powerW=104000*.5,flowM3s=19*.001/3600)
    if e['id'] in ['tsio360-mb','rotax914','rotax915','rotax916']:
        e['criticalAltitudeM']={'tsio360-mb':22000,'rotax914':16000,'rotax915':15000,'rotax916':15000}[e['id']]*FT
    if e['id']=='tsio360-mb': e['sources'].append('TSIO360_TCDS')
    e['ratedRPM']=5500 if e['id'].startswith('rotax') else {'tsio550-c':2600,'o200-a':2750,'io360-cb':2800,'aerovee':3400,'jabiru2200':3300,'jabiru3300':3300,'ul350is':3300,'ul520is':3300,'pt6a27':2200}.get(e['id'],2700)
    e['reductionRatio']=2.43 if e['id'] in ['rotax912s','rotax912isc','rotax914'] else 2.54 if e['id'].startswith('rotax') else 1
    if e['id'] in ['tsio520-d','tsio550-c','tsio550-g']: e['criticalAltitudeM']={'tsio520-d':16000,'tsio550-c':18000,'tsio550-g':22000}[e['id']]*FT
    ext=next((x for x in engine_extensions if x['id']==e['id']),None)
    if ext:
        e['ratedRPM']=ext['rpm']
        for key in ['criticalAltitudeM','category','reductionRatio','defaultPropRPM','defaultPowerFraction','preferredPropellerId','defaultBSFC','fuelDensityKgM3','automaticFuelControl','turboNormalizer']:
            if key in ext:e[key]=ext[key]
    if e['id']=='rotax912af':e['reductionRatio']=2.27
    if e['id'].startswith('pt6'):
        e['preferredPropellerId']='hartzell-pt6-96'
        e['defaultPropRPM']=min(2000,e['ratedRPM'])
        e['defaultPowerFraction']=.65
        e['maxShaftTorqueNm']=e['ratedPowerW']/(2*3.141592653589793*e['ratedRPM']/60)

    if e['dryMassKg'] is None: del e['dryMassKg']


def station(id, name, arm, maximum=None, bounds=None):
    s=dict(id=id, name=name, armM=arm*IN)
    if maximum: s['maxKg']=maximum*LB
    if bounds: s.update(minArmM=bounds[0]*IN, maxArmM=bounds[1]*IN)
    return s


def profile(id, name, family, engine_id, area, span, gross, empty, fuel, fuel_arm, cg, stations, ref, sources, fuel_basis='capacity', gear_moment=0, vne=None, clean_stall=None, description=''):
    a=dict(id=id, name=name, family=family, description=description, engineId=engine_id,
        propeller='Published installation · constant-speed performance approximation', wingAreaM2=area*FT*FT, spanM=span*FT,
        maxMassKg=gross*LB, exampleEmptyMassKg=empty*LB, fuelCapacityM3=fuel*GAL, fuelBasis=fuel_basis,
        fuelArmM=fuel_arm*IN, stations=stations,
        cgEnvelope=[dict(massKg=m*LB, forwardM=f*IN, aftM=b*IN) for m,f,b in cg],
        datum='Manufacturer datum; see linked loading reference.', gearMomentKgM=gear_moment*LB*IN, sources=sources,
        notes=['Empty weight is a published example; empty CG is an illustrative scenario input.', 'Clean-flight drag is calibrated with the baseline propeller model and editable span efficiency.'])
    if ref:
        h,m,p,v,unit,src,locator=ref
        a['reference']=dict(altitudeM=h*FT,massKg=m*LB,powerFraction=p,tasMs=v*(KT if unit=='kt' else MPH),source=src,locator=locator)
    else:a['reference']=None
    if vne:a['vne']=dict(speedMs=vne[0]*(KT if vne[1]=='kt' else MPH),basis=vne[2],source=vne[3])
    if clean_stall:a['cleanStallCASMs']=clean_stall*KT
    return a


aircraft=[]
for model,empty,speed in [('RV-7',1114,206),('RV-7A',1130,204)]:
    sid=model.replace('-','')+'_WB'
    aircraft.append(profile(model.lower(),model,"Van's",'io360-a1a',121,25,1800,empty,42,80,[(0,78.7,86.82),(1800,78.7,86.82)],
        [station('pilot','Pilot',97.48),station('passenger','Passenger',97.48),station('baggage','Baggage',126.78,100)],
        (8000,1800,.75,speed,'mph','VANS_BROCHURE','Performance table, PDF p. 4'),['VANS_BROCHURE',sid],description='200-hp brochure reference · two seats'))
for model,empty,speed in [('RV-9',1043,188),('RV-9A',1071,186)]:
    sid=model.replace('-','')+'_WB'
    a=profile(model.lower(),model,"Van's",'o320-b2b',124,28,1750,empty,36,76.75,[(0,77.95,84.84),(1750,77.95,84.84)],
        [station('pilot','Pilot',92.7),station('passenger','Passenger',92.7),station('baggage','Baggage',122,100)],
        (8000,1750,.75,speed,'mph','VANS_BROCHURE','Performance table, PDF p. 4'),['VANS_BROCHURE',sid],description='160-hp fixed-pitch brochure reference')
    a['propeller']='Fixed pitch · installation performance approximation, no independent RPM control';aircraft.append(a)
aircraft.append(profile('rv-4','RV-4',"Van's",'o320-b2b',110,23,1500,906,32,70,[(0,68.7,77.4),(1500,68.7,77.4)],
    [station('pilot','Pilot',82.5),station('passenger','Passenger',107),station('baggage','Rear baggage',130,30)],
    (8000,1500,.75,192,'mph','VANS_BROCHURE','Performance table, PDF p. 4'),['VANS_BROCHURE','RV4_WB'],description='160-hp brochure reference · tandem seats'))
aircraft[-1]['propeller']='Fixed pitch · installation performance approximation, no independent RPM control'
aircraft.append(profile('rv-10','RV-10',"Van's",'io540-reference',148,31.75,2700,1600,60,108.9,[(0,107.84,116.24),(2700,107.84,116.24)],
    [station('pilot','Pilot',114.58),station('passenger','Front passenger',114.58),station('rear','Rear occupants',151.26),station('baggage','Baggage',173.5,100)],
    (8000,2700,.75,197,'mph','RV10_BROCHURE','Gross-weight performance, PDF p. 1'),['RV10_BROCHURE','RV10_WB'],description='260-hp gross-weight reference · four seats'))
aircraft.append(profile('rv-14a','RV-14A · EXP119',"Van's",'io390-exp119',126.1,27,2050,1240,50,81.97,[(0,82.08,88.24),(2050,82.08,88.24)],
    [station('pilot','Pilot',99.83),station('passenger','Passenger',99.83),station('baggage','Baggage',129.48,100)],
    (8000,2050,.75,203.8,'mph','RV14_EXP119','2020 gross-weight comparison'),['RV14_BROCHURE','RV14_EXP119','RV14A_WB'],description='215-hp EXP119 / revised installation benchmark'))
for model,empty,h,p,speed,mass,source,loc in [('M20C',1525,5000,133/180,168,2200,'MOONEY_C_POH','Figure 3A, printed p. 32'),('M20E',1600,2500,149/200,170,2575,'MOONEY_E_ORIGINAL','Figure 3, printed p. 37 / PDF p. 25')]:
    a=profile(model.lower(),'Mooney '+model,'Mooney','o360-a1a' if model=='M20C' else 'io360-a1a',166.93,35,2575,empty,52,48.4,[(0,42,49),(2100,42,49),(2575,46.5,49)],
        [station('pilot','Pilot',40.25,bounds=(36.5,44)),station('passenger','Front passenger',40.25,bounds=(36.5,44)),station('rear','Rear occupants',70 if model=='M20C' else 70.7),station('baggage','Main baggage',93,120),station('hatrack','Hat rack',114,10)],
        (h,mass,p,speed,'mph',source,loc),['MOONEY_TCDS','MOONEY_MAINTENANCE',source],fuel_basis='usable',gear_moment=588,vne=(189,'mph','CAS','MOONEY_TCDS'),description='1964–65 52-gallon reference' if model=='M20C' else '1966–67 Super 21 reference')
    a['datum']='Nose gear support-bolt centreline, fuselage station 0; confirm the selected manual.'
    a['notes'].append('Earlier serial airspeed limits used. Later models and modifications require separate profiles. Gear-up moment correction is +588 lb·in.')
    aircraft.append(a)
a=profile('c172s','Cessna 172S · NAV III','Cessna','io360-l2a',174,36+1/12,2550,1663,53,48,[(0,35,47.3),(1950,35,47.3),(2550,41,47.3)],
    [station('pilot','Pilot',40,bounds=(34,46)),station('passenger','Front passenger',40,bounds=(34,46)),station('rear','Rear occupants',73),station('baggage','Baggage area 1',95,120,bounds=(82,108))],
    (8000,2550,.61,112,'kt','CESSNA_172_POH','Figure 5-8, 8000 ft / 2500 rpm, standard temperature'),['CESSNA_172_TCDS','CESSNA_172_POH'],fuel_basis='usable',vne=(160,'kt','CAS','CESSNA_172_TCDS'),clean_stall=53,description='2005/2006 information-manual reference · normal category')
a['datum']='Lower front face of firewall.';a['propeller']='McCauley 1A170E/JHA7660 · fixed-pitch performance approximation';aircraft.append(a)

# Broader catalog profiles retain a distinct model basis for fields not yet digitized.
for x in json.loads((ROOT/'data/airframe-extensions.json').read_text()):
    chord_in=x['wingAreaFt2']/x['spanFt']*12
    loading=x.get('loading')
    fuel_arm=loading['fuelArmIn'] if loading else .25*chord_in
    cg_fwd=loading['cgForwardIn'] if loading else .15*chord_in
    cg_aft=loading['cgAftIn'] if loading else .35*chord_in
    stations=[station('pilot','Pilot',loading['pilotIn'] if loading else .23*chord_in)]
    if x['seats']>1:stations.append(station('passenger','Passenger',loading['passengerIn'] if loading else .25*chord_in))
    if x['seats']>2:stations.append(station('rear','Rear occupants',.85*chord_in))
    stations.append(station('baggage','Baggage',loading['baggageIn'] if loading else 1.1*chord_in,x.get('baggageLb')))
    a=profile(x['id'],x['name'],x['family'],x['engineId'],x['wingAreaFt2'],x['spanFt'],x['grossLb'],x['emptyLb'],x['fuelGal'],fuel_arm,[(0,cg_fwd,cg_aft),(x['grossLb'],cg_fwd,cg_aft)],stations,None,x['sources'],fuel_basis=x['fuelBasis'],description=' / '.join([x['family'],str(x['seats'])+' seats']))
    a.update(defaultPropellerId=x['propellerId'],cd0Default=x['cd0'],loadingBasis='published' if loading else 'chord-reference',notes=x['notes'])
    if 'engineCount' in x:a['engineCount']=x['engineCount']
    if 'retractable' in x:a['retractableGear']=x['retractable']
    if x.get('dataScope'):a['notes'].append(x['dataScope'])
    a['datum']='Manufacturer datum; linked W&B quick reference.' if loading else 'Wing-chord leading-edge coordinate reference.'
    if x.get('cruiseReference'):
        ref=x['cruiseReference']
        a['reference']=dict(altitudeM=ref['altitudeFt']*FT,massKg=ref['massLb']*LB,powerFraction=ref['powerFraction'],tasMs=ref['tasMph']*MPH,source=ref['source'],locator='Manufacturer brochure, performance table')
        a.pop('cd0Default',None)
    if x.get('climbRateFpm'):
        a['climbReference']=dict(altitudeM=0,massKg=a['maxMassKg'],rateMs=x['climbRateFpm']*FT/60,source=x['sources'][0],locator='Manufacturer brochure, sea-level gross-weight climb reference')

    if a['id'] in ['rv-6','rv-6a','rv-8','rv-8a']:
        a['vne']=dict(speedMs=(210 if a['id'].startswith('rv-6') else 230)*MPH,basis='TAS',source='VANS_SPEED_MARKINGS')
        a['sources'].append('VANS_SPEED_MARKINGS')
    aircraft.append(a)

climb_references={
    'rv-7':(1900,'VANS_BROCHURE'), 'rv-7a':(1850,'VANS_BROCHURE'),
    'rv-9':(1450,'VANS_BROCHURE'), 'rv-9a':(1400,'VANS_BROCHURE'),
    'rv-4':(1650,'VANS_BROCHURE'), 'rv-10':(1450,'RV10_BROCHURE'),
    'rv-14a':(1680,'RV14_EXP119'), 'm20e':(1120,'MOONEY_E_ORIGINAL'),
    'c172s':(730,'CESSNA_172_POH')}
for a in aircraft:
    if a['id'] in climb_references:
        rate,source=climb_references[a['id']]
        a['climbReference']=dict(altitudeM=0,massKg=a['maxMassKg'],rateMs=rate*FT/60,source=source,locator='Sea-level standard-day gross-weight best-rate reference')
        a['notes'].append('An effective climb power factor is fitted separately to the published gross-weight rate; it combines propulsive efficiency and installation/RPM effects, not a measured propeller efficiency.')
    if a['id']=='rv-14a':
        a['vne']=dict(speedMs=200*KT,basis='TAS',source='RV14_SPEEDS')
        a['sources'].append('RV14_SPEEDS')
        a['notes'].append('Van’s lists both 200-KTAS and 200-KIAS VNE; the true-speed bound is applied. IAS instrument/position calibration remains aircraft-specific.')

benchmarks=[
 dict(aircraftId='rv-3',altitudeM=8000*FT,massKg=1100*LB,powerFraction=.65,tasMs=176*MPH,source='VANS_BROCHURE',locator='RV-3 65% / 8000-ft brochure cruise',role='holdout'),
 dict(aircraftId='c172s',altitudeM=6000*FT,massKg=2550*LB,powerFraction=.65,tasMs=114*KT,fuelM3s=9*GAL/3600,source='CESSNA_172_POH',locator='Fig. 5-8, 6000 ft / 2500 rpm / ISA',role='holdout'),
 dict(aircraftId='c172s',altitudeM=8000*FT,massKg=2550*LB,powerFraction=.54,tasMs=106*KT,fuelM3s=7.8*GAL/3600,source='CESSNA_172_POH',locator='Fig. 5-8, 8000 ft / 2400 rpm / ISA',role='holdout'),
 dict(aircraftId='m20e',altitudeM=2500*FT,massKg=2575*LB,powerFraction=127/200,tasMs=156*MPH,fuelM3s=9.3*GAL/3600,source='MOONEY_E_ORIGINAL',locator='Fig. 3, 2400 rpm / 22 inHg',role='holdout'),
 dict(aircraftId='rv-10',altitudeM=8000*FT,massKg=2700*LB,powerFraction=.55,tasMs=176*MPH,source='RV10_BROCHURE',locator='Gross-weight 55% cruise',role='holdout'),
 dict(aircraftId='rv-14a',altitudeM=8000*FT,massKg=2050*LB,powerFraction=.55,tasMs=179.2*MPH,source='RV14_EXP119',locator='Gross-weight 55% cruise',role='holdout'),
]
climb_benchmarks=[dict(aircraftId='c172s',altitudeM=h*FT,massKg=2550*LB,rateMs=rate*FT/60,source='CESSNA_172_POH',locator='Fig. 5-7, standard atmosphere, 2550 lb') for h,rate in [(6000,505),(8000,410)]]
props=json.loads((ROOT/'data/propellers.json').read_text())
owner_speeds=json.loads((ROOT/'data/owner-speeds.json').read_text())
for a in aircraft:
    a['retractableGear']=a.get('retractableGear',a['id'] in ['m20c','m20e','m20f','c177rg','f33a','v35b','commander112','commander114','legacy'])
    pid='sensenich-70-78' if a['id'] in ['rv-4','rv-9','rv-9a'] else 'whirlwind300-77' if a['id']=='rv-10' else 'mccauley-76-60' if a['id']=='c172s' else 'hartzell-f7497' if a['family']=='Mooney' else 'hartzell-blended'
    a['defaultPropellerId']=a.get('defaultPropellerId',pid)
    a['propeller']=next(p['name'] for p in props if p['id']==a['defaultPropellerId'])
    family=a['id'].replace('rv-7a','rv-7').replace('rv-9a','rv-9')
    if family in owner_speeds:
        d=owner_speeds[family]
        a['nominalSpeeds']={key:dict(speedMs=sum(d[key])/len(d[key])*KT,basis='IAS',sources=d['sources'],samples=len(d[key])) for key in ['vs1','vs0','vy']}
        a['sources']+=d['sources']
        if not a.get('cleanStallCASMs'):
            a['cleanStallEASMs']=a['nominalSpeeds']['vs1']['speedMs']
        if a['id']!='rv-14a':
            a['vne']=dict(speedMs=(210 if family in ['rv-4','rv-9'] else 230)*MPH,basis='TAS',source='VANS_SPEED_MARKINGS')
            a['sources'].append('VANS_SPEED_MARKINGS')
model=dict(schemaVersion=1,version='2026.12.25.1' ,aircraft=aircraft,engines=engines,benchmarks=benchmarks,climbBenchmarks=climb_benchmarks)
catalog=json.loads((ROOT/'data/catalog.json').read_text())
# The live solver only needs a source index. Load the larger research records
# when the user opens Datasets.
model['sources'] = {sid: {key: row[key] for key in ('title','url')}
                    for sid, row in catalog['sources'].items()}
for a in aircraft:
    for sid in a['sources']:assert sid in catalog['sources'],sid
for e in engines:
    for sid in e['sources']:assert sid in catalog['sources'],sid
(ROOT/'data/models.json').write_text(json.dumps(model,indent=2,ensure_ascii=False)+'\n')
print(f'Built {len(aircraft)} scoped aircraft profiles, {len(engines)} engine choices and {len(benchmarks)} holdout benchmarks.')
