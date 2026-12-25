#!/usr/bin/env python3
"""Team registry for the daily prediction refresh.

Official Chinese name (homeTeamAllName / awayTeamAllName as published in the
official list body) -> (registry team_id, Elo club name in elo-ratings.csv).

Two confidence tiers:
- VERIFIED (32 teams): the official string was seen verbatim in a real
  official list body (2026-12-02, capture v26-20261202-224530-2ea300).
  18 of them were covered by the first batch; the other 14 appear in that
  day's list as uncovered (cup / not-on-sale) matches.
- HYPOTHESIS (64 teams): formal full-form Chinese names, following the
  official convention observed in the 2026-12-02 list (full formal names:
  曼彻斯特城 not 曼城, 拜仁慕尼黑 not 拜仁, 巴黎圣日尔曼 not 巴黎).
  Each is a hypothesis until the name is seen verbatim in a real list body.

Correction loop (the fail-closed rule makes this safe): a team whose official
string is not in this map is recorded as uncovered with reason
"球队无 Elo/注册映射" — never fabricated, never guessed at generation time.
Every daily note lists the uncovered matches, so a wrong hypothesis surfaces
immediately as an unexpected "球队无 Elo/注册映射" entry. When that happens:
add/correct the exact official string here, move the name to VERIFIED, and
append a line to CORRECTIONS below. Do NOT guess a different string and
re-run silently — the correction must come from a real list body.

Registry team_id comes from nextjs/lib/teams.ts (184-team map, source
football-web/data/processed/team_registry.csv; extended 2026-12-03 from 121
to 129 for the Stage-1 supplementary Elo: T122-T129 new, West Ham reuses
T047; extended 2026-12-25 to 183: T130-T183 new; extended 2026-12-25
follow-up to 184: T184 Lincoln Red Imps). Elo club name comes from
benchmark-theopenmodel/reference/theopenmodel/public/data/elo-ratings.csv
(96 teams, 5 leagues) or, for the 68 supplementary teams, from the ClubElo
snapshot supplement (daily-refresh/elo_supplement_clubelo_20260831.json,
498 teams, 2026-08-31). Every Elo club maps to exactly one registry id.

CORRECTIONS (append-only; newest first):
- 2026-12-25 follow-up (Lincoln Red Imps): added 林肯红色小鬼 -> T184 /
  "Lincoln" (supplement 1065.09), seen verbatim in the pred-2026-12-17
  official list (周四006 摩纳哥 vs 林肯红色小鬼, leagueAllName 欧洲协会联赛).
  Evidence is unique: the raw ClubElo snapshot
  data/raw/clubelo/clubelo-latest.csv carries exactly one Lincoln row,
  "None,Lincoln,GIB,0,1065.0925293,2026-08-31,2026-12-31" — country GIB,
  i.e. the Gibraltar club Lincoln Red Imps, NOT Lincoln City (ENG).
  New league code GIB1 (cup domestic code from the snapshot country
  column, same method as DEN1/.../KAZ1); LEAGUE_MAP deliberately NOT
  extended — no Gibraltar leagueAllName has been seen in an official
  list (this match arrived under 欧洲协会联赛). 林肯城 (Lincoln City)
  remains unmapped: it has no rating in either Elo source.
- 2026-12-25 (fast lane, audit pred-2026-12-11..pred-2026-12-24): added 58
  supplementary-Elo teams seen verbatim in those batches' official lists
  (54 new registry ids T130-T183; Burnley/Wolves/Southampton/Montpellier
  reuse T029/T048/T044/T086, West-Ham precedent) and 3 official-spelling
  aliases for 96-Elo teams (弗洛西诺内->Frosinone T109, 埃尔沃斯堡->
  Elversberg T018, 云达不来梅->Werder T019). New league codes POR1/NED2/
  FRA2 (official leagueAllName seen in the audited lists) plus cup domestic
  codes DEN1/SRB1/TUR1/CRO1/SWE1/FIN1/BEL1/KAZ1 (ClubElo snapshot country
  column, data/raw/clubelo/clubelo-latest.csv). Excluded: 林肯红色小鬼 /
  林肯城 (snapshot "Lincoln" is GIB per the raw country column, i.e. the
  Gibraltar club, NOT Lincoln City; left unmapped pending a decision, per
  the fast-lane task's exclusion example) and every team with no rating in
  either Elo source (A-League/J-League/MLS/Palmeiras/Mamelodi Sundowns and
  Volendam/FC Eindhoven/De Graafschap/Heracles/Vitesse/Viseu).
- 2026-12-03: initial map. 32 verified from the 2026-12-02 list body;
  64 hypotheses. Note the official spelling 巴黎圣日尔曼 (日尔曼, not 日耳曼).
"""

