# Měření 08-12 · 0.7.0, 5dc5b11 a pracovní verze

[Závěrečné měření nájezdu](mileage-validation.md) na 102 nových výpisech ukázalo 96,5 % správných hodnot mezi určenými a 93,2 % správně nalezených ze známých.

**Filtr nově skryl dalších 38 dílů a ponechal všech 316 vozidel.** Správně rozhodl u 484 z 500 nabídek (96,8 %). Viditelných zůstalo 13 dílů a 3 poptávky.

## Jak měření číst

- Vstupem jsou krátké anonymizované úryvky veřejných výpisů auto.bazos.cz a motorky.bazos.cz ze dne 19. 12. 2026. Výběr zahrnuje kategorie Škoda a Volkswagen a hledání Yamaha, Honda, „koupim“ a „dily“. Jde o účelový vzorek. Opakují se podobné nabídky a texty prodejců. Výsledek nelze zobecnit na celý Bazoš.
- Ukládají se pouze zkrácené nadpisy a začátky popisů bez odkazů, identifikátorů inzerátů a kontaktních polí. Limit byl 35 znaků pro nadpis a 24 pro popis, u první série 46 a 42. Po vyřazení nejednoznačných případů a duplicit zůstalo 532 textů. Kontrola duplicit používá prvních 23 písmen a číslic nadpisu po odstranění diakritiky. Každý sedmnáctý záznam počínaje prvním patří do [ladicí sady](fixtures/quality-dev.jsonl), ostatní do [kontrolní sady](fixtures/quality-control.jsonl).
- Očekávání přiřadil asistent jednotlivým ukázkám před spuštěním měření, bez nezávislé lidské revize. Hodnotí se obsah výřezů, nikoli stav skutečného vozidla. `null` znamená neurčeno nebo nerelevantní. U dílů a poptávek se parametry vozidla nehodnotí. Kategorie dílů zahrnuje i příslušenství a výbavu. Poptávka po dílu patří do poptávek.
- `show` určuje očekávanou viditelnost při samotném skrytí dílů a poptávek. Druhý scénář zároveň vyžaduje nejméně 80 kW u aut a 35 kW u motorek. V obou případech se měří podíl nalezených mezi relevantními nabídkami. Stažení detailů, pořadí výsledků a stránkování se zde neměří.
- „Správně z určených“ počítá správné výstupy mezi všemi vrácenými hodnotami. „Správně ze známých“ používá jako jmenovatel výřezy se známým očekáváním. „Neurčeno“ počítá chybějící výstupy i tam, kde údaj ve výřezu chyběl. Palivo se měří jen u aut. Pomlčka značí nedostupnou metriku. Verze 0.7.0 samostatnou kategorii nevracela.
- U modelu jsou při známé značce vyzkoušeny všechny její modely. Úspěch vyžaduje jedinou správnou shodu. Více odpovídajících řad se počítá jako chyba, i když je správná řada mezi nimi. Po doplnění VW California pro 74 vozidel chybí známá značka v číselníku nebo přesný nabízený model. Výsledky nejsou přímo srovnatelné s testem samotných katalogových názvů z 08-06.

## Co se změnilo

- Výkon a nájezd se méně často zaměňují za číselné modely. U dodávek VW má výslovný název přednost před společnou generací. Správnost určených modelů vzrostla na 99,2 % při 80 neurčených. Zůstává souběh řady a kódů karoserie BMW a nejednoznačné označení MT-07 / Tracer 700.
- Filtr rozpoznává samostatně nabízené díly a výbavu podle začátku nadpisu i souvislosti s popisem. Správně označil všech 73 určených dílů, což odpovídá 84,9 % všech dílů ve vzorku.
- Krátké „najeto 10“ bez jednotky na konci výpisu zůstává neurčené. Počet správně nalezených nájezdů se nezměnil. Pouhých 16 známých hodnot nestačí ke spolehlivému odhadu přesnosti.

