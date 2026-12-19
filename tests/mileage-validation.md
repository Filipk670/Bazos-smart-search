# Nezávislé měření nájezdu po 08-12

## Výsledky po optimalizaci

Závěrečná zkouška na 102 nových výpisech dosáhla 96,5 % mezi určenými hodnotami. Cíl 95 % byl splněn v této metrice. Při započtení přehlédnutých nájezdů se podařilo správně najít 93,2 % známých hodnot.

| Stejných 102 výpisů | Správně z určených | Správně ze známých | Správně včetně neurčených |
|---|---:|---:|---:|
| Před optimalizací | 72/83 (86,7 %) | 72/88 (81,8 %) | 85/102 (83,3 %) |
| Po optimalizaci | 82/85 (96,5 %) | 82/88 (93,2 %) | 95/102 (93,1 %) |
| Z toho auta | 67/69 (97,1 %) | 67/73 (91,8 %) | 72/78 (92,3 %) |
| Z toho motorky | 15/16 (93,8 %) | 15/15 (100 %) | 23/24 (95,8 %) |

Zbylé chyby zahrnují čtyři přehlédnuté nájezdy (slovenské označení, obrácené pořadí jednotky, čárku za popiskem a zkratku bez tečky), rozdělené číslo s tečkou i mezerou, zaokrouhlený nadpis místo přesnějšího popisu a údaj o opravovaném motoru. V posledním případě může být interpretace sporná.

### Výběr a omezení

Dne 19. 12. 2026 bylo načteno 400 výpisů z druhých stránek kategorií [Ford](https://auto.bazos.cz/ford/40/), [Renault](https://auto.bazos.cz/renault/40/), [Peugeot](https://auto.bazos.cz/peugeot/40/), [Volvo](https://auto.bazos.cz/volvo/40/) a [Opel](https://auto.bazos.cz/opel/40/) a hledání [Honda Africa](https://motorky.bazos.cz/inzeraty/honda-africa/), [Yamaha R1](https://motorky.bazos.cz/inzeraty/yamaha-r1/), [Suzuki GSX](https://motorky.bazos.cz/inzeraty/suzuki-gsx/), [KTM SX](https://motorky.bazos.cz/inzeraty/ktm-sx/) a [Vespa](https://motorky.bazos.cz/inzeraty/vespa/).

Po odstranění překryvů podle prvních 23 normalizovaných znaků nadpisu včetně předchozích sad zůstalo 315 textů. Předem zvolený výběr zachytil 103 potenciálně obtížných výpisů. Hledal opakované km, zkratky, maskované číslice, motohodiny, tachometr, chybějící jednotky a zmínky o servisu či záruce u kilometrů. Zachytí i jednodušší případy jako opakování téhož údaje. Jeden useknutý nájezd byl před testem vyřazen. Očekávání označil asistent bez lidské kontroly před spuštěním obou verzí. Jde o výpisy bez detailů, nikoli náhodný vzorek trhu. Výsledky závisí na skladbě vzorku a nelze zaručit 95 % na dalších datech.

### Průběh ladění

První průchod každou novou sadou proběhl před další úpravou. Poslední sada se k ladění nepoužila. Průběžné verze ani živé výpisy nejsou součástí repozitáře. Uvedené výsledky se proto nedají přesně zopakovat lokálním testem. Regresní testy v mileage.cjs obsahují 110 příkladů pro každý web.

| Sada | Správně z určených při prvním průchodu | Správně ze známých | Správná rozhodnutí při prvním průchodu | Po všech úpravách |
|---|---:|---:|---:|---:|
| Původní | 113/122 | 113/129 | 194/212 | 211/212 |
| A | 60/62 | 60/66 | 81/88 | 88/88 |
| B | 63/76 | 63/73 | 79/93 | 93/93 |
| C | 57/58 | 57/63 | 71/78 | 78/78 |
| D | 72/78 | 72/81 | 96/108 | 108/108 |
| Závěrečná | 82/85 | 82/88 | 95/102 | 95/102 |

## Původní měření před optimalizací

Na 212 nových výpisech pracovní verze správně vrátila 113 ze 122 určených nájezdů (92,6 %). Z 129 výpisů se známým nájezdem našla správnou hodnotu ve 113 (87,6 %). Cíl 97 % mezi určenými hodnotami zatím nesplnila.

| Verze nebo skupina | Správně z určených | Správně ze známých | Falešný nájezd při chybějícím údaji | Správně včetně neurčených |
|---|---:|---:|---:|---:|
| 0.7.0 (5a6ddbb) | 114/124 | 114/129 | 1/83 | 196/212 |
| Před úpravou (5dc5b11) | 114/124 | 114/129 | 3/83 | 194/212 |
| Pracovní verze | 113/122 | 113/129 | 2/83 | 194/212 |
| Z toho auto | 50/56 | 50/61 | 0/47 | 97/108 |
| Z toho moto | 63/66 | 63/68 | 2/36 | 97/104 |

## Metoda

První stránky veřejných výpisů Bazoše dne 19. 12. 2026 zahrnovaly [Ford](https://auto.bazos.cz/ford/), [Peugeot](https://auto.bazos.cz/peugeot/), [Renault](https://auto.bazos.cz/renault/) a hledání [Kawasaki](https://motorky.bazos.cz/inzeraty/kawasaki/), [Suzuki](https://motorky.bazos.cz/inzeraty/suzuki/) a [BMW](https://motorky.bazos.cz/inzeraty/bmw/). Ze 240 výpisů zbylo po porovnání prvních 23 normalizovaných znaků nadpisu mezi sebou a s původními sadami 219. Dalších sedm bylo vyřazeno před testem kvůli poškození při anonymizaci, neúplnému textu, rozporným jednotkám nebo rozsahu bez jediné hodnoty.

Asistent před spuštěním parseru označil údaje podle nadpisu a anonymizovaného výpisu. Přesný nájezd má přednost před zaokrouhleným, maskované číslice se hodnotí jako nuly podle dolní meze v rozšíření. Požaduje se přesná shoda v km. Servis, záruka ani motohodiny neudávají celkový nájezd. Z 83 výpisů bez údaje jsou některé nabídky příslušenství. Měřil se výstup mileageKm bez stažení detailu a bez změn pravidel. Vzorek je nezávislý na ladění, výběr značek je účelový a označení neověřil člověk. Živé stránky se mění. Zdrojové inzeráty se do repozitáře neukládaly.

## Rozbor 18 chyb

- Devět známých hodnot chybělo. Příkladem je „najeto poctivých 315 000“, které verze 5dc5b11 přečetla správně.
- U sedmi známých hodnot parser vrátil jiné číslo. Třikrát vybral zaokrouhlenou hodnotu místo přesné. Další záměny zahrnovaly limit záruky, datum a dílčí nájezd za dva roky.
- Dvakrát vrátil kilometry bez doloženého nájezdu (158 motohodin a 500 km od servisu). Oproti 5dc5b11 správně vynechal údaj 37 mth.