# Official Chinese name -> (registry team_id, Elo club name)
TEAM_MAP = {
    # ---- Premier League (20) ----
    "阿森纳": ("T025", "Arsenal"),          # verified 2026-12-02
    "曼彻斯特城": ("T040", "Man City"),     # verified 2026-12-02
    "阿斯顿维拉": ("T026", "Aston Villa"),  # verified 2026-12-02
    "曼彻斯特联": ("T041", "Man United"),   # verified 2026-12-02
    "利物浦": ("T039", "Liverpool"),        # verified 2026-12-02
    "伯恩茅斯": ("T024", "Bournemouth"),    # hypothesis
    "布莱顿": ("T028", "Brighton"),         # hypothesis
    "纽卡斯尔联": ("T042", "Newcastle"),    # verified 2026-12-02
    "布伦特福德": ("T027", "Brentford"),    # verified 2026-12-02
    "切尔西": ("T030", "Chelsea"),          # verified 2026-12-02
    "诺丁汉森林": ("T043", "Forest"),       # verified 2026-12-02
    "富勒姆": ("T034", "Fulham"),           # verified 2026-12-02
    "水晶宫": ("T032", "Crystal Palace"),   # verified 2026-12-02
    "埃弗顿": ("T033", "Everton"),          # verified 2026-12-02
    "利兹联": ("T037", "Leeds"),            # verified 2026-12-02
    "托特纳姆热刺": ("T046", "Tottenham"),  # verified 2026-12-02
    "桑德兰": ("T045", "Sunderland"),       # verified 2026-12-02
    "考文垂": ("T031", "Coventry"),         # hypothesis
    "伊普斯维奇": ("T036", "Ipswich"),      # hypothesis
    "赫尔城": ("T035", "Hull"),             # verified 2026-12-02
    # ---- La Liga (20) ----
    "巴塞罗那": ("T055", "Barcelona"),       # verified 2026-12-02
    "皇家马德里": ("T066", "Real Madrid"),   # hypothesis
    "马德里竞技": ("T052", "Atletico"),      # verified 2026-12-02
    "比利亚雷亚尔": ("T074", "Villarreal"),  # hypothesis
    "皇家贝蒂斯": ("T065", "Betis"),         # hypothesis
    "巴列卡诺": ("T064", "Rayo Vallecano"),  # hypothesis
    "维戈塞尔塔": ("T060", "Celta"),         # hypothesis
    "巴伦西亚": ("T073", "Valencia"),        # hypothesis
    "毕尔巴鄂竞技": ("T049", "Bilbao"),      # hypothesis
    "皇家社会": ("T069", "Sociedad"),        # hypothesis
    "赫塔费": ("T056", "Getafe"),            # hypothesis
    "奥萨苏纳": ("T050", "Osasuna"),         # hypothesis
    "莱万特": ("T058", "Levante"),           # hypothesis
    "阿拉维斯": ("T053", "Alaves"),          # verified 2026-12-02
    "西班牙人": ("T062", "Espanyol"),        # verified 2026-12-02
    "塞维利亚": ("T071", "Sevilla"),         # hypothesis
    "埃尔切": ("T054", "Elche"),             # hypothesis
    "桑坦德竞技": ("T068", "Santander"),     # hypothesis
    "马拉加": ("T059", "Malaga"),            # hypothesis
    "拉科鲁尼亚": ("T061", "Depor"),         # hypothesis
    # ---- Serie A (20) ----
    "国际米兰": ("T108", "Inter"),           # hypothesis
    "罗马": ("T102", "Roma"),                # verified 2026-12-02
    "那不勒斯": ("T115", "Napoli"),          # hypothesis
    "尤文图斯": ("T112", "Juventus"),        # verified 2026-12-02
    "亚特兰大": ("T103", "Atalanta"),        # hypothesis
    "科莫": ("T106", "Como"),                # hypothesis
    "AC米兰": ("T098", "Milan"),             # hypothesis
    "拉齐奥": ("T114", "Lazio"),             # hypothesis
    "博洛尼亚": ("T104", "Bologna"),         # verified 2026-12-02
    "佛罗伦萨": ("T101", "Fiorentina"),      # hypothesis
    "乌迪内斯": ("T120", "Udinese"),         # hypothesis
    "都灵": ("T116", "Torino"),              # hypothesis
    "萨索洛": ("T119", "Sassuolo"),          # verified 2026-12-02
    "热那亚": ("T110", "Genoa"),             # hypothesis
    "帕尔马": ("T113", "Parma"),             # hypothesis
    "威尼斯": ("T121", "Venezia"),           # hypothesis
    "卡利亚里": ("T105", "Cagliari"),        # hypothesis
    "莱切": ("T118", "Lecce"),               # hypothesis
    "弗罗西诺内": ("T109", "Frosinone"),     # hypothesis
    "蒙扎": ("T099", "Monza"),               # hypothesis
    # ---- Bundesliga (18) ----
    "拜仁慕尼黑": ("T010", "Bayern"),        # verified 2026-12-02
    "多特蒙德": ("T006", "Dortmund"),        # verified 2026-12-02
    "勒沃库森": ("T005", "Leverkusen"),      # verified 2026-12-02
    "斯图加特": ("T021", "Stuttgart"),       # hypothesis
    "莱比锡红牛": ("T015", "RB Leipzig"),    # verified 2026-12-02
    "弗赖堡": ("T016", "Freiburg"),          # hypothesis
    "霍芬海姆": ("T020", "Hoffenheim"),      # hypothesis
    "美因茨": ("T004", "Mainz"),             # hypothesis
    "法兰克福": ("T008", "Frankfurt"),       # verified 2026-12-02
    "门兴格拉德巴赫": ("T007", "Gladbach"),  # hypothesis
    "奥格斯堡": ("T009", "Augsburg"),        # hypothesis
    "柏林联合": ("T003", "Union Berlin"),    # hypothesis
    "云达不莱梅": ("T019", "Werder"),        # hypothesis
    "汉堡": ("T013", "Hamburg"),             # hypothesis
    "科隆": ("T002", "Koeln"),               # hypothesis
    "帕德博恩": ("T017", "Paderborn"),       # verified 2026-12-02
    "埃尔弗斯贝格": ("T018", "Elversberg"),  # hypothesis
    "沙尔克04": ("T011", "Schalke"),         # hypothesis
    # ---- Ligue 1 (18) ----
    "巴黎圣日尔曼": ("T091", "Paris SG"),    # verified 2026-12-02 (official spelling: 日尔曼)
    "朗斯": ("T093", "Lens"),                # hypothesis
    "里尔": ("T085", "Lille"),               # hypothesis
    "里昂": ("T088", "Lyon"),                # hypothesis
    "摩纳哥": ("T076", "Monaco"),            # hypothesis
    "马赛": ("T089", "Marseille"),           # hypothesis
    "雷恩": ("T095", "Rennes"),              # hypothesis
    "斯特拉斯堡": ("T092", "Strasbourg"),    # hypothesis
    "图卢兹": ("T097", "Toulouse"),          # verified 2026-12-02
    "洛里昂": ("T080", "Lorient"),           # hypothesis
    "巴黎FC": ("T090", "Paris FC"),          # hypothesis
    "欧塞尔": ("T075", "Auxerre"),           # hypothesis
    "布雷斯特": ("T094", "Brest"),           # hypothesis
    "尼斯": ("T087", "Nice"),                # hypothesis
    "勒阿弗尔": ("T083", "Le Havre"),        # hypothesis
    "昂热": ("T078", "Angers"),              # hypothesis
    "特鲁瓦": ("T079", "Troyes"),            # hypothesis
    "勒芒": ("T084", "Le Mans"),             # hypothesis
    # ---- Eredivisie (NED1) — supplementary Elo (Stage 1, registry extended 2026-12-03) ----
    "阿贾克斯": ("T122", "Ajax"),            # verified 2026-12-03 list; supplement 1578.03
    "格罗宁根": ("T123", "Groningen"),      # verified 2026-12-03 list; supplement 1438.97
    "特尔斯达": ("T124", "Telstar"),        # verified 2026-12-03 list; supplement 1394.70
    # ---- 2. Bundesliga (GER2) — supplementary Elo (Stage 1) ----
    "比勒费尔德": ("T125", "Bielefeld"),    # verified 2026-12-03 list; supplement 1404.90
    "德累斯顿": ("T126", "Dresden"),        # verified 2026-12-03 list; supplement 1414.36
    # ---- Eliteserien (NOR1) — supplementary Elo (Stage 1) ----
    "莫尔德": ("T127", "Molde"),            # verified 2026-12-03 list; supplement 1467.12
    "维京": ("T128", "Viking"),            # verified 2026-12-03 list; supplement 1631.91 (NOR, not Vikingur ISL)
    # ---- Championship (ENG2) — supplementary Elo (Stage 1) ----
    "谢菲尔德联": ("T129", "Sheffield United"),  # verified 2026-12-03 list; supplement 1546.58
    # ---- Premier League (ENG1) — supplementary Elo (Stage 1) ----
    # West Ham reuses its existing registry id T047 (already in the 121-team
    # registry); it was missing only from the 96-team Elo.
    "西汉姆联": ("T047", "West Ham"),       # verified 2026-12-03 list; supplement 1768.80
    # ---- Supplementary Elo, fast lane 2026-12-25 (audit 12-11..12-24) ----
    "马格德堡": ("T130", "Magdeburg"),  # verified 2026-12-11 list; supplement 1439.75
    "纽伦堡": ("T131", "Nuernberg"),  # verified 2026-12-11 list; supplement 1458.71
    "奥斯纳布吕克": ("T132", "Osnabrueck"),  # verified 2026-12-17 list; supplement 1342.63
    "博尔顿": ("T133", "Bolton"),  # verified 2026-12-11 list; supplement 1468.63
    "雷克斯汉姆": ("T134", "Wrexham"),  # verified 2026-12-11 list; supplement 1527.46
    "斯托克城": ("T135", "Stoke"),  # verified 2026-12-11 list; supplement 1452.73
    "西布罗姆维奇": ("T136", "West Brom"),  # verified 2026-12-11 list; supplement 1504.71
    "伯明翰": ("T137", "Birmingham"),  # verified 2026-12-18 list; supplement 1507.07
    "米德尔斯堡": ("T138", "Middlesbrough"),  # verified 2026-12-24 list; supplement 1588.95
    "普雷斯顿": ("T139", "Preston"),  # verified 2026-12-24 list; supplement 1478.86
    "德比郡": ("T140", "Derby"),  # verified 2026-12-24 list; supplement 1539.21
    "诺维奇": ("T141", "Norwich"),  # verified 2026-12-24 list; supplement 1560.36
    "斯旺西": ("T142", "Swansea"),  # verified 2026-12-24 list; supplement 1536.29
    "加的夫城": ("T143", "Cardiff"),  # verified 2026-12-24 list; supplement 1468.63
    "米尔沃尔": ("T144", "Millwall"),  # verified 2026-12-24 list; supplement 1604.42
    "布莱克本": ("T145", "Blackburn"),  # verified 2026-12-24 list; supplement 1493.28
    "查尔顿": ("T146", "Charlton"),  # verified 2026-12-24 list; supplement 1452.99
    "伯恩利": ("T029", "Burnley"),  # verified 2026-12-24 list; supplement 1666.34 (registry id reused)
    "伍尔弗汉普顿": ("T048", "Wolves"),  # verified 2026-12-24 list; supplement 1679.69 (registry id reused)
    "南安普敦": ("T044", "Southampton"),  # verified 2026-12-24 list; supplement 1636.35 (registry id reused)
    "海伦芬": ("T147", "Heerenveen"),  # verified 2026-12-11 list; supplement 1468.31
    "前进之鹰": ("T148", "Go Ahead Eagles"),  # verified 2026-12-11 list; supplement 1440.83
    "费耶诺德": ("T149", "Feyenoord"),  # verified 2026-12-11 list; supplement 1602.56
    "奈梅亨": ("T150", "Nijmegen"),  # verified 2026-12-18 list; supplement 1531.60
    "海牙": ("T151", "Den Haag"),  # verified 2026-12-18 list; supplement 1317.29
    "阿尔克马尔": ("T152", "Alkmaar"),  # verified 2026-12-18 list; supplement 1539.21
    "SBV精英": ("T153", "Excelsior"),  # verified 2026-12-18 list; supplement 1377.13
    "PSV埃因霍温": ("T154", "PSV"),  # verified 2026-12-14 list; supplement 1759.13
    "特温特": ("T155", "Twente"),  # verified 2026-12-14 list; supplement 1567.75
    "利勒斯特罗姆": ("T156", "Lillestrom"),  # verified 2026-12-11 list; supplement 1363.40
    "特罗姆瑟": ("T157", "Tromso"),  # verified 2026-12-11 list; supplement 1496.79
    "布兰": ("T158", "Brann"),  # verified 2026-12-14 list; supplement 1528.17
    "索肖": ("T159", "Sochaux"),  # verified 2026-12-11 list; supplement 1361.64
    "南锡": ("T160", "Nancy"),  # verified 2026-12-18 list; supplement 1359.41
    "蒙彼利埃": ("T086", "Montpellier"),  # verified 2026-12-11 list; supplement 1477.12 (registry id reused)
    "本菲卡": ("T161", "Benfica"),  # verified 2026-12-11 list; supplement 1823.51
    "布拉加": ("T162", "Braga"),  # verified 2026-12-11 list; supplement 1698.91
    "里斯本竞技": ("T163", "Sporting"),  # verified 2026-12-11 list; supplement 1847.93
    "波尔图": ("T164", "Porto"),  # verified 2026-12-18 list; supplement 1805.95
    "吉维森特": ("T165", "Gil Vicente"),  # verified 2026-12-11 list; supplement 1507.85
    "卡萨皮亚": ("T166", "Casa Pia"),  # verified 2026-12-11 list; supplement 1427.92
    "葡萄牙国民": ("T167", "Nacional"),  # verified 2026-12-11 list; supplement 1451.03
    "圣克拉拉": ("T168", "Santa Clara"),  # verified 2026-12-24 list; supplement 1482.96
    "埃斯托里尔": ("T169", "Estoril"),  # verified 2026-12-21 list; supplement 1493.88
    "法马利康": ("T170", "Famalicao"),  # verified 2026-12-18 list; supplement 1590.97
    "里奥阿维": ("T171", "Rio Ave"),  # verified 2026-12-18 list; supplement 1451.29
    "阿罗卡": ("T172", "Arouca"),  # verified 2026-12-24 list; supplement 1500.69
    "阿马多拉": ("T173", "Estrela Amadora"),  # verified 2026-12-24 list; supplement 1403.17
    "马里迪莫": ("T174", "Maritimo"),  # verified 2026-12-24 list; supplement 1399.69
    "中日德兰": ("T175", "Midtjylland"),  # verified 2026-12-14 list; supplement 1687.38
    "北西兰": ("T176", "Nordsjaelland"),  # verified 2026-12-14 list; supplement 1541.78
    "贝尔格莱德红星": ("T177", "Crvena Zvezda"),  # verified 2026-12-14 list; supplement 1586.16
    "特拉布宗体育": ("T178", "Trabzonspor"),  # verified 2026-12-14 list; supplement 1526.24
    "斯普利特海杜克": ("T179", "Hajduk"),  # verified 2026-12-14 list; supplement 1426.87
    "米亚尔比": ("T180", "Mjaellby"),  # verified 2026-12-14 list; supplement 1515.65
    "库奥皮奥": ("T181", "Kuopio"),  # verified 2026-12-14 list; supplement 1296.51
    "根特": ("T182", "Gent"),  # verified 2026-12-14 list; supplement 1497.22
    "阿拉木图凯拉特": ("T183", "Kairat"),  # verified 2026-12-14 list; supplement 1294.39
    "林肯红色小鬼": ("T184", "Lincoln"),  # verified 2026-12-17 list; supplement 1065.09 (GIB, not Lincoln City)
    # ---- Official-spelling aliases for 96-Elo teams (fast lane 2026-12-25) ----
    # Same registry id + same Elo club as the hypothesis spelling above;
    # the official list body uses these spellings.
    "弗洛西诺内": ("T109", "Frosinone"),  # official-spelling alias, verified 2026-12-11 list
    "埃尔沃斯堡": ("T018", "Elversberg"),  # official-spelling alias, verified 2026-12-11 list
    "云达不来梅": ("T019", "Werder"),  # official-spelling alias, verified 2026-12-17 list
}