**Omezení měření.** Chyby z obou sad ovlivnily úpravu pravidel. Opakované měření na stejných datech ukazuje změnu chování filtru. Pro nezávislé ověření cílů je potřeba nový vzorek s delšími popisy a lidskou kontrolou označení.

Příkaz `node tests/quality.cjs` porovná pracovní kopii s oběma staršími verzemi.

## Kontrolní vzorek (500)

| Ukazatel | 0.7.0 | Před úpravou (5dc5b11) | Po úpravě |
|---|---:|---:|---:|
| Díly – správně z určených | — | 35/35 (100,0 %) | 73/73 (100,0 %) |
| Díly a poptávky mezi skrytými | 147/163 (90,2 %) | 130/130 (100,0 %) | 168/168 (100,0 %) |
| Chybně skrytá auta | 15/190 (7,9 %) | 0/190 (0,0 %) | 0/190 (0,0 %) |
| Chybně skrytá vozidla | 16/316 (5,1 %) | 0/316 (0,0 %) | 0/316 (0,0 %) |
| Chybně skryté motorky | 1/126 (0,8 %) | 0/126 (0,0 %) | 0/126 (0,0 %) |
| Kategorie – správně z určených | — | 292/296 (98,6 %) | 330/333 (99,1 %) |
| Model – neurčeno | 82/316 (25,9 %) | 81/316 (25,6 %) | 80/316 (25,3 %) |
| Model – správně z určených | 192/234 (82,1 %) | 193/235 (82,1 %) | 234/236 (99,2 %) |
| Model – správně ze známých | 192/316 (60,8 %) | 193/316 (61,1 %) | 234/316 (74,1 %) |
| Model v nabídce filtrů | 240/316 (75,9 %) | 240/316 (75,9 %) | 242/316 (76,6 %) |
| Nájezd – neurčeno | 301/316 (95,3 %) | 299/316 (94,6 %) | 300/316 (94,9 %) |
| Nájezd – správně z určených | 15/15 (100,0 %) | 16/17 (94,1 %) | 16/16 (100,0 %) |
| Nájezd – správně ze známých | 15/16 (93,8 %) | 16/16 (100,0 %) | 16/16 (100,0 %) |
| Nalezená vozidla | 300/316 (94,9 %) | 316/316 (100,0 %) | 316/316 (100,0 %) |
| Nalezená vozidla s limitem výkonu | 89/98 (90,8 %) | 98/98 (100,0 %) | 98/98 (100,0 %) |
| Neurčená kategorie | — | 204/500 (40,8 %) | 167/500 (33,4 %) |
| Palivo – neurčeno | 50/190 (26,3 %) | 38/190 (20,0 %) | 38/190 (20,0 %) |
| Palivo – správně z určených | 138/140 (98,6 %) | 152/152 (100,0 %) | 152/152 (100,0 %) |
| Palivo – správně ze známých | 138/153 (90,2 %) | 152/153 (99,3 %) | 152/153 (99,3 %) |
| Rok – neurčeno | 260/316 (82,3 %) | 260/316 (82,3 %) | 260/316 (82,3 %) |
| Rok – správně z určených | 56/56 (100,0 %) | 56/56 (100,0 %) | 56/56 (100,0 %) |
| Rok – správně ze známých | 56/63 (88,9 %) | 56/63 (88,9 %) | 56/63 (88,9 %) |
| Skryté díly | 53/86 (61,6 %) | 35/86 (40,7 %) | 73/86 (84,9 %) |
| Skryté poptávky | 94/98 (95,9 %) | 95/98 (96,9 %) | 95/98 (96,9 %) |
| Správné rozhodnutí filtru | 447/500 (89,4 %) | 446/500 (89,2 %) | 484/500 (96,8 %) |
| Vozidla mezi zobrazenými | 300/337 (89,0 %) | 316/370 (85,4 %) | 316/332 (95,2 %) |
| Výkon – neurčeno | 210/316 (66,5 %) | 209/316 (66,1 %) | 209/316 (66,1 %) |
| Výkon – správně z určených | 104/106 (98,1 %) | 107/107 (100,0 %) | 107/107 (100,0 %) |
| Výkon – správně ze známých | 104/107 (97,2 %) | 107/107 (100,0 %) | 107/107 (100,0 %) |

