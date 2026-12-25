# Accuracy log (ERRATA)

This project treats accuracy as *fidelity to the best open data plus full transparency about
its limits*. This file logs the checks run against the source data, every correction applied,
and the known errors we disclose rather than patch.

**Two sources**, compared with each other wherever both have something to say:

| | Cliopatria | historical-basemaps |
|---|---|---|
| Used for | every state, its borders and its area: the ribbon and the map | coastline, peoples and cultures, everything before 3400 BC, and a second opinion on state areas |
| Dates | 508, from 3400 BC to 2024 | 52, from 10,000 BC to 2010 |
| Version | [v0.2.2](https://zenodo.org/records/24518977), CC BY 4.0 | [commit `62d8f1a`](https://github.com/aourednik/historical-basemaps/tree/62d8f1a03a71f2d3ff17f2d166f7553f256bce68), GPL-3.0 |
| Described in | [Bennett et al., *Scientific Data* 12:247 (2025)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11822181/) | its repository |

**Pipeline:** `scripts/build-data.mjs`. Areas are the ones Cliopatria publishes, adjusted only
where two states claim the same land (the smaller keeps it) and by the corrections below. Our
coastline changes how the map is drawn, not the figures.

The tables between `begin` and `end` markers are generated from the data by `scripts/errata.mjs`.
`npm run test:film` fails if any check stops passing or any table is out of date.

## Checks against facts from outside the data

<!-- begin:facts -->
| Check | Result | Detail |
|---|---|---|
| 500 BC: the Achaemenid Empire near its peak | pass | 5.55M km² against 5.50M (Taagepera 1979) |
| 323 BC: Alexander's empire from Greece to the Indus | pass | 5.09M km² against 5.20M (Taagepera 1979) |
| AD 100: Rome and Han China are the two largest states | pass | Han China 4.58M, Rome 4.26M, Parthian Empire 2.70M |
| AD 117: Rome at its greatest extent under Trajan | pass | 5.26M km² against 5.00M (Taagepera 1979) |
| 1270: the Mongol Empire, the largest connected land empire | pass | 25.80M km² against 24.00M (Turchin et al. 2006) |
| 1500: the Ottomans, Ming, Inca and Aztecs are all on the map | pass | Ottoman Empire 0.93M, Ming China 4.34M, Inca Empire 2.09M, Aztec Empire 0.18M |
| About 1800: Qing China at its greatest extent, once Tibet is counted with it | pass | 12.52M km² in 1800, against 14.70M for 1790 (Taagepera 1997); in 1790 we show 11.33M with Tibet's 1.25M drawn separately |
| 1810: the Spanish Empire on the eve of independence | pass | 11.59M km² against 13.70M (Taagepera 1997) |
| 1812 and 1815: France shrinks back after Napoleon | pass | 1.07M to 0.63M km² |
| 1895: the Russian Empire at its greatest extent | pass | 22.34M km² against 22.80M (Taagepera 1997) |
| 1920: the British Empire at its greatest extent, all its parts added up | pass | 36.71M km² against 35.50M (Taagepera 1997) |
| 1938: Austria is inside Germany after the Anschluss | pass | Germany 0.50M in 1937, 0.63M in 1938 |
| 1991 and 1992: Russia follows the Soviet Union | pass | USSR 21.92M, then Russia 16.92M |
| 2024: the seven largest countries match their official areas within 5% | pass | Russia 16.95M/17.1M, Canada 10.03M/9.98M, United States 9.44M/9.83M, China (PRC) 9.40M/9.6M, Brazil 8.53M/8.51M, Australia 7.78M/7.74M, India 3.18M/3.29M |
<!-- end:facts -->

The same tests check that, on each of the 508 dates, the ribbon adds up to 100% and no land is
drawn twice (beyond slivers from rounding); that every state is drawn in every year it is
recorded; that every band that stops and starts again has a stated reason, and that the state
named there really held most of the land; and that every link shared from the earlier, one-source
version still opens the right state, and every name it could find is still found.

## The two sources compared

<!-- begin:agreement -->
4,445 area figures were compared at 48 shared dates. Both sources have the state in 2,074 of them, and 1,218 of those (59%) agree within 25%. Of the 1,079 figures of 500,000 km² or more, 331 conflict by more than 2× or appear in one source only.
<!-- end:agreement -->

The ribbon always uses Cliopatria. Where the sources differ by more than 25%, the ribbon can be
hatched (the *Hatch where sources differ* switch) and the details panel shows both figures. Where
they differ by more than 2× on a state of at least 500,000 km², either the data shows which other
state holds the land in the other source, or there is a written ruling below. A ruling says what the
conflict is and how much to trust our figure; it does not change the figure. The articles cited
support the dates and events mentioned; the judgement is ours. `scripts/rulings.json` records the
sentence relied on in each, copied word for word. Most were read in the Wikipedia snapshot of
1 November 2023, four (Huns, Khazars, Pechenegs, Holy Roman Empire) on 24 December 2026.

<!-- begin:rulings -->
| State | Dates | Ruling | Source |
|---|---|---|---|
| Abbasid Caliphate | AD 900 | historical-basemaps shows the caliphate whole. Cliopatria takes out Egypt and the eastern dynasties, which by then ruled themselves. Ours fits the period. | [Abbasid Caliphate](https://en.wikipedia.org/wiki/Abbasid_Caliphate) |
| Ifat & Adal | 1200 | historical-basemaps shows Adal about two centuries early. Cliopatria starts it in 1415, after the Sultanate of Ifat. | [Sultanate of Ifat](https://en.wikipedia.org/wiki/Sultanate_of_Ifat) |
| Afghanistan | 1815 | historical-basemaps gives Punjab, Sind and Kashmir to the Marathas. Cliopatria gives central Punjab to the Sikhs and leaves Multan, Sind and Kashmir with the Durranis, who lost Kashmir in 1819. | [Durrani Empire](https://en.wikipedia.org/wiki/Durrani_Empire) |
| Aksum & Ethiopia | AD 500 to AD 700 | Cliopatria keeps Aksum to its highland core. Published estimates are far larger (1.25M km² in 350), so our band is probably too narrow in 500. | [Kingdom of Aksum](https://en.wikipedia.org/wiki/Kingdom_of_Aksum) |
| Aksum & Ethiopia | 1650 to 1700 | Cliopatria gives Ethiopia land that historical-basemaps divides between the Oromo and Awsa. Ethiopia had lost much of its south to the Oromo by then, so our band is probably too wide. | [Ethiopian Empire](https://en.wikipedia.org/wiki/Ethiopian_Empire) |
| Aksum & Ethiopia | 1900 | historical-basemaps leaves most of what Menelik II conquered unclaimed. Ours is right. | [Ethiopian Empire](https://en.wikipedia.org/wiki/Ethiopian_Empire) |
| Aramaean Kingdoms | 1500 BC to 700 BC | historical-basemaps shades a wide area from the Levant to western Iran as Aramean, even in 1500 BC, centuries before they are recorded. They formed many small states, never one. Cliopatria leaves those out, so our ribbon misses them. | [Arameans](https://en.wikipedia.org/wiki/Arameans) |
| Argentina | 1815 | historical-basemaps adds Artigas's Federal League, which we show as a separate band, and land to the south that the United Provinces did not hold. | [United Provinces of the Río de la Plata](https://en.wikipedia.org/wiki/United_Provinces_of_the_R%C3%ADo_de_la_Plata) |
| Assyria | 700 BC | historical-basemaps still draws states that Assyria had conquered or made subject, such as Aram and Israel. Ours fits the period. | [Neo-Assyrian Empire](https://en.wikipedia.org/wiki/Neo-Assyrian_Empire) |
| Avar Khaganate | AD 600 | Cliopatria draws the whole khaganate; historical-basemaps draws only its core and leaves the rest unclaimed. Taagepera's estimate (0.8M km²) is close to ours. | [Pannonian Avars](https://en.wikipedia.org/wiki/Pannonian_Avars) |
| Greco-Bactria | 200 BC | historical-basemaps gives Bactria more land, over half of it held by no state in Cliopatria. Taagepera's estimate (2.5M km² in 184 BC) also favours a larger state, so our band is probably too narrow. | [Greco-Bactrian Kingdom](https://en.wikipedia.org/wiki/Greco-Bactrian_Kingdom) |
| Belgian Congo | 1900 | historical-basemaps leaves the Congo unclaimed. It was Leopold II's Congo Free State, which we count with the later Belgian colony. Ours is right. | [Belgian Congo](https://en.wikipedia.org/wiki/Belgian_Congo) |
| Britain | 1783 to 1815 | historical-basemaps counts British claims in Canada, such as Rupert's Land, and by 1815 eastern Australia. Nearly all of that is held by no state in Cliopatria, which counts what was settled or governed. | [Rupert's Land](https://en.wikipedia.org/wiki/Rupert's_Land) |
| Britain | 1938 to 1960 | Cliopatria keeps the remaining colonies here. historical-basemaps labels most of them separately. The land is the same. | [British Empire](https://en.wikipedia.org/wiki/British_Empire) |
| British Africa | 1900 | historical-basemaps leaves nearly half of this land unclaimed and labels Egypt and the Cape apart. Britain claimed or occupied nearly all of it by then, though control on the ground was partial. Ours follows the claims. | [Scramble for Africa](https://en.wikipedia.org/wiki/Scramble_for_Africa) |
| British India | 1783 to 1800 | The East India Company ruled Bengal, which historical-basemaps still draws under its nawab or as Indian states. Ours is right. | [Bengal Subah](https://en.wikipedia.org/wiki/Bengal_Subah) |
| Burma | 1530 | We add up the Shan States, Mrauk U, Hanthawaddy and Toungoo. historical-basemaps labels them separately. The land is much the same; Burma was not yet one kingdom. | [Toungoo dynasty](https://en.wikipedia.org/wiki/Toungoo_dynasty) |
| Buyid Emirates | 1000 | historical-basemaps draws the Buyids more than twice as large. The published peak, 1.6M km² in 980, lies between the two, so our band may be too narrow. | [Buyid dynasty](https://en.wikipedia.org/wiki/Buyid_dynasty) |
| Buyid Emirates | 1200 | historical-basemaps still shows the Buyids in 1200. They had lost Baghdad to the Seljuks in 1055 and were gone by 1062. Ours is right. | [Buyid dynasty](https://en.wikipedia.org/wiki/Buyid_dynasty) |
| Carthage | 500 BC to 300 BC | historical-basemaps shades the North African interior, about three-quarters of it held by no state in Cliopatria. Carthage held mainly the coast, and Taagepera's estimate (0.3M km² in 220 BC) is closer to ours. | [Ancient Carthage](https://en.wikipedia.org/wiki/Ancient_Carthage) |
| Central Asian Khanates | 1530 to 1815 | historical-basemaps uses “central Asian khanates” as a catch-all, in 1600 for most land from the Aral Sea to eastern Siberia. Cliopatria draws Bukhara, Khiva and Kokand themselves. Ours is right. | [Khanate of Bukhara](https://en.wikipedia.org/wiki/Khanate_of_Bukhara) |
| Chagatai Khanate | 1492 to 1530 | In 1492 and 1500 historical-basemaps gives the Chagatai much of Mongolia, which Cliopatria gives to the Northern Yuan; in 1530 it has dropped them. Cliopatria draws the eastern khanate, Moghulistan, throughout. | [Moghulistan](https://en.wikipedia.org/wiki/Moghulistan) |
| Chalukya Dynasty | AD 600 | historical-basemaps draws the Chalukyas at the size they reached under Pulakeshin II, a generation later. Cliopatria starts small in 546 and grows. | [Chalukya dynasty](https://en.wikipedia.org/wiki/Chalukya_dynasty) |
| Northern & Southern Dynasties | AD 500 | Cliopatria counts both halves of divided China. historical-basemaps keeps the south under the Jin, a dynasty that fell in 420. | [Northern and Southern dynasties](https://en.wikipedia.org/wiki/Northern_and_Southern_dynasties) |
| Delhi Sultanate | 1200 | historical-basemaps shows the sultanate a few years early. It was founded in 1206. | [Delhi Sultanate](https://en.wikipedia.org/wiki/Delhi_Sultanate) |
| Delhi Sultanate | 1300 | historical-basemaps adds land that no state holds in Cliopatria. The sultanate was growing fast, and Taagepera's estimate for 1312 is 3.2M km², so our band is probably too narrow. | [Delhi Sultanate](https://en.wikipedia.org/wiki/Delhi_Sultanate) |
| Delhi Sultanate | 1400 | historical-basemaps keeps the sultanate at its size before Timur's raid. Bengal, the Deccan and others had broken away. Ours is right. | [Delhi Sultanate](https://en.wikipedia.org/wiki/Delhi_Sultanate) |
| Delhi Sultanate | 1492 | historical-basemaps adds land that no state holds in Cliopatria. Both draw the Lodi sultanate far smaller than its peak. | [Delhi Sultanate](https://en.wikipedia.org/wiki/Delhi_Sultanate) |
| Denmark | 1783 to 1945 | historical-basemaps counts all of Greenland as Danish. Cliopatria shows Greenland as its own band: only the settled coast until 1935, the whole island from 1936, and part of Denmark from 1946. Denmark's claim was real, but most of the island is ice. | [Danish colonization of the Americas](https://en.wikipedia.org/wiki/Danish_colonization_of_the_Americas) |
| Dutch East Indies | 1650 to 1815 | historical-basemaps colours most of the archipelago Dutch from 1650. The Company held ports, Java and the Moluccas; full control came much later. Cliopatria starts the colony in 1800. | [Dutch East Indies](https://en.wikipedia.org/wiki/Dutch_East_Indies) |
| Egypt | 1500 BC | Cliopatria counts the lands the New Kingdom conquered. historical-basemaps draws Nubia and the Levant as separate states. Ours fits the period. | [Ancient Egypt](https://en.wikipedia.org/wiki/Ancient_Egypt) |
| Fatimid Caliphate | 1100 | historical-basemaps still counts land the Fatimids had lost or never closely held, half of it held by no state in Cliopatria. | [Fatimid Caliphate](https://en.wikipedia.org/wiki/Fatimid_Caliphate) |
| French Africa | 1900 | historical-basemaps leaves half of this land unclaimed and labels other parts, such as Algeria and Madagascar, apart. France claimed nearly all of it by then, though control on the ground was partial. Ours follows the claims. | [Scramble for Africa](https://en.wikipedia.org/wiki/Scramble_for_Africa) |
| French Indochina | 1938 | historical-basemaps draws Laos and Cambodia apart. Both were part of French Indochina. Ours is right. | [French Indochina](https://en.wikipedia.org/wiki/French_Indochina) |
| German Colonies | 1900 | historical-basemaps leaves most of this land unclaimed. Germany had held its African colonies since the 1880s, though control on the ground was partial. Ours follows the claims. | [South West Africa](https://en.wikipedia.org/wiki/South_West_Africa) |
| Germanic Kingdoms | AD 300 | Cliopatria draws the Goths north of the Black Sea and Danube as a state. historical-basemaps leaves the land unclaimed. | [Migration Period](https://en.wikipedia.org/wiki/Migration_Period) |
| Germanic Kingdoms | AD 700 | historical-basemaps already gives Spain to the Umayyads in 700. They conquered it in 711. Ours is right. | [Visigothic Kingdom](https://en.wikipedia.org/wiki/Visigothic_Kingdom) |
| Göktürk Khaganates | AD 700 | Cliopatria labels this shape Türgesh but draws it in Mongolia, where the Second Turkic Khaganate ruled from 682. historical-basemaps adds the steppe to the west. The land is right, the label is not, and the band may be too narrow. | [Second Turkic Khaganate](https://en.wikipedia.org/wiki/Second_Turkic_Khaganate) |
| Golden Horde | 1492 to 1500 | historical-basemaps still shows the Horde whole. Cliopatria shows it divided into the Kazakh, Nogai, Sibir and Crimean khanates and a remnant. Ours is right. | [Golden Horde](https://en.wikipedia.org/wiki/Golden_Horde) |
| Greenland | 1880 to 1900 | historical-basemaps draws the whole island. Cliopatria counts only the settled coast. | [Danish colonization of the Americas](https://en.wikipedia.org/wiki/Danish_colonization_of_the_Americas) |
| Gupta Empire | AD 300 | historical-basemaps shows the Gupta Empire a little early. Cliopatria starts it in 324. | [Gupta Empire](https://en.wikipedia.org/wiki/Gupta_Empire) |
| Gupta Empire | AD 500 | historical-basemaps still shows the empire at its peak. The Huns had overrun much of it. Ours is right. | [Gupta Empire](https://en.wikipedia.org/wiki/Gupta_Empire) |
| Haudenosaunee (Iroquois) | 1700 | Cliopatria draws the reach of the League at its peak. historical-basemaps draws peoples there, which we do not count as states. Much of the land was hunting ground, not governed. | [Iroquois](https://en.wikipedia.org/wiki/Iroquois) |
| Hindu Kingdoms | 500 BC to 300 BC | historical-basemaps uses one label for the many small kingdoms of India. Cliopatria draws only the larger ones, such as Magadha, and leaves the rest unclaimed. The larger figure is not one state, but our ribbon does leave these kingdoms out. | [Magadha](https://en.wikipedia.org/wiki/Magadha) |
| Hindu Kingdoms | 1 BC to AD 100 | historical-basemaps puts one label on northern India and the far south. Cliopatria draws the southern kingdoms alone and leaves most of the north unclaimed. Our band is too narrow. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Hindu Kingdoms | AD 600 to AD 800 | historical-basemaps uses one label for many small kingdoms, and in some years stretches it into Southeast Asia. Cliopatria draws only the states it can name. The larger figure is not one state, but our band is too narrow. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Hindu Kingdoms | 1100 | More than half of the historical-basemaps figure is in Borneo, Sumatra and the Malay Peninsula. The rest is north-west India, which Cliopatria gives mostly to the Ghaznavids, Sindh and the Rajput dynasties. Ours counts Kamarupa and the Eastern Gangas, in the east. The two figures do not measure the same states. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Hindu Kingdoms | 1200 | Cliopatria names the Yadavas, Kakatiyas, Eastern Gangas and Hoysalas. historical-basemaps gives nearly all their land to “Rajput Kingdoms”. Ours is more exact. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Hindu Kingdoms | 1500 to 1650 | historical-basemaps labels this land only “Islamic states” or “Islamic and Hindu states”. Cliopatria names some of them, such as the Mughals and the Deccan sultanates, and leaves the rest unclaimed. The larger figure is not one state. | [Delhi Sultanate](https://en.wikipedia.org/wiki/Delhi_Sultanate) |
| Holy Roman Empire | 1700 | historical-basemaps includes Austrian and Prussian land inside the Empire. We show Austria and Prussia as their own bands and count only the smaller states here. | [Holy Roman Empire](https://en.wikipedia.org/wiki/Holy_Roman_Empire) |
| Huns | AD 400 | We count three peoples together: the Huns north of the Black Sea, and the Xionites and Kidarites of Central Asia. historical-basemaps draws only the first. | [Huns](https://en.wikipedia.org/wiki/Huns) |
| Huns | AD 500 | This is the Hephthalite, or White Hun, empire of Central Asia. historical-basemaps leaves it out and gives the land to Persia, the Guptas or nobody. Ours is right. | [Hephthalites](https://en.wikipedia.org/wiki/Hephthalites) |
| Indus Valley Civilization | 3000 BC | historical-basemaps already shows the mature civilisation, which began about 2600 BC. Cliopatria starts small in 3000 BC and grows. | [Indus Valley Civilisation](https://en.wikipedia.org/wiki/Indus_Valley_Civilisation) |
| Japan | 1945 | Cliopatria shows the start of the year, with Japan still holding its conquests; historical-basemaps shows the end, after the surrender. Both are right. Our band drops the following year. | [Occupation of Japan](https://en.wikipedia.org/wiki/Occupation_of_Japan) |
| Jin (Jurchen) | 1200 | historical-basemaps still shows the Liao and Song in northern China, about seventy years after the Jin took it. Ours is right. | [Jin dynasty (1115–1234)](https://en.wikipedia.org/wiki/Jin_dynasty_(1115%E2%80%931234)) |
| Kalmar Union | 1400 | The union dates from 1397. Cliopatria starts it in 1402 and shows Denmark, Norway and Sweden apart until then. The rest of the larger figure is Greenland. | [Denmark](https://en.wikipedia.org/wiki/Denmark) |
| Kalmar Union | 1492 to 1500 | In 1492 historical-basemaps shows the three kingdoms apart; in 1500 it adds all of Greenland. Cliopatria counts the three kingdoms together until 1525. | [Denmark](https://en.wikipedia.org/wiki/Denmark) |
| Kanauj (Harsha) | AD 700 | historical-basemaps keeps a Kanauj state after Harsha, who died in 647. Cliopatria leaves the land unclaimed until the Varman kings of Kannauj in 732. Our ribbon has a gap here. | [Harsha](https://en.wikipedia.org/wiki/Harsha) |
| Kara-Khanid Khanate | 1000 | historical-basemaps leaves the land unclaimed. The Karakhanids took Transoxiana in 999. Ours is right. | [Kara-Khanid Khanate](https://en.wikipedia.org/wiki/Kara-Khanid_Khanate) |
| Kazan Khanate | 1530 | historical-basemaps stretches Kazan past the Urals, half of it over land Cliopatria gives to Sibir. Ours is the better guide. | [Khanate of Kazan](https://en.wikipedia.org/wiki/Khanate_of_Kazan) |
| Khazar Khaganate | AD 700 to AD 900 | The sources agree on the core north of the Caucasus. historical-basemaps draws it smaller than ours in 700, then two to three times larger. Published estimates differ as much: 3M km² in 850 (Turchin et al.) and 1M in 900 (Taagepera). Ours is below both, so our band may be too narrow. | [Khazars](https://en.wikipedia.org/wiki/Khazars) |
| Khmer Empire | AD 900 | historical-basemaps adds more of today's Thailand and Laos. Cliopatria leaves that to other states or to nobody. The empire's outer lands were vassals, so its edge is uncertain. | [Khmer Empire](https://en.wikipedia.org/wiki/Khmer_Empire) |
| Kievan Rus | 1100 | Cliopatria counts the principalities separately by then, as “Rus’ Principalities”, and leaves only Kiev's own land here. The two bands together match historical-basemaps. | [Kievan Rus'](https://en.wikipedia.org/wiki/Kievan_Rus') |
| Cuman-Kipchak Confederation | AD 800 | historical-basemaps leaves this part of the steppe unclaimed in 800. The Kipchaks were nomads, so our edge is not firm. | [Kipchaks](https://en.wikipedia.org/wiki/Kipchaks) |
| Cuman-Kipchak Confederation | AD 900 | historical-basemaps gives this land to the Oghuz Turks. Both were nomads, so neither edge is firm. | [Kipchaks](https://en.wikipedia.org/wiki/Kipchaks) |
| Cuman-Kipchak Confederation | 1000 to 1100 | historical-basemaps draws a much larger area than Cliopatria. These were nomads, so neither edge is firm. | [Kipchaks](https://en.wikipedia.org/wiki/Kipchaks) |
| Kongo & Central Africa | 1530 | Cliopatria draws the Kingdom of Kongo, at 0.13M km², the usual figure for its core. historical-basemaps adds Lunda and Luba, founded about 1665 and 1585. Ours is right. | [Kingdom of Kongo](https://en.wikipedia.org/wiki/Kingdom_of_Kongo) |
| Kongo & Central Africa | 1600 to 1650 | Cliopatria draws the Kingdom of Kongo, at 0.13M km², the usual figure for its core. historical-basemaps adds Lunda, founded about 1665, and Luba, founded about 1585. Ours is right to leave Lunda out, but it leaves Luba out too. | [Kingdom of Kongo](https://en.wikipedia.org/wiki/Kingdom_of_Kongo) |
| Kongo & Central Africa | 1700 to 1800 | historical-basemaps draws Lunda and Luba. Cliopatria draws a much smaller Lunda from 1709 and leaves Luba out. Our band is too narrow. | [Kingdom of Luba](https://en.wikipedia.org/wiki/Kingdom_of_Luba) |
| Korea | 400 BC | historical-basemaps draws Gojoseon. Cliopatria starts Korea in 197 BC, so an early state is missing from the ribbon. | [History of Korea](https://en.wikipedia.org/wiki/History_of_Korea) |
| Kush & Nubia | AD 700 to AD 900 | historical-basemaps extends Nubia across desert that no state holds in Cliopatria, which keeps to the Nile kingdoms of Makuria and Alodia. | [Kingdom of Kush](https://en.wikipedia.org/wiki/Kingdom_of_Kush) |
| Kushan Empire | 100 BC | historical-basemaps shows the Kushan Empire more than a century early. Cliopatria starts it in 30. | [Kushan Empire](https://en.wikipedia.org/wiki/Kushan_Empire) |
| Kushan Empire | AD 100 to AD 200 | historical-basemaps splits the land among Scythians, Indo-Parthians and others, and has no Kushan Empire in 200. For that year Turchin et al. give 2M km², which ours matches, and Taagepera gives 2.5M. | [Kushan Empire](https://en.wikipedia.org/wiki/Kushan_Empire) |
| Kushano-Sasanian Kingdom | AD 300 | historical-basemaps leaves most of this land unclaimed and gives the rest to the Indo-Parthians. Ours is right that a state ruled there. | [Kushano-Sasanian Kingdom](https://en.wikipedia.org/wiki/Kushano-Sasanian_Kingdom) |
| Lakhmids & Ghassanids | AD 600 | We count the two Arab kingdoms on the desert edge together: the Ghassanids, allied to Byzantium, and the Lakhmids, allied to Persia. historical-basemaps leaves most of the land unclaimed. Desert edges are uncertain. | [Sasanian Empire](https://en.wikipedia.org/wiki/Sasanian_Empire) |
| Liao (Khitan) | AD 900 | historical-basemaps shows the Liao a few years early. The Khitan state was proclaimed in 907 or 916. | [Liao dynasty](https://en.wikipedia.org/wiki/Liao_dynasty) |
| Liao (Khitan) | 1000 to 1100 | Cliopatria includes the Mongolian steppe; historical-basemaps leaves it unclaimed or gives it to the Mongols. The larger figure fits accounts of the dynasty, and is still below Taagepera's 2.6M km². | [Liao dynasty](https://en.wikipedia.org/wiki/Liao_dynasty) |
| Italian Africa | 1900 | This is Eritrea and Italian Somalia; Italy took Libya only in 1911. historical-basemaps leaves the land mostly unclaimed. Ours is right. | [Italian Empire](https://en.wikipedia.org/wiki/Italian_Empire) |
| Malay & Indonesian States | 1492 to 1530 | historical-basemaps shades nearly all of Borneo and Sumatra as “Malaysian Islamic states”. Cliopatria draws the sultanates themselves and leaves the interior unclaimed. | [Malacca Sultanate](https://en.wikipedia.org/wiki/Malacca_Sultanate) |
| Malay & Indonesian States | 1650 to 1815 | historical-basemaps colours these sultanates Dutch, or labels them Malaya. They still ruled themselves; the Dutch fought them through the nineteenth century. Ours is right. | [Dutch East Indies](https://en.wikipedia.org/wiki/Dutch_East_Indies) |
| Maratha Confederacy | 1815 | historical-basemaps gives the Marathas Punjab, Sind and land the British had already taken. Ours is right. | [Maratha Empire](https://en.wikipedia.org/wiki/Maratha_Empire) |
| Maurya Empire | 200 BC | historical-basemaps keeps the empire near full size. It had been shrinking since Ashoka's death. Ours is the better guide. | [Maurya Empire](https://en.wikipedia.org/wiki/Maurya_Empire) |
| Maurya Empire | 100 BC | historical-basemaps still shows the Maurya Empire, which ended in 185 BC. Cliopatria gives the land to the Shungas and Satavahanas. Ours is right. | [Maurya Empire](https://en.wikipedia.org/wiki/Maurya_Empire) |
| Merina Kingdom | 1000 to 1800 | historical-basemaps gives all of Madagascar to the Merina from the year 1000. Their kingdom dates from about 1540 and conquered most of the island only after 1787. Ours is right. | [Merina Kingdom](https://en.wikipedia.org/wiki/Merina_Kingdom) |
| Ming China | 1650 | Both draw the Southern Ming, fighting on after 1644, but disagree on how much the Qing had taken. The front moved every year, so both are rough. | [Southern Ming](https://en.wikipedia.org/wiki/Southern_Ming) |
| Mongol Empire | 1100 to 1200 | historical-basemaps shows a Mongol Empire a century before Genghis Khan. There was only a loose confederation. Cliopatria starts in 1206. | [Khamag Mongol](https://en.wikipedia.org/wiki/Khamag_Mongol) |
| Mongolia | 1920 | China had taken back Outer Mongolia from 1919 to 1921. Cliopatria leaves the land to nobody for those years, a hole in its record. | [Bogd Khanate of Mongolia](https://en.wikipedia.org/wiki/Bogd_Khanate_of_Mongolia) |
| Morocco | 1650 to 1700 | historical-basemaps adds the western Sahara almost to the Niger, where Morocco had sent an army in 1591. The dynasty then broke up in civil war. Cliopatria leaves that land unclaimed. Ours is the better guide. | [Saadi Sultanate](https://en.wikipedia.org/wiki/Saadi_Sultanate) |
| New France | 1783 to 1800 | historical-basemaps keeps “New France” after France had lost it. Cliopatria ends it in 1762. Ours is right. | [Canada](https://en.wikipedia.org/wiki/Canada) |
| Nogai Horde | 1530 | historical-basemaps draws the Horde four times larger, over land Cliopatria gives to its neighbours or to nobody. These were nomads, so neither edge is firm. | [Nogai Horde](https://en.wikipedia.org/wiki/Nogai_Horde) |
| Northern Yuan & Mongol Khanates | 1530 | historical-basemaps leaves Mongolia mostly unclaimed. The Mongols had been reunited there under Dayan Khan. Ours is right that there was a state, though its edge is uncertain. | [Northern Yuan](https://en.wikipedia.org/wiki/Northern_Yuan) |
| Numidia & Mauretania | 200 BC | Cliopatria starts the Kingdom of Numidia three years later, in 197 BC. Until then it draws only Mauretania, in today's Morocco, so our band is too narrow on this date. | [Numidia](https://en.wikipedia.org/wiki/Numidia) |
| Oghuz Turks | AD 900 | historical-basemaps runs the Oghuz east across the steppe to Mongolia. Cliopatria draws a state by the Aral Sea and gives over a quarter of the rest to the Kipchaks. | [Oghuz Yabgu State](https://en.wikipedia.org/wiki/Oghuz_Yabgu_State) |
| Ottoman Empire | 1920 | historical-basemaps applies the Treaty of Sèvres, which gave parts of Anatolia to Greece, Italy, France and Armenia. It was never carried out. Ours is right. | [Partition of the Ottoman Empire](https://en.wikipedia.org/wiki/Partition_of_the_Ottoman_Empire) |
| Parthian Empire | 100 BC | historical-basemaps still gives Iran and Mesopotamia to the Seleucids, about forty years after the Parthians took them. Ours is right. | [Parthian Empire](https://en.wikipedia.org/wiki/Parthian_Empire) |
| Pechenegs | 1000 | Cliopatria leaves out the Pechenegs, a nomadic people of the steppe. Our ribbon misses them. | [Pechenegs](https://en.wikipedia.org/wiki/Pechenegs) |
| Poland & Lithuania | 1400 | historical-basemaps draws Poland and Lithuania as one. They shared a king from 1386 but stayed two states, and we show both. | [Polish–Lithuanian Commonwealth](https://en.wikipedia.org/wiki/Polish%E2%80%93Lithuanian_Commonwealth) |
| Portugal | 1880 | historical-basemaps counts inland Angola and Mozambique; Portugal then held mainly the coasts. Ours is the better guide. | [Portuguese Angola](https://en.wikipedia.org/wiki/Portuguese_Angola) |
| Portugal | 1900 | Cliopatria counts Angola and Mozambique in the borders agreed with other powers. historical-basemaps leaves most of them unclaimed or labels them apart. Control on the ground was still partial. | [Portuguese Mozambique](https://en.wikipedia.org/wiki/Portuguese_Mozambique) |
| Qin China | 323 BC | Nearly all the extra land in historical-basemaps belongs to no state in Cliopatria. Qin was growing fast, so the truth probably lies between. | [Qin dynasty](https://en.wikipedia.org/wiki/Qin_dynasty) |
| Rajput Kingdoms | 1000 | historical-basemaps puts one label on many dynasties. Cliopatria adds up the Rajput dynasties it can name. Ours is more exact. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Rajput Kingdoms | 1200 | historical-basemaps puts one label on many dynasties and stretches it over most of India. Cliopatria adds up the Rajput dynasties it can name. Ours is more exact. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Rajput Kingdoms | 1500 | Cliopatria leaves Rajasthan unclaimed, although Mewar was a power there. Our ribbon has a gap here. | [Delhi Sultanate](https://en.wikipedia.org/wiki/Delhi_Sultanate) |
| Rouran Khaganate | AD 400 | The Rouran were united in 402, which is when Cliopatria starts them. historical-basemaps shows them two years early. | [Rouran Khaganate](https://en.wikipedia.org/wiki/Rouran_Khaganate) |
| Rus' Principalities | 1100 to 1200 | Cliopatria adds up all the principalities. historical-basemaps keeps one Kievan Rus in 1100 and labels several principalities separately in 1200. The land is much the same. | [Kievan Rus'](https://en.wikipedia.org/wiki/Kievan_Rus') |
| Rus' Principalities | 1279 | The principalities had fallen to the Mongols. Cliopatria counts them inside the Mongol Empire; historical-basemaps draws them as states. | [Principality of Ryazan](https://en.wikipedia.org/wiki/Principality_of_Ryazan) |
| Saudi Arabia | 1783 | historical-basemaps already shades much of the Arabian interior as one Saudi state. Cliopatria starts with the land around Diriyah and reaches a similar size by 1800. | [Unification of Saudi Arabia](https://en.wikipedia.org/wiki/Unification_of_Saudi_Arabia) |
| Saudi Arabia | 1880 to 1914 | historical-basemaps shades the Arabian interior as one Saudi state, much of it held by no state in Cliopatria. The Saudis lost Riyadh to the Rashidis in 1891 and retook it in 1902. | [Unification of Saudi Arabia](https://en.wikipedia.org/wiki/Unification_of_Saudi_Arabia) |
| Saudi Arabia | 1930 | historical-basemaps still gives the north to other emirates. Ibn Saud had taken all of it by 1926. Ours is right. | [Unification of Saudi Arabia](https://en.wikipedia.org/wiki/Unification_of_Saudi_Arabia) |
| Scythians & Sakas | 500 BC | Cliopatria draws the Scythian kingdom north of the Black Sea. historical-basemaps leaves the same land unclaimed. | [Scythians](https://en.wikipedia.org/wiki/Scythians) |
| Scythians & Sakas | 200 BC to AD 200 | historical-basemaps uses “Scythian” for steppe peoples in general and later for north-west India, which Cliopatria gives to the Kushans, the Western Satraps and others. The larger figure is a people's name, not one state. | [Scythians](https://en.wikipedia.org/wiki/Scythians) |
| Seleucid Empire | 100 BC | historical-basemaps still gives the Seleucids Iran and Mesopotamia, about forty years after the Parthians took them. Ours is right. | [Parthian Empire](https://en.wikipedia.org/wiki/Parthian_Empire) |
| Shang China | 1500 BC | historical-basemaps draws the Shang about eight times larger. Its size is close to Taagepera's estimate (1.25M km² in 1122 BC), so our band is probably too narrow. | [Shang dynasty](https://en.wikipedia.org/wiki/Shang_dynasty) |
| Siam / Thailand | 1100 | historical-basemaps shows Sukhothai more than a century early; Cliopatria starts it in 1241. Before that we count two earlier states, Haripunjaya and Lavo. | [Khmer Empire](https://en.wikipedia.org/wiki/Khmer_Empire) |
| Siam / Thailand | 1530 | historical-basemaps includes lands we count under Laos, the Khmer and the Malay states. Ayutthaya had tributaries, so its edge depends on whether they count. | [Ayutthaya Kingdom](https://en.wikipedia.org/wiki/Ayutthaya_Kingdom) |
| Siam / Thailand | 1783 | historical-basemaps counts the Lao and northern Thai kingdoms that paid tribute to Siam. Cliopatria shows them as separate states. | [Thonburi Kingdom](https://en.wikipedia.org/wiki/Thonburi_Kingdom) |
| Khanate of Sibir | 1492 to 1530 | Cliopatria stretches the khanate north to the Arctic coast. historical-basemaps leaves that forest to its own peoples. The khans held it loosely if at all, so our band is probably too wide. | [Khanate of Sibir](https://en.wikipedia.org/wiki/Khanate_of_Sibir) |
| Sikh Empire | 1800 | historical-basemaps shows the empire at a size it reached later. In 1800 Ranjit Singh had held Lahore for a year. Ours is right. | [Sikh Empire](https://en.wikipedia.org/wiki/Sikh_Empire) |
| Songhai Empire | 1600 | historical-basemaps still shows the empire nine years after Morocco broke it. Cliopatria keeps only a remnant. Ours is right. | [Songhai Empire](https://en.wikipedia.org/wiki/Songhai_Empire) |
| South Africa | 1900 | The Cape was a British colony. Cliopatria counts it under British Africa until 1931, although the Union of South Africa was formed in 1910; in 1900 it counts only Natal here. historical-basemaps labels the Cape apart. | [Cape Colony](https://en.wikipedia.org/wiki/Cape_Colony) |
| South Arabian Kingdoms | 200 BC | historical-basemaps shades much more of southern Arabia. Cliopatria keeps to the kingdoms themselves. | [Ancient history of Yemen](https://en.wikipedia.org/wiki/Ancient_history_of_Yemen) |
| Spain | 1600 | historical-basemaps draws Mexico and Spain, but still shows an Inca state in Peru, which Spain had conquered. Cliopatria counts all of Spanish America, some of it thinly held. Ours is the better guide. | [Spanish Empire](https://en.wikipedia.org/wiki/Spanish_Empire) |
| Srivijaya & Majapahit | AD 700 | historical-basemaps calls most of this land “minor states under Indian influence”. Srivijaya was rising at the time. Ours is the better guide. | [Srivijaya](https://en.wikipedia.org/wiki/Srivijaya) |
| Funj, Darfur & Wadai | 1650 to 1815 | Cliopatria adds up Funj, Darfur and Wadai. historical-basemaps draws part of them and leaves the rest unclaimed. | [Sultanate of Darfur](https://en.wikipedia.org/wiki/Sultanate_of_Darfur) |
| Sumerian City-States | 3000 BC to 2000 BC | historical-basemaps shades one wide area, about nine-tenths of it held by no state in Cliopatria. Sumer was a set of separate cities, so the smaller figure is the better guide. | [Sumer](https://en.wikipedia.org/wiki/Sumer) |
| Tibet | 400 BC to 100 BC | historical-basemaps labels the plateau “Tibet” seven to ten centuries before there was a Tibetan state. Cliopatria starts in 623. | [Tibetan Empire](https://en.wikipedia.org/wiki/Tibetan_Empire) |
| Tibet | AD 900 | historical-basemaps still shows the Tibetan Empire near full size, but it had been breaking up since 842. Ours is the better guide. | [Tibetan Empire](https://en.wikipedia.org/wiki/Tibetan_Empire) |
| Turkey | 1930 | historical-basemaps still applies the Treaty of Sèvres of 1920, which the Treaty of Lausanne replaced in 1923. Ours is right. | [Turkey](https://en.wikipedia.org/wiki/Turkey) |
| Tuyuhun | AD 500 to AD 600 | historical-basemaps leaves the land around Qinghai Lake mostly unclaimed. Cliopatria draws the Tuyuhun kingdom there. Ours is right. | [Tuyuhun](https://en.wikipedia.org/wiki/Tuyuhun) |
| United States | 1783 | historical-basemaps counts all the land the peace treaty gave the United States. Cliopatria leaves almost half of that unclaimed; much of it was still held by Native nations. By legal borders our band is too narrow. | [United States](https://en.wikipedia.org/wiki/United_States) |
| United States | 1815 | historical-basemaps counts the whole Louisiana Purchase and runs on to the Pacific. Cliopatria leaves most of that unclaimed. By legal borders our band is too narrow. | [United States](https://en.wikipedia.org/wiki/United_States) |
| Uyghur Khaganate | AD 900 to 1000 | The khaganate in Mongolia fell in 840. Cliopatria draws the kingdoms the survivors founded in Gansu and Turpan; historical-basemaps still shows the old empire in 900 and nothing in 1000. Ours is right. | [Uyghur Khaganate](https://en.wikipedia.org/wiki/Uyghur_Khaganate) |
| Volga Bulgaria | 1000 | Cliopatria keeps Volga Bulgaria to a small area where the Volga and Kama meet, and never draws it larger. historical-basemaps makes it about sixteen times larger, on land no other state holds. Our band is probably too narrow. | [Volga Bulgaria](https://en.wikipedia.org/wiki/Volga_Bulgaria) |
| Emirate of Bin Shal'an | 1920 | historical-basemaps draws a tribal emirate across northern Arabia. Cliopatria leaves half of the land unclaimed and gives much of the rest to the Saudis, who were taking over the area. | [Unification of Saudi Arabia](https://en.wikipedia.org/wiki/Unification_of_Saudi_Arabia) |
| Kaarta | 1815 | Cliopatria leaves out Kaarta, a Bambara kingdom in today's western Mali. Our ribbon misses it. | [Kaarta](https://en.wikipedia.org/wiki/Kaarta) |
| Tiahuanaco Empire | 1000 to 1200 | historical-basemaps keeps Tiwanaku for two centuries after its cities were abandoned, about 1000. Cliopatria leaves it out altogether, so our ribbon misses its earlier life. | [Tiwanaku Empire](https://en.wikipedia.org/wiki/Tiwanaku_Empire) |
| Xianbei | AD 100 | Cliopatria draws the Xianbei on steppe that historical-basemaps leaves unclaimed. | [Xianbei](https://en.wikipedia.org/wiki/Xianbei) |
| Xianbei | AD 200 | 5.2M km² describes the confederation under Tanshihuai, who died in 182. By 200 it was breaking up, so our band is too wide here. | [Xianbei](https://en.wikipedia.org/wiki/Xianbei) |
| Xinjiang | AD 200 to AD 600 | Cliopatria draws the Protectorate of the Western Regions, or its successors, on land historical-basemaps leaves unclaimed. Chinese rule there came and went, and the protectorate is usually said to end in 439, so our band overstates it. | [Protectorate of the Western Regions](https://en.wikipedia.org/wiki/Protectorate_of_the_Western_Regions) |
| Xinjiang | 1945 | Cliopatria draws only the rebel republic in the north-west; historical-basemaps labels the whole province. Four-fifths of it was under the Republic of China. | [Xinjiang](https://en.wikipedia.org/wiki/Xinjiang) |
| Xiongnu Empire | 400 BC | historical-basemaps shows the Xiongnu Empire about two centuries early. It was founded after 209 BC. | [Xiongnu](https://en.wikipedia.org/wiki/Xiongnu) |
| Xiongnu Empire | AD 100 | Cliopatria keeps a Xiongnu state until 153, on land historical-basemaps leaves unclaimed. The confederation is usually said to end in the late first century, so our band runs late. | [Xiongnu](https://en.wikipedia.org/wiki/Xiongnu) |
| Western Xia | 1000 | historical-basemaps draws Western Xia at a size it reached later. In 1000 the Tangut state was still forming, and most of the land was Uyghur. | [Western Xia](https://en.wikipedia.org/wiki/Western_Xia) |
| Yuezhi | 400 BC to 200 BC | Cliopatria draws the Yuezhi from 404 BC. historical-basemaps leaves the land unclaimed or to peoples until 200 BC, then draws them three times larger. These were nomads, so neither edge is firm. | [Yuezhi](https://en.wikipedia.org/wiki/Yuezhi) |
| Zhou China | 300 BC | Both figures add up the Warring States under the Zhou name; the royal house itself held little. historical-basemaps reaches further, a third of it into land no state holds in Cliopatria. | [Zhou dynasty](https://en.wikipedia.org/wiki/Zhou_dynasty) |
<!-- end:rulings -->

## Our areas against published estimates

Territory estimates by Rein Taagepera and by Peter Turchin and colleagues, as tabulated in
Wikipedia's [List of largest empires](https://en.wikipedia.org/wiki/List_of_largest_empires)
(full references in `scripts/published-areas.json`). These are estimates too, but they were made
independently of both our sources. Where ours is much smaller, the band is probably too narrow.

<!-- begin:published -->
Published peak areas for 90 states. Ours is within 25% of a published figure in the same year for 43, and our own peak, whenever it falls, is within 25% for 51.

| State | Published peak | Ours that year | Our peak | Verdict |
|---|---|---|---|---|
| Mongol Empire | 24.00M, 1270 (Turchin et al. 2006)<br>24.00M, 1309 (Taagepera 1997) | 25.80M<br>not recorded | 27.43M, 1279 | agrees with Turchin et al. 2006 |
| Russian Empire | 22.80M, 1895 (Taagepera 1997, Turchin et al. 2006) | 22.34M | 23.07M, 1900 | agrees |
| Qing China | 14.70M, 1790 (Taagepera 1997, Turchin et al. 2006) | 11.33M | 12.52M, 1805 | peak agrees, in another year |
| Spain | 13.70M, 1810 (Taagepera 1997) | 11.59M | 11.80M, 1806 | agrees |
| Abbasid Caliphate | 11.10M, AD 750 (Taagepera 1997) | 2.74M | 8.15M, AD 778 | **ours is smaller** |
| Umayyad Caliphate | 11.10M, AD 720 (Taagepera 1997) | 9.84M | 9.88M, AD 732 | agrees |
| Yuan (Great Khanate) | 11.00M, 1310 (Taagepera 1997) | 14.25M | 14.25M, 1352 | ours is larger |
| Xiongnu Empire | 9.00M, 176 BC (Taagepera 1979, Turchin et al. 2006) | 4.11M | 5.62M, 144 BC | **ours is smaller** |
| Ming China | 6.50M, 1450 (Taagepera 1997, Turchin et al. 2006) | 4.96M | 6.27M, 1422 | peak agrees, in another year |
| Rashidun Caliphate | 6.40M, AD 655 (Taagepera 1997) | 7.09M | 7.09M, AD 647 | agrees |
| Göktürk Khaganate | 6.00M, AD 557 (Taagepera 1979, Turchin et al. 2006) | 4.98M | 6.42M, AD 561 | agrees |
| Golden Horde | 6.00M, 1310 (Taagepera 1997, Turchin et al. 2006) | 4.93M | 4.93M, 1294 | agrees |
| Han China | 6.50M, AD 100 (Taagepera 1979) | 4.58M | 4.58M, AD 91 | **ours is smaller** |
| Achaemenid Empire | 5.50M, 500 BC (Taagepera 1979, Turchin et al. 2006) | 5.55M | 5.62M, 480 BC | agrees |
| Tang China | 5.40M, AD 715 (Taagepera 1997, Turchin et al. 2006) | 4.03M | 8.73M, AD 661 | ours is smaller that year, larger at its peak |
| Macedon | 5.20M, 323 BC (Taagepera 1979, Turchin et al. 2006) | 5.09M | 5.09M, 323 BC | agrees |
| Ottoman Empire | 5.20M, 1683 (Taagepera 1997, Turchin et al. 2006) | 3.58M | 4.26M, 1595 | peak agrees, in another year |
| Northern Yuan & Mongol Khanates | 5.00M, 1368 (Taagepera 1997) | not recorded | 5.08M, 1552 | peak agrees, in another year |
| Rome | 5.00M, AD 117 (Taagepera 1979, Turchin et al. 2006) | 5.26M | 5.26M, AD 117 | agrees |
| Xin Dynasty | 4.70M, AD 10 (Taagepera 1979) | 4.47M | 4.47M, AD 6 | agrees |
| Tibetan Empire | 4.60M, AD 800 (Taagepera 1997, Turchin et al. 2006) | 3.86M | 3.86M, AD 825 | agrees |
| Timurid Empire | 4.40M, 1405 (Taagepera 1997, Turchin et al. 2006) | 5.14M | 5.14M, 1402 | agrees |
| Fatimid Caliphate | 4.10M, AD 969 (Taagepera 1997, Turchin et al. 2006) | 0.52M | 1.95M, AD 980 | **ours is smaller** |
| Hunnic Empire | 4.00M, AD 441 (Taagepera 1979, Turchin et al. 2006) | 1.22M | 1.89M, AD 451 | **ours is smaller** |
| Mughal Empire | 4.00M, 1690 (Taagepera 1997, Turchin et al. 2006) | 3.41M | 3.76M, 1700 | agrees |
| Great Seljuk Empire | 3.90M, 1080 (Taagepera 1997, Turchin et al. 2006) | 3.13M | 4.14M, 1085 | agrees |
| Seleucid Empire | 3.90M, 301 BC (Taagepera 1979, Turchin et al. 2006) | 2.98M | 2.98M, 301 BC | **ours is smaller** |
| Ilkhanate | 3.75M, 1310 (Taagepera 1997, Turchin et al. 2006) | 3.71M | 3.94M, 1294 | agrees |
| Chagatai Khanate | 3.50M, 1310 (Taagepera 1997)<br>3.50M, 1350 (Turchin et al. 2006) | 2.46M<br>2.45M | 2.46M, 1294 | **ours is smaller** |
| Sasanian Empire | 3.50M, AD 550 (Taagepera 1979, Turchin et al. 2006) | 3.19M | 5.00M, AD 623 | agrees |
| Ghaznavid Empire | 3.40M, 1029 (Taagepera 1997, Turchin et al. 2006) | 2.99M | 2.99M, 1028 | agrees |
| Maurya Empire | 3.40M, 261 BC (Taagepera 1979)<br>5.00M, 250 BC (Turchin et al. 2006) | 3.82M<br>3.95M | 3.95M, 256 BC | agrees with Taagepera 1979 |
| Delhi Sultanate | 3.20M, 1312 (Taagepera 1997, Turchin et al. 2006) | 1.01M | 2.45M, 1333 | **ours is smaller** |
| Northern Song | 3.10M, AD 980 (Taagepera 1997, Turchin et al. 2006) | 2.77M | 2.80M, 1056 | agrees |
| Uyghur Khaganate | 3.10M, AD 800 (Taagepera 1997, Turchin et al. 2006) | 3.03M | 3.89M, AD 763 | agrees |
| Jin China | 3.10M, AD 280 (Taagepera 1979) | 2.97M | 4.37M, AD 283 | agrees |
| Sui China | 3.00M, AD 589 (Taagepera 1979) | 2.02M | 3.43M, AD 612 | peak agrees, in another year |
| Samanid Empire | 2.85M, AD 928 (Taagepera 1997, Turchin et al. 2006) | 3.06M | 3.10M, AD 911 | agrees |
| Median Empire | 2.80M, 585 BC (Taagepera 1979, Turchin et al. 2006) | 2.24M | 2.24M, 600 BC | agrees |
| Rouran Khaganate | 2.80M, AD 405 (Taagepera 1979, Turchin et al. 2006) | 3.87M | 3.87M, AD 407 | ours is larger |
| Byzantine Empire | 2.80M, AD 450 (Taagepera 1979)<br>2.70M, AD 555 (Turchin et al. 2006) | 1.95M<br>2.56M | 2.60M, AD 561 | agrees with Turchin et al. 2006 |
| Liao (Khitan) | 2.60M, AD 947 (Taagepera 1997, Turchin et al. 2006) | 1.92M | 1.92M, AD 936 | **ours is smaller** |
| Greco-Bactrian Kingdom | 2.50M, 184 BC (Taagepera 1979) | 0.68M | 1.36M, 170 BC | **ours is smaller** |
| Maratha Confederacy | 2.50M, 1760 (Turchin et al. 2006) | 1.03M | 1.29M, 1772 | **ours is smaller** |
| Jin (Jurchen) | 2.30M, 1126 (Taagepera 1997, Turchin et al. 2006) | 1.37M | 2.12M, 1206 | peak agrees, in another year |
| Khwarazmian Empire | 2.30M, 1210 (Turchin et al. 2006)<br>3.60M, 1218 (Taagepera 1997) | 3.52M<br>4.02M | 4.02M, 1216 | agrees with Taagepera 1997 |
| Qin China | 2.30M, 220 BC (Taagepera 1979) | 1.52M | 2.13M, 210 BC | peak agrees, in another year |
| Kievan Rus | 2.10M, 1000 (Taagepera 1997, Turchin et al. 2006) | 1.17M | 1.20M, 1034 | **ours is smaller** |
| Mamluk Sultanate | 2.10M, 1300 (Taagepera 1997)<br>2.10M, 1400 (Turchin et al. 2006) | 1.47M<br>1.48M | 1.85M, 1516 | peak agrees, in another year |
| Almohad Caliphate | 2.30M, 1150 (Taagepera 1997)<br>2.00M, 1200 (Turchin et al. 2006) | 0.52M<br>0.93M | 0.95M, 1206 | **ours is smaller** |
| Almoravid Dynasty | 1.00M, 1120 (Turchin et al. 2006) | 1.92M | 1.92M, 1111 | ours is larger |
| Inca Empire | 2.00M, 1527 (Taagepera 1997, Turchin et al. 2006) | 2.09M | 2.09M, 1497 | agrees |
| Kushan Empire | 2.00M, AD 200 (Turchin et al. 2006)<br>2.50M, AD 200 (Taagepera 1979) | 1.94M<br>1.94M | 2.27M, AD 127 | agrees with Turchin et al. 2006 |
| Western Roman Empire | 2.00M, AD 395 (Taagepera 1979) | 2.13M | 2.13M, AD 396 | agrees |
| Ayyubid Sultanate | 2.00M, 1190 (Turchin et al. 2006)<br>1.70M, 1200 (Taagepera 1997) | 1.83M<br>2.03M | 2.03M, 1192 | agrees |
| Gupta Empire | 3.50M, AD 400 (Turchin et al. 2006)<br>1.70M, AD 440 (Taagepera 1979) | 1.99M<br>2.50M | 2.50M, AD 410 | ours is between the two |
| Buyid Emirates | 1.60M, AD 980 (Taagepera 1997, Turchin et al. 2006) | 1.31M | 1.31M, AD 980 | agrees |
| Assyria | 1.40M, 670 BC (Taagepera 1978, Turchin et al. 2006) | 1.40M | 1.44M, 630 BC | agrees |
| Kingdom of Axum | 1.25M, AD 350 (Turchin et al. 2006) | 0.10M | 0.39M, AD 534 | **ours is smaller** |
| Shang China | 1.25M, 1122 BC (Taagepera 1978, Turchin et al. 2006) | 0.15M | 0.15M, 1500 BC | **ours is smaller** |
| Frankish Empire | 1.20M, AD 814 (Taagepera 1997, Turchin et al. 2006) | 1.30M | 1.32M, AD 806 | agrees |
| Srivijaya | 1.20M, 1200 (Turchin et al. 2006) | 0.46M | 0.54M, AD 718 | **ours is smaller** |
| Mali Empire | 1.10M, 1380 (Taagepera 1997, Turchin et al. 2006) | 0.97M | 1.11M, 1415 | agrees |
| Poland & Lithuania | 1.10M, 1480 (Turchin et al. 2006)<br>1.10M, 1650 (Taagepera 1997) | 1.05M<br>0.89M | 1.05M, 1482 | agrees |
| Harsha's Empire | 1.00M, AD 625 (Taagepera 1997)<br>1.00M, AD 648 (Taagepera 1997, Turchin et al. 2006) | 1.06M<br>0.16M | 1.06M, AD 626 | agrees with Taagepera 1997 |
| Gurjara-Pratihara | 1.00M, AD 860 (Taagepera 1997) | 0.64M | 0.92M, AD 783 | peak agrees, in another year |
| Holy Roman Empire | 1.00M, 1050 (Taagepera 1997) | 0.89M | 0.91M, 1169 | agrees |
| Khazar Khaganate | 3.00M, AD 850 (Turchin et al. 2006)<br>1.00M, AD 900 (Taagepera 1997) | 0.75M<br>0.75M | 0.80M, AD 763 | peak agrees, in another year |
| Khmer Empire | 1.00M, 1290 (Taagepera 1997, Turchin et al. 2006) | 0.52M | 0.95M, 1206 | peak agrees, in another year |
| Ptolemaic Egypt | 1.00M, 301 BC (Taagepera 1979) | 0.73M | 0.94M, 281 BC | peak agrees, in another year |
| Qara Khitai | 1.00M, 1130 (Taagepera 1997)<br>1.50M, 1210 (Turchin et al. 2006) | 0.38M<br>2.06M | 2.57M, 1147 | ours is between the two |
| New Kingdom of Egypt | 1.00M, 1450 BC (Taagepera 1978)<br>1.00M, 1300 BC (Turchin et al. 2006) | 0.70M<br>0.70M | 0.71M, 1400 BC | **ours is smaller** |
| Western Xia | 1.00M, 1100 (Turchin et al. 2006) | 0.47M | 0.47M, 1139 | **ours is smaller** |
| Akkadian Empire | 0.80M, 2250 BC (Taagepera 1978) | 0.53M | 0.53M, 2250 BC | **ours is smaller** |
| Avar Khaganate | 0.80M, AD 600 (Taagepera 1979) | 0.96M | 1.02M, AD 617 | agrees |
| Songhai Empire | 0.80M, 1550 (Taagepera 1997) | 0.63M | 0.67M, 1564 | peak agrees, in another year |
| Caliphate of Córdoba | 0.60M, 1000 (Taagepera 1997) | 0.56M | 0.56M, AD 990 | agrees |
| Zhou Dynasty | 0.55M, 1100 BC (Taagepera 1978) | not recorded | 0.70M, 1000 BC | ours is smaller that year, larger at its peak |
| Neo-Babylonian Empire | 0.50M, 562 BC (Taagepera 1978) | 0.70M | 0.70M, 600 BC | ours is larger |
| Satavahana Empire | 0.50M, AD 150 (Taagepera 1979) | 0.60M | 0.89M, AD 106 | agrees |
| Western Satraps | 0.50M, AD 100 (Taagepera 1979) | 0.33M | 0.84M, AD 270 | ours is smaller that year, larger at its peak |
| Magadha & Nanda | 0.50M, 510 BC (Taagepera 1979) | 0.01M | 1.56M, 333 BC | ours is smaller that year, larger at its peak |
| Hittite Empire | 0.45M, 1250 BC (Taagepera 1978) | 0.32M | 0.32M, 1300 BC | **ours is smaller** |
| Xia China | 0.45M, 1800 BC (Taagepera 1978) | 0.09M | 0.09M, 1600 BC | **ours is smaller** |
| Carthage | 0.30M, 220 BC (Taagepera 1979) | 0.35M | 0.45M, 218 BC | agrees |
| Indus Valley Civilization | 0.30M, 1800 BC (Taagepera 1978) | 0.25M | 0.75M, 2300 BC | agrees |
| Mitanni | 0.30M, 1450 BC (Taagepera 1978) | 0.19M | 0.19M, 1500 BC | **ours is smaller** |
| Elam | 0.20M, 1160 BC (Taagepera 1978) | 0.08M | 0.22M, 1150 BC | peak agrees, in another year |
| Urartu | 0.20M, 800 BC (Taagepera 1978) | 0.05M | 0.16M, 615 BC | peak agrees, in another year |
| Aztec Empire | 0.22M, 1520 (Taagepera 1997) | 0.21M | 0.21M, 1502 | agrees |
<!-- end:published -->

## Corrections to Cliopatria

In `scripts/corrections.json`, applied before anything is measured:

<!-- begin:corrections -->
1. **Dutch East Indies, 1895 to 1897.** For 1895–1897 the shapes of the Dutch East Indies and Qajar Persia are swapped: the row named 'Dutch East Indies' covers Iran (44–63E, 25–39N) and 99% of it is Qajar land in the rows immediately before and after. (Source: Cliopatria's own 1894 and 1898 rows; Encyclopaedia Britannica, 'Qajar dynasty'.)
2. **Qajar Dynasty, 1895 to 1897.** The other half of the same swap: this row covers 50–141E, 11S–35N, and 99% of it is the Dutch East Indies in 1898. (Source: Cliopatria's own 1894 and 1898 rows; Encyclopaedia Britannica, 'Dutch East Indies'.)
3. **British Empire, 1943 to 1945.** For three years the African colonies are filed under 'British Empire' instead of 'British Africa', where they are before and after. The land was British either way; without this the band for British Africa collapses from 8.2M to 1.3M km² and back. (Source: Cliopatria's own 1942 and 1946 rows.)
4. **French Fifth Republic, 1958 to 1962.** From 1958 to 1962 the African territories are filed under metropolitan France instead of 'French Africa', where they are until 1957. Same rule of colonial land, consistent label; Algeria leaves in 1963 either way. (Source: Cliopatria's own 1956–1957 row; Encyclopaedia Britannica, 'French Community'.)
5. **United States of America, 2006 to 2013.** Iraq is drawn as United States territory for 2006–2013. The occupation ended and sovereignty passed to an Iraqi government on 28 June 2004; the forces that stayed until 2011 did so at that government's request. (Source: UN Security Council Resolution 1546 (8 June 2004).)
6. **Communist Party of China, 1938 to 1939.** Xinjiang (1.5M km²) is drawn as Communist Party territory in 1938–1939. The party's base was Yan'an; Xinjiang was governed by Sheng Shicai as a province of the Republic of China, under heavy Soviet influence. (Source: A. D. W. Forbes, Warlords and Muslims in Chinese Central Asia (1986); Wikipedia, 'Sheng Shicai'.)
7. **Union of Soviet Socialist Republics, 1940 to 1942.** Xinjiang is drawn as Soviet territory in 1940–1942. The USSR held concessions and garrisoned troops there but never annexed it; it remained a Chinese province under Sheng Shicai. (Source: A. D. W. Forbes, Warlords and Muslims in Chinese Central Asia (1986); Wikipedia, 'Sheng Shicai'.)
8. **United States of America, 1914.** Veracruz is drawn as United States territory in 1914. American forces held the port from April to November of that year; it was never ceded. (Source: Wikipedia, 'United States occupation of Veracruz'.)
9. **Mexico, 1913 to 1919.** Mexico has no row for 1913–1919, so 2M km² falls out of the record for seven years. The Mexican state existed throughout the revolution; the 1912 borders, identical to those of 1920, are carried across. Land another state holds in part of those years, such as the villages the source gives the United States, is left to it for those years only. (Source: Cliopatria's own 1912 and 1920 rows; Wikipedia, 'Mexican Revolution'.)
10. **Ptolemaic Kingdom, 331 BC to 324 BC.** Alexander's conquests of 331–324 BC (up to 4.8M km², Egypt to the Indus) are labelled 'Ptolemaic Kingdom'. Ptolemy only received Egypt as satrap after Alexander died in 323 BC; the land is Alexander's, and Cliopatria itself files it under the Macedonian Empire from 323. (Source: Cliopatria's own 323 BC row; Wikipedia, 'Ptolemaic Kingdom' and 'Wars of Alexander the Great'.)
11. **United States of America, 1941 to 1945.** Greenland (2.2M km²) is drawn as United States territory in 1941–1945. American bases were built there under an agreement that recognised Danish sovereignty. (Source: Agreement relating to the Defense of Greenland, Washington, 9 April 1941.)
12. **Union of Soviet Socialist Republics, 1945 to 1952.** Poland (314,617 km²) is drawn as Soviet territory until 1953. It was a Soviet satellite with Soviet troops, but a separate state with its own government, recognised by the United States and Britain on 5 July 1945 and an original member of the United Nations. Cliopatria's own 1953 borders are carried back. (Source: Potsdam Agreement (2 August 1945); Cliopatria's own 1953 row.)
13. **United States of America, 1946 to 1952.** Japan (410,950 km²) is drawn as United States territory until 1953. The Allied occupation governed through Japan's own government and never annexed the country; it ended on 28 April 1952. Cliopatria's own 1953 borders are carried back. (Source: Treaty of Peace with Japan, San Francisco, 8 September 1951, article 1; Cliopatria's own 1953 row.)
14. **German Confederation, 1820 to 1865.** These rows (281,569–295,446 km²) hold Berlin, Königsberg, Posen, Breslau and Cologne: they are the Kingdom of Prussia, while Bavaria, Hanover, Saxony and the other members of the Confederation have rows of their own. Left as they are, Prussia is missing from 1815 to 1865. (Source: Cliopatria's own rows for the other member states; Wikipedia, 'Kingdom of Prussia'.)
15. **German Confederation, 1815 to 1819.** The other part of the same mislabelling: the 1815–1819 row (343,946 km²) joins Prussia to some of the smaller states. The part inside the 1820 borders is Prussia. (Source: Cliopatria's own 1820 row; Congress of Vienna, Final Act (9 June 1815), articles 23–25.)
16. **Union of Soviet Socialist Republics, 1969 to 1991.** Czechoslovakia (129,198 km²) is drawn as Soviet territory for 23 years. Soviet troops stayed after the invasion of August 1968, but it remained a separate state with its own government and a member of the United Nations. Cliopatria's own 1968 borders, which match the Czech Republic and Slovakia of 1992, are carried on. (Source: Cliopatria's own 1953–1968 and 1992 rows; Wikipedia, 'Czechoslovak Socialist Republic'.)
17. **United States of America, 1967 to 1972.** South Vietnam (170,000 km²) is drawn as United States territory for 1967–1972. American forces fought there at the request of the Republic of Vietnam, which kept its own government throughout; the United States never annexed it. (Source: Paris Peace Accords (27 January 1973); Cliopatria's own 1956–1966 and 1973–1975 rows.)
18. **Union of Soviet Socialist Republics, 1979 to 1989.** The north of Afghanistan, and Kabul until 1982, are drawn as Soviet territory (9–17% of the country). Soviet troops fought there for the government in Kabul; the country was never annexed. (Source: UN General Assembly Resolution ES-6/2 (14 January 1980); Geneva Accords (14 April 1988).)
19. **Republic of El Salvador, 1979 to 1991.** El Salvador has no row for 1979–1991 and is an empty hole in the map. The state existed throughout its civil war; the 1978 borders, identical to those of 1992, are carried across. (Source: Cliopatria's own 1978 and 1992 rows; Wikipedia, 'Salvadoran Civil War'.)
20. **Kingdom of Italy, 1944.** In 1944 the row for the Kingdom of Italy holds only 316 km², so Rome, the south, Sicily and Sardinia belong to nobody. They were governed by the kingdom, which had changed sides in 1943, with the Allies. The 1945 borders are used wherever no other state is drawn; the north stays with Germany. (Source: Cliopatria's own 1943 and 1945 rows; Wikipedia, 'Kingdom of Italy'.)
21. **United States of America, 1916 to 1935.** Haiti is drawn as United States territory for 1916–1935. United States marines occupied it from 1915 to 1934, but it kept its own president and was never annexed. (Source: Haitian–American Convention (16 September 1915); Wikipedia, 'United States occupation of Haiti'.)
22. **United States of America, 1916 to 1923.** The Dominican Republic is drawn as United States territory for 1916–1923. It was under a United States military government, but its sovereignty was never ended. (Source: Wikipedia, 'United States occupation of the Dominican Republic (1916–1924)'.)
23. **United States of America, 1908 to 1910.** Cuba is drawn as United States territory for 1908–1910. The second occupation (1906–1909) was a provisional administration of the Republic of Cuba, not an annexation. (Source: Wikipedia, 'Second Occupation of Cuba'.)
24. **Empire of Brazil, 1870 to 1876.** Paraguay is drawn as Brazilian territory for 1870–1876. Brazil occupied it after the Paraguayan War, but a Paraguayan government sat in Asunción from August 1869. Cliopatria's own 1877 borders are carried back. (Source: Wikipedia, 'Paraguayan War'; Cliopatria's own 1877 row.)
25. **Portuguese Empire, 1805 to 1808.** Santo Domingo, today's Dominican Republic, is drawn as Portuguese for 1805–1808. Spain ceded it to France in 1795, and a French garrison held it until 1809. Portugal never did. (Source: Peace of Basel (22 July 1795); Wikipedia, 'Captaincy General of Santo Domingo'.)
26. **Hungarian Nationalists, 1956 to 1957.** All of Hungary is labelled 'Hungarian Nationalists' for 1956–1957. The uprising against the People's Republic lasted from 23 October to 10 November 1956 and did not replace the state. (Source: Wikipedia, 'Hungarian Revolution of 1956'.)
27. **East Africa Protectorate, 1961 to 1972.** Britain's remaining African colonies, from the Gambia to Rhodesia, are labelled 'East Africa Protectorate' for 1961–1972. That was the name of what is now Kenya, and it ended in 1920; until 1960 the same land is 'British Africa'. (Source: Cliopatria's own 1960 row; Wikipedia, 'East Africa Protectorate'.)
28. **Kuomintang, 1917 to 1923.** The republic governed from Beijing is labelled 'Kuomintang' for 1917–1923. The Kuomintang then held little more than Canton; the government in Beijing was the internationally recognised one until 1928. (Source: Wikipedia, 'Beiyang government'.)
29. **Kingdom of Spain, 1529 to 1555.** Austria, Bohemia and western Hungary (about 250,000 km², and 329,000 from 1540) are drawn as part of Spain for 1529–1555. Charles V ruled Spain, but his brother Ferdinand held these lands: Austria from 1521–1522, Bohemia and Hungary from 1526. Cliopatria itself draws them as the Habsburg Monarchy from 1556. (Source: Cliopatria's own 1528 and 1556 rows; Wikipedia, 'Ferdinand I, Holy Roman Emperor'.)
30. **Ottoman Empire, 1529 to 1533.** Vienna and the land around it are drawn as Ottoman for 1529–1533. The siege of 1529 lasted under three weeks and failed. (Source: Wikipedia, 'Siege of Vienna (1529)'.)
31. **Ottoman Empire, 1529 to 1533.** The road to Vienna: a strip of western Hungary (about 14,000 km²), Sopron included, is Ottoman for the same years and Hungarian before and after. (Source: Cliopatria's own 1528 and 1534 rows.)
32. **Ottoman Empire, 1683 to 1686.** The same after the second siege: it lasted from July to 12 September 1683 and failed. (Source: Wikipedia, 'Battle of Vienna'.)
33. **Kingdom of England, 1609 to 1639.** Scotland is drawn as part of the Kingdom of England for 1609–1639. King James inherited England in 1603, but the two stayed separate kingdoms, each with its own parliament, until the Union of 1707. The part of Ulster that the 1608 row gives Scotland is left with England. (Source: Cliopatria's own 1608 row; Wikipedia, 'Union of the Crowns'.)
34. **Kingdom of England, 1662 to 1705.** The same after the Commonwealth, which joined the two by force until 1660. From 1706 we follow the source. (Source: Cliopatria's own 1608 row; Wikipedia, 'Kingdom of Scotland'.)
35. **Grand Duchy of Berg, 1814.** Northern and eastern France, Paris included, Belgium and the Rhineland (about 96,000 km²) are labelled as the Grand Duchy of Berg, a small state on the Rhine that had been dissolved in 1813. (Source: Cliopatria's own 1813 row; Wikipedia, 'Grand Duchy of Berg'.)
36. **French Louisiana, 1803 to 1804.** Haiti is labelled 'French Louisiana' for 1803–1804. It was the French colony of Saint-Domingue until it declared independence on 1 January 1804; the Empire of Haiti follows from 1805. (Source: Cliopatria's own 1802 and 1805 rows; Wikipedia, 'Saint-Domingue'.)
37. **French Louisiana, 1803 to 1804.** The east of the island has the same label. Spain ceded it to France in 1795 and the colony of Saint-Domingue took it over in 1801. (Source: Wikipedia, 'Captaincy General of Santo Domingo'.)
38. **British Cape Colony, 1797 to 1802.** Freetown and its surroundings (3,573 km²) are labelled 'British Cape Colony', at the other end of Africa, for 1797–1802. It was the British settlement of Sierra Leone throughout. (Source: Cliopatria's own 1788 row; Wikipedia, 'Sierra Leone Colony and Protectorate'.)
39. **British Cape Colony, 1803 to 1805.** In 1803–1805 the Cape was Dutch again, and this land is all the 'British Cape Colony' row holds. (Source: Cliopatria's own 1788 row; Wikipedia, 'Sierra Leone Colony and Protectorate'.)
40. **British Cape Colony, 1806 to 1884.** Freetown has the same label again for 1806–1884, and with it the rest of Sierra Leone: 3,573 km² until 1819, about 24,000 from 1820 and 77,000 from 1828. We correct the name and keep the source's extent, although the interior became British only in 1896. (Source: Cliopatria's own 1788 row; Wikipedia, 'Sierra Leone Colony and Protectorate'.)
41. **Dutch Gold Coast, 1861 to 1872.** Lagos (about 5,000 km²) is labelled 'Dutch Gold Coast' for 1861–1872. Britain annexed it in 1861; the source files it with the British Gold Coast from 1873. (Source: Wikipedia, 'Lagos Colony'.)
42. **Kazakh Khanate, 1475 to 1501.** Samarkand (until 1501) and Bukhara (until 1496) are drawn as part of the Kazakh Khanate from 1475. They were the seat of the Timurids until the Uzbeks under Muhammad Shaybani took them; the Kazakhs held the steppe to the north. (Source: Wikipedia, 'Timurid Empire' and 'Muhammad Shaybani'.)
43. **Aquitaine, AD 661 to AD 673.** Most of the Frankish kingdom, Paris included, is labelled 'Aquitaine' for 661–673, and until 665 the Franks are left with 91 km². The Merovingian kings ruled there throughout; Aquitaine is the land south of the Loire. (Source: Cliopatria's own 660 and 674 rows; Wikipedia, 'Francia'.)
44. **Ptolemaic Kingdom, 31 BC.** Greece, Asia Minor, Syria and Cyrenaica (about 720,000 km²) are drawn as Ptolemaic in 31 BC. They were Roman provinces under Mark Antony, who fought Octavian as Cleopatra's ally. (Source: Cliopatria's own 32 BC and 30 BC rows; Wikipedia, 'War of Actium'.)
45. **British Empire, 1820 to 1839.** Hanover (about 38,000 km²) is drawn as part of the British Empire for 1820–1839. It shared a king with Britain until 1837, but was a separate kingdom and a member of the German Confederation. (Source: Cliopatria's own 1840 row; Wikipedia, 'Kingdom of Hanover'.)
46. **New Caledonia, 1859.** Saigon and the lands around it are labelled 'New Caledonia', an island 7,000 km away, in 1859. (Source: Cliopatria's own 1860 row; Wikipedia, 'French Cochinchina'.)
47. **Assyrian Egypt, 650 BC to 616 BC.** The whole Assyrian empire (1.3–1.4M km²), Nineveh included, is labelled 'Assyrian Egypt' for 650–616 BC. (Source: Cliopatria's own 651 BC and 615 BC rows.)
48. **New Netherland, 1622 to 1669.** The Dutch colonies in Brazil, Guiana and the Caribbean share one row with New Netherland, on the Hudson, under the name of the smallest. At its largest, in 1642, more than nine tenths of it is in South America. The Dutch West India Company governed them all. (Source: Wikipedia, 'Dutch West India Company' and 'Dutch Brazil'.)
<!-- end:corrections -->

## Corrections to historical-basemaps

Also in `scripts/corrections.json`. These affect the peoples shown under the states, the maps
before 3400 BC, and the second opinion; none of them reaches the ribbon any more.

1. **1500 BC, "Zhoa" → "Shang".** The snapshot labels the Chinese heartland "Zhoa"; around
   1500 BC that polity is the Shang state (c. 1600–1046 BC). "Zhoa" appears to be a garbled
   "Zhou", which had not yet risen. (Britannica, *Shang dynasty*; Cambridge History of
   Ancient China, 1999.) The same string at 1000 BC *is* kept as Zhou — the Western Zhou era —
   via a name alias rather than a correction.
2. **1930, "White Russia" → "USSR".** The 1930 snapshot labels the entire Soviet Union
   (spanning −180…180°E) "White Russia". The USSR existed from December 1922 and the White
   movement was defeated by 1923; the sibling 1920 snapshot labels the union "USSR" and uses
   "White Russia" for the Belarus region (its literal meaning), which we follow.
   (Britannica, *Soviet Union*.)

3. **700 AD, "Sui Empire" → "Tang Empire".** The Sui fell in 618; in 700 China was ruled
   by the Tang (618–907). The label appears carried over from the 600 AD snapshot.
   (Britannica, *Tang dynasty*.)
4. **700 AD, "Sasanian Empire" / "Sasanian dependencies" / "Hejaz" → "Umayyad Caliphate".**
   The Sasanian state was destroyed by the Arab conquest (last king killed 651); by 700 Iran,
   Mesopotamia and the Hejaz were governed by the Umayyad Caliphate. Before these relabels
   the snapshot drew the caliphate at 1.7M km²; after them it reaches ~4.8M km². **It remains
   under-drawn**: the dataset shows Egypt and the Maghreb — Umayyad by 700 — as unlabeled or
   nomadic zones, and no relabel can supply missing geometry. (Britannica, *Sasanian
   dynasty*, *Umayyad dynasty*.)
5. **1492–1880, "Papua New Guinea" → "Papuans".** Six pre-colonial snapshots label eastern
   New Guinea with the name of a state founded in 1975, and the pipeline had counted it as
   0.42M km² of state land (0.6% of the 1492 world). No state existed there; the polygon is
   rendered as a cultural zone under the dataset's own "Papuans" label. The 1900 snapshot
   (German north, British south, drawn as one shape) is left as the dataset gives it; from
   1914 the shape is resolved to Australian administration and from 1975 to the independent
   state by year-scoped aliases. (Britannica, *Papua New Guinea*.)
6. **1000 AD, Greenland "Denmark-Norway" → "Norse Greenland".** The snapshot labels all of
   Greenland (2.1M km²) with a union that only formed in 1524. The Norse settlements founded
   c. 985 governed themselves until they accepted Norwegian sovereignty in 1261; Denmark's
   colonial claim dates from 1721. Rendered as a cultural zone, so it no longer adds two
   million km² to the Danish stream. The 1400 and 1500 "Kalmar Union" labels for Greenland
   are kept as the dataset's reading of the crown's nominal claim. (Britannica, *Greenland*.)
7. **1938 and 1945, "Israel" → "Mandatory Palestine".** Israel was proclaimed on 14 May
   1948; in both snapshots the territory was the British Mandate for Palestine (1920–48).
   (Britannica, *Palestine*, *Israel*.)
8. **1492, "Chimú", "Wari" and "Quechua" → "Inca Empire".** The snapshot has no Inca
   polygon at all: the north coast keeps "Chimú" (conquered by the Inca c. 1470), the central
   highlands "Wari" (an empire that collapsed by c. 1100), and the heartland is drawn only as
   the Quechua people. All three were the Inca Empire in 1492; relabelled, they give the Inca
   stream about 0.9M km² there instead of nothing. **It remains under-drawn** (conventional
   estimate ~2M km²): Ecuador, the Bolivian altiplano and north-west Argentina are drawn as
   other peoples and are left as cultural zones rather than reconstructed. (Britannica,
   *Chimú*, *Huari*, *Inca*.)

## How historical-basemaps labels are cleaned (not historical judgments)

- **Junk `SUBJECTO` values**: the 100 AD snapshot contains a 17.6M km² polygon with no `NAME`
  and `SUBJECTO: "1"` covering the unorganized interior of Asia. `SUBJECTO` is used as a
  fallback name only when it contains at least one letter; this polygon is therefore
  classified as unclaimed land, which is what its geography indicates.
- **Upstream misspellings** are mapped to canonical polities via aliases. Other states' typos are
  corrected for display via `stateLabels`, and cultural zones' via `cultureLabels`, in `scripts/curation.json` (geometry
  untouched): "Khoiasan" (Khoisan), "Anglo-Egyption Sudan", "Poland-Llituania", "Zhow
  states", "Celltic Hallsatt culture", "Cimerians", "Peshemegs" (Pechenegs),
  "Satavahanihara", "Makkura" (Makuria), "Quazaq Khanate", "Turcik tribes", "Castille",
  "Kwarizm-Shah", "Bukara Khanate", "Rajastan", "Kingdom of Kassander",
  "Eastern North Amercian hunter-gatherers", "Caloosahatchee cultureure", "Dakapeng"
  (Dapenkeng), "Naquada" (Naqada), "Sambian-Nothangian" (Natangian), "Volga-Kamm"
  (Volga-Kama), "Plateau fichers", among others. French plural forms ("Papous", "Sarmates",
  "Daces", "Touareg") are given their English names, and spelling variants of one zone
  ("Athabascan"/"Athabaskan", "Saami"/"Sámi") are merged. Peoples that the dataset draws
  as states (Yayoi, Sámi, Olmec, Blemmyes, Pomo, Shoshoni, Apache, Māori, the Old Prussians, and
  the Aboriginal Australian Kalaamaya, Badimaya and Kungarakany) are classified as cultural
  zones so they do not enter the state-land denominator.
- **"Kushites" in 700 are Cushites.** The shape lies in the Horn of Africa, over 1,000 km from Kush, and
  the 900 snapshot labels the same place "Cushites". It is a people there, not part of Kush &
  Nubia, as the earlier version of this site had it.
- **"Mali" across eras.** The dataset uses the bare label for the Mali Empire's remnant
  through 1715 and for French Sudan in 1945 (the modern republic dates from 1960); the
  alias ranges follow those uses (Mali Empire to 1750; modern Mali from 1900).
- **Indigenous-nation mosaics.** From 1492 the dataset fills the Americas, Australia and
  Siberia with hundreds of named peoples (Ute, Crow, Emberá, Wiradjuri, Nenets…) drawn like
  polities — 8–16% of nominal state land in 1492–1715 for North America, 14% for South
  America in 1492, 7–9% for Australia in 1600–1800. These are peoples, not states, so every
  uncurated polygon inside those regions and eras is classified as a cultural zone
  (`indigenousZones` in `scripts/curation.json`; South America and the Caribbean only in
  1492, before colonial claims cover them); real states and colonial territories inside the
  boxes (the Kazan Khanate, the Muisca, Spanish Florida, Virginia, the Victoria colony) are
  curated by name or excepted. Mesoamerica is left as the dataset classifies it, because
  there states (Aztec, Tarascan, Mixtec) and peoples (Otomí, Lenca) sit side by side.
- **Colonial and post-colonial Africa.** German, Portuguese, Dutch and Italian colonial
  holdings are grouped under their metropole families; the larger post-independence states are
  curated as individual polities in the Africa family so that the 1994 and 2010 maps read
  as coherent shades rather than uncurated gray.

## Events whose state is recorded a little late

Every event opens on its own year. For these, the source first draws the state some years after
the conventional date, so the event's own state is not yet on the map:

<!-- begin:events -->
| Event | State | Why |
|---|---|---|
| 3100 BC: Narmer unifies Upper and Lower Egypt | Egypt | Cliopatria first draws Egypt in 3000 BC. |
| 2334 BC: Sargon of Akkad forges the first empire | Akkadian Empire | Cliopatria first draws the Akkadian Empire in 2300 BC. |
| 753 BC: Legendary founding of Rome | Rome | The traditional date; Cliopatria first draws Rome in 750 BC. |
| 321 BC: Chandragupta founds the Maurya Empire | Maurya Empire | Cliopatria first draws the Maurya Empire in 318 BC. |
| AD 960: Song dynasty founded | Song China | Cliopatria first draws Song China in 961. |
| 1325: Tenochtitlan founded on Lake Texcoco | Aztec Empire | Cliopatria first draws the Aztecs in 1326. |
| 1949: People's Republic of China proclaimed | China (PRC) | Cliopatria's Republic of China runs to the end of 1949, the People's Republic from 1950. |
<!-- end:events -->

## Known errors and limits, not patched

**Wrong or missing in Cliopatria:**

- **The Inca in 1492.** 0.54M km², against about 2M conventionally. The jump to 2.09M is recorded
  in 1497, although most of the conquests were made before 1493. historical-basemaps is no better
  (0.9M after our correction).
- **Korea, 1260–1362.** Goryeo is counted inside the Mongol Empire, then Yuan China. It was a vassal kingdom
  that kept its own king. Until 1278 only the island of Tamna (Jeju) is left in the Korean band. Both
  sources draw it this way.
- **Constantinople, 1261–1278**, stays with the Latin Empire. The Byzantines retook it in 1261.
- **Assyria** holds Memphis and Thebes until 616 BC, although Egypt had been independent under Psamtik I since
  about 655 BC.
- **Tashkent, 1475–1501,** is drawn as part of the Kazakh Khanate. It was Timurid until about 1485, then
  belonged to the khans of Moghulistan.
- **The Low Countries, 1482–1581,** change between "House of Habsburg", "Habsburg Monarchy" and "Spain" every few decades.
  They were one inheritance, held by Charles V from 1506 and by Philip II of Spain from 1555.
- **Scotland** has no state in 1640–1652, and is counted under England in 1706–1708, a year before the
  Union of 1707. We correct 1609–1639 and 1662–1705 above. In 1552–1608 it also has the east of Ulster.
- **Southern China, 1673–1682** (up to 1.9M km²) is labelled "Southern Ming". The last Ming claimant on the
  mainland was killed in 1662. This was the Revolt of the Three Feudatories, whose leader Wu Sangui made
  himself emperor of a new Zhou dynasty in 1678; only Taiwan still used the Ming calendar.
- **The Nalyvaiko Uprising, 1595–1599,** covers 283,000 km² of Poland-Lithuania. It was a Cossack revolt of 1594–1596
  and never held a territory that size.
- **Hungary, 1850–1852,** stays the independent state of the 1848–1849 revolution. Austria and Russia ended it in August 1849.
- **Prussia, 1807–1814 and 1866–1867.** Its heartland is filed under France in 1807–1808 and then, until 1814,
  under the Confederation of the Rhine, which Prussia never joined. For 1866–1867 one row called the
  German Confederation joins it to Hanover, Saxony and Hesse. We correct 1815–1865 above; in these
  years Cliopatria has no border that would separate Prussia from its neighbours.
- **Land under military occupation** is mostly drawn as the occupier's, although little of it was annexed.
  - *1915–1918.* Germany holds Belgium and Luxembourg. Austria-Hungary holds Serbia and Montenegro from
    1916 and most of Albania, and most of Romania in 1917–1918.
  - *Earlier.* Germany (at first the North German Confederation) holds Paris and northern France in 1870–1872.
    Its troops were in the city itself for two days, in March 1871, and left the last towns in 1873. Napoleon's France holds Berlin in
    1807–1808 and Moscow in 1812–1813.
  - *1919–1923.* Britain holds Constantinople and the Rhineland around Cologne.
  - *1940–1944.* Germany holds Norway, Denmark, the Low Countries, all of Poland from 1942, Serbia, and
    northern France (Vichy France holds the rest until 1942, Germany nearly all of it in 1943–1944).
    Croatia and Bosnia are the Independent State of Croatia. Italy and Bulgaria hold other parts of
    Yugoslavia. Most of Greece is German in 1941 and 1944; in 1942–1943 Italy has about half of it. In the
    Soviet Union, Germany holds the Baltic states, Belarus and Ukraine from 1942, and at its widest, in 1943, land
    as far as Rostov.
  - *Japan* holds eastern China from 1938, northern Indochina from 1941 and the rest in 1945, Malaya and the Philippines
    from 1942, and Burma and the Dutch East Indies from 1943. All of it ends by 1946.
  - *Allied occupations.* Iceland is British in 1940–1941 and American in 1942–1945. In Iran, Britain holds
    the south (18%) in 1942–1945 and the Soviet Union the north-west (11%) in 1942–1946. Iraq is
    British in 1943–1946.
  - *After 1945.* The Soviet Union holds Czechoslovakia, Hungary, Romania and Bulgaria in 1945–1946,
    eastern Germany until 1948, and in 1946–1947 North Korea and 1.3M km² of Manchuria. The United
    States, Britain and France divide the rest of Germany until 1949, with the British zone drawn as
    American from 1947. Austria is divided among all four in 1945 and still partly Soviet in 1946. South
    Korea is American in 1946–1947.
  - *Israel* holds Sinai in 1956–1957, 1967–1972 and 1976–1982, and the Golan Heights from 1967.

  We correct Poland and Japan, which would otherwise be missing until 1953, and the later cases in the
  list above. The peaks of the Soviet Union (24.3M km²) and the United States (10.0M), both in 1946,
  include occupied land.
- **Berlin, 1945–1990**, is drawn as four occupied sectors (British, French, American and Soviet), but they lie
  about 10 km too far north, and the south of the city, West Berlin's districts included, is drawn as
  East Germany. In 1973–1975 the French and Soviet sectors are too. All four together are under 1,000 km².
- **Civil wars are drawn by who held the ground.** In 1992–1995 the parts of Bosnia (61%) and Croatia (27%)
  held by Serb forces count as Serbia-Montenegro. Most of Afghanistan is labelled as the mujahideen's in
  1987–1995, although the government they fought lasted in Kabul until 1992. China in 1924–1929 is
  labelled "Kuomintang", although the government in Beijing was the recognised one until 1928.
- **The Chaco** is drawn as Bolivian until 1935. Bolivia and Paraguay both claimed it, and the war of
  1932–1935 gave most of it to Paraguay.
- **Independence is often dated a little late,** usually by one to four years: East Timor appears in 2006
  (independent in 2002), South Sudan in 2014 (2011) and Fiji in 1973 (1970). Haiti, independent on 1 January
  1804, is still the colony of Saint-Domingue that year.
- **The Gold Coast** is Dutch until 1872, British forts included: Cape Coast had been the British headquarters
  since the 1660s, and Britain bought the Danish forts at Accra in 1850.
- **The Grand Duchy of Berg** is left with land in Thuringia and Hesse until 1827. The duchy lay on the Rhine and ended
  in 1813.
- **Twelve small countries are missing in 2024:** Comoros, Kiribati, Liechtenstein, the Maldives, the Marshall
  Islands, Nauru, Samoa, San Marino, Tonga, Tuvalu, Vatican City, and the State of Palestine (Gaza has a row
  of its own; the West Bank is drawn as Israel's). A few islands are filed under the wrong owner for some
  years, such as the Seychelles under the Cape Colony until 1884 and South Africa in 1973–1975, the Gambia
  under the Cape Colony from 1820 to 1884, and Anguilla, a British colony since 1650, under France until 1944.
- **The Khanate of Sibir in 1475** reaches 4.4M km², north to the Arctic coast. The
  khanate was a loose set of dominions under a khan's nominal authority, so this is probably far
  too wide.
- **Land drops out of the record in some rebellions and civil wars,** although states or rulers held it:
  Arabia, Egypt and southern Iraq in 682–691 (Ibn al-Zubayr's caliphate), the Ganges plain in 1857–1858,
  Xinjiang in 1864–1876 (the state of Yaqub Beg), Manchuria and other parts of China in 1917–1928,
  Mongolia in 1920–1921, the Thirteen Colonies in 1775, Missouri, Kentucky and Maryland in 1861, and central Mexico in 1864.
- **It also drops out in some changes of ruler:** Italy in 476–489, and Rome and the south until 499 (Odoacer, then
  Theoderic); Naples and Sicily in 1279–1284, though Charles of Anjou held both until 1282 and Naples after
  that; Kandahar in 1507–1525 and Afghanistan in 1534–1546; and Buenos Aires, refounded in 1580, until 1771.
- **States that are probably drawn too small** are the ones marked so in the table of published
  estimates, above all the Xiongnu, Aksum, Shang China, the Fatimids, the Almohads and the Huns.

**Limits of the method:**

- **Before 1000 BC the record is coarse.** There are 23 dated maps in those 2,400 years, up to 300 years
  apart. Where more than 50 years pass between maps, the ribbon blurs the edges that moved,
  because the change could have come at any time in between.
- **The ribbon starts at 3400 BC.** The earlier version began at 4000 BC on labels from
  historical-basemaps that this log had already flagged as anachronistic. The map still goes back
  to 10,000 BC.
- **Less state land from 1500 to 1880 than before.** Cliopatria draws land a state controlled where
  historical-basemaps often draws what it claimed, such as Spanish North America or Portuguese
  Brazil's interior. State land is 17% lower in 1500, 24% lower in 1815 and 13% lower in 1880 than in
  the earlier version; from 1914 on the two are within about 3%. Bands in those centuries are
  shares of a smaller total.
- **Border precision is not recorded.** Cliopatria does not rate how certain a border is. The map
  dashes every border before 1650, uses finer dashes until 1815, and solid lines after that. That
  reflects the period, not a judgement about the particular border.
- **States and peoples.** Hunter-gatherer areas, archaeological cultures and tribal regions are drawn
  on the map but are not counted in the ribbon. Cliopatria decides what counts as a state there;
  states drawn only by historical-basemaps are hatched and not counted.
- **Which states get a band.** Those that ever held 1.5% of state land, plus a list of pivotal smaller
  ones (Prussia, Venice, the Netherlands, the Aztecs…). The rest add up to "Other states". Every
  state can be found by search and has its own page, whether or not it has a band.
- **Territory is not power**, and a share of state land is not a share of people or wealth.
- **Names and groupings** are ours. Cliopatria's 1,551 states are grouped into 502 by
  `scripts/cliopatria.json`; for example, Castile, Aragon and Spain share a band. The details panel
  names the state actually shown. Balhae (698–926) is counted with Korea.
- **Events, battles and cities are curated.** The 136 events (41 of them battles) and 102 cities use
  conventional dates from common reference works. Battle sites are approximate and founding dates of
  ancient cities are traditional. A city carries the name an atlas of that year would give it, so
  Byzantium becomes Constantinople in 330 and Istanbul in 1930; years for names that changed slowly
  are round figures. A site known only from digs, or a town older than its first recorded name, has
  its modern name.
- **Colonial territories** are coloured by the ruling country's family, and by their own region once
  independent.
- **Antarctica** is left out.
