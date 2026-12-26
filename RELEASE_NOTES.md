# Bazoš Smart Search v0.9.0

## Co je nového oproti v0.8.0

Bazoš Smart Search nově funguje i na slovenském Bazoši. Auta a motorky můžete hledat v okolí zvoleného místa a u každé nejisté nabídky zjistit, který údaj je potřeba ověřit.

- **Lokalita a mapa** – zadejte město nebo PSČ, nastavte okruh v kilometrech a zkontrolujte ho na mapě. Volitelně můžete použít aktuální polohu.
- **Rychlý výběr vozidla** – našeptávač rozpozná třeba `oct`, `320d` nebo `mt07`. Seat a Cupra mají samostatné seznamy modelů.
- **Tři režimy přesnosti** – přísný, vyvážený a rozšířený. Ve výchozím vyváženém režimu najdete nejisté nabídky zvlášť pod **K ověření**. Kliknutím na štítek zjistíte, odkud údaj pochází.
- **Přehlednější filtry** – aktivní filtry odeberete křížkem a rozepsané změny můžete vrátit. Ručně zadaný rok i cena zůstanou přesné i mimo rozsah posuvníků.
- **Filtry pro motorky** – v základním panelu najdete značku, model, rok, cenu, nájezd a lokalitu. Výkon a objem motoru jsou v pokročilých filtrech. Předvolby nájezdu začínají na 1 000 km a český posuvník ceny končí na 500 000 Kč.
- **Načítání pod kontrolou** – rozšíření automaticky hledá alespoň 30 vyhovujících nabídek, pokud jsou dostupné. Číslované stránkování nahrazuje tlačítko **Načíst další**. Načítání můžete zastavit a obnovit bez ztráty výsledků.

### Opravy a ovládání

- Přesnější rozpoznání výkonu, když čárka v nadpisu odděluje označení motoru od hodnoty v kW.
- Ovládání našeptávače a předvoleb nájezdu klávesnicí, výraznější zvýraznění vybraného pole a popisky pro čtečky obrazovky.

### Instalace a aktualizace

Stáhněte a rozbalte **Bazos-Smart-Search-v0.9.0.zip**. V Chromu, Brave nebo Edge zapněte ve správě rozšíření režim pro vývojáře a přes **Načíst rozbalené** vyberte složku s `manifest.json`.

Při aktualizaci nahraďte soubory v původní složce, obnovte rozšíření a znovu načtěte otevřené stránky Bazoše.

**Důležité pro hledání v obou zemích** – podle PSČ se otevře český nebo slovenský Bazoš. Ceny se nepřepočítávají. Při změně země zkontrolujte částku v Kč nebo €. Přístup k poloze je volitelný.

---

# Bazoš Smart Search v0.8.0

Verze 0.8.0 zpřesňuje vyhledávání aut a motorek a lépe rozlišuje celé vozidlo od nabídky dílů nebo poptávky. Rozšíření nevyžaduje žádná nová oprávnění.

## Co se změnilo

- **Nájezd** lépe odlišuje stav tachometru od servisních intervalů, limitů záruky a motohodin. Podporuje převod mil na kilometry a neúplné údaje jako `396xxx` zobrazí jako rozsah.
- **Model a parametry** lépe rozlišují číselné názvy modelů od výkonu, rok výroby od jiných dat a objem motoru od obchodního označení motorky. Přesnější je i rozpoznání paliva a výkonu.
- **Klíčová slova** podporují přesné fráze v uvozovkách, synonyma a volbu shody všech nebo alespoň jednoho výrazu.
- **Načítání výsledků** lépe zvládá opakované inzeráty, přerušení hledání a dočasné chyby při načítání detailů.

## Instalace a aktualizace

Stáhněte a rozbalte **Bazos-Smart-Search-v0.8.0.zip**. V Chromu, Brave nebo Edge zapněte ve správě rozšíření režim pro vývojáře a přes **Načíst rozbalené** vyberte složku s manifestem.

Při aktualizaci přepište soubory v původní instalační složce, obnovte rozšíření ve správě rozšíření a znovu načtěte otevřené stránky Bazoše.

## Známé omezení

U neobvyklých zápisů může filtr nájezd přehlédnout nebo zaměnit za údaj o náhradním motoru. Pokud nechcete přijít o nabídku s nejasným nájezdem, povolte zobrazení inzerátů s chybějícími nebo nejistými údaji.