# Official strings seen verbatim in the 2026-12-02 list body.
VERIFIED_NAMES = frozenset([
    "阿森纳", "曼彻斯特城", "阿斯顿维拉", "曼彻斯特联", "利物浦",
    "纽卡斯尔联", "布伦特福德", "切尔西", "诺丁汉森林", "富勒姆",
    "水晶宫", "埃弗顿", "利兹联", "托特纳姆热刺", "桑德兰", "赫尔城",
    "巴塞罗那", "马德里竞技", "阿拉维斯", "西班牙人",
    "罗马", "尤文图斯", "博洛尼亚", "萨索洛",
    "拜仁慕尼黑", "多特蒙德", "勒沃库森", "莱比锡红牛", "法兰克福",
    "帕德博恩", "巴黎圣日尔曼", "图卢兹",
    "阿贾克斯", "格罗宁根", "特尔斯达", "比勒费尔德", "德累斯顿",
    "莫尔德", "维京", "谢菲尔德联", "西汉姆联",
    # fast lane 2026-12-25: seen verbatim in pred-2026-12-11..12-24 lists
    "马格德堡", "纽伦堡", "奥斯纳布吕克", "博尔顿", "雷克斯汉姆", "斯托克城", "西布罗姆维奇", "伯明翰", "米德尔斯堡", "普雷斯顿", "德比郡", "诺维奇", "斯旺西", "加的夫城", "米尔沃尔", "布莱克本", "查尔顿", "伯恩利", "伍尔弗汉普顿", "南安普敦", "海伦芬", "前进之鹰", "费耶诺德", "奈梅亨", "海牙", "阿尔克马尔", "SBV精英", "PSV埃因霍温", "特温特", "利勒斯特罗姆", "特罗姆瑟", "布兰", "索肖", "南锡", "蒙彼利埃", "本菲卡", "布拉加", "里斯本竞技", "波尔图", "吉维森特", "卡萨皮亚", "葡萄牙国民", "圣克拉拉", "埃斯托里尔", "法马利康", "里奥阿维", "阿罗卡", "阿马多拉", "马里迪莫", "中日德兰", "北西兰", "贝尔格莱德红星", "特拉布宗体育", "斯普利特海杜克", "米亚尔比", "库奥皮奥", "根特", "阿拉木图凯拉特", "弗洛西诺内", "埃尔沃斯堡", "云达不来梅",
    # 2026-12-25 follow-up: seen verbatim in pred-2026-12-17 list
    "林肯红色小鬼",
])

