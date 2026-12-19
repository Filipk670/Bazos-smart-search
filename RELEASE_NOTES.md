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
