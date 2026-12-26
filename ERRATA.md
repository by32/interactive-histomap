# Accuracy log (ERRATA)

This project treats accuracy as *fidelity to the best open data plus full transparency about
its limits*. This file logs the checks run against the source data, every correction applied,
and the known errors we disclose rather than patch.

**Two sources**, compared with each other wherever both have something to say:

| | Cliopatria | historical-basemaps |
|---|---|---|
| Used for | every state, its borders and its area: the ribbon and the map | peoples and cultures, everything before 3400 BC, and a second opinion on state areas |
| Dates | 508, from 3400 BC to 2024 | 52, from 10,000 BC to 2010 |
| Version | [v0.2.2](https://zenodo.org/records/24518977), CC BY 4.0 | [commit `62d8f1a`](https://github.com/aourednik/historical-basemaps/tree/62d8f1a03a71f2d3ff17f2d166f7553f256bce68), GPL-3.0 |
| Described in | [Bennett et al., *Scientific Data* 12:247 (2025)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11822181/) | its repository |

**Pipeline:** `scripts/build-data.mjs`. Areas are the ones Cliopatria publishes, adjusted only
where two states claim the same land (the smaller keeps it) and by the corrections below. Our
coastline (from a third source, [Natural Earth](https://www.naturalearthdata.com)) changes how the map is drawn, not the figures.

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
4,250 area figures were compared at 48 shared dates. Both sources have the state in 2,078 of them, and 1,220 of those (59%) agree within 25%. Of the 1,053 figures of 500,000 km² or more, 304 conflict by more than 2× or appear in one source only.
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
| Afghanistan | 1815 | historical-basemaps gives Punjab, Sind and Kashmir to the Marathas. Cliopatria gives central Punjab to the Sikhs and leaves Multan, Sind and Kashmir with the Durranis, who lost Kashmir in 1819. | [Durrani Empire](https://en.wikipedia.org/wiki/Durrani_Empire) |
| Aksum & Ethiopia | AD 500 to AD 700 | Cliopatria keeps Aksum to its highland core. Published estimates are far larger (1.25M km² in 350), so our band is probably too narrow in 500. | [Kingdom of Aksum](https://en.wikipedia.org/wiki/Kingdom_of_Aksum) |
| Aksum & Ethiopia | 1650 to 1700 | Cliopatria gives Ethiopia land that historical-basemaps divides between the Oromo and Awsa. Ethiopia had lost much of its south to the Oromo by then, so our band is probably too wide. | [Ethiopian Empire](https://en.wikipedia.org/wiki/Ethiopian_Empire) |
| Aksum & Ethiopia | 1900 | historical-basemaps leaves most of what Menelik II conquered unclaimed. Ours is right. | [Ethiopian Empire](https://en.wikipedia.org/wiki/Ethiopian_Empire) |
| Aramaean Kingdoms | 1000 BC | historical-basemaps shades a wide area from the Levant to western Iran as Aramean. They formed many small states, never one. Cliopatria leaves those out, so our ribbon misses them. | [Arameans](https://en.wikipedia.org/wiki/Arameans) |
| Argentina | 1815 | historical-basemaps adds Artigas's Federal League, which we show as a separate band, and land to the south that the United Provinces did not hold. | [United Provinces of the Río de la Plata](https://en.wikipedia.org/wiki/United_Provinces_of_the_R%C3%ADo_de_la_Plata) |
| Assyria | 700 BC | historical-basemaps still draws states that Assyria had conquered or made subject, such as Aram and Israel. Ours fits the period. | [Neo-Assyrian Empire](https://en.wikipedia.org/wiki/Neo-Assyrian_Empire) |
| Avar Khaganate | AD 600 | Cliopatria draws the whole khaganate; historical-basemaps draws only its core and leaves the rest unclaimed. Taagepera's estimate (0.8M km²) is close to ours. | [Pannonian Avars](https://en.wikipedia.org/wiki/Pannonian_Avars) |
| Greco-Bactria | 200 BC | historical-basemaps gives Bactria more land, over half of it held by no state in Cliopatria. Taagepera's estimate (2.5M km² in 184 BC) also favours a larger state, so our band is probably too narrow. | [Greco-Bactrian Kingdom](https://en.wikipedia.org/wiki/Greco-Bactrian_Kingdom) |
| Belgian Congo | 1900 | historical-basemaps leaves the Congo unclaimed. It was Leopold II's Congo Free State, which we count with the later Belgian colony. Ours is right. | [Belgian Congo](https://en.wikipedia.org/wiki/Belgian_Congo) |
| Britain | 1783 to 1815 | historical-basemaps counts British claims in Canada, such as Rupert's Land. Nearly all of that is held by no state in Cliopatria, which counts what was settled or governed. | [Rupert's Land](https://en.wikipedia.org/wiki/Rupert's_Land) |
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
| Hindu Kingdoms | 1 BC to AD 100 | historical-basemaps puts one label on northern India and the far south. Cliopatria draws the southern kingdoms alone and leaves most of the north unclaimed. Our band is too narrow. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Hindu Kingdoms | AD 600 to AD 800 | historical-basemaps uses one label for many small kingdoms, and in some years stretches it into Southeast Asia. Cliopatria draws only the states it can name. The larger figure is not one state, but our band is too narrow. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Hindu Kingdoms | 1100 | More than half of the historical-basemaps figure is in Borneo, Sumatra and the Malay Peninsula. The rest is north-west India, which Cliopatria gives mostly to the Ghaznavids, Sindh and the Rajput dynasties. Ours counts Kamarupa and the Eastern Gangas, in the east. The two figures do not measure the same states. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Hindu Kingdoms | 1200 | Cliopatria names the Yadavas, Kakatiyas, Eastern Gangas and Hoysalas. historical-basemaps gives nearly all their land to “Rajput Kingdoms”. Ours is more exact. | [Middle kingdoms of India](https://en.wikipedia.org/wiki/Middle_kingdoms_of_India) |
| Holy Roman Empire | 1700 | historical-basemaps includes Austrian and Prussian land inside the Empire. We show Austria and Prussia as their own bands and count only the smaller states here. | [Holy Roman Empire](https://en.wikipedia.org/wiki/Holy_Roman_Empire) |
| Huns | AD 400 | We count three peoples together: the Huns north of the Black Sea, and the Xionites and Kidarites of Central Asia. historical-basemaps draws only the first. | [Huns](https://en.wikipedia.org/wiki/Huns) |
| Huns | AD 500 | This is the Hephthalite, or White Hun, empire of Central Asia. historical-basemaps leaves it out and gives the land to Persia, the Guptas or nobody. Ours is right. | [Hephthalites](https://en.wikipedia.org/wiki/Hephthalites) |
| Indus Valley Civilization | 3000 BC | historical-basemaps already shows the mature civilisation, which began about 2600 BC. Cliopatria starts small in 3000 BC and grows. | [Indus Valley Civilisation](https://en.wikipedia.org/wiki/Indus_Valley_Civilisation) |
| Japan | 1945 | Cliopatria shows the start of the year, with Japan still holding its conquests; historical-basemaps shows the end, after the surrender. Both are right. Our band drops the following year. | [Occupation of Japan](https://en.wikipedia.org/wiki/Occupation_of_Japan) |
| Jin (Jurchen) | 1200 | historical-basemaps still shows the Liao and Song in northern China, about seventy years after the Jin took it. Ours is right. | [Jin dynasty (1115–1234)](https://en.wikipedia.org/wiki/Jin_dynasty_(1115%E2%80%931234)) |
| Kalmar Union | 1400 | The union dates from 1397. Cliopatria starts it in 1402 and shows Denmark, Norway and Sweden apart until then. The rest of the larger figure is Greenland. | [Denmark](https://en.wikipedia.org/wiki/Denmark) |
| Kalmar Union | 1492 to 1500 | In 1492 historical-basemaps shows the three kingdoms apart; in 1500 it adds all of Greenland. Cliopatria counts the three kingdoms together until 1525. | [Denmark](https://en.wikipedia.org/wiki/Denmark) |
| Kara-Khanid Khanate | 1000 | historical-basemaps leaves the land unclaimed. The Karakhanids took Transoxiana in 999. Ours is right. | [Kara-Khanid Khanate](https://en.wikipedia.org/wiki/Kara-Khanid_Khanate) |
| Kazan Khanate | 1530 | historical-basemaps stretches Kazan past the Urals, half of it over land Cliopatria gives to Sibir. Ours is the better guide. | [Khanate of Kazan](https://en.wikipedia.org/wiki/Khanate_of_Kazan) |
| Khazar Khaganate | AD 700 to AD 900 | The sources agree on the core north of the Caucasus. historical-basemaps draws it smaller than ours in 700, then two to three times larger. Published estimates differ as much: 3M km² in 850 (Turchin et al.) and 1M in 900 (Taagepera). Ours is below both, so our band may be too narrow. | [Khazars](https://en.wikipedia.org/wiki/Khazars) |
| Khmer Empire | AD 900 | historical-basemaps adds more of today's Thailand and Laos. Cliopatria leaves that to other states or to nobody. The empire's outer lands were vassals, so its edge is uncertain. | [Khmer Empire](https://en.wikipedia.org/wiki/Khmer_Empire) |
| Kievan Rus | 1100 | Cliopatria counts the principalities separately by then, as “Rus’ Principalities”, and leaves only Kiev's own land here. The two bands together match historical-basemaps. | [Kievan Rus'](https://en.wikipedia.org/wiki/Kievan_Rus') |
| Cuman-Kipchak Confederation | AD 800 | historical-basemaps leaves this part of the steppe unclaimed in 800. The Kipchaks were nomads, so our edge is not firm. | [Kipchaks](https://en.wikipedia.org/wiki/Kipchaks) |
| Cuman-Kipchak Confederation | AD 900 | historical-basemaps gives this land to the Oghuz Turks. Both were nomads, so neither edge is firm. | [Kipchaks](https://en.wikipedia.org/wiki/Kipchaks) |
| Cuman-Kipchak Confederation | 1000 to 1100 | historical-basemaps draws a much larger area than Cliopatria. These were nomads, so neither edge is firm. | [Kipchaks](https://en.wikipedia.org/wiki/Kipchaks) |
| Kush & Nubia | AD 700 to 1200 | historical-basemaps extends Nubia across the desert on both sides of the Nile, which no state holds in Cliopatria. Cliopatria keeps to the kingdoms of Makuria and Alodia, though how far south Alodia reached is unclear. | [Makuria](https://en.wikipedia.org/wiki/Makuria) |
| Kush & Nubia | 1279 | historical-basemaps draws both Nubian kingdoms, and desert around them. Cliopatria has only Alodia this year. It leaves Makuria out from 1279 to 1293, soon after the Mamluks of Egypt had made it a vassal, so our figure is low. | [Makuria](https://en.wikipedia.org/wiki/Makuria) |
| Kushan Empire | 100 BC | historical-basemaps shows the Kushan Empire more than a century early. Cliopatria starts it in 30. | [Kushan Empire](https://en.wikipedia.org/wiki/Kushan_Empire) |
| Kushan Empire | AD 100 to AD 200 | historical-basemaps splits the land among Scythians, Indo-Parthians and others, and has no Kushan Empire in 200. For that year Turchin et al. give 2M km², which ours matches, and Taagepera gives 2.5M. | [Kushan Empire](https://en.wikipedia.org/wiki/Kushan_Empire) |
| Kushano-Sasanian Kingdom | AD 300 | historical-basemaps leaves most of this land unclaimed and gives the rest to the Indo-Parthians. Ours is right that a state ruled there. | [Kushano-Sasanian Kingdom](https://en.wikipedia.org/wiki/Kushano-Sasanian_Kingdom) |
| Lakhmids & Ghassanids | AD 600 | We count the two Arab kingdoms on the desert edge together: the Ghassanids, allied to Byzantium, and the Lakhmids, allied to Persia. historical-basemaps leaves most of the land unclaimed. Desert edges are uncertain. | [Sasanian Empire](https://en.wikipedia.org/wiki/Sasanian_Empire) |
| Liao (Khitan) | 1000 to 1100 | Cliopatria includes the Mongolian steppe; historical-basemaps leaves it unclaimed or gives it to the Mongols. The larger figure fits accounts of the dynasty, and is still below Taagepera's 2.6M km². | [Liao dynasty](https://en.wikipedia.org/wiki/Liao_dynasty) |
| Italian Africa | 1900 | This is Eritrea and Italian Somalia; Italy took Libya only in 1911. historical-basemaps leaves the land mostly unclaimed. Ours is right. | [Italian Empire](https://en.wikipedia.org/wiki/Italian_Empire) |
| Malay & Indonesian States | 1492 to 1530 | historical-basemaps shades nearly all of Borneo and Sumatra as “Malaysian Islamic states”. Cliopatria draws the sultanates themselves and leaves the interior unclaimed. | [Malacca Sultanate](https://en.wikipedia.org/wiki/Malacca_Sultanate) |
| Malay & Indonesian States | 1650 to 1815 | historical-basemaps colours these sultanates Dutch, or labels them Malaya. They still ruled themselves; the Dutch fought them through the nineteenth century. Ours is right. | [Dutch East Indies](https://en.wikipedia.org/wiki/Dutch_East_Indies) |
| Maratha Confederacy | 1815 | historical-basemaps gives the Marathas Punjab, Sind and land the British had already taken. Ours is right. | [Maratha Empire](https://en.wikipedia.org/wiki/Maratha_Empire) |
| Maurya Empire | 200 BC | historical-basemaps keeps the empire near full size. It had been shrinking since Ashoka's death. Ours is the better guide. | [Maurya Empire](https://en.wikipedia.org/wiki/Maurya_Empire) |
| Maurya Empire | 100 BC | historical-basemaps still shows the Maurya Empire, which ended in 185 BC. Cliopatria gives the land to the Shungas and Satavahanas. Ours is right. | [Maurya Empire](https://en.wikipedia.org/wiki/Maurya_Empire) |
| Merina Kingdom | 1530 to 1783 | historical-basemaps gives the Merina much of the highlands from the year 1000. We show them from 1530. Their kingdom dates from about 1540 and held most of the island only in the 19th century. Ours is right. | [Merina Kingdom](https://en.wikipedia.org/wiki/Merina_Kingdom) |
| Ming China | 1650 | Both draw the Southern Ming, fighting on after 1644, but disagree on how much the Qing had taken. The front moved every year, so both are rough. | [Southern Ming](https://en.wikipedia.org/wiki/Southern_Ming) |
| Mongol Empire | 1200 | historical-basemaps shows a Mongol Empire a few years before Genghis Khan was proclaimed in 1206. Until then there was only a loose confederation. Cliopatria starts in 1206. | [Khamag Mongol](https://en.wikipedia.org/wiki/Khamag_Mongol) |
| Mongolia | 1920 | China had taken back Outer Mongolia from 1919 to 1921. Cliopatria leaves the land to nobody for those years, a hole in its record. | [Bogd Khanate of Mongolia](https://en.wikipedia.org/wiki/Bogd_Khanate_of_Mongolia) |
| Morocco | 1650 to 1700 | historical-basemaps adds the western Sahara almost to the Niger, where Morocco had sent an army in 1591. The dynasty then broke up in civil war. Cliopatria leaves that land unclaimed. Ours is the better guide. | [Saadi Sultanate](https://en.wikipedia.org/wiki/Saadi_Sultanate) |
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
| Scythians & Sakas | 100 BC to AD 200 | historical-basemaps uses “Scythian” for steppe peoples in general and later for north-west India, which Cliopatria gives to the Kushans, the Western Satraps and others. The larger figure is a people's name, not one state. | [Scythians](https://en.wikipedia.org/wiki/Scythians) |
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
| Tibet | AD 900 | historical-basemaps still shows the Tibetan Empire near full size, but it had been breaking up since 842. Ours is the better guide. | [Tibetan Empire](https://en.wikipedia.org/wiki/Tibetan_Empire) |
| Turkey | 1930 | historical-basemaps still applies the Treaty of Sèvres of 1920, which the Treaty of Lausanne replaced in 1923. Ours is right. | [Turkey](https://en.wikipedia.org/wiki/Turkey) |
| Tuyuhun | AD 500 to AD 600 | historical-basemaps leaves the land around Qinghai Lake mostly unclaimed. Cliopatria draws the Tuyuhun kingdom there. Ours is right. | [Tuyuhun](https://en.wikipedia.org/wiki/Tuyuhun) |
| United States | 1783 | historical-basemaps counts all the land the peace treaty gave the United States. Cliopatria leaves almost half of that unclaimed; much of it was still held by Native nations. By legal borders our band is too narrow. | [United States](https://en.wikipedia.org/wiki/United_States) |
| United States | 1815 | historical-basemaps counts the whole Louisiana Purchase and runs on to the Pacific. Cliopatria leaves most of that unclaimed. By legal borders our band is too narrow. | [United States](https://en.wikipedia.org/wiki/United_States) |
| Uyghur Khaganate | AD 900 to 1000 | The khaganate in Mongolia fell in 840. Cliopatria draws the kingdoms the survivors founded in Gansu and Turpan; historical-basemaps still shows the old empire in 900 and nothing in 1000. Ours is right. | [Uyghur Khaganate](https://en.wikipedia.org/wiki/Uyghur_Khaganate) |
| Volga Bulgaria | 1000 | Cliopatria keeps Volga Bulgaria to a small area where the Volga and Kama meet, and never draws it larger. historical-basemaps makes it about sixteen times larger, on land no other state holds. Our band is probably too narrow. | [Volga Bulgaria](https://en.wikipedia.org/wiki/Volga_Bulgaria) |
| Emirate of Bin Shal'an | 1920 | historical-basemaps draws a tribal emirate across northern Arabia. Cliopatria leaves half of the land unclaimed and gives much of the rest to the Saudis, who were taking over the area. | [Unification of Saudi Arabia](https://en.wikipedia.org/wiki/Unification_of_Saudi_Arabia) |
| Gojoseon | 400 BC | historical-basemaps draws Gojoseon. Cliopatria starts Korea in 197 BC, so an early state is missing from the ribbon. How far it reached is disputed. | [History of Korea](https://en.wikipedia.org/wiki/History_of_Korea) |
| Indian kingdoms and republics | 500 BC to 300 BC | historical-basemaps uses one label for the many small kingdoms of India. Cliopatria draws only the larger ones, such as Magadha, and leaves the rest unclaimed. The larger figure is not one state, but our ribbon does leave these kingdoms out. | [Magadha](https://en.wikipedia.org/wiki/Magadha) |
| Islamic and Hindu states | 1500 to 1650 | historical-basemaps labels this land only “Islamic states” or “Islamic and Hindu states”. Cliopatria names some of them, such as the Mughals and the Deccan sultanates, and leaves the rest unclaimed. The larger figure is not one state. | [Delhi Sultanate](https://en.wikipedia.org/wiki/Delhi_Sultanate) |
| Kaarta | 1815 | Cliopatria leaves out Kaarta, a Bambara kingdom in today's western Mali. Our ribbon misses it. | [Kaarta](https://en.wikipedia.org/wiki/Kaarta) |
| Kanauj | AD 700 | historical-basemaps keeps a Kanauj state after Harsha, who died in 647. Cliopatria leaves the land unclaimed until the Varman kings of Kannauj in 732. Our ribbon has a gap here. | [Harsha](https://en.wikipedia.org/wiki/Harsha) |
| Louisiana | 1800 | historical-basemaps shades all of Louisiana, which Spain agreed in 1800 to give back to France. Cliopatria draws only what was settled near the Mississippi, as French Louisiana, and leaves the rest unclaimed. | [Louisiana (New Spain)](https://en.wikipedia.org/wiki/Louisiana_(New_Spain)) |
| New South Wales | 1815 | historical-basemaps gives New South Wales the whole eastern half of Australia, which Britain claimed. Cliopatria counts what was settled or governed, so it leaves nearly all of this land unclaimed. | [Territorial evolution of Australia](https://en.wikipedia.org/wiki/Territorial_evolution_of_Australia) |
| Tiahuanaco Empire | 1000 to 1200 | historical-basemaps keeps Tiwanaku for two centuries after its cities were abandoned, about 1000. Cliopatria leaves it out altogether, so our ribbon misses its earlier life. | [Tiwanaku Empire](https://en.wikipedia.org/wiki/Tiwanaku_Empire) |
| Zhangzhung | 400 BC to 100 BC | historical-basemaps draws Zhangzhung, a kingdom of western Tibet, which it calls Tibet on later maps. Cliopatria leaves the plateau unclaimed until the Tibetan Empire in 623, so an early state is missing from the ribbon. How far it reached is not known. | [Zhangzhung](https://en.wikipedia.org/wiki/Zhangzhung) |
| Xianbei | AD 100 | Cliopatria draws the Xianbei on steppe that historical-basemaps leaves unclaimed. | [Xianbei](https://en.wikipedia.org/wiki/Xianbei) |
| Xianbei | AD 200 | 5.2M km² describes the confederation under Tanshihuai, who died in 182. By 200 it was breaking up, so our band is too wide here. | [Xianbei](https://en.wikipedia.org/wiki/Xianbei) |
| Xinjiang | AD 200 to AD 600 | Cliopatria draws the Protectorate of the Western Regions, or its successors, on land historical-basemaps leaves unclaimed. Chinese rule there came and went, and the protectorate is usually said to end in 439, so our band overstates it. | [Protectorate of the Western Regions](https://en.wikipedia.org/wiki/Protectorate_of_the_Western_Regions) |
| Xinjiang | 1945 | Cliopatria draws only the rebel republic in the north-west; historical-basemaps labels the whole province. Four-fifths of it was under the Republic of China. | [Xinjiang](https://en.wikipedia.org/wiki/Xinjiang) |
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
49. **Kingdom of Lunda, 1709 to 1889.** The land around M'banza-Kongo, capital of the Kingdom of Kongo, is labelled 'Kingdom of Lunda' for 1709–1889. Kongo was reunited in 1709 after its civil war and lasted until 1914. Lunda lay about 1,000 km further east, around Musumba, which is in no Cliopatria row. (Source: Cliopatria's own 1669 row; Wikipedia, 'Kingdom of Kongo' and 'Lunda Empire'.)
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
   million km² to the Danish stream. The label's other pieces, Norway and Denmark themselves, are named apart in the table below. The 1400 and 1500 "Kalmar Union" labels for Greenland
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

### Names of peoples and early states

Most names before 3400 BC, and most peoples after it, come from historical-basemaps. In December
2026 every name on its BC maps was dated against references, and so were the later names that had
the same faults. The first table lists every name changed, or taken off the map, and why. It is
made from `scripts/corrections.json`. Each map is shown for the
years nearest to it, so the one of 4000 BC is shown from about 4500 to 3500 BC. Where no single
name fits a wide area, the map says what lived there, such as "Hunter-gatherers". The shapes are
the source's own, and rough. "(part)" means one piece of a shape. Where two rows cover the same
land on the same map, a row marked (part) applies before one for the whole shape, and otherwise
the one with the shorter range applies.

<!-- begin:names -->
| Maps | The source says | We show | Why | Reference |
|---|---|---|---|---|
| 5000 BC | Hurrian Kingdoms | Ubaid | Hurrians are first recorded about 2300 BC and Mitanni about 1550 BC. In 5000 BC northern Iraq belonged to the northern Ubaid culture. | [Ubaid period](https://en.wikipedia.org/wiki/Ubaid_period), [Hurrian language](https://en.wikipedia.org/wiki/Hurrian_language), [Hurrians](https://en.wikipedia.org/wiki/Hurrians), [Mitanni](https://en.wikipedia.org/wiki/Mitanni), [Nineveh](https://en.wikipedia.org/wiki/Nineveh) |
| 4000 BC | Hurrian Kingdoms | Late Chalcolithic Syria and Upper Mesopotamia | Over 1,500 years before the first Hurrian record. Archaeologists call this period in northern Iraq and Syria the Late Chalcolithic (about 4600 to 3100 BC). | [cambridge.org](https://www.cambridge.org/core/product/identifier/S0033822222000728/type/journal_article), [Hurrian language](https://en.wikipedia.org/wiki/Hurrian_language), [Tell Brak](https://en.wikipedia.org/wiki/Tell_Brak) |
| 3000 BC | Hurrian Kingdoms | Ninevite 5 culture | Still some 700 years before the first Hurrian record. Ninevite 5, named after a layer at Nineveh, is the culture of this land from about 3000 to 2500 BC. | [Nineveh](https://en.wikipedia.org/wiki/Nineveh), [iris.unive.it](https://iris.unive.it/bitstream/10278/3664594/2/Rova%202017,%20Niveveh%20exhibition.pdf), [ddd.uab.cat](https://ddd.uab.cat/pub/artpub/2025/0bf3995aa4e7/1-s2.0-S2352409X25002640-main.pdf), [Hurrian language](https://en.wikipedia.org/wiki/Hurrian_language) |
| 2000 BC | Hurrian Kingdoms | Hurrian kingdoms | The source's own name is right. Hurrian kings ruled at Urkesh, just west of this shape, by about 2000 BC, and Hurrians lived from there to the Zagros mountains. We had filed it under Mitanni, which begins about 1550 BC. | [Hurrians](https://en.wikipedia.org/wiki/Hurrians), [Urkesh](https://en.wikipedia.org/wiki/Urkesh), [Mitanni](https://en.wikipedia.org/wiki/Mitanni) |
| 4000 BC | city-states | Late Chalcolithic Syria and Upper Mesopotamia | We had filed this under Sumer, but the shape is Syria and Upper Mesopotamia, and city-states come about a thousand years later. | [cambridge.org](https://www.cambridge.org/core/product/identifier/S0033822222000728/type/journal_article), [Tell Brak](https://en.wikipedia.org/wiki/Tell_Brak), [Ebla](https://en.wikipedia.org/wiki/Ebla) |
| 4000 BC | Ur | Uruk culture | The Sumerian city-states belong to the next millennium. From about 4000 to 3100 BC this is the Uruk period. | [Uruk period](https://en.wikipedia.org/wiki/Uruk_period), [Early Dynastic Period (Mesopotamia)](https://en.wikipedia.org/wiki/Early_Dynastic_Period_%28Mesopotamia%29), [Susa](https://en.wikipedia.org/wiki/Susa) |
| 5000 BC | Elam | Susiana culture | Elam begins about 3200 BC. The farming villages of this plain in 5000 BC, with Chogha Mish the largest, are the Susiana culture. Susa itself was founded later, between about 4400 and 4200 BC. | [Susa](https://en.wikipedia.org/wiki/Susa), [Chogha Mish](https://en.wikipedia.org/wiki/Chogha_Mish), [Chogha Bonut](https://en.wikipedia.org/wiki/Chogha_Bonut), [Elam](https://en.wikipedia.org/wiki/Elam), [History of Khuzestan Province](https://en.wikipedia.org/wiki/History_of_Khuzestan_Province) |
| 4000 BC | Elam | Chalcolithic cultures of southern Iran | Elam begins about 3200 BC. The shape runs from Fars to Kerman, which had several local cultures at this time, such as Lapui in Fars and Yahya in Kerman. | [Elam](https://en.wikipedia.org/wiki/Elam), [Tepe Yahya](https://en.wikipedia.org/wiki/Tepe_Yahya), [Tall-i Bakun](https://en.wikipedia.org/wiki/Tall-i_Bakun) |
| 4000 BC | Egypt | Predynastic Egypt | Egypt became one kingdom about 3100 BC. Before that is the Predynastic period. The southern third of the shape is Nubia, where the A-Group people lived from about 3500 BC. | [Prehistoric Egypt](https://en.wikipedia.org/wiki/Prehistoric_Egypt), [Early Dynastic Period (Egypt)](https://en.wikipedia.org/wiki/Early_Dynastic_Period_%28Egypt%29), [Nubia](https://en.wikipedia.org/wiki/Nubia) |
| 5000 BC | Naquada I | Badarian culture | Naqada I begins about 4000 BC, after this map. The culture of Upper Egypt before it is the Badarian, dated from about 4400 BC and perhaps from 5000 BC. The southern third of the shape is Nubia, where the Abkan culture lived. | [Badarian culture](https://en.wikipedia.org/wiki/Badarian_culture), [Amratian culture](https://en.wikipedia.org/wiki/Amratian_culture), [faculty.ksu.edu.sa](https://faculty.ksu.edu.sa/sites/default/files/SADIG-Sahara21.pdf) |
| 4000 BC | Kerma | Neolithic Nubia | The Kerma culture begins about 2500 BC. | [Kerma culture](https://en.wikipedia.org/wiki/Kerma_culture), [Nubia](https://en.wikipedia.org/wiki/Nubia), [Kerma](https://en.wikipedia.org/wiki/Kerma), [faculty.ksu.edu.sa](https://faculty.ksu.edu.sa/sites/default/files/SADIG-Sahara21.pdf) |
| 3000 BC | Kerma | Pre-Kerma culture | The Kerma culture begins about 2500 BC. The culture before it in the same place is called Pre-Kerma. | [Kerma culture](https://en.wikipedia.org/wiki/Kerma_culture), [Kerma](https://en.wikipedia.org/wiki/Kerma) |
| 2000 BC | Kerma | Kerma | The source's own name is right and more exact than "Kush & Nubia", under which we had filed it. | [Kerma culture](https://en.wikipedia.org/wiki/Kerma_culture), [Kerma](https://en.wikipedia.org/wiki/Kerma) |
| 4000 BC | Cycladic | Neolithic Cyclades | The Early Cycladic culture begins about 3100 BC. Before it the islands had Neolithic villages. | [Cycladic culture](https://en.wikipedia.org/wiki/Cycladic_culture), [Early Cycladic culture](https://en.wikipedia.org/wiki/Early_Cycladic_culture), [Saliagos](https://en.wikipedia.org/wiki/Saliagos) |
| 3000 BC to 2000 BC | Cycladic | Cycladic culture | An archaeological culture, not a state. | [Cycladic culture](https://en.wikipedia.org/wiki/Cycladic_culture) |
| 4000 BC | Minoan | Neolithic Crete | The Minoan civilisation begins about 3100 BC. | [Minoan civilization](https://en.wikipedia.org/wiki/Minoan_civilization), [Neolithic Crete](https://en.wikipedia.org/wiki/Neolithic_Crete) |
| 3000 BC | Minoan | Minoan civilization | The first palaces, and so anything like a state, come about a thousand years later. | [Minoan civilization](https://en.wikipedia.org/wiki/Minoan_civilization) |
| 2000 BC | Minoan | Minoan Crete | The same civilization, with its place added. The first palaces were built on Crete about 1900 BC, but whether the island was ever one state is not known. | [Minoan civilization](https://en.wikipedia.org/wiki/Minoan_civilization) |
| 2000 BC | Canaan | Canaan | The source's own name is right for this land of small city-states. "Canaan & Phoenicia", under which we had filed it, is our entry for the later Phoenician cities of the coast, which were at their height from about 1200 BC. | [Canaan](https://en.wikipedia.org/wiki/Canaan), [Phoenicia](https://en.wikipedia.org/wiki/Phoenicia) |
| 2000 BC | Hittites | Hittites | The Hittite kingdom begins about 1650 BC. The people are first recorded in Assyrian merchants' tablets from Kanesh, about 1900 BC, while the older Hattian population still held Hattusa. | [Hittites](https://en.wikipedia.org/wiki/Hittites), [Kültepe](https://en.wikipedia.org/wiki/K%C3%BCltepe), [Hattians](https://en.wikipedia.org/wiki/Hattians), [Hattusa](https://en.wikipedia.org/wiki/Hattusa) |
| 1500 BC | Phrygians | Anatolian peoples | The Phrygians came to Anatolia about 1200 BC. The peoples here before them, such as the Luwians and the Palaic speakers, are together called Anatolian. | [Phrygians](https://en.wikipedia.org/wiki/Phrygians), [Phrygia](https://en.wikipedia.org/wiki/Phrygia), [Anatolian peoples](https://en.wikipedia.org/wiki/Anatolian_peoples) |
| 1000 BC | Phrygians | Phrygians | The people had arrived by now. Their kingdom, ruled from Gordion, grew up in the 9th and 8th centuries BC. | [Phrygians](https://en.wikipedia.org/wiki/Phrygians), [Phrygia](https://en.wikipedia.org/wiki/Phrygia), [Gordion](https://en.wikipedia.org/wiki/Gordion) |
| 1500 BC | Arameans | Ahlamu nomads | Aramaeans are first surely recorded about 1100 BC. The nomads recorded west of the Euphrates before them are the Ahlamu. The settled edges of the shape belonged to Mitanni in the north and, soon after 1500 BC, to Babylonia in the south. | [Ahlamu](https://en.wikipedia.org/wiki/Ahlamu), [Arameans](https://en.wikipedia.org/wiki/Arameans), [Hurrians](https://en.wikipedia.org/wiki/Hurrians), [Washukanni](https://en.wikipedia.org/wiki/Washukanni), [First Sealand dynasty](https://en.wikipedia.org/wiki/First_Sealand_dynasty) |
| 700 BC | Arameans | Aramaeans | By 700 BC Assyria had conquered the Aramaean kingdoms. The people and their language lived on. | [Arameans](https://en.wikipedia.org/wiki/Arameans), [Aram (region)](https://en.wikipedia.org/wiki/Aram_%28region%29), [Hama](https://en.wikipedia.org/wiki/Hama), [Sam'al](https://en.wikipedia.org/wiki/Sam'al) |
| 1500 BC to 700 BC | state societies and Aramaean kingdoms (part) | Sinai nomads | This piece is the Sinai, where no Aramaean kingdom ever was. Egyptian texts call its nomads Shasu. | [Shasu](https://en.wikipedia.org/wiki/Shasu), [Arameans](https://en.wikipedia.org/wiki/Arameans) |
| 1500 BC | state societies and Aramaean kingdoms (part) | Peoples of northern and western Iran | This piece is Iran from the Zagros to the Caspian, far from any Aramaean kingdom. | [Arameans](https://en.wikipedia.org/wiki/Arameans), [Mannaea](https://en.wikipedia.org/wiki/Mannaea) |
| 1000 BC to 700 BC | state societies and Aramaean kingdoms (part) | Medes and Mannaeans | This piece is Iran from the Zagros to the Caspian, far from any Aramaean kingdom. Assyrian texts name the Medes and Mannaeans there from the 9th century BC. | [Mannaea](https://en.wikipedia.org/wiki/Mannaea), [Medes](https://en.wikipedia.org/wiki/Medes), [Arameans](https://en.wikipedia.org/wiki/Arameans) |
| 1500 BC | Greek city-states (part) | Anatolian peoples | This piece is the coast of Asia Minor, from Troy to Miletus. Greeks settled most of it only from about the 11th century BC, though Mycenaean Greeks held Miletus before that. | [Anatolian peoples](https://en.wikipedia.org/wiki/Anatolian_peoples), [Miletus](https://en.wikipedia.org/wiki/Miletus), [Ionia](https://en.wikipedia.org/wiki/Ionia) |
| 1500 BC | Greek city-states | Aegean Civilizations | The Greek city-state begins about 800 BC. In 1500 BC this was the Mycenaean and Minoan world, which Cliopatria draws with borders of its own. | [Archaic Greece](https://en.wikipedia.org/wiki/Archaic_Greece), [Mycenaean Greece](https://en.wikipedia.org/wiki/Mycenaean_Greece), [Aegean civilization](https://en.wikipedia.org/wiki/Aegean_civilization), [Polis](https://en.wikipedia.org/wiki/Polis) |
| 1000 BC | Greek city-states | Greeks | The people without the city-states, which begin about 800 BC. This is the Greek Dark Age. | [Greek Dark Ages](https://en.wikipedia.org/wiki/Greek_Dark_Ages), [Archaic Greece](https://en.wikipedia.org/wiki/Archaic_Greece), [Ionia](https://en.wikipedia.org/wiki/Ionia), [Mycenaean Greece](https://en.wikipedia.org/wiki/Mycenaean_Greece) |
| 1500 BC | Urartu | Peoples of the Armenian Highlands | The kingdom of Urartu begins about 860 BC, and the name of the land is first written in the 13th century BC. | [Urartu](https://en.wikipedia.org/wiki/Urartu), [Armenian highlands](https://en.wikipedia.org/wiki/Armenian_highlands) |
| 1500 BC | Saba | Bronze Age farmers of Yemen | The earliest date given for Saba is about 1200 BC, and most are later. | [Sheba](https://en.wikipedia.org/wiki/Sheba), [Ancient history of Yemen](https://en.wikipedia.org/wiki/Ancient_history_of_Yemen), [magazine.uchicago.edu](https://magazine.uchicago.edu/9710/9710investig1.html) |
| 1 BC | Mascat | Pre-Islamic Oman | The shape covers most of Oman and the eastern Emirates, not only Muscat. An inscription found in the Emirates, probably of the 3rd century BC, names a king of Oman. | [Mleiha](https://en.wikipedia.org/wiki/Mleiha), [ociana.osu.edu](https://ociana.osu.edu/inscriptions/13366), [History of Oman](https://en.wikipedia.org/wiki/History_of_Oman), [Magan (civilization)](https://en.wikipedia.org/wiki/Magan_%28civilization%29) |
| 4000 BC to 3000 BC | Semites | Peoples of Arabia and the southern Levant | Semitic is a family of languages, not a people, and where it began is debated. The shape holds the herders of Arabia and the farming villages and first cities of the southern Levant. | [Semitic people](https://en.wikipedia.org/wiki/Semitic_people), [Proto-Semitic language](https://en.wikipedia.org/wiki/Proto-Semitic_language), [Canaan](https://en.wikipedia.org/wiki/Canaan), [Pre-Islamic Arabia](https://en.wikipedia.org/wiki/Pre-Islamic_Arabia) |
| 2000 BC | Semites | Arabian pastoral nomads | Semitic is a family of languages, not a people. The new name is the source's own for most of this land on its next maps. Farming towns in Yemen and oasis settlements in Oman are inside the shape too. | [Semitic people](https://en.wikipedia.org/wiki/Semitic_people), [Pre-Islamic Arabia](https://en.wikipedia.org/wiki/Pre-Islamic_Arabia), [magazine.uchicago.edu](https://magazine.uchicago.edu/9710/9710investig1.html), [ames.ox.ac.uk](https://www.ames.ox.ac.uk/node/4517841), [archaeology.org](https://archaeology.org/issues/november-december-2025/features/oasis-makers-of-arabia/) |
| 8000 BC | Coastal and Woodland Mesolithic Hunter-Foragers | Neolithic Farmers | By 8000 BC people here grew wheat and barley. The shape holds Çatalhöyük and Çayönü. | [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC7822836/), [Çayönü](https://en.wikipedia.org/wiki/%C3%87ay%C3%B6n%C3%BC), [Çatalhöyük](https://en.wikipedia.org/wiki/%C3%87atalh%C3%B6y%C3%BCk), [Tell Aswad](https://en.wikipedia.org/wiki/Tell_Aswad) |
| 8000 BC | Highland Mesolithic Hunter-Foragers | Neolithic Farmers | Herding and farming reached the highlands of south-east Turkey and the Zagros about 8000 BC, and this map is shown until about 6500 BC. | [Ganj Dareh](https://en.wikipedia.org/wiki/Ganj_Dareh), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC4977546/), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC7822836/), [Çayönü](https://en.wikipedia.org/wiki/%C3%87ay%C3%B6n%C3%BC) |
| 8000 BC | Steppe Mesolithic Hunter-Foragers (part) | Neolithic Farmers | Aşıklı Höyük, Abu Hureyra and Mureybet, among the first farming villages known, are inside these two pieces. | [Aşıklı Höyük](https://en.wikipedia.org/wiki/A%C5%9F%C4%B1kl%C4%B1_H%C3%B6y%C3%BCk), [Tell Abu Hureyra](https://en.wikipedia.org/wiki/Tell_Abu_Hureyra), [Mureybet](https://en.wikipedia.org/wiki/Mureybet), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC11014441) |
| 5000 BC | Amuq D | Ubaid | Amuq D is a phase known from one plain near Antioch, but this shape covers all of north-west Syria. Syria belonged to the wider Ubaid world from about 5300 to 4300 BC. | [Ubaid period](https://en.wikipedia.org/wiki/Ubaid_period), [Amuq valley](https://en.wikipedia.org/wiki/Amuq_valley) |
| 5000 BC | Dimini | Neolithic Greece | The Dimini culture belongs to Thessaly and begins about 4800 BC. This shape is Greece south of Thessaly, where Sparta, Mycenae, Athens and Thebes later stood. | [Neolithic Greece](https://en.wikipedia.org/wiki/Neolithic_Greece), [Dimini](https://en.wikipedia.org/wiki/Dimini) |
| 5000 BC | Cardial Ware culture (part) | nothing | One piece of this shape is Madagascar, 7,000 km from the Mediterranean farmers who made Cardial ware, and thousands of years before anyone settled the island. | [Cardium pottery](https://en.wikipedia.org/wiki/Cardium_pottery), [History of Madagascar](https://en.wikipedia.org/wiki/History_of_Madagascar) |
| 5000 BC | Funnel-Beaker (part) | Ertebølle culture | The Funnelbeaker culture begins between about 4300 and 4100 BC. The Danish islands in 5000 BC were home to the Ertebølle hunters and fishers. | [Ertebølle culture](https://en.wikipedia.org/wiki/Erteb%C3%B8lle_culture), [Funnelbeaker culture](https://en.wikipedia.org/wiki/Funnelbeaker_culture), [Nordic Stone Age](https://en.wikipedia.org/wiki/Nordic_Stone_Age) |
| 5000 BC | Funnel-Beaker (part) | Hunter-gatherers | The Funnelbeaker culture begins between about 4300 and 4100 BC. It brought farming to southern Sweden and the Oslo fjord, where people until then lived by hunting, fishing and gathering. | [Funnelbeaker culture](https://en.wikipedia.org/wiki/Funnelbeaker_culture), [Prehistoric Sweden](https://en.wikipedia.org/wiki/Prehistoric_Sweden), [Nordic Stone Age](https://en.wikipedia.org/wiki/Nordic_Stone_Age) |
| 5000 BC | Funnel-Beaker | Early farmers and hunter-gatherers | The Funnelbeaker culture begins between about 4300 and 4100 BC. In 5000 BC Linear Pottery farmers held the south of this shape and hunters the north. | [Funnelbeaker culture](https://en.wikipedia.org/wiki/Funnelbeaker_culture), [Linear Pottery culture](https://en.wikipedia.org/wiki/Linear_Pottery_culture), [Ertebølle culture](https://en.wikipedia.org/wiki/Erteb%C3%B8lle_culture) |
| 5000 BC | Nemay | Neman culture | A misspelling. The Neman culture lay in the basin of the river Neman, in what is now Lithuania, Belarus and Poland. | [Neman culture](https://en.wikipedia.org/wiki/Neman_culture) |
| 2000 BC | Afanasevo | Okunev and other Bronze Age cultures | The Afanasievo culture had ended by about 2500 BC. The Okunev culture followed it at Minusinsk and in Tuva. On this map Minusinsk and the Altai lie under the source's Andronovo shape, which overlaps this one. | [Afanasievo culture](https://en.wikipedia.org/wiki/Afanasievo_culture), [Okunev culture](https://en.wikipedia.org/wiki/Okunev_culture) |
| AD 900 | Finno-Ugric taiga hunter-gatherers | Uralic peoples | The shape holds southern Finland, where people farmed, and Siberia as far as the Samoyed peoples, whose languages are Uralic but not Finno-Ugric. On the map of 1000 southern Finland and Karelia are shapes of their own, and most of the rest is called Taiga hunter-gatherers. On the map of 800 only the land from the Urals eastward has that name: the source draws Finns, Karelians, Veps and Permians to the west. | [Uralic languages](https://en.wikipedia.org/wiki/Uralic_languages), [Samoyedic peoples](https://en.wikipedia.org/wiki/Samoyedic_peoples), [encyclopedia.com](https://www.encyclopedia.com/humanities/encyclopedias-almanacs-transcripts-and-maps/finland-0) |
| 1200 | Finno-Ugric taiga hunter-gatherers (part) | Sámi and Norse settlers | This piece is the inland north of Sweden, home of the Sámi, with Jämtland and the coast beside it, where Swedish and Norwegian farmers had settled. Norway conquered Jämtland in 1178. | [Jämtland](https://en.wikipedia.org/wiki/J%C3%A4mtland), [Norrland](https://en.wikipedia.org/wiki/Norrland), [Ångermanland](https://en.wikipedia.org/wiki/%C3%85ngermanland), [Sámi peoples](https://en.wikipedia.org/wiki/S%C3%A1mi_peoples) |
| 1200 | Finno-Ugric taiga hunter-gatherers (part) | Finns, Karelians and Sámi | This piece is inland and eastern Finland with part of Karelia. Finnish tribes and Karelians lived in its south, where there was some farming. Sámi hunters and fishers lived in much of the rest. | [History of Finland](https://en.wikipedia.org/wiki/History_of_Finland), [Karelians](https://en.wikipedia.org/wiki/Karelians) |
| 2000 BC to 1200 | Finno-Ugric taiga hunter-gatherers | Taiga hunter-gatherers | On every map but that of 700 the shape runs to the Taimyr peninsula, whose native people speak a language outside the Finno-Ugric group. Whether that group is a true family is itself disputed. Some people on the southern edge, along the Kama river, also farmed and kept cattle. The map of 900 has a row of its own. | [Finno-Ugric languages](https://en.wikipedia.org/wiki/Finno-Ugric_languages), [Uralic languages](https://en.wikipedia.org/wiki/Uralic_languages), [Nganasan people](https://en.wikipedia.org/wiki/Nganasan_people), [Khanty](https://en.wikipedia.org/wiki/Khanty), [Ananyino culture](https://en.wikipedia.org/wiki/Ananyino_culture) |
| AD 700 | Lake Vygozero, Lake Segozerskoye | Taiga hunter-gatherers | These are two lakes in Karelia, not states. They take the name of the land around them. | [Lake Vygozero](https://en.wikipedia.org/wiki/Lake_Vygozero) |
| 1000 | Pomerania | Polabian Slavs | The shape is Mecklenburg and northern Brandenburg, home of the Obotrites, Lutici and Hevelli. Pomerania lay east of it, beyond the Oder. | [Polabian Slavs](https://en.wikipedia.org/wiki/Polabian_Slavs), [Lutici](https://en.wikipedia.org/wiki/Lutici) |
| 1100 | Prussians | Polabian Slavs, Pomeranians and Prussians | The shape runs from Mecklenburg to Suwalki. The Prussians lived only in its east, beyond the Vistula. | [Old Prussians](https://en.wikipedia.org/wiki/Old_Prussians), [Polabian Slavs](https://en.wikipedia.org/wiki/Polabian_Slavs) |
| 1500 BC to 1000 BC | Celtiberians | Bronze Age cultures of Iberia | The Celtiberians are known from about the 6th century BC and only in the centre and north-east. The shape is nearly all of Spain and Portugal. | [Celtiberians](https://en.wikipedia.org/wiki/Celtiberians), [Prehistoric Iberia](https://en.wikipedia.org/wiki/Prehistoric_Iberia) |
| 700 BC | Celtiberians | Iron Age peoples of Iberia | The Celtiberians are known from about the 6th century BC and only in the centre and north-east. The shape is nearly all of Spain and Portugal, Tartessos included. | [Celtiberians](https://en.wikipedia.org/wiki/Celtiberians), [Tartessos](https://en.wikipedia.org/wiki/Tartessos), [Prehistoric Iberia](https://en.wikipedia.org/wiki/Prehistoric_Iberia) |
| 1500 BC | Cimerians | Bronze Age herders and farmers | The Cimmerians are first recorded in the 8th century BC. The shape runs from Transylvania to the Caspian, over both steppe and farmland. | [Cimmerians](https://en.wikipedia.org/wiki/Cimmerians), [Srubnaya culture](https://en.wikipedia.org/wiki/Srubnaya_culture) |
| 1500 BC to 1000 BC | Urnfield cultures (part) | Bronze Age cultures of Britain and Ireland | The Urnfield culture was continental. These pieces are Britain and Ireland. | [Urnfield culture](https://en.wikipedia.org/wiki/Urnfield_culture), [Bronze Age Britain](https://en.wikipedia.org/wiki/Bronze_Age_Britain), [Prehistoric Ireland](https://en.wikipedia.org/wiki/Prehistoric_Ireland) |
| 700 BC | Urnfield cultures (part) | Iron Age peoples of Britain and Ireland | The Urnfield culture belonged to the mainland of Europe and had ended by about 750 BC. Britain's Iron Age began about 800 BC. Ireland's is dated anywhere from the 8th century BC to about 500 BC. | [Urnfield culture](https://en.wikipedia.org/wiki/Urnfield_culture), [British Iron Age](https://en.wikipedia.org/wiki/British_Iron_Age), [Prehistoric Ireland](https://en.wikipedia.org/wiki/Prehistoric_Ireland), [Bronze Age Britain](https://en.wikipedia.org/wiki/Bronze_Age_Britain) |
| 700 BC | Urnfield cultures | Hallstatt and other Iron Age cultures | The Urnfield culture had ended by about 750 BC. Hallstatt followed it in the centre of this shape, which also covers Italy and northern Germany. | [Urnfield culture](https://en.wikipedia.org/wiki/Urnfield_culture), [Hallstatt culture](https://en.wikipedia.org/wiki/Hallstatt_culture) |
| 700 BC | Karasuk culture | Scytho-Siberian cultures | The Karasuk culture ended between about 800 and 700 BC. The cultures after it, from the Urals to Tuva, are together called Scytho-Siberian. | [Karasuk culture](https://en.wikipedia.org/wiki/Karasuk_culture), [Scytho-Siberian world](https://en.wikipedia.org/wiki/Scytho-Siberian_world) |
| 700 BC | La Tène culture | Hallstatt culture | The La Tène culture begins about 450 BC. In 700 BC the Hallstatt culture came before it in Champagne, the eastern part of this shape. | [La Tène culture](https://en.wikipedia.org/wiki/La_T%C3%A8ne_culture), [Hallstatt culture](https://en.wikipedia.org/wiki/Hallstatt_culture), [Culture de Hallstatt](https://fr.wikipedia.org/wiki/Culture_de_Hallstatt) |
| 100 BC to AD 100 | Milograd culture | Zarubintsy culture | The Zarubintsy culture grew up here from the 3rd century BC, along the middle Dnieper and the Pripyat, and broke up by about AD 100, though late Zarubintsy groups lived on until the Kyiv culture of the 3rd century. References differ on whether the Milograd culture ended as it began or lingered beside it. | [Zarubintsy culture](https://en.wikipedia.org/wiki/Zarubintsy_culture), [Milograd culture](https://en.wikipedia.org/wiki/Milograd_culture), [vestihum.belnauka.by](https://vestihum.belnauka.by/jour/article/jats/831) |
| 100 BC to AD 100 | Bell-shaped burials culture | Przeworsk culture | The Przeworsk culture began about 250 BC and gradually replaced the bell-shaped burials from west to east. Around Kraków a partly Celtic group lasted until about 30 BC. | [Przeworsk culture](https://en.wikipedia.org/wiki/Przeworsk_culture), [Pomeranian culture](https://en.wikipedia.org/wiki/Pomeranian_culture), [Poland in antiquity](https://en.wikipedia.org/wiki/Poland_in_antiquity) |
| 100 BC to 1 BC | Pomeranian culture | Oksywie culture | The Oksywie culture followed the Pomeranian in this land, around Gdańsk, in the 2nd century BC. | [Oksywie culture](https://en.wikipedia.org/wiki/Oksywie_culture), [Pomeranian culture](https://en.wikipedia.org/wiki/Pomeranian_culture), [Poland in antiquity](https://en.wikipedia.org/wiki/Poland_in_antiquity) |
| AD 100 | Pomeranian culture | Wielbark culture | The Wielbark culture followed the Oksywie in this land, around Gdańsk, in the 1st century AD. | [Wielbark culture](https://en.wikipedia.org/wiki/Wielbark_culture), [Poland in antiquity](https://en.wikipedia.org/wiki/Poland_in_antiquity) |
| 500 BC to AD 100 | Curonians | Baltic tribes | The Curonians enter written records only in the 9th century AD. Maps of this age show a Lower Neman and West-Latvian group here, which is linked with them. These were Baltic peoples, not a state. | [Curonians](https://en.wikipedia.org/wiki/Curonians), [List of ancient Baltic peoples and tribes](https://en.wikipedia.org/wiki/List_of_ancient_Baltic_peoples_and_tribes), [Swedish expedition to Courland (854)](https://en.wikipedia.org/wiki/Swedish_expedition_to_Courland_%28854%29) |
| 500 BC to 400 BC | Sabini | Umbrians and Sabines | Sabini is the Latin spelling of the Sabines, who were a people, not a state. Most of this shape was the land of their neighbours, the Umbrians. | [Sabines](https://en.wikipedia.org/wiki/Sabines), [Umbri](https://en.wikipedia.org/wiki/Umbri) |
| 500 BC to 400 BC | Samnites | Samnites | The Samnites were four tribes in a loose confederation, not a single state. | [Samnites](https://en.wikipedia.org/wiki/Samnites) |
| 323 BC | Sabines | Sabines and Samnites | The shape now also covers about half of the land the source gave to the Samnites on the map before. The Samnites were at war with Rome from about 326 to 304 BC. Umbrians lived in its north. | [Samnites](https://en.wikipedia.org/wiki/Samnites), [Samnite Wars](https://en.wikipedia.org/wiki/Samnite_Wars), [Sabines](https://en.wikipedia.org/wiki/Sabines), [Umbri](https://en.wikipedia.org/wiki/Umbri) |
| 400 BC | Celltic Hallsatt culture | Celts and other Iron Age peoples | The Hallstatt culture had ended by about 450 BC, and the shape runs from Seville to the Black Sea and Denmark. | [Hallstatt culture](https://en.wikipedia.org/wiki/Hallstatt_culture), [La Tène culture](https://en.wikipedia.org/wiki/La_T%C3%A8ne_culture) |
| 200 BC | Norsemen | Germanic tribes | Norsemen is a name of the early Middle Ages. This is the source's own name for the same outline in 400 BC. | [Norsemen](https://en.wikipedia.org/wiki/Norsemen), [Germanic peoples](https://en.wikipedia.org/wiki/Germanic_peoples) |
| 200 BC | Scythians | Scythians, Sarmatians and Sakas | The shape runs from Odesa to Tashkent, over the lands of several nomadic peoples. By about 200 BC the Sarmatians had replaced the Scythians as the leading people in its west. Sakas lived in its east. | [Sarmatians](https://en.wikipedia.org/wiki/Sarmatians), [Saka](https://en.wikipedia.org/wiki/Saka), [Scythians](https://en.wikipedia.org/wiki/Scythians) |
| 200 BC | ? | Thracians and Getae | The source leaves this strip of the Black Sea coast unnamed. Getae lived in the north of it and Thracians in the south. | [Getae](https://en.wikipedia.org/wiki/Getae) |
| 100 BC | Daces | Thracians and Dacians | The shape covers Sofia and Plovdiv, in Thracian country, as well as the lower Danube. | [Dacians](https://en.wikipedia.org/wiki/Dacians), [Bessi](https://en.wikipedia.org/wiki/Bessi), [Serdi](https://en.wikipedia.org/wiki/Serdi) |
| 1 BC to AD 200 | Boihaenum | Quadi | Boiohaemum is the old name of Bohemia. This shape is mostly Moravia and western Slovakia, where the Quadi lived from about 9 BC. Its southern edge crosses the Danube into Roman land. | [Quadi](https://en.wikipedia.org/wiki/Quadi), [Marcomanni](https://en.wikipedia.org/wiki/Marcomanni) |
| 1 BC to AD 300 | Dumonii | Dumnonii | A misspelling. The Dumnonii were a tribe of Devon and Cornwall. | [Dumnonii](https://en.wikipedia.org/wiki/Dumnonii) |
| AD 400 | Dumonii | Dumnonii | A misspelling. The Dumnonii were a tribe of Devon and Cornwall, still under Roman rule in 400. The kingdom of Dumnonia grew up after Roman rule ended about 410. | [Dumnonia](https://en.wikipedia.org/wiki/Dumnonia), [Dumnonii](https://en.wikipedia.org/wiki/Dumnonii), [History of Devon](https://en.wikipedia.org/wiki/History_of_Devon) |
| 5000 BC | Stentinello culture | Neolithic farmers of southern Italy and Sicily | Stentinello pottery belongs to Sicily and Calabria. The shape covers all of southern Italy. | [Stentinello culture](https://en.wikipedia.org/wiki/Stentinello_culture), [Cardium pottery](https://en.wikipedia.org/wiki/Cardium_pottery), [crassh.cam.ac.uk](https://www.crassh.cam.ac.uk/research/publications/lifeways-at-the-acme-of-the-south-italian-neolithic/) |
| 10,000 BC to 3000 BC | Hunters-gatherers (part) | nothing | One piece of this shape is Madagascar. The earliest clear evidence of lasting settlement there dates from about AD 500. Cut marks on bones have been read as signs of much earlier visits, but that is disputed. | [History of Madagascar](https://en.wikipedia.org/wiki/History_of_Madagascar), [journals.plos.org](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0204368) |
| 1500 BC to AD 400 | Khoiasan (part) | nothing | One piece of this shape is Madagascar, which is not Khoisan land. Its settlers came by sea from Indonesia, at a date put anywhere from about 300 BC to AD 500, and others followed from East Africa. | [History of Madagascar](https://en.wikipedia.org/wiki/History_of_Madagascar), [Khoisan](https://en.wikipedia.org/wiki/Khoisan) |
| 4000 BC to 2000 BC | Hunters-gatherers (part) | Pre-Nuragic cultures | This piece is Sardinia. People there were farming from some time after 6000 BC and living in villages by about 4000 BC. | [Pre-Nuragic Sardinia](https://en.wikipedia.org/wiki/Pre-Nuragic_Sardinia), [Cardium pottery](https://en.wikipedia.org/wiki/Cardium_pottery), [Nuragic civilization](https://en.wikipedia.org/wiki/Nuragic_civilization) |
| 8000 BC to 4000 BC | Bantu | Hunter-gatherers | The Bantu languages began to spread from around Cameroon and Nigeria, at a date put anywhere from about 5000 to 2000 BC. They held only a small part of this shape, which runs right across Africa from Dakar to Mogadishu. | [Bantu expansion](https://en.wikipedia.org/wiki/Bantu_expansion) |
| 3000 BC | Bantu | Hunter-gatherers and early herders | Bantu speakers were then only around Cameroon and Nigeria. The shape is the whole width of Africa, and herders had reached Kenya. | [Bantu expansion](https://en.wikipedia.org/wiki/Bantu_expansion), [Pastoral Neolithic](https://en.wikipedia.org/wiki/Pastoral_Neolithic) |
| 2000 BC | Bantu | Early farmers, herders and hunter-gatherers | Bantu speakers were still only around Cameroon and Nigeria. The shape is the whole width of Africa, Ethiopia and Somalia included. | [Bantu expansion](https://en.wikipedia.org/wiki/Bantu_expansion), [Pastoral Neolithic](https://en.wikipedia.org/wiki/Pastoral_Neolithic), [History of agriculture](https://en.wikipedia.org/wiki/History_of_agriculture) |
| 1500 BC to 1000 BC | Khoiasan | Hunter-gatherers, herders and early farmers | The shape reaches north to Cameroon, Uganda and Kenya. Khoisan peoples lived in the south and parts of the east, but the Congo forest had other foragers and Kenya had herders. | [Khoisan](https://en.wikipedia.org/wiki/Khoisan), [Pastoral Neolithic](https://en.wikipedia.org/wiki/Pastoral_Neolithic), [Bantu expansion](https://en.wikipedia.org/wiki/Bantu_expansion) |
| 700 BC to AD 700 | Khoiasan | Bantu and Khoisan peoples | Bantu-speaking farmers spread through much of this shape. They reached the far side of the Congo forest and Lake Victoria by about 500 BC, and the east of South Africa by about AD 300. Kenya's herders and the forest foragers were neither Bantu nor Khoisan. | [Bantu expansion](https://en.wikipedia.org/wiki/Bantu_expansion), [Khoisan](https://en.wikipedia.org/wiki/Khoisan), [Pastoral Neolithic](https://en.wikipedia.org/wiki/Pastoral_Neolithic) |
| AD 800 to 1500 | Khoiasan | Bantu and Khoisan peoples | The shape is now only southern Africa. Bantu-speaking farmers had reached its east by about AD 300, and Khoisan peoples lived in the rest. | [Bantu expansion](https://en.wikipedia.org/wiki/Bantu_expansion), [Khoisan](https://en.wikipedia.org/wiki/Khoisan) |
| 1500 BC to 1500 | West African cereal farmers | West and East African farmers and herders | The shape is not only West Africa. It runs on east to northern Kenya and, on most of the maps, to Somalia. | [History of agriculture](https://en.wikipedia.org/wiki/History_of_agriculture), [Pastoral Neolithic](https://en.wikipedia.org/wiki/Pastoral_Neolithic) |
| AD 900 | Azandes | West and East African farmers and herders | The Azande were formed by conquest in the 18th century. This is the name used for the same land on the maps of 700 and 1000. | [Zande people](https://en.wikipedia.org/wiki/Zande_people) |
| 300 BC | Damot | Pre-Aksumite peoples | Damot was a medieval kingdom in western Ethiopia, over a thousand years later. The shape is Tigray and part of Eritrea, around Aksum. An older kingdom with a similar name, D'mt, stood here until about 400 BC. | [Kingdom of Damot](https://en.wikipedia.org/wiki/Kingdom_of_Damot), [Kingdom of Aksum](https://en.wikipedia.org/wiki/Kingdom_of_Aksum), [Dʿmt](https://en.wikipedia.org/wiki/D%CA%BFmt) |
| 1500 BC | Guanches | nothing | Even the older dates put the first people on the Canary Islands about 1000 BC. A 2024 study puts them in the first centuries AD. | [Canary Islands](https://en.wikipedia.org/wiki/Canary_Islands), [Guanches](https://en.wikipedia.org/wiki/Guanches), [riull.ull.es](https://riull.ull.es/xmlui/handle/915/42962?locale-attribute=en) |
| 1000 BC to 1492 | Guanches | Guanches | A people, not a state. Older datings put them on the islands during the first thousand years BC. A 2024 study has them arriving between about AD 1 and 300. | [Guanches](https://en.wikipedia.org/wiki/Guanches), [Canary Islands](https://en.wikipedia.org/wiki/Canary_Islands), [riull.ull.es](https://riull.ull.es/xmlui/handle/915/42962?locale-attribute=en) |
| 1500 to 1815 | Guanches | nothing | Castile had conquered the Canary Islands by 1496. | [Conquest of the Canary Islands](https://en.wikipedia.org/wiki/Conquest_of_the_Canary_Islands), [Guanches](https://en.wikipedia.org/wiki/Guanches) |
| 1000 to 1800 | Madagascar | Malagasy | We had filed the whole island under Merina, a kingdom of the central highlands that began about 1540 and held most of the island only in the 19th century. This is the source's own name for the same outline in 800 and 900. | [Merina Kingdom](https://en.wikipedia.org/wiki/Merina_Kingdom), [History of Madagascar](https://en.wikipedia.org/wiki/History_of_Madagascar) |
| 1000 to 1500 | Expansionist Kingdom of Merina | Malagasy | The Merina Kingdom begins about 1540. | [Merina Kingdom](https://en.wikipedia.org/wiki/Merina_Kingdom), [History of Madagascar](https://en.wikipedia.org/wiki/History_of_Madagascar) |
| 1000 to 1100 | Great Zimbabwe | Zimbabwe Plateau chiefdoms | The state of Great Zimbabwe begins in the 1200s, although people were living at the site from about 1000. In 1000 and 1100 the main centre was K2, near the Limpopo on the southern edge of this shape. | [Kingdom of Zimbabwe](https://en.wikipedia.org/wiki/Kingdom_of_Zimbabwe), [Kingdom of Mapungubwe](https://en.wikipedia.org/wiki/Kingdom_of_Mapungubwe), [Great Zimbabwe](https://en.wikipedia.org/wiki/Great_Zimbabwe) |
| 1200 to 1400 | Great Zimbabwe | Great Zimbabwe | The source's own name is right. We had filed it under Kongo, about 2,000 km away. | [Great Zimbabwe](https://en.wikipedia.org/wiki/Great_Zimbabwe), [Kingdom of Zimbabwe](https://en.wikipedia.org/wiki/Kingdom_of_Zimbabwe) |
| 1000 to 1200 | Mali | Mandinka chiefdoms | The Mali Empire was founded about 1235. Before it Mandinka chiefs held the land around Kangaba, at first under the Ghana Empire and from the 1100s as small independent chiefdoms. | [Pre-imperial Mali](https://en.wikipedia.org/wiki/Pre-imperial_Mali), [Mali Empire](https://en.wikipedia.org/wiki/Mali_Empire) |
| 1650 to 1715 | Mali | Mandinka chiefdoms | The Mali Empire broke up about 1610, and its old heartland went back to local chiefs. | [Mali Empire](https://en.wikipedia.org/wiki/Mali_Empire) |
| 1650 to 1800 | Songhai | Songhai successor states | Morocco destroyed the Songhai Empire in 1591. Its nobles moved south and founded small kingdoms here, such as Téra and Dargol. Another, Dendi, lived on further down the Niger. | [Songhai Empire](https://en.wikipedia.org/wiki/Songhai_Empire), [Dendi Kingdom](https://en.wikipedia.org/wiki/Dendi_Kingdom) |
| 1492 to 1800 | Hausa States | Hausa States | The source's own name is right. We had filed it under the Sokoto Caliphate, which was founded in 1804 and conquered these states. | [Hausa Kingdoms](https://en.wikipedia.org/wiki/Hausa_Kingdoms), [Sokoto Caliphate](https://en.wikipedia.org/wiki/Sokoto_Caliphate) |
| 1279 to 1880 | Benin | Kingdom of Benin | The source's own name is right. We had filed it under a general heading, "West African Kingdoms". Cliopatria does not draw this kingdom at all. | [Kingdom of Benin](https://en.wikipedia.org/wiki/Kingdom_of_Benin) |
| 1783 to 1815 | Sotho | Kingdom of Benin | The Sotho live in southern Africa, over 4,000 km away. This shape is Benin City and the Niger Delta, which the source itself calls Benin on its maps up to 1700. | [Kingdom of Benin](https://en.wikipedia.org/wiki/Kingdom_of_Benin), [Sotho people](https://en.wikipedia.org/wiki/Sotho_people) |
| 1492 to 1600 | Oyo | Oyo | The source's own name is right. We had filed it under a general heading, "West African Kingdoms". Cliopatria draws the Oyo Empire from 1609. | [Oyo Empire](https://en.wikipedia.org/wiki/Oyo_Empire) |
| 1530 to 1600 | Lunda | nothing | References date the Lunda state from the 1600s, some of them from about 1665. | [Lunda Empire](https://en.wikipedia.org/wiki/Lunda_Empire), [newworldencyclopedia.org](https://www.newworldencyclopedia.org/entry/Lunda_Empire), [List of rulers of the Lunda Empire](https://en.wikipedia.org/wiki/List_of_rulers_of_the_Lunda_Empire), [Tshibinda Ilunga](https://en.wikipedia.org/wiki/Tshibinda_Ilunga), [Mwata Yamvo](https://en.wikipedia.org/wiki/Mwata_Yamvo) |
| 1650 to 1815 | Lunda | Lunda Empire | The source's own name is right. We had filed it under Kongo. | [Lunda Empire](https://en.wikipedia.org/wiki/Lunda_Empire), [newworldencyclopedia.org](https://www.newworldencyclopedia.org/entry/Lunda_Empire) |
| 1880 | Lunda | Luba Empire | This shape is the Luba heartland, around Kabongo and the Upemba lakes. The Lunda Empire lay to its south-west. | [Kingdom of Luba](https://en.wikipedia.org/wiki/Kingdom_of_Luba), [Lunda Empire](https://en.wikipedia.org/wiki/Lunda_Empire) |
| 1900 | Lunda | nothing | The Lunda Empire ended in 1887. | [Lunda Empire](https://en.wikipedia.org/wiki/Lunda_Empire) |
| 1530 to 1880 | Luba | Luba Empire | The source's own name is right, though references disagree on when Luba began. We had filed it under Kongo, and Cliopatria does not draw Luba at all. | [Kingdom of Luba](https://en.wikipedia.org/wiki/Kingdom_of_Luba), [List of rulers of Luba](https://en.wikipedia.org/wiki/List_of_rulers_of_Luba) |
| 1900 | Luba | nothing | The united Luba state ended in 1889. | [Kingdom of Luba](https://en.wikipedia.org/wiki/Kingdom_of_Luba) |
| 1783 to 1800 | Lozi (part) | Kuba | This piece is on the Kasai river, about 1,000 km north of the Lozi. The source itself calls this place Kuba in 1880. | [Kuba Kingdom](https://en.wikipedia.org/wiki/Kuba_Kingdom) |
| 1880 | Barotse | Lozi | Barotse is another form of the name Lozi. The source draws this one kingdom as two. | [Lozi people](https://en.wikipedia.org/wiki/Lozi_people), [Barotseland](https://en.wikipedia.org/wiki/Barotseland) |
| 1880 | Shona | Chewa and Ngoni peoples | The Shona live on the Zimbabwe plateau, further south. This shape is central Malawi and eastern Zambia, land of the Chewa and their neighbours, where Ngoni kingdoms were founded after 1848. | [Shona people](https://en.wikipedia.org/wiki/Shona_people), [Ngoni people](https://en.wikipedia.org/wiki/Ngoni_people), [Maravi](https://en.wikipedia.org/wiki/Maravi) |
| 1783 to 1800 | Africa | Yoruba kingdoms | The source calls this shape only "Africa". It holds the Yoruba towns of Ife and Ondo, each with its own king. | [Yoruba people](https://en.wikipedia.org/wiki/Yoruba_people) |
| 1815 | Nkore | Rwanda | The source's names sit one country too far south on this map. Its next map has Rwanda and Burundi in their right places. | [Ankole](https://en.wikipedia.org/wiki/Ankole), [Kingdom of Rwanda](https://en.wikipedia.org/wiki/Kingdom_of_Rwanda) |
| 1815 | Rwanda | Burundi | The source's names sit one country too far south on this map. Its next map has Rwanda and Burundi in their right places. | [Ankole](https://en.wikipedia.org/wiki/Ankole), [Kingdom of Rwanda](https://en.wikipedia.org/wiki/Kingdom_of_Rwanda) |
| 1815 | Burundi | Peoples around Lake Tanganyika | The source's names sit one country too far south on this map. Its next map has Rwanda and Burundi in their right places. This shape lies on both sides of Lake Tanganyika. | [Fipa people](https://en.wikipedia.org/wiki/Fipa_people), [Kingdom of Rwanda](https://en.wikipedia.org/wiki/Kingdom_of_Rwanda) |
| 1815 | Kazembe | Maravi chiefdoms | The shape is Malawi and eastern Zambia, land of the Chewa and other Maravi peoples, whose empire had broken up into chiefdoms. Kazembe lay to the north-west, on the Luapula river. | [Maravi](https://en.wikipedia.org/wiki/Maravi), [Kazembe](https://en.wikipedia.org/wiki/Kazembe) |
| 1880 | Dendi Kingdom | Tuaregs | The shape is the desert around Kidal and Ménaka, which was Tuareg land. Dendi lay about 400 km further south, around Gaya on the Niger. | [Dendi Kingdom](https://en.wikipedia.org/wiki/Dendi_Kingdom), [Iwellemmedan](https://en.wikipedia.org/wiki/Iwellemmedan) |
| 1530 | Senegal | Jolof Empire | Senegal is a modern country. The Jolof Empire held this coast until it broke up in 1549. Cliopatria gives much of this land to the Mali Empire at this time, so the shape is not drawn. | [Jolof Empire](https://en.wikipedia.org/wiki/Jolof_Empire) |
| 1600 | Senegal | Kingdoms of Senegambia | Senegal is a modern country. The Jolof Empire had broken up in 1549 into Jolof, Kayor, Baol and Waalo, with the Serer kingdoms of Sine and Saloum beside them. | [Jolof Empire](https://en.wikipedia.org/wiki/Jolof_Empire) |
| 1650 to 1815 | Senegal | Wolof kingdoms | Senegal is a modern country. This shape is the coast of Kayor and Waalo. | [Jolof Empire](https://en.wikipedia.org/wiki/Jolof_Empire) |
| 1783 to 1800 | Zulu | Northern Nguni chiefdoms | Shaka founded the Zulu Kingdom about 1816. Before him the Zulu were one small clan among many here, and came under the Mthethwa only about 1811. | [Zulu Kingdom](https://en.wikipedia.org/wiki/Zulu_Kingdom), [Mthethwa Paramountcy](https://en.wikipedia.org/wiki/Mthethwa_Paramountcy), [Zulu people](https://en.wikipedia.org/wiki/Zulu_people), [Shaka](https://en.wikipedia.org/wiki/Shaka), [emandulo.apc.uct.ac.za](https://emandulo.apc.uct.ac.za/collection/FHYA%20Depot/Conference%20and%20Workshop%20Papers/Gump_J_Origins_of_the_Mfecane_An_Ecological_Perspective.pdf) |
| 1715 to 1783 | Cape Colony | Dutch Cape Colony | The Cape was Dutch until 1795. We had filed it under South Africa. Cliopatria draws it with borders of its own. | [Dutch Cape Colony](https://en.wikipedia.org/wiki/Dutch_Cape_Colony) |
| 1492 | Funj | Alodia | The Funj Sultanate was founded in 1504. Before it this land belonged to Alodia, which the source calls Alwa and which fell about 1500. Cliopatria draws it with borders of its own. | [Funj Sultanate](https://en.wikipedia.org/wiki/Funj_Sultanate), [Alodia](https://en.wikipedia.org/wiki/Alodia) |
| 1200 | Ifat | Ethiopian Highland peoples | The Sultanate of Ifat begins in the late 1200s, further east. Cliopatria draws the Zagwe kingdom, which ruled the northern part of these highlands in 1200. | [Sultanate of Ifat](https://en.wikipedia.org/wiki/Sultanate_of_Ifat), [Zagwe dynasty](https://en.wikipedia.org/wiki/Zagwe_dynasty) |
| 1600 | Adal | Harar, Aussa and the Somali clans | The Adal Sultanate ended about 1577. | [Adal Sultanate](https://en.wikipedia.org/wiki/Adal_Sultanate), [Imamate of Aussa](https://en.wikipedia.org/wiki/Imamate_of_Aussa), [Isaaq](https://en.wikipedia.org/wiki/Isaaq) |
| 1880 | Gabon | French Gabon | We had filed it under French Equatorial Africa, which was created only in 1910. In 1880 France held posts on this coast. | [French Equatorial Africa](https://en.wikipedia.org/wiki/French_Equatorial_Africa), [French Congo](https://en.wikipedia.org/wiki/French_Congo), [History of Gabon](https://en.wikipedia.org/wiki/History_of_Gabon), [Chronology of Gabon](https://en.wikipedia.org/wiki/Chronology_of_Gabon) |
| 10,000 BC to 8000 BC | Okhotsk culture | Jōmon | The Okhotsk culture begins about the 5th century AD, around Sakhalin, Hokkaido and the Kurils. On these early maps Hokkaido and Honshu were Jōmon. | [Okhotsk culture](https://en.wikipedia.org/wiki/Okhotsk_culture), [Jōmon period](https://en.wikipedia.org/wiki/J%C5%8Dmon_period), [hm.pref.hokkaido.lg.jp](https://www.hm.pref.hokkaido.lg.jp/wp-content/uploads/2025/03/ENG-1-2.pdf) |
| 5000 BC to 2000 BC | Ainu | Jōmon | Ainu culture dates from about the 13th century AD. Hokkaido and northern Honshu were then Jōmon. | [Ainu people](https://en.wikipedia.org/wiki/Ainu_people), [Jōmon period](https://en.wikipedia.org/wiki/J%C5%8Dmon_period) |
| 1500 BC to AD 400 | Ainu (part) | Hunter-gatherers | Ainu culture dates from about the 13th century AD. This piece is Sakhalin, where the source gives no other name. | [Ainu people](https://en.wikipedia.org/wiki/Ainu_people), [Okhotsk culture](https://en.wikipedia.org/wiki/Okhotsk_culture), [Susuya culture](https://en.wikipedia.org/wiki/Susuya_culture), [cambridge.org](https://www.cambridge.org/core/journals/radiocarbon/article/chronology-of-prehistoric-cultural-complexes-of-sakhalin-island-russian-far-east/98296B9F9EF035FE8E59363825F9E5E4), [cambridge.org](https://cambridge.org/core/services/aop-cambridge-core/content/view/S0003598X17001831) |
| 1500 BC to 400 BC | Ainu | Jōmon | Ainu culture dates from about the 13th century AD. Hokkaido was still Jōmon at this date. | [Ainu people](https://en.wikipedia.org/wiki/Ainu_people), [Jōmon period](https://en.wikipedia.org/wiki/J%C5%8Dmon_period), [csde.washington.edu](https://csde.washington.edu/kbp/kurilUs/about/history.html) |
| 1500 BC to 400 BC | Late Jomon culture | Jōmon | Late Jōmon ended about 1250 BC and Final Jōmon came after it, so the plain name is right for all these maps. | [Jōmon period](https://en.wikipedia.org/wiki/J%C5%8Dmon_period) |
| AD 600 | Ainu (part) | Epi-Jōmon culture | Ainu culture dates from about the 13th century AD. The culture of Hokkaido until about 700 is called Epi-Jōmon. | [Zoku-Jōmon period](https://en.wikipedia.org/wiki/Zoku-J%C5%8Dmon_period), [hm.pref.hokkaido.lg.jp](https://www.hm.pref.hokkaido.lg.jp/wp-content/uploads/2025/03/ENG-1-2.pdf) |
| AD 700 to 1100 | Ainu (part) | Satsumon culture | Ainu culture dates from about the 13th century AD. From about 700 until then the main culture of Hokkaido is called Satsumon. | [Satsumon culture](https://en.wikipedia.org/wiki/Satsumon_culture), [Zoku-Jōmon period](https://en.wikipedia.org/wiki/Zoku-J%C5%8Dmon_period), [Ainu people](https://en.wikipedia.org/wiki/Ainu_people), [hm.pref.hokkaido.lg.jp](https://www.hm.pref.hokkaido.lg.jp/wp-content/uploads/2025/03/ENG-1-2.pdf), [mlit.go.jp](https://www.mlit.go.jp/tagengo-db/common/001549257.docx) |
| AD 800 to AD 900 | Ainu (part) | Emishi | This piece is the north of Honshu, whose people the Japanese records of the time call Emishi. | [Emishi](https://en.wikipedia.org/wiki/Emishi), [japanesewiki.com](https://www.japanesewiki.com/history/The%20subjugation%20of%20the%20Emishi.html) |
| AD 500 | Ainu (part) | Okhotsk culture | Ainu culture dates from about the 13th century AD. This piece is Sakhalin, home of the Okhotsk culture. | [Okhotsk culture](https://en.wikipedia.org/wiki/Okhotsk_culture), [hm.pref.hokkaido.lg.jp](https://www.hm.pref.hokkaido.lg.jp/wp-content/uploads/2025/03/ENG-1-2.pdf), [Ainu people](https://en.wikipedia.org/wiki/Ainu_people) |
| 323 BC to AD 500 | Ainu | Epi-Jōmon culture | Ainu culture dates from about the 13th century AD. Rice farming did not reach Hokkaido with the Yayoi, and its culture of this time is called Epi-Jōmon. | [Zoku-Jōmon period](https://en.wikipedia.org/wiki/Zoku-J%C5%8Dmon_period), [Ainu people](https://en.wikipedia.org/wiki/Ainu_people), [hm.pref.hokkaido.lg.jp](https://www.hm.pref.hokkaido.lg.jp/wp-content/uploads/2025/03/ENG-1-2.pdf), [csde.washington.edu](https://csde.washington.edu/kbp/kurilUs/about/history.html) |
| AD 600 to 1100 | Ainu | Okhotsk culture | Ainu culture dates from about the 13th century AD. Sakhalin and the Kurils were home to the Okhotsk culture. | [Okhotsk culture](https://en.wikipedia.org/wiki/Okhotsk_culture), [csde.washington.edu](https://csde.washington.edu/kbp/kurilUs/about/history.html), [Ainu people](https://en.wikipedia.org/wiki/Ainu_people) |
| 10,000 BC to 3000 BC | Austronesians | Hunter-gatherers | Speakers of Austronesian languages reached the Philippines from Taiwan about 2200 BC and Borneo, Java and Sumatra later. | [Austronesian peoples](https://en.wikipedia.org/wiki/Austronesian_peoples), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC5850824) |
| 2000 BC | Austronesians (part) | Foragers and early farmers | Austronesian speakers probably reached Sumatra, Java and the islands nearby only after about 1500 BC. A few early farming sites in Sumatra may be older, perhaps left by Austroasiatic speakers. | [press-files.anu.edu.au](https://press-files.anu.edu.au/downloads/press/n2320/html/ch11.xhtml) |
| 200 BC | Papuan (part) | Austronesians | This piece is Sulawesi, which Austronesian speakers had settled by about 1500 BC. The source itself calls it that in 500 and 400 BC. | [press-files.anu.edu.au](https://press-files.anu.edu.au/downloads/press/n2320/html/ch11.xhtml), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC5850824) |
| 1500 BC to 700 BC | Papuan neolithic farmers (part) | Austronesians | This piece is Sulawesi, which Austronesian speakers had settled by about 1500 BC. | [press-files.anu.edu.au](https://press-files.anu.edu.au/downloads/press/n2320/html/ch11.xhtml) |
| 200 BC to 1200 | Malays | Austronesians | The name Malay is first recorded in the 7th century AD, for a kingdom in Sumatra. These islands held many Austronesian peoples. By 1200 the shape is only Borneo, Sulawesi and Mindanao. | [Malays (ethnic group)](https://en.wikipedia.org/wiki/Malays_%28ethnic_group%29), [Melayu Kingdom](https://en.wikipedia.org/wiki/Melayu_Kingdom), [press-files.anu.edu.au](https://press-files.anu.edu.au/downloads/press/n2320/html/ch11.xhtml) |
| AD 800 to AD 900 | Malay | Austronesians | Most of the shape is inland Borneo, Sulawesi and the Philippines. The Malay homeland is eastern Sumatra, the peninsula and the coast of Borneo. | [Malays (ethnic group)](https://en.wikipedia.org/wiki/Malays_%28ethnic_group%29) |
| 5000 BC | Dapenkeng culture | Changbin culture | The Dapenkeng culture begins about 4000 to 3000 BC. The best known hunters and fishers of Taiwan before it are the Changbin culture, found on the south-east coast and the southern tip. | [Dapenkeng culture](https://en.wikipedia.org/wiki/Dapenkeng_culture), [Prehistory of Taiwan](https://en.wikipedia.org/wiki/Prehistory_of_Taiwan), [Changbin culture](https://en.wikipedia.org/wiki/Changbin_culture) |
| 2000 BC | Dakapeng culture | Austronesians | The Dapenkeng culture had split into several by about 2500 BC. Their makers were ancestors of Taiwan's Austronesian peoples. | [Dapenkeng culture](https://en.wikipedia.org/wiki/Dapenkeng_culture), [Prehistory of Taiwan](https://en.wikipedia.org/wiki/Prehistory_of_Taiwan) |
| 2000 BC | Koreans | Farmers and foragers of Northeast Asia | More than half of this shape is Inner Mongolia and western Manchuria. Only legend places a Korean kingdom this early. | [Jeulmun pottery period](https://en.wikipedia.org/wiki/Jeulmun_pottery_period), [Lower Xiajiadian culture](https://en.wikipedia.org/wiki/Lower_Xiajiadian_culture), [Gojoseon](https://en.wikipedia.org/wiki/Gojoseon) |
| 400 BC | Gojoseon | Gojoseon | The source's own name is right and more exact than "Korea". The shape is the north of the peninsula and a long stretch of Manchuria and the Pacific coast beyond it. How far the kingdom really reached is disputed. | [Gojoseon](https://en.wikipedia.org/wiki/Gojoseon) |
| 2000 BC | Thai | Early farmers of China | Tai languages began to spread from southern China in the first millennium AD. The shape runs from Beijing to Guangxi. | [Tai peoples](https://en.wikipedia.org/wiki/Tai_peoples), [List of Neolithic cultures of China](https://en.wikipedia.org/wiki/List_of_Neolithic_cultures_of_China), [Sino-Tibetan languages](https://en.wikipedia.org/wiki/Sino-Tibetan_languages) |
| 200 BC | Thai | Tibeto-Burman and Kra-Dai peoples | Tai speakers spread west from Guangxi, at the eastern edge of this shape, about a thousand years later. Most of the rest is Tibet, Yunnan and upper Burma. | [Tai peoples](https://en.wikipedia.org/wiki/Tai_peoples), [Kra–Dai languages](https://en.wikipedia.org/wiki/Kra%E2%80%93Dai_languages), [Pyu city-states](https://en.wikipedia.org/wiki/Pyu_city-states) |
| 400 BC | Proto-Thai cultures | Peoples of China's northern frontier | The shape follows China's northern edge from Gansu through the Ordos and Inner Mongolia to Manchuria. The Tai languages come from southern China. | [Tai peoples](https://en.wikipedia.org/wiki/Tai_peoples), [Beidi](https://en.wikipedia.org/wiki/Beidi), [Ordos culture](https://en.wikipedia.org/wiki/Ordos_culture) |
| AD 600 to AD 700 | Thai Kingdoms | Peoples of Yunnan and northern Laos | The first Thai kingdoms with firm dates, such as Sukhothai in 1238, belong to the 13th century. Tai speakers spread into Southeast Asia between about the 8th and 10th centuries. | [Tai peoples](https://en.wikipedia.org/wiki/Tai_peoples), [History of Thailand](https://en.wikipedia.org/wiki/History_of_Thailand) |
| 2000 BC | Austroasian rice cultures | Early farmers of South and Southeast Asia | One shape covers Mumbai, Kashmir and Tibet as well as the rice farmers of Southeast Asia. | [Austroasiatic languages](https://en.wikipedia.org/wiki/Austroasiatic_languages) |
| 400 BC | Austro-Asiatic rice farmers | Farmers of southern China and Southeast Asia | Nearly half of this shape is southern China, from Sichuan, then the kingdom of Shu, to the Yue peoples of the coast. | [Shu (state)](https://en.wikipedia.org/wiki/Shu_%28state%29), [Baiyue](https://en.wikipedia.org/wiki/Baiyue), [Austroasiatic languages](https://en.wikipedia.org/wiki/Austroasiatic_languages) |
| 1500 BC to 700 BC | Burmese | Peoples of Assam, upper Burma and Yunnan | Most Burmans came down the Irrawaddy in the 9th century AD. The first speakers of related languages reached that valley only in about the 2nd century BC. | [Bamar people](https://en.wikipedia.org/wiki/Bamar_people), [Pyu city-states](https://en.wikipedia.org/wiki/Pyu_city-states), [Sino-Tibetan languages](https://en.wikipedia.org/wiki/Sino-Tibetan_languages) |
| 2000 BC | Tibeto-Burmanese | Tibeto-Burman peoples | The usual English name of the same group. | [Tibeto-Burman languages](https://en.wikipedia.org/wiki/Tibeto-Burman_languages), [Sino-Tibetan languages](https://en.wikipedia.org/wiki/Sino-Tibetan_languages) |
| 1500 BC to 700 BC | Tibetans | Proto-Tibetan cultures | The first Tibetan empire dates from the 7th century AD. "Proto-Tibetan" is the source's own name for nearly the same land in 400 BC. About a fifth of the shape is the Tarim Basin, where other peoples lived. | [Tibetan people](https://en.wikipedia.org/wiki/Tibetan_people), [History of Tibet](https://en.wikipedia.org/wiki/History_of_Tibet), [Tibetan Empire](https://en.wikipedia.org/wiki/Tibetan_Empire), [Zhangzhung](https://en.wikipedia.org/wiki/Zhangzhung), [Tarim Basin](https://en.wikipedia.org/wiki/Tarim_Basin) |
| 400 BC to 100 BC | Zhangzhung Kingdom | Zhangzhung | The source's own name is right. We had filed it under Tibet, the empire that conquered Zhangzhung in the 7th century AD. How far it reached is uncertain. | [Zhangzhung](https://en.wikipedia.org/wiki/Zhangzhung), [Tibetan Empire](https://en.wikipedia.org/wiki/Tibetan_Empire), [History of Tibet](https://en.wikipedia.org/wiki/History_of_Tibet) |
| 1500 BC | Wu | Hushu and Maqiao cultures | By tradition the state of Wu begins in the 12th century BC, and we had filed it under dynasties of AD 420 to 589. The Bronze Age cultures of the lower Yangtze in 1500 BC are the Maqiao, around Shanghai, and the Hushu, around Nanjing. | [Wu (state)](https://en.wikipedia.org/wiki/Wu_%28state%29), [ancientwarhistory.com](https://ancientwarhistory.com/the-bronze-age-cultures-of-the-lower-yangtze-maqiao-dianjiangtai-and-hushu-civilizations/), [touch.shio.gov.cn](https://touch.shio.gov.cn/jsp/jrsh_detail_en.jsp?id=3132), [Northern and Southern dynasties](https://en.wikipedia.org/wiki/Northern_and_Southern_dynasties) |
| 1000 BC to 700 BC | Wu | Wu | The source's own name is right. We had filed it under dynasties of AD 420 to 589. This shape is not drawn: Cliopatria has the north of this land under the Zhou until 751 BC, and draws Wu with borders of its own from 750 BC. | [Wu (state)](https://en.wikipedia.org/wiki/Wu_%28state%29), [Northern and Southern dynasties](https://en.wikipedia.org/wiki/Northern_and_Southern_dynasties) |
| AD 300 | Han Zhao | Han Zhao | The source's own name is right, though Han Zhao lasted only from 304 to 329, so the map of 300 shows it a little early. We had filed it under the Northern and Southern Dynasties, which begin in 420. | [Han-Zhao](https://en.wikipedia.org/wiki/Han-Zhao), [Northern and Southern dynasties](https://en.wikipedia.org/wiki/Northern_and_Southern_dynasties) |
| 1500 BC to 700 BC | Prot-Altaic pastoralists | Herders and hunters of Northeast Asia | Most linguists no longer believe in an Altaic family of languages, though the debate goes on. Nearly a quarter of the shape is Manchuria and the Amur valley. | [Altaic languages](https://en.wikipedia.org/wiki/Altaic_languages), [Northeast Asia](https://en.wikipedia.org/wiki/Northeast_Asia), [Slab-grave culture](https://en.wikipedia.org/wiki/Slab-grave_culture) |
| 500 BC to 400 BC | Proto-Altaic pastoralists | Herders and hunters of Northeast Asia | Most linguists no longer believe in an Altaic family of languages, though the debate goes on. In 500 BC the shape runs from Xinjiang to the mouth of the Amur. In 400 BC only the land around and north of Lake Baikal is left. | [Altaic languages](https://en.wikipedia.org/wiki/Altaic_languages), [Northeast Asia](https://en.wikipedia.org/wiki/Northeast_Asia) |
| 400 BC | Xiongnu | Xiongnu | These are the people without the empire, which Modu founded after 209 BC. Their first dated record is from 318 BC, so the name is a little early for this map. | [Xiongnu](https://en.wikipedia.org/wiki/Xiongnu), [Timeline of the Xiongnu](https://en.wikipedia.org/wiki/Timeline_of_the_Xiongnu), [ebsco.com](https://www.ebsco.com/research-starters/sports-and-leisure/xiongnu) |
| 200 BC to AD 100 | Arakan | Peoples of Arakan | The first state of Arakan known from archaeology dates from about the 4th century AD. | [Dhanyawadi](https://en.wikipedia.org/wiki/Dhanyawadi), [History of Rakhine](https://en.wikipedia.org/wiki/History_of_Rakhine) |
| 5000 BC to 4000 BC | Dravidians | Hunter-gatherers | The Dravidian languages are thought to be about 4,500 years old, and farming in southern India begins only after 3000 BC. | [South Asian Stone Age](https://en.wikipedia.org/wiki/South_Asian_Stone_Age), [Dravidian languages](https://en.wikipedia.org/wiki/Dravidian_languages), [Dravidian peoples](https://en.wikipedia.org/wiki/Dravidian_peoples) |
| 1500 BC to 1000 BC | Dravidians | Farming cultures of South Asia | Dravidian languages belong mainly to southern India, which is less than a third of this shape. The rest is central and eastern India, Sindh, Gujarat and Kashmir. Some scholars think Dravidian was once spoken more widely, but that is not proven. | [Dravidian languages](https://en.wikipedia.org/wiki/Dravidian_languages), [Dravidian peoples](https://en.wikipedia.org/wiki/Dravidian_peoples), [South Asian Stone Age](https://en.wikipedia.org/wiki/South_Asian_Stone_Age), [Jorwe culture](https://en.wikipedia.org/wiki/Jorwe_culture) |
| 4000 BC | Indus valley civilization | Pre-Harappan farming cultures | The Indus civilisation begins about 3300 BC. Before it there were farming villages, such as Mehrgarh. | [Periodisation of the Indus Valley Civilisation](https://en.wikipedia.org/wiki/Periodisation_of_the_Indus_Valley_Civilisation) |
| 500 BC to 400 BC | Hindu kingdoms | Indian kingdoms and republics | Vedic religion, Buddhism and Jainism were all followed in these lands, so "Hindu" is too narrow. Several of the states were republics. | [Mahajanapadas](https://en.wikipedia.org/wiki/Mahajanapadas), [Sangam period](https://en.wikipedia.org/wiki/Sangam_period), [Chera dynasty](https://en.wikipedia.org/wiki/Chera_dynasty), [Three Crowned Kings](https://en.wikipedia.org/wiki/Three_Crowned_Kings) |
| 323 BC to 300 BC | Hindu kingdoms | Tamil kingdoms and chiefdoms | On these maps the shape is only the far south. That was Tamil country, ruled by the Pandyas, Cholas and Cheras and by lesser chiefs. | [Sangam period](https://en.wikipedia.org/wiki/Sangam_period), [Chera dynasty](https://en.wikipedia.org/wiki/Chera_dynasty), [Three Crowned Kings](https://en.wikipedia.org/wiki/Three_Crowned_Kings) |
| 323 BC to 300 BC | Hindu kingdoms and republics | Indian kingdoms and republics | Vedic religion, Buddhism and Jainism were all followed in India at this time, so "Hindu" is too narrow a name. | [Mahajanapadas](https://en.wikipedia.org/wiki/Mahajanapadas) |
| 200 BC | Iron Age chieftainships | Tamil kingdoms and chiefdoms | The far south was the land of the Cheras, Cholas and Pandyas, with smaller chiefs beside them. Many scholars call these chiefdoms, and they were not one state. | [Early Pandyan Kingdom](https://en.wikipedia.org/wiki/Early_Pandyan_Kingdom), [Chera dynasty](https://en.wikipedia.org/wiki/Chera_dynasty), [Sangam period](https://en.wikipedia.org/wiki/Sangam_period), [Iron Age in India](https://en.wikipedia.org/wiki/Iron_Age_in_India) |
| 400 BC | Donghu tribes | Herders and hunters of Northeast Asia | The Donghu lived further south-west, along the Greater Khingan range. This shape is mostly the lower Amur and the Ussuri. | [Donghu people](https://en.wikipedia.org/wiki/Donghu_people) |
| AD 700 | Nan-Zhao | Peoples of upper Burma and the Shan hills | Nanzhao lay in Yunnan, around Dali, and was united about 738. This shape is upper Burma, which it reached only after 750. Cliopatria draws Nanzhao with borders of its own. | [Nanzhao](https://en.wikipedia.org/wiki/Nanzhao), [Pyu city-states](https://en.wikipedia.org/wiki/Pyu_city-states) |
| 1200 | Bhutan | Kingdoms of Assam | Most of this shape is Assam, where several small kingdoms followed Kamarupa. Bhutan became one state only in the 1600s. | [Kamarupa](https://en.wikipedia.org/wiki/Kamarupa), [History of Bhutan](https://en.wikipedia.org/wiki/History_of_Bhutan) |
| 1279 to 1300 | Kediri | nothing | Kediri fell in 1222 and came back only for 1292 to 1293. Cliopatria draws the states of Java at this time, Singhasari and then Majapahit, with borders of their own. The rest of the shape is southern Borneo. | [Kediri Kingdom](https://en.wikipedia.org/wiki/Kediri_Kingdom) |
| 1492 to 1500 | Taiwan | Taiwanese Tribes | No state ruled the island yet. The source uses this name on its map of 1200. We had filed the shape under today's Taiwan. | [Prehistory of Taiwan](https://en.wikipedia.org/wiki/Prehistory_of_Taiwan) |
| AD 500 to AD 600 | Tuʻi Tonga Empire | Peoples of Fiji, Tonga and Samoa | The Tuʻi Tonga began to rule beyond Tonga about 950. | [Tuʻi Tonga Empire](https://en.wikipedia.org/wiki/Tu%CA%BBi_Tonga_Empire) |
| 1000 | Kalinga | Vengi | The coast of this shape is the Krishna and Godavari deltas, which were Vengi, the land of the Eastern Chalukyas. Kalinga lay further up the coast. The shape also runs inland over Telangana, which was not part of Vengi. | [Vengi](https://en.wikipedia.org/wiki/Vengi), [Eastern Chalukyas](https://en.wikipedia.org/wiki/Eastern_Chalukyas), [Kalinga (region)](https://en.wikipedia.org/wiki/Kalinga_%28region%29), [Kakatiya dynasty](https://en.wikipedia.org/wiki/Kakatiya_dynasty) |
| AD 700 | Kanauj | Kanauj | This is the source's own name. We had filed it under Harsha, who died in 647. Little is known of who ruled at Kanauj between him and Yashovarman, who came to power about 725. | [Harsha](https://en.wikipedia.org/wiki/Harsha), [Kannauj](https://en.wikipedia.org/wiki/Kannauj), [Yashovarman](https://en.wikipedia.org/wiki/Yashovarman), [Maukhari dynasty](https://en.wikipedia.org/wiki/Maukhari_dynasty) |
| AD 700 | Palas | Kingdoms of Bengal, Bihar and Odisha | The Pala Empire begins about 750. | [Pala Empire](https://en.wikipedia.org/wiki/Pala_Empire), [Shailodbhava dynasty](https://en.wikipedia.org/wiki/Shailodbhava_dynasty), [Later Gupta dynasty](https://en.wikipedia.org/wiki/Later_Gupta_dynasty), [Bhauma-Kara dynasty](https://en.wikipedia.org/wiki/Bhauma-Kara_dynasty) |
| 1500 | Islamic states (part) | Islamic and Hindu states | This piece holds the Gond kingdoms as well as the sultanate of Berar. We had filed it under "Hindu Kingdoms". | [Gondwana Kingdoms](https://en.wikipedia.org/wiki/Gondwana_Kingdoms), [Berar sultanate](https://en.wikipedia.org/wiki/Berar_sultanate), [Garha Kingdom](https://en.wikipedia.org/wiki/Garha_Kingdom) |
| 1500 | Islamic states | Islamic states | The source's own name is right: these pieces are Sindh, Multan, the Makran coast and Gujarat. We had filed them under "Hindu Kingdoms". | [Gujarat Sultanate](https://en.wikipedia.org/wiki/Gujarat_Sultanate), [Langah Sultanate](https://en.wikipedia.org/wiki/Langah_Sultanate), [Samma dynasty](https://en.wikipedia.org/wiki/Samma_dynasty), [Makran](https://en.wikipedia.org/wiki/Makran) |
| 1530 to 1650 | Islamic and Hindu states | Islamic and Hindu states | This is the source's own name. The shape takes in Muslim-ruled Berar as well as the kingdoms of the Gonds, where Hindu and Gond religion were followed. We had filed it under "Hindu Kingdoms". In 1600 Cliopatria gives much of this land to the Mughal Empire, so the shape is not drawn then. | [Gondwana Kingdoms](https://en.wikipedia.org/wiki/Gondwana_Kingdoms), [Garha Kingdom](https://en.wikipedia.org/wiki/Garha_Kingdom), [Berar sultanate](https://en.wikipedia.org/wiki/Berar_sultanate), [Gujarat Sultanate](https://en.wikipedia.org/wiki/Gujarat_Sultanate) |
| AD 700 | Karluks | Karluks | The people, before they had their own state, the Karluk Yabghu, which begins in the middle of the 700s. | [Karluks](https://en.wikipedia.org/wiki/Karluks), [Karluk Yabghu](https://en.wikipedia.org/wiki/Karluk_Yabghu) |
| AD 600 | Bulgars | Bulgars | The people on the steppe east of the Sea of Azov, before their first state, Old Great Bulgaria, which begins about 632. | [Bulgars](https://en.wikipedia.org/wiki/Bulgars), [Old Great Bulgaria](https://en.wikipedia.org/wiki/Old_Great_Bulgaria) |
| AD 600 | Khazars | Khazars | The people without the empire, which begins about 650. Whether they were already here in 600 is disputed. | [Khazars](https://en.wikipedia.org/wiki/Khazars), [Arab–Khazar wars](https://en.wikipedia.org/wiki/Arab%E2%80%93Khazar_wars), [dergipark.org.tr](https://dergipark.org.tr/en/pub/gav/article/1717306) |
| 1000 | Khazars | Khazars | The people without the empire, which the Rus' destroyed in the 960s. | [Khazars](https://en.wikipedia.org/wiki/Khazars) |
| AD 900 | Khitans | Khitans | The people without the Liao state, which begins in 907 to 916. The shape runs far north and east of their land. | [Khitan people](https://en.wikipedia.org/wiki/Khitan_people), [Liao dynasty](https://en.wikipedia.org/wiki/Liao_dynasty) |
| 1100 | Mongols | Mongol and Tungusic peoples | The Mongol Empire begins in 1206. The east of this shape, around northern Manchuria and the Amur, was home to Tungusic peoples such as the Jurchens. The source calls nearly half of the shape Tungus in 900. | [Khamag Mongol](https://en.wikipedia.org/wiki/Khamag_Mongol), [Tungusic peoples](https://en.wikipedia.org/wiki/Tungusic_peoples), [Jurchen people](https://en.wikipedia.org/wiki/Jurchen_people) |
| 5000 BC | Norte Chico | Early fishers, foragers and farmers | The first Norte Chico town dates from about 3500 BC. | [Caral–Supe civilization](https://en.wikipedia.org/wiki/Caral%E2%80%93Supe_civilization), [Paloma (archaeological site)](https://en.wikipedia.org/wiki/Paloma_%28archaeological_site%29), [Andean preceramic](https://en.wikipedia.org/wiki/Andean_preceramic) |
| 4000 BC to 2000 BC | Norte Chico | Norte Chico | Whether Norte Chico had a state is disputed, so it is shown as a culture. Its towns stood in a few river valleys on the coast north of Lima, so this shape runs much too far south and inland. | [Caral–Supe civilization](https://en.wikipedia.org/wiki/Caral%E2%80%93Supe_civilization), [Periodization of pre-Columbian Peru](https://en.wikipedia.org/wiki/Periodization_of_pre-Columbian_Peru) |
| 5000 BC | Valdivia | Early fishers, foragers and farmers | The Valdivia culture begins about 3500 BC. The Las Vegas culture before it held only a small part of this shape. | [Valdivia culture](https://en.wikipedia.org/wiki/Valdivia_culture), [Las Vegas culture (archaeology)](https://en.wikipedia.org/wiki/Las_Vegas_culture_%28archaeology%29), [Pre-Columbian Ecuador](https://en.wikipedia.org/wiki/Pre-Columbian_Ecuador) |
| 300 BC to 100 BC | Chorrera | Regional Development cultures of Ecuador | The Chorrera culture had ended by about 300 BC. Archaeologists call the period after it Regional Development. About half of this shape runs on into what is now Peru, beyond those cultures. | [Chorrera culture](https://en.wikipedia.org/wiki/Chorrera_culture), [Pre-Columbian Ecuador](https://en.wikipedia.org/wiki/Pre-Columbian_Ecuador), [History of Ecuador](https://en.wikipedia.org/wiki/History_of_Ecuador) |
| 1500 BC to 700 BC | El Paraiso | Early temple-building cultures of Peru | El Paraíso is one site near Lima, abandoned by about 1100 BC. This shape is the coast and highlands of northern and central Peru. | [El Paraíso, Peru](https://en.wikipedia.org/wiki/El_Para%C3%ADso,_Peru), [Cupisnique](https://en.wikipedia.org/wiki/Cupisnique), [Casma–Sechin culture](https://en.wikipedia.org/wiki/Casma%E2%80%93Sechin_culture), [Periodization of pre-Columbian Peru](https://en.wikipedia.org/wiki/Periodization_of_pre-Columbian_Peru) |
| 500 BC | El Paraiso | Chavin | El Paraíso is one site near Lima, abandoned by about 1100 BC. By 500 BC this land was in the sphere of Chavín. | [El Paraíso, Peru](https://en.wikipedia.org/wiki/El_Para%C3%ADso,_Peru), [Chavín culture](https://en.wikipedia.org/wiki/Chav%C3%ADn_culture), [Periodization of pre-Columbian Peru](https://en.wikipedia.org/wiki/Periodization_of_pre-Columbian_Peru) |
| 700 BC | Chinchoros | Azapa culture | The Chinchorro culture had ended by about 890 BC at the latest. Villagers of the Azapa phase, who had begun to farm, lived in these valleys from about 1400 or 1300 to 600 or 500 BC. | [biblat.unam.mx](https://biblat.unam.mx/hevila/Estudiosatacamenos/2001/no21/1.pdf), [redalyc.org](https://www.redalyc.org/pdf/326/32619789028.pdf) |
| 500 BC | Chinchoros | Alto Ramírez culture | The Chinchorro culture had ended. Farmers of the Alto Ramírez phase lived in the same valleys. | [Chinchorro mummies](https://en.wikipedia.org/wiki/Chinchorro_mummies), [redalyc.org](https://www.redalyc.org/pdf/326/32638107.pdf), [biblat.unam.mx](https://biblat.unam.mx/hevila/Estudiosatacamenos/2001/no21/1.pdf) |
| 100 BC | Chavin | Andean and Amazonian farmers | The Chavín culture ended about 250 to 200 BC. This is our name for the land around it. | [Chavín culture](https://en.wikipedia.org/wiki/Chav%C3%ADn_culture) |
| 400 BC to 300 BC | Wankarani | Chiripa culture | The shape is the southern shore of Lake Titicaca and holds Chiripa itself. The Wankarani villages were further south, around Oruro. | [Chiripa culture](https://en.wikipedia.org/wiki/Chiripa_culture), [Wankarani culture](https://en.wikipedia.org/wiki/Wankarani_culture), [cambridge.org](https://www.cambridge.org/core/product/FCCA08AB8D1DF5F895B1F2DDD4FA5405) |
| 200 BC to 100 BC | Wankarani | Lake Titicaca farmers and herders | The shape is the southern shore of Lake Titicaca. The Chiripa culture there ended about 250 BC, and the Wankarani villages were further south, around Oruro. | [Chiripa culture](https://en.wikipedia.org/wiki/Chiripa_culture), [Wankarani culture](https://en.wikipedia.org/wiki/Wankarani_culture), [cambridge.org](https://www.cambridge.org/core/product/FCCA08AB8D1DF5F895B1F2DDD4FA5405) |
| 400 BC to 200 BC | Paracas | Paracas culture | Communities joined by religion and trade, not a state. | [Paracas culture](https://en.wikipedia.org/wiki/Paracas_culture) |
| 1500 BC to 100 BC | Manioc farmers | Andean and Amazonian farmers | One shape covers both the Amazon lowlands, where manioc grew, and the Andes, where people lived on potatoes, quinoa and herds. | [Andean agriculture](https://en.wikipedia.org/wiki/Andean_agriculture), [Andean civilizations](https://en.wikipedia.org/wiki/Andean_civilizations), [Inca agriculture](https://en.wikipedia.org/wiki/Inca_agriculture), [Cassava](https://en.wikipedia.org/wiki/Cassava), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC6119467) |
| 1 BC to 1715 | Amazon hunter-gatherers | Amazonian farmers, fishers and foragers | Farming villages were widespread in the Amazon by this time, as the dark soils they made show. | [Terra preta](https://en.wikipedia.org/wiki/Terra_preta), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC6119467) |
| 1500 BC | Caribbean hunter-gatherers (part) | Amazonian farmers, fishers and foragers | This piece is Marajó island, at the mouth of the Amazon. Its first known settled phase, Ananatuba, begins about 1100 BC, so the name is early for this map. | [Marajó](https://en.wikipedia.org/wiki/Maraj%C3%B3) |
| AD 400 to 1300 | Caribbean hunter-gatherers (part) | Marajoara culture | This piece is Marajó island, at the mouth of the Amazon, home of the Marajoara mound builders. | [Marajoara culture](https://en.wikipedia.org/wiki/Marajoara_culture), [Marajó](https://en.wikipedia.org/wiki/Maraj%C3%B3), [orias.berkeley.edu](https://orias.berkeley.edu/resources-teachers/societies-americas/ancient-maraj%C3%B3) |
| 1000 BC to 1650 | Caribbean hunter-gatherers (part) | Amazonian farmers, fishers and foragers | This piece is Marajó island, at the mouth of the Amazon, where people made pottery from about 1000 BC. | [Marajoara culture](https://en.wikipedia.org/wiki/Marajoara_culture), [Marajó](https://en.wikipedia.org/wiki/Maraj%C3%B3), [cambridge.org](https://www.cambridge.org/core/product/identifier/S0002731600083906/type/journal_article) |
| 2000 BC | Archaic Amerindian hunter-gatherers (part) | nothing | One piece of this shape is Jamaica, settled only about AD 600. | [History of Jamaica](https://en.wikipedia.org/wiki/History_of_Jamaica), [Pre-Columbian history of Jamaica](https://en.wikipedia.org/wiki/Pre-Columbian_history_of_Jamaica) |
| 1500 BC to AD 500 | Caribbean hunter-gatherers (part) | nothing | One piece of this shape is Jamaica, settled only about AD 600. | [History of Jamaica](https://en.wikipedia.org/wiki/History_of_Jamaica), [Pre-Columbian history of Jamaica](https://en.wikipedia.org/wiki/Pre-Columbian_history_of_Jamaica) |
| 1 BC to 1650 | Caribbean hunter-gatherers | Caribbean farmers, fishers and foragers | Farmers who made Saladoid pottery had spread from the Orinoco in Venezuela to the Lesser Antilles and Puerto Rico by about 250 BC. Farmers reached Cuba only about AD 800, and foragers lived on in its far west. | [Saladoid](https://en.wikipedia.org/wiki/Saladoid), [floridamuseum.ufl.edu](https://www.floridamuseum.ufl.edu/histarch/research/haiti/en-bas-saline/taino-culture/), [Guanahatabey](https://en.wikipedia.org/wiki/Guanahatabey), [islandluminous.fiu.edu](https://islandluminous.fiu.edu/part01-slide02.html) |
| AD 800 to AD 900 | Ciboney (part) | Caribbean farmers, fishers and foragers | These pieces are Hispaniola and Jamaica, which had farming villages by this time. | [islandluminous.fiu.edu](https://islandluminous.fiu.edu/part01-slide02.html), [floridamuseum.ufl.edu](https://www.floridamuseum.ufl.edu/histarch/research/haiti/en-bas-saline/taino-culture/), [History of Jamaica](https://en.wikipedia.org/wiki/History_of_Jamaica) |
| AD 800 to AD 900 | Ciboney | Caribbean farmers, fishers and foragers | The Ciboney are known from Cuba in the 1400s and 1500s, not this early. Around 800, foragers and newly arrived farmers shared the island. | [Guanahatabey](https://en.wikipedia.org/wiki/Guanahatabey), [Ciboney](https://en.wikipedia.org/wiki/Ciboney), [islandluminous.fiu.edu](https://islandluminous.fiu.edu/part01-slide02.html), [Taíno](https://en.wikipedia.org/wiki/Ta%C3%ADno) |
| AD 800 to 1400 | Taino, Guanahatabeyes, Arawaks, Kalinago, Shuar | the same name, as a culture | Peoples, not states. The Guanahatabey of western Cuba were hunter-gatherers. | [Taíno](https://en.wikipedia.org/wiki/Ta%C3%ADno), [Guanahatabey](https://en.wikipedia.org/wiki/Guanahatabey) |
| 1492 | Taino (part) | Calusa, Tequesta | This piece is south Florida, which was not Taíno land. The source also draws the peoples who lived there, underneath. | [Calusa](https://en.wikipedia.org/wiki/Calusa) |
| 1492 | Taino (part) | Kalinago (Island Carib) | These pieces are the islands from Guadeloupe to Grenada, which were Kalinago. The source also draws the Kalinago there, underneath. | [Kalinago](https://en.wikipedia.org/wiki/Kalinago) |
| 1492 | Seminole, Miccosukee | Calusa, Tequesta, Tocobaga, Timucua | The source draws the homelands of today's nations. These two formed later and are first known in Florida in the 1700s and 1800s. It also draws the peoples who lived there in 1492, underneath. | [Seminole](https://en.wikipedia.org/wiki/Seminole), [Miccosukee](https://en.wikipedia.org/wiki/Miccosukee), [Calusa](https://en.wikipedia.org/wiki/Calusa) |
| 1000 to 1200 | Boethuk | Beothuk | The source misspells the name on these maps. The Beothuk were a people, not a state. | [Beothuk](https://en.wikipedia.org/wiki/Beothuk) |
| 1 BC to 1783 | Andean hunter-gatherers | Southern Andean farmers, herders and foragers | Farmers and potters lived in central Chile and north-west Argentina by this time. | [chileprecolombino.cl](https://chileprecolombino.cl/en/prehistoria/evolucion-cultural/modos-de-vida/horticultores/horticultores-de-chile-central/), [cambridge.org](https://www.cambridge.org/core/product/708758585FE1AE9A95A5ABD2F76CBA86) |
| AD 800 to 1783 | Savanna hunter-gatherers | Savanna and Chaco foragers and farmers | From 800 to the 1700s this shape is the Chaco, Paraguay and western Brazil. Farmers such as the Guaraní and Chané lived there alongside foragers such as the Guaycuru. | [Paraguay](https://en.wikipedia.org/wiki/Paraguay), [Chané](https://en.wikipedia.org/wiki/Chan%C3%A9), [Guaycuru peoples](https://en.wikipedia.org/wiki/Guaycuru_peoples) |
| 1 BC to AD 700 | Desert hunter-gatherers | Desert foragers and farmers | The shape takes in the American South-West, where people had grown maize for centuries. They included the early Ancestral Puebloans, and the Hohokam of Arizona and their forerunners. | [Hohokam](https://en.wikipedia.org/wiki/Hohokam), [Basketmaker III Era](https://en.wikipedia.org/wiki/Basketmaker_III_Era), [Early Basketmaker II Era](https://en.wikipedia.org/wiki/Early_Basketmaker_II_Era), [Late Basketmaker II Era](https://en.wikipedia.org/wiki/Late_Basketmaker_II_Era), [Ancestral Puebloans](https://en.wikipedia.org/wiki/Ancestral_Puebloans) |
| 1000 to 1400 | Eastern North Amercian hunter-gatherers | Mississippian and Late Woodland peoples | Towns that lived on maize, such as Cahokia and Moundville, grew up in the Mississippi valley and the South-East from about 1000. Cahokia was empty by about 1400. Peoples further north-east kept the older Woodland way of life. | [Mississippian culture](https://en.wikipedia.org/wiki/Mississippian_culture), [Cahokia](https://en.wikipedia.org/wiki/Cahokia), [Moundville Archaeological Site](https://en.wikipedia.org/wiki/Moundville_Archaeological_Site), [Woodland period](https://en.wikipedia.org/wiki/Woodland_period) |
| 2000 BC | Mesoamerican hunter-gatherers and maïze farmers | Early maize farmers and hunter-gatherers | One shape runs from northern Mexico to northern Chile, far beyond Mesoamerica. | [Mesoamerica](https://en.wikipedia.org/wiki/Mesoamerica), [Maize](https://en.wikipedia.org/wiki/Maize) |
| 500 BC to 400 BC | Paleo-Inuit (part) | Eastern North American hunter-gatherers | This piece is Cape Breton Island, long the home of the ancestors of the Mi'kmaq. Paleo-Inuit peoples lived further north-east, in Newfoundland and Labrador. | [Paleo-Eskimo](https://en.wikipedia.org/wiki/Paleo-Eskimo), [Groswater culture](https://en.wikipedia.org/wiki/Groswater_culture), [History of Saint Pierre and Miquelon](https://en.wikipedia.org/wiki/History_of_Saint_Pierre_and_Miquelon), [Cape Breton Island](https://en.wikipedia.org/wiki/Cape_Breton_Island), [Prehistory of the Canadian Maritimes](https://en.wikipedia.org/wiki/Prehistory_of_the_Canadian_Maritimes) |
| AD 500 | Dorset (part) | Eastern North American hunter-gatherers | This piece is Cape Breton Island, long the home of the ancestors of the Mi'kmaq. Dorset people lived further north-east, in Newfoundland and Labrador. | [Dorset culture](https://en.wikipedia.org/wiki/Dorset_culture), [Port au Choix Archaeological Site](https://en.wikipedia.org/wiki/Port_au_Choix_Archaeological_Site), [gov.nl.ca](https://www.gov.nl.ca/tcar/provincial-archaeology-annual-report-series/1997-toc/fogt-1997-cape-ray), [History of Saint Pierre and Miquelon](https://en.wikipedia.org/wiki/History_of_Saint_Pierre_and_Miquelon), [Cape Breton Island](https://en.wikipedia.org/wiki/Cape_Breton_Island) |
| 1100 to 1200 | Arctic marine mammal hunters (part) | Norse Greenland | This piece is south-west Greenland, where Norse farmers lived from about 985. | [Norse settlements in Greenland](https://en.wikipedia.org/wiki/Norse_settlements_in_Greenland), [History of Greenland](https://en.wikipedia.org/wiki/History_of_Greenland), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC4289681) |
| AD 200 to 1000 | Arctic marine mammal hunters (part) | nothing | This piece is south-west Greenland. The island seems to have been empty of people from the first centuries AD until the Norse came in the 980s. The exception was the far north-west, which Dorset people reached between about 700 and 800. On the map of 1000 the source's own shape for the whole island, which we call Norse Greenland, covers it. | [History of Greenland](https://en.wikipedia.org/wiki/History_of_Greenland), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC4289681), [lex.dk](https://lex.dk/Gr%C3%B8nland_-_forhistorie), [natmus.dk](https://natmus.dk/organisation/forskning-og-kulturarv/nyere-tid-og-verdens-kulturer/etnografisk-samling/arktisk-forskning/prehistory-of-greenland/early-dorset) |
| AD 200 to 1200 | Arctic marine mammal hunters (part) | nothing | This piece is the south-east coast of Greenland. No one is known to have lived there between the first centuries AD and the 1300s, when Inuit settled the coast. On the map of 1000 the source's own shape for the whole island, which we call Norse Greenland, covers it. | [History of Greenland](https://en.wikipedia.org/wiki/History_of_Greenland), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC4289681), [lex.dk](https://lex.dk/Gr%C3%B8nland_-_forhistorie) |
| AD 200 to 1200 | Arctic marine mammal hunters (part) | nothing | This piece is Disko Island, off west Greenland. No one is known to have lived there between the first centuries AD and the 1300s, when Inuit settled the coast. | [History of Greenland](https://en.wikipedia.org/wiki/History_of_Greenland), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC4289681), [eaglehill.us](https://www.eaglehill.us/JONAonline/articles/JONA-Vol-1/05-Gullov.shtml), [Norse settlements in Greenland](https://en.wikipedia.org/wiki/Norse_settlements_in_Greenland) |
| AD 200 to AD 600 | Arctic marine mammal hunters (part) | nothing | This piece is the far north-west of Greenland. No one is known to have lived there from the first centuries AD until Dorset people arrived in about 700 to 800. | [History of Greenland](https://en.wikipedia.org/wiki/History_of_Greenland), [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC4289681), [lex.dk](https://lex.dk/Gr%C3%B8nland_-_forhistorie) |
| AD 500 | Poverty point culture | Fourche Maline Culture | The Poverty Point culture had ended over a thousand years before. This is the source's own name for the land beside it. | [Poverty Point culture](https://en.wikipedia.org/wiki/Poverty_Point_culture), [Fourche Maline culture](https://en.wikipedia.org/wiki/Fourche_Maline_culture) |
| 100 BC to AD 500 | Copena, Couture Complex, Goodall Focus, Saugeen Complex | the same name, as a culture | Archaeological cultures of the Middle Woodland period, not states. | [Hopewell tradition](https://en.wikipedia.org/wiki/Hopewell_tradition), [Saugeen complex](https://en.wikipedia.org/wiki/Saugeen_complex), [Goodall focus](https://en.wikipedia.org/wiki/Goodall_focus), [encyclopediaofalabama.org](https://encyclopediaofalabama.org/article/woodland-period/), [thecanadianencyclopedia.ca](https://thecanadianencyclopedia.ca/en/article/woodland-culture) |
| 100 BC to AD 500 | Miller | Miller culture | An archaeological culture, named after a site in Mississippi, not a state. | [Miller culture](https://en.wikipedia.org/wiki/Miller_culture), [npshistory.com](https://www.npshistory.com/publications/natr/sis-v1n2-1949.pdf), [mdah.ms.gov](https://mdah.ms.gov/sites/default/files/2020-04/AR-22.pdf), [ehrafarchaeology.yale.edu](https://ehrafarchaeology.yale.edu/traditions/np55/documents/034) |
| 100 BC to AD 100 | Porter | Middle Woodland cultures | The Porter culture of the Mobile Bay region is dated only to about AD 200 to 400. This land belonged to the wider Middle Woodland period, which begins about 200 BC. | [mdah.ms.gov](https://www.mdah.ms.gov/sites/default/files/2020-04/AR-30.pdf), [Woodland period](https://en.wikipedia.org/wiki/Woodland_period) |
| AD 200 to AD 500 | Porter | Porter culture | An archaeological culture of the Mobile Bay region in Alabama, not a state. It is dated to about AD 200 to 400. The source keeps the name on its maps a century or so longer. | [mdah.ms.gov](https://www.mdah.ms.gov/sites/default/files/2020-04/AR-30.pdf), [ehrafarchaeology.yale.edu](https://ehrafarchaeology.yale.edu/traditions/np55/documents/037) |
| 5000 BC | Kelteminar | nothing | This shape is New Zealand, which nobody reached before about AD 1250. The real Kelteminar culture, by the Aral Sea, has a shape of its own. | [Kelteminar culture](https://en.wikipedia.org/wiki/Kelteminar_culture), [ebsco.com](https://ebsco.com/research-starters/anthropology/kelteminar-culture), [Māori history](https://en.wikipedia.org/wiki/M%C4%81ori_history) |
| 1600 to 1815 | Maya | Maia | This shape is on the coast of Western Australia, home of the Maia people. We had filed it under the Maya of Central America. | [Maia people](https://en.wikipedia.org/wiki/Maia_people) |
| 1783 to 1800 | Quebec | British America | This was British land. France gave up its claim to Newfoundland in 1713 and the rest in 1763. We had filed it under New France. After 1783 it is usually called British North America. | [Province of Quebec (1763–1791)](https://en.wikipedia.org/wiki/Province_of_Quebec_%281763%E2%80%931791%29), [British America](https://en.wikipedia.org/wiki/British_America), [British North America](https://en.wikipedia.org/wiki/British_North_America), [Treaty of Paris (1763)](https://en.wikipedia.org/wiki/Treaty_of_Paris_%281763%29), [thecanadianencyclopedia.ca](https://thecanadianencyclopedia.ca/index.php/en/article/treaty-of-utrecht) |
| 1783 | British Guiana | Dutch Guiana | In 1783 these colonies, Suriname among them, were Dutch. France had seized the western ones in 1782 and gave them back in 1783 or 1784. British Guiana dates from 1831. | [British Guiana](https://en.wikipedia.org/wiki/British_Guiana), [Surinam (Dutch colony)](https://en.wikipedia.org/wiki/Surinam_%28Dutch_colony%29), [Demerara](https://en.wikipedia.org/wiki/Demerara), [Capture of Demerara and Essequibo](https://en.wikipedia.org/wiki/Capture_of_Demerara_and_Essequibo), [stabroeknews.com](https://stabroeknews.com/2012/08/05/news/guyana/berbice-and-the-marseilles-merchants) |
| 1815 | New South Wales | New South Wales | The source's own name is right. Australia became one country in 1901. | [New South Wales](https://en.wikipedia.org/wiki/New_South_Wales), [Federation of Australia](https://en.wikipedia.org/wiki/Federation_of_Australia), [Colony of New South Wales](https://en.wikipedia.org/wiki/Colony_of_New_South_Wales) |
| 1800 | Luisiana | Louisiana | Spain agreed in 1800 to give Louisiana back to France, and handed it over in 1803. The United States bought it that same year. This map is shown until 1807. | [Louisiana (New Spain)](https://en.wikipedia.org/wiki/Louisiana_%28New_Spain%29), [Louisiana Purchase](https://en.wikipedia.org/wiki/Louisiana_Purchase), [Louisiana Territory](https://en.wikipedia.org/wiki/Louisiana_Territory) |
| 1000 | Denmark-Norway (part) | Norway | This piece is Norway. Danish and Swedish kings held power over it for spells until 1035, but the lasting union with Denmark came only in 1380. Cliopatria draws it with borders of its own. | [History of Norway](https://en.wikipedia.org/wiki/History_of_Norway), [Battle of Svolder](https://en.wikipedia.org/wiki/Battle_of_Svolder) |
| 1000 | Denmark-Norway (part) | Denmark | These pieces are Denmark and Scania. The union with Norway came in the 14th century. Cliopatria draws Denmark with borders of its own. | [History of Denmark](https://en.wikipedia.org/wiki/History_of_Denmark), [History of Norway](https://en.wikipedia.org/wiki/History_of_Norway) |
| 1500 | Denmark-Norway | nothing | All but slivers of this shape is Svalbard, which was discovered in 1596. There is no firm proof that anyone had been there by 1500. | [History of Svalbard](https://en.wikipedia.org/wiki/History_of_Svalbard) |
| 1530 to 1600 | CochimÃ­, Cochimà | Cochimí | The source's file has the accent broken on these two maps. Its shape also takes in the south of the peninsula, where the Guaycura and Pericú lived. | [Cochimí](https://en.wikipedia.org/wiki/Cochim%C3%AD), [Pericú](https://en.wikipedia.org/wiki/Peric%C3%BA), [Guaycura people](https://en.wikipedia.org/wiki/Guaycura_people) |
| 1530 to 1715 | Osage | Osage | We had shown the name in Osage script on every map, because the source writes it so on one of them. The Osage were here by the 1600s, but whether they had come by 1530 is uncertain. | [Osage Nation](https://en.wikipedia.org/wiki/Osage_Nation), [okhistory.org](https://www.okhistory.org/publications/enc/entry?entry=OS001), [Dhegihan migration](https://en.wikipedia.org/wiki/Dhegihan_migration) |
| 1492 | 𐓏𐒰𐓓𐒰𐓓𐒷 𐒼𐓂𐓊𐒻 𐓆𐒻𐒿𐒷 𐓀𐒰^𐓓𐒰^(Osage) | Osage | The source writes this one in Osage script. Its shape runs from the Ohio valley, where tradition says the Osage began, to the plains where they lived later. When they moved west is uncertain. | [Osage Nation](https://en.wikipedia.org/wiki/Osage_Nation), [okhistory.org](https://www.okhistory.org/publications/enc/entry?entry=OS001), [Dhegihan migration](https://en.wikipedia.org/wiki/Dhegihan_migration) |
<!-- end:names -->

These names stay, but their date, place or use can be argued with:

<!-- begin:kept -->
| Name | Maps | What to know | Reference |
|---|---|---|---|
| Neolithic Farmers | 10,000 BC | Farming was only beginning. The first villages of this age gathered wild cereals and began to plant them. | [Pre-Pottery Neolithic A](https://en.wikipedia.org/wiki/Pre-Pottery_Neolithic_A) |
| Alluvial Lowland Mesolithic Hunter-Foragers | 8000 BC | The oldest farming village known in southern Mesopotamia, Tell el-'Oueili, dates from about 6500 BC, during the time this map stands for. | [Tell el-'Oueili](https://en.wikipedia.org/wiki/Tell_el-'Oueili) |
| Steppe Mesolithic Hunter-Foragers | 8000 BC | The pieces with known farming villages are corrected. What is left lies around Lake Urmia, where the farming village of Hajji Firuz dates from about 6000 BC, after this map. | [Hajji Firuz Tepe](https://en.wikipedia.org/wiki/Hajji_Firuz_Tepe) |
| Badarian culture | 5000 BC | The Badarian culture is securely dated from about 4400 BC and may begin about 5000. | [Badarian culture](https://en.wikipedia.org/wiki/Badarian_culture) |
| Ghassul | 5000 BC | The Ghassulian culture begins about 4400 BC, so the name is a little early for this map. | [Ghassulian](https://en.wikipedia.org/wiki/Ghassulian) |
| Norte Chico | 4000 BC | The first town dates from about 3500 BC, during the time this map stands for. | [Caral–Supe civilization](https://en.wikipedia.org/wiki/Caral%E2%80%93Supe_civilization) |
| Valdivia | 4000 BC | The Valdivia culture begins about 3500 BC, during the time this map stands for. | [Valdivia culture](https://en.wikipedia.org/wiki/Valdivia_culture) |
| Arctic marine mammal hunters | 2000 BC to 1200 | The shape takes in inland Alaska, where people lived on caribou. | [Arctic small tool tradition](https://en.wikipedia.org/wiki/Arctic_small_tool_tradition) |
| Paleo-Siberian hunter-gatherers | 2000 BC to 1200 | A customary name for several peoples whose languages are not related. The western end of the shape is Uralic country. | [Paleo-Siberian languages](https://en.wikipedia.org/wiki/Paleo-Siberian_languages) |
| Amazon hunter-gatherers | 1500 BC to 100 BC | Some peoples of the Amazon had grown crops for thousands of years. Settled farming villages spread from about 500 BC. | [Pre-Columbian agriculture in the Amazon Basin](https://en.wikipedia.org/wiki/Pre-Columbian_agriculture_in_the_Amazon_Basin) |
| Andean hunter-gatherers | 1500 BC to 100 BC | Farming reached central Chile by about 300 BC and the valleys of north-west Argentina by about 200 BC, during this time. | [chileprecolombino.cl](https://chileprecolombino.cl/en/prehistoria/evolucion-cultural/modos-de-vida/horticultores/horticultores-de-chile-central/), [cambridge.org](https://www.cambridge.org/core/product/708758585FE1AE9A95A5ABD2F76CBA86) |
| Austro-Asiatic rice farmers | 1500 BC to 700 BC | About a quarter of the shape is the coast of southern China. Which languages the Yue peoples spoke there is not settled. | [Old Yue language](https://en.wikipedia.org/wiki/Old_Yue_language) |
| Chorrera | 1500 BC | The Chorrera culture begins between about 1300 and 900 BC, so the name is early for this map. | [Chorrera culture](https://en.wikipedia.org/wiki/Chorrera_culture) |
| Desert hunter-gatherers | 1500 BC to 100 BC | Maize was grown around Tucson from about 2100 BC. | [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC2795521/) |
| Illyrians | 1500 BC | The name is first recorded in the 6th or 5th century BC. For the Bronze Age it stands for the people thought to be their ancestors. | [Illyrians](https://en.wikipedia.org/wiki/Illyrians) |
| Iranian pastoralists | 1500 BC | Speakers of Iranian languages reached the plateau some time in the 2nd millennium BC. When is disputed. | [iranicaonline.org](https://iranicaonline.org/articles/iran-v1-peoples-survey) |
| Kush & Nubia | 1500 BC | Egypt ruled Nubia from about 1500 to 1070 BC, and no independent kingdom is known there in between. Kush was already the Egyptians' name for the land. Cliopatria draws Egypt over the north of it. | [Viceroy of Kush](https://en.wikipedia.org/wiki/Viceroy_of_Kush) |
| Paleo-Koreans | 1500 BC to 700 BC | The time and place are those of the Mumun pottery culture. When speakers of Korean arrived is disputed. | [Mumun pottery period](https://en.wikipedia.org/wiki/Mumun_pottery_period) |
| Poverty Point culture | 1500 BC | The shape stops about 65 km short of the site it is named after. | [Poverty Point](https://en.wikipedia.org/wiki/Poverty_Point) |
| Proto-Tibetan cultures | 1500 BC to 400 BC | Part of the shape is the Tarim Basin, whose people were not Tibetan. | [Tarim Basin](https://en.wikipedia.org/wiki/Tarim_Basin) |
| Savanna hunter-gatherers | 1500 BC to AD 700 | Una potters in the Brazilian savanna grew some crops from about 1700 BC, and there were farming villages in north-west Argentina from about 200 BC. | [cambridge.org](https://www.cambridge.org/core/product/708758585FE1AE9A95A5ABD2F76CBA86), [arqueologia-iab.com.br](https://arqueologia-iab.com.br/?p=6618), [Grotto of the Gentio](https://en.wikipedia.org/wiki/Grotto_of_the_Gentio) |
| Sinic | 1500 BC to 700 BC | The shape is a broken ring round the Shang and Zhou lands: southern Manchuria and Inner Mongolia in the north-east, the Ordos and Gansu in the west, and Guizhou, Hunan and the middle Yangtze in the south. Its people are not certain to have spoken Chinese. | [Upper Xiajiadian culture](https://en.wikipedia.org/wiki/Upper_Xiajiadian_culture) |
| Sámi | 1500 BC to 1000 BC | The Sámi languages formed about 700 BC or later, further south, and reached Lapland between about AD 300 and 800. How far the people themselves go back is another question. | [Sámi history](https://en.wikipedia.org/wiki/S%C3%A1mi_history), [sgr.fi](https://www.sgr.fi/sust/sust266/sust266_aikio.pdf) |
| Thrace | 1500 BC | Thracians are first named in Homer. For the Bronze Age the name stands for the region. | [Thracians](https://en.wikipedia.org/wiki/Thracians) |
| Urnfield cultures | 1500 BC | The Urnfield culture begins about 1300 BC. The Tumulus culture came before it in the same lands. | [Urnfield culture](https://en.wikipedia.org/wiki/Urnfield_culture), [Tumulus culture](https://en.wikipedia.org/wiki/Tumulus_culture) |
| Vedic Aryans | 1500 BC | The Vedic people lived in the Punjab at first and reached the western Ganges about 1200 to 1000 BC. When they came to India is disputed. | [Vedic period](https://en.wikipedia.org/wiki/Vedic_period) |
| Cimmerians | 1000 BC | The Cimmerians are first recorded in the 8th century BC. The steppe culture often linked to them begins in the 9th. | [Cimmerians](https://en.wikipedia.org/wiki/Cimmerians) |
| Guanches | 1000 BC to 100 BC | Older references put the first people on the Canary Islands about 1000 BC. A study of 2024 dates them to the 1st century AD or later, which would leave the islands empty on these maps. | [ui.adsabs.harvard.edu](https://ui.adsabs.harvard.edu/abs/2024PNAS..12102924S) |
| South Arabian Kingdoms | 1000 BC | Dates for the start of Saba run from about 1200 to 800 BC. Its capital, Marib, lies just outside the shape. | [Sheba](https://en.wikipedia.org/wiki/Sheba) |
| Thrace | 1000 BC | Thracians are first named in Homer, about the 8th century BC. Before that the name stands for the region. | [Thracians](https://en.wikipedia.org/wiki/Thracians) |
| Urartu | 1000 BC | The kingdom begins about 860 BC, so the name of the state is right only for the end of this map. The land was called Uruatri from the 13th century BC. | [Urartu](https://en.wikipedia.org/wiki/Urartu) |
| Sámi | 700 BC to AD 200 | The Sámi languages formed about 700 BC or later, further south, and reached Lapland between about AD 300 and 800. How far the people themselves go back is another question. | [Sámi history](https://en.wikipedia.org/wiki/S%C3%A1mi_history), [sgr.fi](https://www.sgr.fi/sust/sust266/sust266_aikio.pdf) |
| Bell-shaped burials culture | 500 BC | References describe this group from the 4th century BC, so the name may be about a century early here. | [Przeworsk culture](https://en.wikipedia.org/wiki/Przeworsk_culture), [List of ancient Baltic peoples and tribes](https://en.wikipedia.org/wiki/List_of_ancient_Baltic_peoples_and_tribes) |
| Caribbean hunter-gatherers | 500 BC to 100 BC | Farmers from the Orinoco settled Puerto Rico and the Lesser Antilles between about 500 and 200 BC. | [Saladoid](https://en.wikipedia.org/wiki/Saladoid) |
| Simhala | 500 BC | The kingdom of this date is known only from a chronicle written about a thousand years later. | [Kingdom of Tambapanni](https://en.wikipedia.org/wiki/Kingdom_of_Tambapanni) |
| Celts | 400 BC to 100 BC | These shapes are Britain and Ireland and, in 200 BC, north-west Spain. Their languages were Celtic, but whether to call the people of the islands Celts has been disputed since the 1990s. | [Celts](https://en.wikipedia.org/wiki/Celts), [Insular Celts](https://en.wikipedia.org/wiki/Insular_Celts) |
| Gojoseon | 400 BC | How far Gojoseon reached is disputed. Most of this shape is Manchuria and the Pacific coast beyond it. | [Gojoseon](https://en.wikipedia.org/wiki/Gojoseon) |
| Xiongnu | 400 BC | The Xiongnu are first recorded in 318 BC, so the name is a little early for this map. The shape is nearly the size of their later empire. | [Timeline of the Xiongnu](https://en.wikipedia.org/wiki/Timeline_of_the_Xiongnu) |
| Zhangzhung | 400 BC to 100 BC | How far Zhangzhung reached, and how early, is uncertain. About a quarter of the shape is Kashmir and Ladakh. | [Zhangzhung](https://en.wikipedia.org/wiki/Zhangzhung) |
| Nabataean Kingdom | 300 BC to 200 BC | The Nabataeans are first recorded in 312 BC, and their first king whose name is known ruled about 168 BC. A papyrus of the 3rd century BC already mentions a Nabataean king. | [Nabataean Kingdom](https://en.wikipedia.org/wiki/Nabataean_Kingdom) |
| Scythians, Sarmatians and Sakas | 200 BC | The shape also holds eastern Georgia, which was the Kingdom of Iberia. | [Kingdom of Iberia](https://en.wikipedia.org/wiki/Kingdom_of_Iberia) |
| Tungus | 200 BC | The Tungusic languages come from about this land, around Lake Khanka, but their age is uncertain. The Korean part of the shape was Gojoseon in the north and Jin in the south, both of which Cliopatria draws from 197 BC. | [Tungusic peoples](https://en.wikipedia.org/wiki/Tungusic_peoples), [Gojoseon](https://en.wikipedia.org/wiki/Gojoseon), [Jin (Korean state)](https://en.wikipedia.org/wiki/Jin_%28Korean_state%29) |
| Turkic tribes | 200 BC | The Dingling and the Gekun lived here at this time. Many scholars, but not all, take them for early Turks. | [Dingling](https://en.wikipedia.org/wiki/Dingling) |
| Copena | 100 BC to 1 BC | The Copena culture is dated from about AD 1. | [encyclopediaofalabama.org](https://encyclopediaofalabama.org/article/woodland-period/) |
| Eastern Masurian culture | 100 BC to AD 100 | The map the source follows dates this group to 600 to 200 BC. The source carries its shape forward, and no single later name fits it. | [List of ancient Baltic peoples and tribes](https://en.wikipedia.org/wiki/List_of_ancient_Baltic_peoples_and_tribes) |
| Sakas | 100 BC | By 100 BC the Wusun, Kangju and Dayuan ruled much of this land. The Book of Han still counts Sakas among the Wusun. | [Wusun](https://en.wikipedia.org/wiki/Wusun), [Kangju](https://en.wikipedia.org/wiki/Kangju) |
| Sarmatians | 100 BC | The shape also holds eastern Georgia and the coast around Baku, which were Caucasian Iberia and Albania. | [Kingdom of Iberia](https://en.wikipedia.org/wiki/Kingdom_of_Iberia), [Caucasian Albania](https://en.wikipedia.org/wiki/Caucasian_Albania) |
| Swift Creek Culture | 100 BC to 1 BC | The Swift Creek culture is usually dated from about AD 100. | [Swift Creek culture](https://en.wikipedia.org/wiki/Swift_Creek_culture) |
| Western Masurian culture | 100 BC to AD 100 | The map the source follows dates this group to 600 to 200 BC. The source carries its shape forward, and no single later name fits it. | [List of ancient Baltic peoples and tribes](https://en.wikipedia.org/wiki/List_of_ancient_Baltic_peoples_and_tribes) |
| Dacia | 1 BC | Burebista's kingdom broke up after his death in 44 BC. Until it was united again about AD 85 there were several smaller Dacian kingdoms. | [Dacia](https://en.wikipedia.org/wiki/Dacia) |
| Moche | 1 BC | The Moche culture begins about AD 100, so the name is early for this map. | [Moche culture](https://en.wikipedia.org/wiki/Moche_culture) |
| Kalinga | AD 100 to AD 300 | The shape is much larger than any Kalinga known from this time. | [Mahameghavahana dynasty](https://en.wikipedia.org/wiki/Mahameghavahana_dynasty) |
| Moche | AD 100 to AD 500 | The shape also holds the valleys around Lima, home of the Lima culture. | [Lima culture](https://en.wikipedia.org/wiki/Lima_culture) |
| Ghana Empire | AD 300 to AD 700 | When Ghana began is disputed. Estimates run from the 4th to the 9th century. | [Ghana Empire](https://en.wikipedia.org/wiki/Ghana_Empire) |
| Hadramaut | AD 400 to 1700 | Himyar had taken the old kingdom by about AD 300. After that Hadramaut is the name of the region, ruled by others and, from 1395, by the Kathiri sultans. | [Kingdom of Hadhramaut](https://en.wikipedia.org/wiki/Kingdom_of_Hadhramaut), [Kathiri](https://en.wikipedia.org/wiki/Kathiri) |
| Eastern North American hunter-gatherers | AD 500 to AD 900 | Peoples of the eastern woodlands had long grown native seed crops, and maize spread from about 800. | [Eastern Agricultural Complex](https://en.wikipedia.org/wiki/Eastern_Agricultural_Complex) |
| Vazimba | AD 600 to AD 700 | The Malagasy name in tradition for the island's first people. Archaeology does not know them under any name. | [Vazimba](https://en.wikipedia.org/wiki/Vazimba) |
| Bantu | AD 800 to 1500 | The shape also holds herders in Kenya and foragers in the Congo forest who were not Bantu. | [Bantu expansion](https://en.wikipedia.org/wiki/Bantu_expansion), [Pastoral Neolithic](https://en.wikipedia.org/wiki/Pastoral_Neolithic) |
| Desert hunter-gatherers | AD 800 to 1500 | The Fremont people of Utah grew maize until about 1300. | [Fremont culture](https://en.wikipedia.org/wiki/Fremont_culture) |
| Khitans | AD 900 | The shape runs far to the north and east of Khitan land. | [Khitan people](https://en.wikipedia.org/wiki/Khitan_people) |
| Oman | 1000 to 1100 | Oman is the right name for the land, but others ruled much of its coast: the Buyids until about 1053 and then the Seljuks of Kerman. | [History of Oman](https://en.wikipedia.org/wiki/History_of_Oman) |
| Plains bison hunters | 1000 to 1500 | Farming villages stood along the rivers of the Plains from about 900 or 1000. Bison hunting went on beside them. | [Plains Village period](https://en.wikipedia.org/wiki/Plains_Village_period) |
| Great Zimbabwe | 1200 | The state begins about 1220, during the time this map stands for. | [Great Zimbabwe](https://en.wikipedia.org/wiki/Great_Zimbabwe) |
| Michif Piyii (Métis) | 1492 | The source draws the homelands of today's nations. The Métis became a people of their own only in the 1700s. | [Métis](https://en.wikipedia.org/wiki/M%C3%A9tis) |
| Funj, Darfur & Wadai | 1500 | The Funj Sultanate was founded in 1504, during the time this map stands for. | [Funj Sultanate](https://en.wikipedia.org/wiki/Funj_Sultanate) |
| Merina Kingdom | 1530 to 1783 | The kingdom begins about 1540, and the shape is far too large for it: Cliopatria's own Merina of 1792 is a small part of the highlands. In the 18th century it was split in four. | [Merina Kingdom](https://en.wikipedia.org/wiki/Merina_Kingdom) |
| Subarctic forest hunter-gatherers | 1600 | In 1600 the shape also covers the farming villages of the Huron and the land around Montreal. | [Wyandot people](https://en.wikipedia.org/wiki/Wyandot_people) |
| British America | 1650 | The source draws South Carolina, which was founded as part of Carolina in 1663. | [Province of Carolina](https://en.wikipedia.org/wiki/Province_of_Carolina) |
| British America | 1800 | The southern piece, which the source calls British Guiana, is mostly Suriname, a Dutch colony that Britain occupied from 1799 to 1802 and from 1804 to 1816. The rest was Dutch until 1814, though Britain held it for most of the years from 1796. | [British Guiana](https://en.wikipedia.org/wiki/British_Guiana), [Surinam (Dutch colony)](https://en.wikipedia.org/wiki/Surinam_%28Dutch_colony%29) |
<!-- end:kept -->

The accepted dates of every other name on the BC maps, each with a reference, are in
`scripts/early-names.json`. The data build stops if a name is drawn outside them.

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

## The map underneath: coast, lakes and rivers

The coastline, lakes and rivers are [Natural Earth](https://www.naturalearthdata.com)'s, at a scale of
1:50 million for the world and 1:10 million closer in. **They are today's, at every date**, apart from
the lakes and rivers below. In 10,000 BC the sea stood some 50 to 60 m lower, and Britain was joined to the
continent; the map does not show that. Nor does it show coasts that rivers have built since, such as
those of southern Iraq, the Po, the Nile and the Yellow River, or land won from the sea, as in the Netherlands.
None of this enters any area figure: those are Cliopatria's.

Both sources of borders have rougher coasts of their own, which lie some km from this one. Where a
shape's edge runs along the shore, the colour is drawn on as far as the water, and the
coastline is the border. Inland the border is where the source puts it.

**The coastline is simplified.** Islands down to about 2 km² are on the map once you zoom in; the opening view has only the
larger ones. Narrow inlets and estuaries can be missing, small islands are drawn a little too small, and close up
the shore can be some kilometres off.

**Colours at the shore.** The colour runs on for up to about 12 km, but not over land that another state of the same source holds. Where a source's
coast lies further inland than that, a strip stays bare. An island that close to a coloured shore can take its colour,
wholly or in part, although no source names it. The hatching of states that only our second source draws stops at that source's own coast,
and a colour can run on over it: that of the Viking settlement at Limerick does, from 850 to 950. A lake counts as a
shore in the same way if the sources leave it open too, as they do the Great Lakes, Ladoga or the Aral Sea. Any other lake
they draw as land, except about 20 on the map of 5000 BC and a few on those of 200 BC and AD 700 to 900. So a line that passes
such a lake is a border, unless the water is within about 1.5 km, and where they do leave it open, a pale strip can show beside it.
Where the colours of two states meet on a strip that the source leaves open, as on Sebatik in Borneo or at the northern edge of Gaza,
each has the land nearer to it, and there is no border line, for the source has none there. That can be a tip of the wrong shore:
the end of the Turkish mainland opposite Samos has the colour of Greece.

**Small islands without a colour.** Cliopatria does not assign every island. Even in 2024, about 1,060 of the 2,540 islands
of 20 km² or more outside the Antarctic have no state there, among them Tahiti, Wrangel Island, K'gari (Fraser Island) and many of the Cyclades. Where no coloured shore is
near and the second source has nothing either, we leave them bare rather than guess. That does not mean that they belonged to nobody.

**Specks.** Cliopatria's borders have small holes of about 50 km² in some states, and thin gaps between others, as along
the border of Alaska in 1867. They were hidden under our wider lines before; now they show as pale specks close up. One of them is
San Marino, so we do not fill them in. A few islands that sat just offshore on the source's own coast now lie on the
mainland: a strip at Helsingør in Denmark is Swedish. The source covers only the eastern
part of St Lawrence Island in Alaska; the rest has no colour, though it is American too.

**Left off the map.** These pieces the source puts where the state held no land in those years. Their area is still in its figures:

<!-- begin:undrawn -->
| State | Years | What is left off | Reference |
|---|---|---|---|
| United States of America | 1868 to 2024 | 430 km² at Cape Dezhnev, the eastern tip of Siberia. The sale of Alaska in 1867 left it with Russia. | [Alaska Purchase](https://en.wikipedia.org/wiki/Alaska_Purchase) |
| Islamic Republic of Pakistan | 1973 to 2024 | 160 km² on the coast of Bangladesh, independent of Pakistan since 1971. | [Bangladesh Liberation War](https://en.wikipedia.org/wiki/Bangladesh_Liberation_War) |
| Nazi Germany | 1936 to 1944 | 186 scraps of up to 350 km², strewn from the Faroe Islands to Iran, 15,800 km² in all. The source has them from 1936 on, before Germany held any land abroad. | [Territorial evolution of Germany](https://en.wikipedia.org/wiki/Territorial_evolution_of_Germany) |
<!-- end:undrawn -->

**Lakes** from 300 km² on are shown, without reservoirs, and with today's outline. Most were at times larger or
smaller. These changed too much for that, or came late:

<!-- begin:lakes -->
| Lake | On the map | Why | Reference |
|---|---|---|---|
| Aral Sea, whole | until 1989 | 67,500 km² in 1960 and 39,700 in 1989. By then the sea had split in two, so from 1990 on the map shows what is left of it, though at first that was still much larger than drawn | [zin.ru](https://zin.ru/labs/brackish/pdfs/2020/The_Aral_Sea_A_Story_of_Devastation_and_Partial_Recovery_of_a_Large_Lake.pdf) |
| North Aral Sea | from 1990 | What is left of the Aral Sea | [zin.ru](https://zin.ru/labs/brackish/pdfs/2020/The_Aral_Sea_A_Story_of_Devastation_and_Partial_Recovery_of_a_Large_Lake.pdf) |
| South Aral Sea | from 1990 | What is left of the Aral Sea. It came down to this size only about 2009 | [zin.ru](https://zin.ru/labs/brackish/pdfs/2020/The_Aral_Sea_A_Story_of_Devastation_and_Partial_Recovery_of_a_Large_Lake.pdf) |
| Tushchybas, part of the old Aral Sea | from 1990 | Cut off about 2005 | [pmc.ncbi.nlm.nih.gov](https://pmc.ncbi.nlm.nih.gov/articles/PMC4817148) |
| Lake Chad, large | until 1973 | 18,000 km² of water in 1967 to 1969, but 9,000 in July 1973, when the lake had come apart into two basins. It had been low before, as in 1906 to 1908 and in 1914. Long ago, in a much wetter climate, it stretched far to the north | [fao.org](https://www.fao.org/4/h0045e/H0045E11.htm) |
| Lake Chad, small | from 1974 | The "Small Lake Chad": the northern basin was cut off from January 1974 | [fao.org](https://www.fao.org/4/h0045e/H0045E11.htm) |
| Lake Texcoco and its neighbours, Mexico | until 1789 | The Spaniards decided in 1608 to drain the lakes around Tenochtitlan, and the main cut was finished in 1789. By the 1860s 420 to 540 km² were left | [mdpi.com](https://www.mdpi.com/2073-445X/11/4/542) |
| Hongze Lake, China | from 1680 | Small lakes until the Yellow River's silt and an embankment dammed up the Huai; it drowned the city of Sizhou in 1680 | [Hongze Lake](https://en.wikipedia.org/wiki/Hongze_Lake) |
| Gaoyou Lake, China | from 1600 | Several small lakes, which merged about 1600 | [html.rhhz.net](https://html.rhhz.net/njnydxxbskb/20170615.htm) |
| Weishan Lake, China | from 1684 | Made by floods of the Yellow River and works on the Grand Canal from the 1560s; one lake by the late 17th century, though another study says about 1740 | [Nansi Lake](https://en.wikipedia.org/wiki/Nansi_Lake) |
| Poyang Lake, China | from AD 983 | Until late Tang times only its northern arm was a lake. That is the usual view, dated by a gazetteer of about 983; one pollen study has a large lake earlier | [aisixiang.com](https://www.aisixiang.com/data/122240.html) |
| Lake Hammar, Iraq | 1000 BC to 1993 | How old the lake is, is not known. The marshes and lakes here have held fresh water for about 3,000 years. The marshes were drained in the early 1990s | [cambridge.org](https://www.cambridge.org/core/journals/quaternary-research/article/paleoenvironment-and-depositional-context-of-the-sumerian-site-of-abu-tbeirah-nasiriyah-southern-mesopotamia-iraq/FE5F0F666EEF1BEC71C3C5AC58999322), [wedocs.unep.org](https://wedocs.unep.org/bitstreams/ab350e58-18cf-4ced-9065-4cdd3a3a8fce/download) |
| Lake Hammar, refilled | from 2004 | From 2003 on Iraqis broke the dikes, and by February 2004 large areas south of the Euphrates were under water again | [science.nasa.gov](https://science.nasa.gov/earth/earth-observatory/world-of-change/mesopotamia-marshes) |
| Lake Chany, Russia | from 1650 BC | Swamp before about 1650 BC. It then stayed smaller and shallower, and has been like today's only in the last thousand years | [kpfu.ru](https://kpfu.ru//staff_files/F685186926/2023_Krivonogov_et_al_GSF_Yarkovskij_ples__chany.pdf) |

Never on the map, though Natural Earth files them as lakes and not as reservoirs:

| Lake | Why | Reference |
|---|---|---|
| Pong Dam lake, India | Filled from 1974 | [Maharana Pratap Sagar](https://en.wikipedia.org/wiki/Maharana_Pratap_Sagar) |
| Iriklinsky Reservoir, Russia | Filled from 1958 to 1966 | [Ириклинское водохранилище](https://ru.wikipedia.org/wiki/%D0%98%D1%80%D0%B8%D0%BA%D0%BB%D0%B8%D0%BD%D1%81%D0%BA%D0%BE%D0%B5_%D0%B2%D0%BE%D0%B4%D0%BE%D1%85%D1%80%D0%B0%D0%BD%D0%B8%D0%BB%D0%B8%D1%89%D0%B5) |
| Los Barreales, Argentina | Two dry hollows, filled in the 1970s by a dam on the Neuquén | [Cerros Colorados Complex](https://en.wikipedia.org/wiki/Cerros_Colorados_Complex), [argentina.gob.ar](https://www.argentina.gob.ar/node/148392) |
| Yguazú, Paraguay | A reservoir | [dahiti.dgfi.tum.de](https://dahiti.dgfi.tum.de/en/10562) |
| Stephens Lake, Canada | Filled in 1970 and 1971 | [Stephens Lake (Manitoba)](https://en.wikipedia.org/wiki/Stephens_Lake_%28Manitoba%29) |
| Vygozero, Russia | A dam for the White Sea–Baltic Canal, filled by 1933, raised a natural lake and more than doubled its area | [Выгозеро](https://ru.wikipedia.org/wiki/%D0%92%D1%8B%D0%B3%D0%BE%D0%B7%D0%B5%D1%80%D0%BE) |
| Salton Sea, United States | Today's lake began in 1905, when the Colorado broke through an irrigation canal. The much larger Lake Cahuilla filled the basin at times before that | [Salton Sea](https://en.wikipedia.org/wiki/Salton_Sea) |
| Razazah (Milh), Iraq | Made to hold floods of the Euphrates, in 1969 or the 1970s; references differ | [Lake Milh](https://en.wikipedia.org/wiki/Lake_Milh) |
| Aydar, Uzbekistan | Began with the overflow of a reservoir in 1969 | [Aydar Lake](https://en.wikipedia.org/wiki/Aydar_Lake) |
| Sarygamysh, Turkmenistan and Uzbekistan | Today's lake is irrigation water, from the early 1960s on; before that the basin was dry. The Amu Darya had filled it to the brim about 3000 to 2000 BC and again until the 5th or 6th century, and ran there at times between 1221 and 1573, when the height of the lake is disputed. The map does not show these older lakes | [cawater-info.net](https://cawater-info.net/aral/pdf/krivonogov-et-al-en.pdf) |
| Malheur Lake, United States | The outline is the record flood of the mid-1980s; the lake is usually less than half as large | [fws.gov](https://www.fws.gov/locations/malheur-national-wildlife-refuge/geological-history) |
| Iberá, Argentina | The outline is marsh around a lagoon of about 55 km² | [rsis.ramsar.org](https://rsis.ramsar.org/ris/1162) |
| Lake Eyasi, Tanzania | Shallow and seasonal; most of it dries up each year | [Lake Eyasi](https://en.wikipedia.org/wiki/Lake_Eyasi) |
| Chew Bahir, Ethiopia | Often dry | [Lake Chew Bahir](https://en.wikipedia.org/wiki/Lake_Chew_Bahir) |

Nor are the salt lakes and flood lakes of Australia that are usually dry: [Lake Eyre North](https://science.nasa.gov/earth/earth-observatory/rare-filling-of-kati-thanda-lake-eyre-145076), [Lake Eyre South](https://en.wikipedia.org/wiki/Lake_Eyre), [Lake Torrens](https://science.nasa.gov/earth/earth-observatory/lake-torrens-is-a-lake-again-150566/), [Lake Gairdner](https://cdn.environment.sa.gov.au/environment/docs/lake-gairdner-np-management-plan-2019-gen.pdf), [Lake Everard](https://cdn.environment.sa.gov.au/environment/docs/lake-gairdner-np-management-plan-2019-gen.pdf), [Lake Mackay](https://science.nasa.gov/earth/earth-observatory/australias-ephemeral-lake-mackay-84984/), [Lake Frome](https://en.wikipedia.org/wiki/Lake_Frome), [Lake Barlee](https://en.wikipedia.org/wiki/Lake_Barlee), [Lake Carnegie](https://science.nasa.gov/svs/the-ephemeral-lake-carnegie), [Lake Moore](https://www.rswa.org.au/wp-content/uploads/2023/10/831beard.pdf), [Kumpupintil Lake](https://en.wikipedia.org/wiki/Kumpupintil_Lake), [Lake Amadeus](https://en.wikipedia.org/wiki/Lake_Amadeus), [Lake Carey](https://rune.une.edu.au/web/handle/1959.11/18557), [Lake Cowan](https://visitdundas.com.au/things-to-do/attractions/lake-cowan-lookout.aspx), [Lake Wells](https://en.wikipedia.org/wiki/Lake_Wells), [Lake Ballard](https://en.wikipedia.org/wiki/Lake_Ballard), [Lake Macdonald](https://en.wikipedia.org/wiki/Lake_Macdonald), [Willandra Lakes](https://pmc.ncbi.nlm.nih.gov/articles/PMC4470511), [Tarrabool Lake](https://en.wikipedia.org/wiki/Tarrabool_Lake), [Lake near Eyre Creek](https://www.keybiodiversityareas.org/site/factsheet/24824), [Lake Woods](https://en.wikipedia.org/wiki/Lake_Woods), [Lake Neale](https://en.wikipedia.org/wiki/Lake_Neale), [Lake Goongarrie](https://archive.org/download/biostor-258587/biostor-258587.pdf), [Lake Maurice](https://en.wikipedia.org/wiki/Carle_Thulka).

On the map at every date, though Natural Earth files them as reservoirs:

| Lake | Remark | Reference |
|---|---|---|
| Imandra, Russia | 812 km² before its dam, 876 after | [Lake Imandra](https://en.wikipedia.org/wiki/Lake_Imandra) |
| Höytiäinen, Finland | Lowered in 1859, but by less than half. Natural Earth calls it Rikkavesi | [Höytiäinen](https://en.wikipedia.org/wiki/H%C3%B6yti%C3%A4inen) |
| Ilmen, Russia | The lake of Novgorod; its size changes with the seasons | [Lake Ilmen](https://en.wikipedia.org/wiki/Lake_Ilmen) |
| Oulujärvi, Finland | Only its level is regulated | [Oulujärvi](https://en.wikipedia.org/wiki/Ouluj%C3%A4rvi) |
| Umbozero, Russia |  | [Lake Umbozero](https://en.wikipedia.org/wiki/Lake_Umbozero) |
| Mjøsa, Norway | Dams have raised it by a few metres | [Mjøsa](https://en.wikipedia.org/wiki/Mj%C3%B8sa) |
| Kubenskoye, Russia |  | [Lake Kubenskoye](https://en.wikipedia.org/wiki/Lake_Kubenskoye) |
| Te Anau, New Zealand |  | [Lake Te Anau](https://en.wikipedia.org/wiki/Lake_Te_Anau) |
| Zaysan, Kazakhstan | About 1,800 km² before a dam raised it in the 1960s. Only the part south of 48.2° N, the old lake, is drawn | [Lake Zaysan](https://en.wikipedia.org/wiki/Lake_Zaysan) |
| Saint-Jean, Canada | About 906 km² before its dam | [www66.statcan.gc.ca](https://www66.statcan.gc.ca/eng/1921/192100970063_p.%2063.pdf) |
| Abitibi, Canada | About 922 km² before its dam | [www66.statcan.gc.ca](https://www66.statcan.gc.ca/eng/1921/192100970063_p.%2063.pdf) |
| Seul, Canada | Raised by about three metres in 1929 | [decision.tcc-cci.gc.ca](https://decision.tcc-cci.gc.ca/fc-cf/decisions/en/236150/1/document.do) |
| Southern Indian, Canada | About 1,977 km² before it was raised three metres in 1976 | [openpolar.no](https://openpolar.no/Record/crcansciencepubl:10.1139%2Ff84-068) |
| Sipiwesk, Canada | Raised a little by a dam of 1960 | [heritage.enggeomb.ca](https://heritage.enggeomb.ca/index.php/Kelsey_Generating_Station) |
<!-- end:lakes -->

Other lakes keep today's outline, although it is wrong for part of the time:

- **Much larger at first.** Turkana, Abhe and Chad shrank from far greater sizes between about 3300 and 2500 BC,
  and Zhari Namco in Tibet at an uncertain date.
- **Smaller or dry for a time.** Balkhash nearly dried up about 3500 to 3000 BC. The Aral Sea was much smaller from the
  11th to the 16th century. How early Lake Tai became one lake is disputed.
- **Drying today.** Urmia (since 2011), Poopó, Colhué Huapí and Tuz have lost most of their water, or all of it in
  some years.
- **Too small on the map.** Dongting Lake is drawn as at low water. It covered about 6,000 km² in 1825. The
  [Dead Sea](https://en.wikipedia.org/wiki/Dead_Sea) is drawn at about 650 km²; it covered 1,050 km² in 1930 and 605 in 2016. Its shallow southern part, now salt
  pans, is left out. The water reached it only when the lake stood high, as from
  [about 250 BC to AD 500](https://bura.brunel.ac.uk/bitstream/2438/4299/1/DS%20core%20pollen%20msREV.pdf) and in the
  19th and 20th centuries, until 1976.
- **Left out.** Cedar Lake in Canada, which was half its present size before its dam.
- **Gone, and not on the map,** because we have no outline of them as they were:
  [Agassiz](https://en.wikipedia.org/wiki/Lake_Agassiz) in Canada (up to 440,000 km², until about 6200 BC),
  [Ptolemy](https://en.wikipedia.org/wiki/Lake_Ptolemy) in Sudan (its size is disputed),
  [Moeris](https://en.wikipedia.org/wiki/Lake_Moeris) in Egypt (1,270 to 1,700 km² in prehistory, shrinking from early Ptolemaic times on),
  [Cahuilla](https://en.wikipedia.org/wiki/Lake_Cahuilla) (5,700 km² when full, the last time about 1731 to 1733) and
  [Tulare](https://en.wikipedia.org/wiki/Tulare_Lake) (1,780 km², dry by 1899) in California,
  [Lop Nur](https://en.wikipedia.org/wiki/Lop_Nur) in China (3,100 km² in 1928, at times dry, gone by 1964), the
  [Hamun lakes](https://www.usgs.gov/publications/anthropogenic-stressors-compound-climate-impacts-inland-lake-dynamics-case-hamun-lakes) of Iran and Afghanistan (3,809 km² in 1999, dry in 2012),
  [Faguibine](https://en.wikipedia.org/wiki/Lake_Faguibine) in Mali (590 km², mostly dry since the 1970s) and
  [Amik](https://en.wikipedia.org/wiki/Lake_Amik) in Turkey (300 to 350 km², drained by the 1970s). There will be others.

**Rivers** are shown by their courses today, 59 of the best known. Where a stretch ran about 100 km away or more, it is left out for those
years, and the river stops short:

<!-- begin:rivers -->
| River | Stretch left out | Why | Reference |
|---|---|---|---|
| Yellow River | until AD 70<br>1048 to 1128<br>1938 to 1947 | Until AD 11 it reached the sea near Tianjin, by two courses, before and after 602 BC, then it flooded for decades; the bed near today's was dug in AD 70. From 1048 it ran north again. From 1938 to 1947, after its dikes were cut, it ran south to the Huai | [Changes in the course of the Yellow River](https://en.wikipedia.org/wiki/Changes_in_the_course_of_the_Yellow_River) |
| Yellow River | 1128 to 1855 | It ran south to the Huai and the Yellow Sea. The change of 1128 took decades | [Changes in the course of the Yellow River](https://en.wikipedia.org/wiki/Changes_in_the_course_of_the_Yellow_River) |
| Mississippi | until 1800 BC | From about 3700 BC it reached the sea by Bayou Teche, to the west; where it ran before that, this reference does not say. The years here are converted from radiocarbon dates, and other references differ by up to 1,000 years | [esurf.copernicus.org](https://esurf.copernicus.org/articles/5/689/2017/esurf-5-689-2017.pdf) |
| Mississippi | 1800 BC to AD 500 | It ran on eastwards from New Orleans, through the St Bernard delta | [esurf.copernicus.org](https://esurf.copernicus.org/articles/5/689/2017/esurf-5-689-2017.pdf) |
| Mississippi | AD 500 to 1000 | It reached the sea by Bayou Lafourche. Today's course past New Orleans opened at some time between about 600 and 1000, and both were active until about 1400 to 1500 | [esurf.copernicus.org](https://esurf.copernicus.org/articles/5/689/2017/esurf-5-689-2017.pdf) |
| Amu Darya | until 1000 BC<br>AD 400 to AD 600<br>1221 to 1573 | In early times it reached the Aral Sea further east, by the Akchadarya; twice later it turned west to Lake Sarygamysh. The years before 1221 are rounded and uncertain | [cawater-info.net](https://cawater-info.net/aral/pdf/krivonogov-et-al-en.pdf) |
| Syr Darya | until 200 BC | It ran further south, by the Inkardarya and then the Janadarya. The end is known only as the 4th to 2nd century BC | [cawater-info.net](https://cawater-info.net/aral/pdf/krivonogov-et-al-en.pdf) |
| Brahmaputra | until 1787 | It ran up to about 100 km further east, by Mymensingh. The change to today's Jamuna began about 1787 and took decades; how often it had switched before is not known | [en.banglapedia.org](https://en.banglapedia.org/index.php/Old_Brahmaputra_River), [news.climate.columbia.edu](https://news.climate.columbia.edu/2013/02/23/jamuna-river/) |
<!-- end:rivers -->

Smaller shifts are not shown. These are the ones we know of:

<!-- begin:shifts -->
| River | What is not on the map | Reference |
|---|---|---|
| Nile | In the age of the pharaohs the delta had about five main arms. Only the two of today are drawn | [Nile Delta](https://en.wikipedia.org/wiki/Nile_Delta) |
| Tigris | From some time between 430 and 635 until the 16th century it ran further west below Kut, by Wasit, up to about 90 km away | [etheses.durham.ac.uk](https://etheses.durham.ac.uk/id/eprint/11752/1/Jaafar_Jotheri_PhD_Thesis_.pdf) |
| Euphrates | Its main branch changed several times in Babylonia. Nippur, 74 km away, once stood on one of them | [etheses.durham.ac.uk](https://etheses.durham.ac.uk/id/eprint/11752/1/Jaafar_Jotheri_PhD_Thesis_.pdf) |
| Indus | Until 1758 it ran up to 40 km further east in Sindh. An older view, now mostly rejected, has it up to 110 km east until the 8th century | [erdkunde.uni-bonn.de](https://www.erdkunde.uni-bonn.de/article/download/1506/1495/1509) |
| Ganges | Its main arm is now the Padma. The Hooghly, 136 km to the west, was the larger from some time after 500 BC until between 1200 and 1500; references disagree. Both are drawn at every date. About 250 years ago the Padma reached the sea along today's Arial Khan, some 50 km from its mouth now | [Ganges](https://en.wikipedia.org/wiki/Ganges), [edepot.wur.nl](https://edepot.wur.nl/317989) |
| Danube | The arms of its delta took turns as the main one; they are 30 to 60 km apart | [whoi.edu](https://www.whoi.edu/cms/files/Danube_Geology_2006_45585.pdf) |
| Niger | One theory has its upper course once ending in lakes north of Timbuktu. No date is agreed | [revistas.ufpr.br](https://revistas.ufpr.br/abequa/article/download/103780/77970/481151) |
| Amazon | The lower Ucayali has moved by 75 to 100 km, at an unknown date | [core.ac.uk](https://core.ac.uk/download/39863134.pdf) |
| Rhine | In Roman times its main mouth was at Katwijk, 30 km north of today's. The last stretch of its southern arm, the Waal, was dug in 1870; the water reached the sea close by before that | [Oude Rijn (Utrecht and South Holland)](https://en.wikipedia.org/wiki/Oude_Rijn_%28Utrecht_and_South_Holland%29), [Nieuwe Merwede](https://en.wikipedia.org/wiki/Nieuwe_Merwede) |
| Murray | Until about 1450 it ran up to 43 km further north above Swan Hill | [Cadell Fault](https://en.wikipedia.org/wiki/Cadell_Fault) |
| Rio Grande | Its delta has many old channels, up to 43 km away, with no dates | [nps.gov](https://www.nps.gov/articles/000/resacas.htm) |
| Irrawaddy | Until about AD 500 to 700 the main arm of its delta lay further west | [backend.orbit.dtu.dk](https://backend.orbit.dtu.dk/ws/files/150427561/esurf_6_451_2018.pdf) |
| Tarim | Its lower course, which wandered between Lop Nur and Lake Taitema, is not drawn at any date | [Tarim River](https://en.wikipedia.org/wiki/Tarim_River) |
| Rhône | Its arms below Arles moved until about 1711 | [cp.copernicus.org](https://cp.copernicus.org/articles/12/2161/2016/cp-12-2161-2016.pdf) |
| Vistula | Until 1371 its larger arm ran east, to a mouth about 30 km away | [Vistula](https://en.wikipedia.org/wiki/Vistula) |
| Po | Until the 12th century its last stretch ran south of Ferrara, up to 42 km away | [Geological processes in the Anthropocene: the Po River Delta](https://www.coastalwiki.org/wiki/Geological_processes_in_the_Anthropocene:_the_Po_River_Delta) |
| Magdalena | The line follows the arm by Mompox, the main one until about 1860. Today most of the water takes another, up to 40 km west | [searchanddiscovery.com](https://www.searchanddiscovery.com/abstracts/pdf/2015/90235gtw/abstracts/ndx_mor.pdf) |
<!-- end:shifts -->

## Known errors and limits, not patched

**Wrong or missing in Cliopatria:**

- **The eastern tip of Siberia.** In Asia, every Russian and Soviet shape stops at 180° E. The 110,000 km² of Chukotka
  beyond it have no state, on the map or in the figures, but for a small piece at Cape Dezhnev: Russian from 1846 to 1867,
  and then counted with the United States (see "Left off the map").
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