# ---- Supplementary Elo (Stage 1, ClubElo snapshot 2026-08-31) ----
# Official Chinese name -> ClubElo club name, for teams that have a rating
# in the supplementary Elo file (elo_supplement_clubelo_20260831.json, 498
# teams) but are NOT in the 96-team Elo. Every Chinese name below was seen
# verbatim in a real official list body (2026-12-03, capture
# v26-20261203-113019-64657c); every ClubElo name was verified to exist in
# the snapshot file. Disambiguation: "维京" is Viking FK (NOR), not
# Vikingur (ISL) — the snapshot carries both; the 12-03 list match is
# 莫尔德 vs 维京 (Norwegian league).
#
# IMPORTANT (updated 2026-12-03 — registry + parser extension): these teams
# NOW have registry team_ids (T122-T129; West Ham reuses T047) and league
# codes (NED1/GER2/NOR1/ENG2, plus ENG1 for West Ham), and are in TEAM_MAP
# above — so they CAN be covered by the generator. This map remains as the
# verified Chinese -> ClubElo mapping and as the source for the
# elo_resolution diagnostic (which now only fires for supplement teams that
# still have no registry id). A fixture using one of these teams carries the
# supplement staleness disclosure in its elo_source (see daily_build.py).
SUPPLEMENT_TEAM_MAP = {
    "阿贾克斯": "Ajax",              # verified 2026-12-03 list; snapshot 1578.03
    "比勒费尔德": "Bielefeld",      # verified 2026-12-03 list; snapshot 1404.90
    "德累斯顿": "Dresden",          # verified 2026-12-03 list; snapshot 1414.36
    "莫尔德": "Molde",              # verified 2026-12-03 list; snapshot 1467.12
    "维京": "Viking",               # verified 2026-12-03 list; snapshot 1631.91 (NOR, not Vikingur ISL)
    "特尔斯达": "Telstar",          # verified 2026-12-03 list; snapshot 1394.70
    "格罗宁根": "Groningen",        # verified 2026-12-03 list; snapshot 1438.97
    "谢菲尔德联": "Sheffield United",  # verified 2026-12-03 list; snapshot 1546.58
    "西汉姆联": "West Ham",           # verified 2026-12-03 list; snapshot 1768.80
    # fast lane 2026-12-25 (audit pred-2026-12-11..pred-2026-12-24)
    "马格德堡": "Magdeburg",  # verified 2026-12-11 list; snapshot 1439.75
    "纽伦堡": "Nuernberg",  # verified 2026-12-11 list; snapshot 1458.71
    "奥斯纳布吕克": "Osnabrueck",  # verified 2026-12-17 list; snapshot 1342.63
    "博尔顿": "Bolton",  # verified 2026-12-11 list; snapshot 1468.63
    "雷克斯汉姆": "Wrexham",  # verified 2026-12-11 list; snapshot 1527.46
    "斯托克城": "Stoke",  # verified 2026-12-11 list; snapshot 1452.73
    "西布罗姆维奇": "West Brom",  # verified 2026-12-11 list; snapshot 1504.71
    "伯明翰": "Birmingham",  # verified 2026-12-18 list; snapshot 1507.07
    "米德尔斯堡": "Middlesbrough",  # verified 2026-12-24 list; snapshot 1588.95
    "普雷斯顿": "Preston",  # verified 2026-12-24 list; snapshot 1478.86
    "德比郡": "Derby",  # verified 2026-12-24 list; snapshot 1539.21
    "诺维奇": "Norwich",  # verified 2026-12-24 list; snapshot 1560.36
    "斯旺西": "Swansea",  # verified 2026-12-24 list; snapshot 1536.29
    "加的夫城": "Cardiff",  # verified 2026-12-24 list; snapshot 1468.63
    "米尔沃尔": "Millwall",  # verified 2026-12-24 list; snapshot 1604.42
    "布莱克本": "Blackburn",  # verified 2026-12-24 list; snapshot 1493.28
    "查尔顿": "Charlton",  # verified 2026-12-24 list; snapshot 1452.99
    "伯恩利": "Burnley",  # verified 2026-12-24 list; snapshot 1666.34
    "伍尔弗汉普顿": "Wolves",  # verified 2026-12-24 list; snapshot 1679.69
    "南安普敦": "Southampton",  # verified 2026-12-24 list; snapshot 1636.35
    "海伦芬": "Heerenveen",  # verified 2026-12-11 list; snapshot 1468.31
    "前进之鹰": "Go Ahead Eagles",  # verified 2026-12-11 list; snapshot 1440.83
    "费耶诺德": "Feyenoord",  # verified 2026-12-11 list; snapshot 1602.56
    "奈梅亨": "Nijmegen",  # verified 2026-12-18 list; snapshot 1531.60
    "海牙": "Den Haag",  # verified 2026-12-18 list; snapshot 1317.29
    "阿尔克马尔": "Alkmaar",  # verified 2026-12-18 list; snapshot 1539.21
    "SBV精英": "Excelsior",  # verified 2026-12-18 list; snapshot 1377.13
    "PSV埃因霍温": "PSV",  # verified 2026-12-14 list; snapshot 1759.13
    "特温特": "Twente",  # verified 2026-12-14 list; snapshot 1567.75
    "利勒斯特罗姆": "Lillestrom",  # verified 2026-12-11 list; snapshot 1363.40
    "特罗姆瑟": "Tromso",  # verified 2026-12-11 list; snapshot 1496.79
    "布兰": "Brann",  # verified 2026-12-14 list; snapshot 1528.17
    "索肖": "Sochaux",  # verified 2026-12-11 list; snapshot 1361.64
    "南锡": "Nancy",  # verified 2026-12-18 list; snapshot 1359.41
    "蒙彼利埃": "Montpellier",  # verified 2026-12-11 list; snapshot 1477.12
    "本菲卡": "Benfica",  # verified 2026-12-11 list; snapshot 1823.51
    "布拉加": "Braga",  # verified 2026-12-11 list; snapshot 1698.91
    "里斯本竞技": "Sporting",  # verified 2026-12-11 list; snapshot 1847.93
    "波尔图": "Porto",  # verified 2026-12-18 list; snapshot 1805.95
    "吉维森特": "Gil Vicente",  # verified 2026-12-11 list; snapshot 1507.85
    "卡萨皮亚": "Casa Pia",  # verified 2026-12-11 list; snapshot 1427.92
    "葡萄牙国民": "Nacional",  # verified 2026-12-11 list; snapshot 1451.03
    "圣克拉拉": "Santa Clara",  # verified 2026-12-24 list; snapshot 1482.96
    "埃斯托里尔": "Estoril",  # verified 2026-12-21 list; snapshot 1493.88
    "法马利康": "Famalicao",  # verified 2026-12-18 list; snapshot 1590.97
    "里奥阿维": "Rio Ave",  # verified 2026-12-18 list; snapshot 1451.29
    "阿罗卡": "Arouca",  # verified 2026-12-24 list; snapshot 1500.69
    "阿马多拉": "Estrela Amadora",  # verified 2026-12-24 list; snapshot 1403.17
    "马里迪莫": "Maritimo",  # verified 2026-12-24 list; snapshot 1399.69
    "中日德兰": "Midtjylland",  # verified 2026-12-14 list; snapshot 1687.38
    "北西兰": "Nordsjaelland",  # verified 2026-12-14 list; snapshot 1541.78
    "贝尔格莱德红星": "Crvena Zvezda",  # verified 2026-12-14 list; snapshot 1586.16
    "特拉布宗体育": "Trabzonspor",  # verified 2026-12-14 list; snapshot 1526.24
    "斯普利特海杜克": "Hajduk",  # verified 2026-12-14 list; snapshot 1426.87
    "米亚尔比": "Mjaellby",  # verified 2026-12-14 list; snapshot 1515.65
    "库奥皮奥": "Kuopio",  # verified 2026-12-14 list; snapshot 1296.51
    "根特": "Gent",  # verified 2026-12-14 list; snapshot 1497.22
    "阿拉木图凯拉特": "Kairat",  # verified 2026-12-14 list; snapshot 1294.39
    "林肯红色小鬼": "Lincoln",  # verified 2026-12-17 list; snapshot 1065.09 (GIB, not Lincoln City)
    # (West Ham is a 2026-27 Premier League club but is NOT in the 96-team
    # Elo — the 96-team Elo's premier-league set also omits Wolves/Burnley
    # and still lists Coventry/Hull/Ipswich. The supplement fills that gap.)
}

