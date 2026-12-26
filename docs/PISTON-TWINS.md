# Piston Twin Coverage

**50 of 50 ranked models selectable.** See the [aggregate ranking](../data/piston-twins.json).
An ID indicates a two-engine configuration in the shared scenario catalog.
One-engine-inoperative data requires a separate review for each model.

The [US registration snapshot](https://github.com/lazlaru/downwind-data/tree/942e203dd1d9bf8afd141ff81924f08cd0ffc7b2) dated 2026-12-01 is the same
release used by the [combined top 200](../data/piston-fleet.json). Counts reflect
registrations, irrespective of operational status. The ranking uses the joined
[FAA aircraft, model and engine records](https://registry.faa.gov/database/ardata.pdf),
restricting the model to two-engine fixed-wing aircraft and the registered engine
to reciprocating, two-cycle or four-cycle codes. Conversions follow the recorded
engine. A registration with a missing join drops out of the count.

The [ranking script](../scripts/rank_pistons.py) consolidates manufacturer and
model spellings before ranking. It combines the B-55, 95-B55 and T42A labels,
the PA-23-250 seating suffix and the Smith and Piper 601P records. It keeps
separately designated variants such as the 58, 58P, 58TC and G58 distinct.
Ties use alphabetical order. The combined ranking retains its original aliases.
The target is 50 distinct ranked models in total. Multiple engine options for
the same model count once.

Run `python3 scripts/rank_pistons.py /path/to/aircraft.sqlite --twins --check`
with the pinned database to verify the checksum, ranks, counts and IDs. Omit
`--check` to print the generated report. Keep the raw registry outside the project.

| Rank | Model | Registrations | Scenario ID |
| ---: | --- | ---: | --- |
| 1 | PIPER PA-30 | 858 | `pa30` |
| 2 | BEECH 95-B55 (T42A) | 827 | `b55` |
| 3 | BEECH 58 | 776 | `baron58` |
| 4 | PIPER PA-44-180 | 538 | `pa44-180` |
| 5 | PIPER PA-34-200T | 492 | `pa34-200t` |
| 6 | CESSNA 340A | 447 | `c340a` |
| 7 | PIPER PA-23-250 | 337 | `pa23-250` |
| 8 | CESSNA 310R | 327 | `c310r` |
| 9 | CESSNA 414A | 297 | `c414a` |
| 10 | BEECH 58P | 266 | `baron58p` |
| 11 | CESSNA 421C | 262 | `c421c` |
| 12 | CESSNA 310Q | 259 | `c310q` |
| 13 | PIPER PA-34-220T | 234 | `pa34-220t` |
| 14 | CESSNA 414 | 216 | `c414` |
| 15 | BEECH E-55 | 204 | `barone55` |
| 16 | CESSNA 421B | 203 | `c421b` |
| 17 | PIPER PA-23-160 | 183 | `pa23-160` |
| 18 | BEECH G58 | 163 | `g58` |
| 19 | BEECH B-60 | 162 | `b60` |
| 20 | PIPER PA-34-200 | 162 | `pa34-200` |
| 21 | BEECH 95-C55 | 156 | `c55` |
| 22 | DIAMOND DA 62 | 153 | `da62` |
| 23 | PIPER PA-23 | 152 | `pa23` |
| 24 | CESSNA 340 | 141 | `c340` |
| 25 | BEECH 76 | 140 | `be76` |
| 26 | DIAMOND DA 42 NG | 138 | `da42ng` |
| 27 | PIPER AEROSTAR 601P | 126 | `pa601p` |
| 28 | CESSNA T310R | 122 | `ct310r` |
| 29 | BEECH D55 | 118 | `d55` |
| 30 | CESSNA 402C | 108 | `c402c` |
| 31 | CESSNA T337G | 107 | `ct337g` |
| 32 | DIAMOND DA 42 | 105 | `da42` |
| 33 | CESSNA 310 | 99 | `c310` |
| 34 | TECNAM P2006T | 99 | `p2006t` |
| 35 | BEECH 95 | 95 | `be95` |
| 36 | CESSNA 337G | 92 | `c337g` |
| 37 | BEECH 95-A55 | 88 | `a55` |
| 38 | PIPER PA-39 | 79 | `pa39` |
| 39 | CESSNA 310K | 77 | `c310k` |
| 40 | BEECH 58TC | 68 | `baron58tc` |
| 41 | BEECH D95A | 68 | `d95a` |
| 42 | CESSNA 310P | 59 | `c310p` |
| 43 | CESSNA 310L | 58 | `c310l` |
| 44 | CESSNA 310I | 57 | `c310i` |
| 45 | CESSNA 310J | 57 | `c310j` |
| 46 | CESSNA T303 | 57 | `ct303` |
| 47 | CESSNA 310C | 56 | `c310c` |
| 48 | CESSNA 310N | 54 | `c310n` |
| 49 | CESSNA 310D | 53 | `c310d` |
| 50 | CESSNA 337A | 53 | `c337a` |