## Ladicí vzorek (32)

| Ukazatel | 0.7.0 | Před úpravou (5dc5b11) | Po úpravě |
|---|---:|---:|---:|
| Díly – správně z určených | — | 2/2 (100,0 %) | 6/6 (100,0 %) |
| Díly a poptávky mezi skrytými | 9/11 (81,8 %) | 9/9 (100,0 %) | 13/13 (100,0 %) |
| Chybně skrytá auta | 2/12 (16,7 %) | 0/12 (0,0 %) | 0/12 (0,0 %) |
| Chybně skrytá vozidla | 2/19 (10,5 %) | 0/19 (0,0 %) | 0/19 (0,0 %) |
| Chybně skryté motorky | 0/7 (0,0 %) | 0/7 (0,0 %) | 0/7 (0,0 %) |
| Kategorie – správně z určených | — | 21/21 (100,0 %) | 24/24 (100,0 %) |
| Model – neurčeno | 6/19 (31,6 %) | 6/19 (31,6 %) | 6/19 (31,6 %) |
| Model – správně z určených | 10/13 (76,9 %) | 10/13 (76,9 %) | 13/13 (100,0 %) |
| Model – správně ze známých | 10/19 (52,6 %) | 10/19 (52,6 %) | 13/19 (68,4 %) |
| Model v nabídce filtrů | 14/19 (73,7 %) | 14/19 (73,7 %) | 14/19 (73,7 %) |
| Nájezd – neurčeno | 16/19 (84,2 %) | 15/19 (78,9 %) | 16/19 (84,2 %) |
| Nájezd – správně z určených | 3/3 (100,0 %) | 3/4 (75,0 %) | 3/3 (100,0 %) |
| Nájezd – správně ze známých | 3/3 (100,0 %) | 3/3 (100,0 %) | 3/3 (100,0 %) |
| Nalezená vozidla | 17/19 (89,5 %) | 19/19 (100,0 %) | 19/19 (100,0 %) |
| Nalezená vozidla s limitem výkonu | 7/9 (77,8 %) | 9/9 (100,0 %) | 9/9 (100,0 %) |
| Neurčená kategorie | — | 11/32 (34,4 %) | 8/32 (25,0 %) |
| Palivo – neurčeno | 5/12 (41,7 %) | 3/12 (25,0 %) | 3/12 (25,0 %) |
| Palivo – správně z určených | 7/7 (100,0 %) | 9/9 (100,0 %) | 9/9 (100,0 %) |
| Palivo – správně ze známých | 7/9 (77,8 %) | 9/9 (100,0 %) | 9/9 (100,0 %) |
| Rok – neurčeno | 17/19 (89,5 %) | 17/19 (89,5 %) | 17/19 (89,5 %) |
| Rok – správně z určených | 2/2 (100,0 %) | 2/2 (100,0 %) | 2/2 (100,0 %) |
| Rok – správně ze známých | 2/2 (100,0 %) | 2/2 (100,0 %) | 2/2 (100,0 %) |
| Skryté díly | 2/6 (33,3 %) | 2/6 (33,3 %) | 6/6 (100,0 %) |
| Skryté poptávky | 7/7 (100,0 %) | 7/7 (100,0 %) | 7/7 (100,0 %) |
| Správné rozhodnutí filtru | 26/32 (81,3 %) | 28/32 (87,5 %) | 32/32 (100,0 %) |
| Vozidla mezi zobrazenými | 17/21 (81,0 %) | 19/23 (82,6 %) | 19/19 (100,0 %) |
| Výkon – neurčeno | 10/19 (52,6 %) | 10/19 (52,6 %) | 10/19 (52,6 %) |
| Výkon – správně z určených | 9/9 (100,0 %) | 9/9 (100,0 %) | 9/9 (100,0 %) |
| Výkon – správně ze známých | 9/9 (100,0 %) | 9/9 (100,0 %) | 9/9 (100,0 %) |
