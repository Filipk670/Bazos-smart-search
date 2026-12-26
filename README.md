# Bazoš Smart Search

[Novinky ve verzi 0.9.0](RELEASE_NOTES.md) · [Stažení vydaných verzí](https://github.com/Filipk670/Bazos-smart-search/releases)

Rozšíření pro Chrome, Brave a Edge pomáhá hledat auta a motorky na českém i slovenském Bazoši. Z textu inzerátů získává rok výroby, výkon, nájezd, palivo u aut a objem motoru u motorek. Podle těchto údajů můžete nabídky filtrovat a u nejasných hodnot si zobrazit příslušnou část inzerátu.

## Novinky ve verzi 0.9.0

- **Česko a Slovensko** – vyhledejte obec nebo zadejte PSČ, nastavte okruh a zobrazte ho na mapě. Můžete také použít aktuální polohu.
- **Našeptávání značek a modelů** – zkuste třeba `320d` nebo `mt07`. Seat a Cupra mají vlastní seznamy modelů.
- **Tři režimy přesnosti** – zvolte, jestli chcete nejisté nabídky skrýt, zkontrolovat zvlášť nebo zobrazit mezi výsledky.
- **Přesné rozsahy** – ručně zadáte i rok 1985 nebo cenu 1 250 000 Kč. Posuvníky ostatní hodnoty nepřepíšou.
- **Průběh hledání pod inzeráty** – sledujte počet nových shod, zastavte načítání a pokračujte od stejného místa.

## Jak začít

1. Po instalaci otevřete [auta v Česku](https://auto.bazos.cz/), [motorky v Česku](https://motorky.bazos.cz/), [auta na Slovensku](https://auto.bazos.sk/) nebo [motorky na Slovensku](https://motocykle.bazos.sk/).
2. Vyberte značku a model, nastavte své požadavky a klikněte na **Filtrovat inzeráty**. Při změně země zkontrolujte cenu. Částka se mezi Kč a € nepřepočítává.
3. Rozbalte přehled výsledků a zapněte **Ukázat nabídky k ověření**, pokud chcete projít i nabídky s nejasnými údaji. Kliknutím na štítek parametru zobrazíte zdroj a míru jistoty.

Rozšíření umí také skrýt nabídky dílů a poptávky, nabídnout odkaz na kontrolu VIN přes Autokuk.cz a skrýt původní vyhledávání nebo levé menu Bazoše.

## Ovládání filtrů

Základní údaje a lokalitu nastavíte přímo v panelu. V části **Pokročilé filtry** najdete klíčová slova, skrytí dílů a poptávek i zacházení s nejistými údaji. Číslo v závorce zahrnuje i výchozí skrytí dílů a poptávek.

U motorek jsou v základním panelu značka, model, rok výroby, cena, maximální nájezd a lokalita. **Výkon a objem motoru** najdete v pokročilých filtrech. Pro nájezd můžete vybrat předvolbu od 1 000 do 75 000 km nebo ručně zadat vlastní limit.

Štítky ukazují použité filtry. Rozepsané změny potvrďte tlačítkem **Filtrovat inzeráty** nebo zrušte přes **Vrátit změny**. Poté můžete jednotlivé filtry rovnou odebrat křížkem. Odebráním značky zrušíte také její model. **Vymazat filtry i lokalitu** vrátí výchozí nastavení a otevře úvodní stránku daného webu.

### Průběh načítání

Po otevření výpisu nebo použití filtrů rozšíření automaticky načítá další stránky, dokud nenajde alespoň **30 vyhovujících nabídek** nebo nedojde na konec výsledků. Při úzkém výběru může hledání trvat déle. Kdykoli ho můžete zastavit. Pokud Bazoš omezí požadavky nebo načítání selže, uvidíte upozornění.

Pod posledním inzerátem najdete souhrn a tlačítko **Načíst další**, pokud má výpis další stránky. **Shody 12 (+4)** znamená 12 potvrzených nabídek celkem, z toho 4 z posledního načtení. **Detaily 8/14** znamená 8 zpracovaných detailů ze 14. **Zastavit** ponechá dosavadní výsledky. **Pokračovat** naváže na přerušenou stránku nebo detail se stejnými filtry.

Zpráva o nulovém počtu nových shod platí pro právě prohledané výpisy. Další shody mohou přibýt po načtení detailů. Konec stránek, chyby a omezení požadavků Bazošem se zobrazují zvlášť.

### Rychlý výběr značky a modelu

Do pole v záhlaví napište třeba `oct` pro Škodu Octavia, `320d` pro BMW řady 3 nebo `mt07` pro Yamahu MT-07. Výběr se přenese do polí Značka a Model. Samotná značka ponechá všechny její modely.

V našeptávači i v předvolbách nájezdu se pohybujte šipkami ↑ a ↓. Enter potvrdí výběr, Escape zavře nabídku bez výběru a Tab přejde na další pole.

### Rok a cena

Prázdná pole znamenají „Bez omezení“. Posuvník roku začíná rokem 1999, ručně lze zadat rok od 1970. Na českém webu končí posuvník ceny u motorek na **500 000 Kč** a u aut na 1 000 000 Kč. Na slovenském webu je horní hranice posuvníku 40 000 €. Vyšší i přesnější částku lze napsat přímo do pole, například `1 250 000`. Pohyb jezdce mění jen příslušnou hranici. Pokud je hodnota „Od“ vyšší než „Do“, panel před hledáním upozorní na chybu.

### Přesnost hledání

V **Pokročilých filtrech** si vyberte, jak zacházet s nejistým výkonem, rokem, nájezdem, palivem nebo objemem motoru.

- **Přísná** zobrazí jen potvrzené shody.
- **Vyvážená** je výchozí. Nejisté inzeráty najdete v přehledu pod **K ověření**. Rozbalte ho a zapněte jejich zobrazení.
- **Rozšířená** zobrazí nejisté nabídky rovnou s vysvětlením.

Známý rozpor s filtrem má vždy přednost. Rozbalený přehled počítá pro každý inzerát jeden hlavní důvod. Skryté nabídky můžete dočasně zobrazit bez změny filtrů a počtů. Po dalším hledání se náhled vypne.

Kliknutím, klepnutím nebo klávesou Enter na štítku parametru zobrazíte zdroj, úryvek a míru jistoty. Po načtení detailu se štítky i počty mohou změnit.

### Poloha a mapa

Do pole **PSČ / město** zadejte PSČ nebo v okně pod ním vyhledejte obec podle názvu. Od dvou znaků se dotaz posílá našeptávači aktuálního webu Bazoše. Výběrem obce či městské části doplníte PSČ. Pro hledání bez omezení vzdálenosti zvolte **Celá ČR** nebo **Celé Slovensko** a potvrďte hledání.

Panel přebírá lokalitu i ze skrytého formuláře. Poslední použité PSČ a okruh si pamatuje v prohlížeči zvlášť pro každý web. Kliknutím do pole PSČ je můžete obnovit. Volba celé země tuto zkratku zachová, **Vymazat filtry i lokalitu** ji smaže.

Kliknutím do pole **PSČ** zobrazíte volbu **Použít moji polohu**. Teprve po jejím výběru si doplněk vyžádá polohu přes prohlížeč pro aktuální web Bazoše. Přesnost závisí na zařízení. Nejbližší PSČ se vyhledá místně a před hledáním ho můžete opravit. Doplněk přesné souřadnice neukládá ani neodesílá. Ruční zadání funguje i bez souhlasu s polohou.

Po kliknutí na **Mapa** nebo do pole **Okruh** se načtou mapové dlaždice [OpenStreetMap](https://www.openstreetmap.org/copyright). Poskytovatel mapy tak vidí přibližnou zobrazovanou oblast. Kruh ukazuje zadaný poloměr kolem orientačního středu PSČ. Skutečné výsledky určuje Bazoš.

Podle rozpoznaného PSČ se po potvrzení otevře český nebo slovenský Bazoš. Funguje zápis `040 01` i `04001`. Výsledky pocházejí vždy z jednoho webu. Bez PSČ zůstanete na aktuálním webu. Při změně země zůstávají zadaná čísla stejná. Ceny platí v měně cílového webu (Kč nebo €). Ostatní filtry se přenesou za znakem # v adrese a po načtení se tato část adresy odstraní.

Soubory `postal-cz.js` a `postal-sk.js` obsahují souřadnice z číselníků GeoNames pro [Česko](https://download.geonames.org/export/zip/CZ.zip) a [Slovensko](https://download.geonames.org/export/zip/SK.zip) pod licencí [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Souřadnice jsou seskupené podle PSČ bez duplicit.

## Klíčová slova

Výrazy oddělujte čárkou. Hledání rozlišuje celá slova, ignoruje velikost písmen i diakritiku a zohledňuje běžné zápory. Například `bez ABS` nesplní požadavek `ABS`. Pokud chcete vyřadit inzeráty bez technického průkazu, do pole **Nesmí obsahovat** napište `bez TP`.

- **Všechny** vyžaduje každý zadaný výraz. Při volbě **Alespoň jeden** stačí libovolný z nich. V obou režimech inzerát vyřadí kterýkoli nalezený zakázaný výraz.
- **Hledat i synonyma** rozšíří hledání v obou polích pro tažné zařízení, automatickou převodovku, pohon 4×4 a klimatizaci. Třeba `automat` najde i DSG, zatímco samotná automatická klimatizace požadavek nesplní.
- Uvozovky zachovají přesnou frázi i při zapnutých synonymech. Výraz `„tažné zařízení“` vyžaduje obě slova vedle sebe. Čárka uvnitř uvozovek patří do fráze.

## Instalace v Chromu, Brave a Edge

1. V [přehledu vydání](https://github.com/Filipk670/Bazos-smart-search/releases) stáhněte `Bazos-Smart-Search-v0.9.0.zip` a rozbalte ho do složky, kterou ponecháte v počítači.
2. Otevřete správu rozšíření přes `chrome://extensions/`, `brave://extensions/` nebo `edge://extensions/`.
3. Zapněte **Režim pro vývojáře** a klikněte na **Načíst rozbalené**.
4. Vyberte složku přímo obsahující `manifest.json`. Otevřete výpis aut nebo motorek na Bazoši. Panel se objeví nad inzeráty.

### Aktualizace z verze 0.8.0

Do původní instalační složky zkopírujte celý obsah nového balíčku včetně souborů `location.js`, `postal-cz.js` a `postal-sk.js`. Ve správě rozšíření obnovte Bazoš Smart Search, ověřte verzi **0.9.0** a znovu načtěte otevřené stránky Bazoše.

Rozšíření nově funguje i na `auto.bazos.sk` a `motocykle.bazos.sk`. Přístup k poloze je volitelný.

## Technologie

*   Vanilla JavaScript (ES6+)
*   Manifest V3
*   CSS3
*   Bez externích závislostí a frameworků (čistý a rychlý chod).

## Testy

Testy vyžadují Node.js a fungují bez připojení k Bazoši i bez instalace balíčků. Z kořenové složky projektu spusťte následující příkazy.

```sh
node tests/classification.cjs
node tests/mileage.cjs
node tests/year.cjs
node tests/fuel.cjs
node tests/power.cjs
node tests/models.cjs
node tests/ccm.cjs
node tests/detail.cjs
node tests/keywords.cjs
node tests/pagination.cjs
node tests/queue.cjs
node tests/precision.cjs
```

Samostatný test panelu `node tests/panel.cjs` otevře místní testovací stránky v Edge bez okna. Cestu k jinému spustitelnému souboru Edge nebo Chrome můžete předat jako první argument.

Pro [měření kvality na 532 ukázkách](tests/quality-results.md) spusťte `node tests/quality.cjs`. Porovnání vyžaduje Git s historií obsahující oba výchozí commity `5a6ddbb` a `5dc5b11`.

U neúplného nájezdu jako `396xxx` se zobrazí rozsah ≈ 396 000–396 999 km. Pokud část rozsahu překračuje limit, o zobrazení rozhoduje režim přesnosti. Zápisy jako `185k` bez jednotky vyžadují souvislost s nájezdem, aby se nezaměnily s cenou.

Výkon lze zadat s desetinnou čárkou i tečkou. Filtr porovnává nezaokrouhlené hodnoty. PS a „koně“ chápe jako metrické koňské síly, HP jako mechanické. Při zápisu „v TP 35 kW, otevřená na 55 kW“ zobrazí oba údaje a filtruje podle výkonu uváděného prodejcem (55 kW).

## Objem motorek

Údaj s jednotkou cm³, cm3, ccm nebo cc má přednost před katalogovým odhadem i po načtení detailu. Odhad poznáte podle ≈. U modelů s více generacemi rozhoduje modelový rok, poté rok výroby nebo rok uvedený v nabídce. Samotná registrace nestačí. Pokud chybí použitelný rok i jednoznačná varianta, objem zůstane neznámý.

U MT-03 platí dosavadní pravidlo do roku 2014 včetně 660 cm³ a od roku 2016 včetně 321 cm³. Pro rok 2015 se objem neodhaduje. U dalších modelů používáme následující podklady výrobců.

| Model | Podklady pro rozlišení generací |
|---|---|
| Yamaha MT-09 | Evropské tabulky uvádějí [847 cm³ pro rok 2020](https://cdn2.yamaha-motor.eu/prod/product-assets/2020/MT09/Factsheets/2020-MT09_en.pdf#page=4) a [890 cm³ pro rok 2021](https://cdn2.yamaha-motor.eu/prod/product-assets/2021/MT09/Factsheets/2021-MT09_en.pdf#page=4). |
| Yamaha XSR900 | Od [první generace s 847 cm³](https://cdn2.yamaha-motor.eu/prod/product-assets/2016/XS850/Factsheets/2016-XS850_en.pdf#page=4) k [890 cm³ od roku 2022](https://cdn2.yamaha-motor.eu/prod/product-assets/2022/XS850/Factsheets/2022-XS850_en-GB.pdf#page=4). |
| Honda Africa Twin | [Historie generací](https://www.honda.co.uk/engineroom/events/motorcycle-live-2019/africa-twin/) a údaje pro [XRV650 a XRV750](https://global.honda/en/AfricaTwin/history/stories/1990/), [CRF1000L](https://www.honda.co.uk/content/dam/local/uk/brochures/motorcycles/MC-BROCHURE%20ADVENTURE%20WEB%20PDF%2016YM.pdf#page=5) a [CRF1100L](https://www.honda.co.uk/content/dam/local/uk/brochures/motorcycles/19YMBrochures/Book_AfricaTwin2020_LR.pdf#page=8). |
| KTM 390 Duke | [373 cm³ pro rok 2023](https://www.ktm.com/en-cy/models/naked-bike/2023-ktm-390-duke/technical-specifications.html) a [398,7 cm³ od roku 2024](https://www.ktm.com/en-ie/models/naked-bike/2024-ktm-390-duke.html). |
| KTM 390 Adventure | [373,2 cm³ pro rok 2024](https://press.ktm.com/news-the-2024-ktm-390-adventure-brings-new-colourways-along-for-the-ride?id=188417&l=uk&menueid=5904) a [398,7 cm³ u nové generace R](https://press.ktm.com/news-ktm-390-adventure-r?id=221158&l=japan&menueid=7004). |
| Triumph Street Triple | [Starší motor přibližně 675 cm³](https://www.triumphmotorcycles.co.uk/media-library/512C16C539124EC4A92BE0FBB761D8C8.pdf#page=145), [nová generace 765 cm³ v roce 2017](https://www.triumphmotorcycles.co.uk/our-story/brand-timeline) a [souběžné varianty S včetně 660 cm³](https://media.triumphmotorcycles.co.uk/image/upload/q_auto:eco/sitecoremedialibrary/media-library/files/central-marketing-team/tyre%20selector/issue%2029/ts_jp_29.pdf#page=17). |
| Triumph Speed Triple | [Generace 1050 a 1200 podle ročníku](https://media.triumphmotorcycles.co.uk/image/upload/q_auto:eco/sitecoremedialibrary/media-library/files/central-marketing-team/tyre%20selector/issue%2029/ts_jp_29.pdf#page=16) a [objem 1160 cm³ u 1200 RS](https://www.triumphmotorcycles.co.uk/motorcycles/roadsters/speed-triple/speed-triple-1200-rs). |

<details>
<summary>Archivní snímky staršího rozhraní</summary>

<img width="1265" height="349" alt="Ukázka staršího rozhraní 1" src="https://github.com/user-attachments/assets/eb6165d7-8515-49f9-bc32-ac2e12cf6e87" />

<img width="747" height="196" alt="Ukázka staršího rozhraní 2" src="https://github.com/user-attachments/assets/830201dd-867d-410f-925f-569a6b2d894c" />

</details>

## 📄 Licence

Tento projekt je licencován pod **MIT License**