# League codes used by the generator (official leagueAllName -> code, display).
# The five original keys are verified verbatim in the 2026-12-02 list body.
# The four new keys are verified verbatim in BOTH the 2026-12-02 and
# 2026-12-03 list bodies (the Friday candidates carry them as not-on-sale
# matches) — they are NOT hypotheses.
LEAGUE_MAP = {
    "英格兰超级联赛": ("ENG1", "英超"),
    "西班牙甲级联赛": ("ESP1", "西甲"),
    "意大利甲级联赛": ("ITA1", "意甲"),
    "德国甲级联赛": ("GER1", "德甲"),
    "法国甲级联赛": ("FRA1", "法甲"),
    "荷兰甲级联赛": ("NED1", "荷甲"),
    "德国乙级联赛": ("GER2", "德乙"),
    "挪威超级联赛": ("NOR1", "挪超"),
    "英格兰冠军联赛": ("ENG2", "英冠"),
    # fast lane 2026-12-25: official leagueAllName seen verbatim in the
    # audited 2026-12-11..2026-12-24 lists
    "葡萄牙超级联赛": ("POR1", "葡超"),
    "荷兰乙级联赛": ("NED2", "荷乙"),
    "法国乙级联赛": ("FRA2", "法乙"),
}

# The original five leagues (for wording: a batch with only five-league
# matches keeps the exact old "五大联赛" phrasing; once a new-league match
# is predicted the wording switches to league-agnostic "联赛").
FIVE_LEAGUE_NAMES = frozenset([
    "英格兰超级联赛", "西班牙甲级联赛", "意大利甲级联赛",
    "德国甲级联赛", "法国甲级联赛",
])

# Supplementary-Elo club -> league code (Stage 1). Used by the generator to
# extend elo_league so the cup fallback (home team's league code) works for
# supplement teams. West Ham is ENG1 (Premier League) — it reuses registry
# id T047.
SUPPLEMENT_LEAGUE = {
    "Ajax": "NED1",
    "Groningen": "NED1",
    "Telstar": "NED1",
    "Bielefeld": "GER2",
    "Dresden": "GER2",
    "Molde": "NOR1",
    "Viking": "NOR1",
    "Sheffield United": "ENG2",
    "West Ham": "ENG1",
    # fast lane 2026-12-25
    "Magdeburg": "GER2",
    "Nuernberg": "GER2",
    "Osnabrueck": "GER2",
    "Bolton": "ENG2",
    "Wrexham": "ENG2",
    "Stoke": "ENG2",
    "West Brom": "ENG2",
    "Birmingham": "ENG2",
    "Middlesbrough": "ENG2",
    "Preston": "ENG2",
    "Derby": "ENG2",
    "Norwich": "ENG2",
    "Swansea": "ENG2",
    "Cardiff": "ENG2",
    "Millwall": "ENG2",
    "Blackburn": "ENG2",
    "Charlton": "ENG2",
    "Burnley": "ENG2",
    "Wolves": "ENG2",
    "Southampton": "ENG2",
    "Heerenveen": "NED1",
    "Go Ahead Eagles": "NED1",
    "Feyenoord": "NED1",
    "Nijmegen": "NED1",
    "Den Haag": "NED1",
    "Alkmaar": "NED1",
    "Excelsior": "NED1",
    "PSV": "NED1",
    "Twente": "NED1",
    "Lillestrom": "NOR1",
    "Tromso": "NOR1",
    "Brann": "NOR1",
    "Sochaux": "FRA2",
    "Nancy": "FRA2",
    "Montpellier": "FRA2",
    "Benfica": "POR1",
    "Braga": "POR1",
    "Sporting": "POR1",
    "Porto": "POR1",
    "Gil Vicente": "POR1",
    "Casa Pia": "POR1",
    "Nacional": "POR1",
    "Santa Clara": "POR1",
    "Estoril": "POR1",
    "Famalicao": "POR1",
    "Rio Ave": "POR1",
    "Arouca": "POR1",
    "Estrela Amadora": "POR1",
    "Maritimo": "POR1",
    "Midtjylland": "DEN1",
    "Nordsjaelland": "DEN1",
    "Crvena Zvezda": "SRB1",
    "Trabzonspor": "TUR1",
    "Hajduk": "CRO1",
    "Mjaellby": "SWE1",
    "Kuopio": "FIN1",
    "Gent": "BEL1",
    "Kairat": "KAZ1",
    "Lincoln": "GIB1",
}


def check_consistency(elo_csv_path, supplement_json_path=None):
    """Self-check: every Elo club maps to exactly one registry id, and the
    map covers all 96 Elo clubs plus the 68 supplementary clubs (no
    duplicates, no gaps, no team in neither source; official-spelling
    aliases share the id+club of their hypothesis spelling). Returns a list of
    problems (empty = OK)."""
    import csv
    import json
    problems = []
    elo = {}
    with open(elo_csv_path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            elo[row["club"]] = row["league"]
    if len(elo) != 96:
        problems.append(f"Elo file has {len(elo)} clubs, expected 96")
    mapped_elo = {v[1] for v in TEAM_MAP.values()}
    mapped_96 = mapped_elo & set(elo)
    missing = set(elo) - mapped_elo
    if missing:
        problems.append(f"Elo clubs with no map entry: {sorted(missing)}")
    if len(mapped_96) != 96:
        problems.append(f"96-team Elo clubs mapped: {len(mapped_96)}, expected 96")
    supp = {}
    if supplement_json_path is not None:
        with open(supplement_json_path, encoding="utf-8") as f:
            supp_doc = json.load(f)
        supp = supp_doc["ratings"]
        if supp_doc["teams"] != len(supp) != 498:
            problems.append(f"supplement has {len(supp)} teams, expected 498")
        if supp_doc["snapshot_date"] != "2026-08-31":
            problems.append(f"supplement snapshot_date {supp_doc['snapshot_date']}, expected 2026-08-31")
        if set(supp) & set(elo):
            problems.append("supplement overlaps the 96-team Elo")
    supp_clubs = set(SUPPLEMENT_TEAM_MAP.values())
    mapped_supp = mapped_elo & supp_clubs
    if mapped_supp != supp_clubs:
        problems.append(f"supplement clubs without a TEAM_MAP entry: {sorted(supp_clubs - mapped_supp)}")
    if supp and not supp_clubs <= set(supp):
        problems.append(f"supplement clubs missing from the supplement file: {sorted(supp_clubs - set(supp))}")
    neither = mapped_elo - set(elo) - supp_clubs
    if neither:
        problems.append(f"Map entries with no Elo club in either source: {sorted(neither)}")
    if set(SUPPLEMENT_LEAGUE) != supp_clubs:
        problems.append("SUPPLEMENT_LEAGUE keys do not match SUPPLEMENT_TEAM_MAP clubs")
    # Aliases may repeat an id ONLY with the identical Elo club (and a club
    # may repeat only under the identical id); any other repeat is a clash.
    id_to_club = {}
    club_to_id = {}
    for tid, club in TEAM_MAP.values():
        if id_to_club.setdefault(tid, club) != club:
            problems.append(f"registry id {tid} maps to two Elo clubs")
        if club_to_id.setdefault(club, tid) != tid:
            problems.append(f"Elo club {club} maps to two registry ids")
    if len(TEAM_MAP) != 167:
        problems.append(f"map has {len(TEAM_MAP)} entries, expected 167 (96 + 68 supplement + 3 aliases)")
    if len(VERIFIED_NAMES) != 103:
        problems.append(f"VERIFIED_NAMES has {len(VERIFIED_NAMES)} entries, expected 103")
    unverified = set(TEAM_MAP) - VERIFIED_NAMES
    if len(unverified) != 64:
        problems.append(f"hypotheses: {len(unverified)}, expected 64")
    return problems


if __name__ == "__main__":
    import sys
    p = check_consistency(
        "/home/hatch/workspace/github-selection/football-web/"
        "benchmark-theopenmodel/reference/theopenmodel/public/data/elo-ratings.csv",
        "/home/hatch/workspace/github-selection/football-web/"
        "daily-refresh/elo_supplement_clubelo_20260831.json")
    print(f"map entries: {len(TEAM_MAP)} (verified {len(VERIFIED_NAMES)}, "
          f"hypotheses {len(TEAM_MAP) - len(VERIFIED_NAMES)})")
    if p:
        print("PROBLEMS:")
        for x in p:
            print(" -", x)
        sys.exit(1)
    print("consistency OK: 96/96 Elo clubs + 68/68 supplement clubs mapped, registry ids unique (aliases share id+club)")
