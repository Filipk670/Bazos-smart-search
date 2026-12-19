const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");

const cases = [
    // Text, hledaný výraz, výsledek, zapnutá synonyma.
    ["nebourané", "bourané", false],
    ["Bourané, pojízdné", "bourane", true],
    ["Není bourané", "bourané", false],
    ["Auto nebylo nikdy bourané.", "bourané", false],
    ["Auto bylo bourané", "bourané", true],
    ["Bez ABS", "ABS", false],
    ["Abs nemá", "ABS", false],
    ["Chybí ABS", "ABS", false],
    ["Nemá ani ABS", "ABS", false],
    ["ABS: ne", "ABS", false],
    ["ABS nefunguje", "ABS", false],
    ["ABS je nefunkční", "ABS", false],
    ["ABS není problém", "ABS", true],
    ["Bez funkčního ABS", "ABS", false],
    ["Bez automatické klimatizace", "klimatizace", false],
    ["Bez ABS, ale s ESP", "ESP", true],
    ["Bez ABS a ESP", "ESP", false],
    ["Bez koroze, ABS a ESP", "ABS", true],
    ["Bez ABS. Nově má ABS.", "ABS", true],
    ["ABS/ESP", "abs", true],
    ["Výbava: ABS, imobilizér", "ABS", true],
    ["absolutní spokojenost", "ABS", false],
    ["ABS2", "ABS", false],
    ["Bez TP", "bez TP", true],
    ["Bez TP", "TP", false],
    ["automatická klimatizace", "automat", false],
    ["automatická klimatizace", "automat", false, true],
    ["automatická klimatizace, automat", "automat", true],
    ["Automatická převodovka", "automat", true, true],
    ["DSG", "automatická převodovka", false],
    ["DSG", "automatická převodovka", true, true],
    ["S automatickou převodovkou", "automat", true, true],
    ["CVT", "DSG", false, true],
    ["Bez DSG", "automat", false, true],
    ["Tažné zařízení", "TAZNE ZARIZENI", true],
    ["Tažné odnímatelné zařízení", "tažné zařízení", false],
    ["Koule", "tažné zařízení", true, true],
    ["S tažným zařízením", "tažné", true, true],
    ["Bez tažného zařízení", "tažné", false, true],
    ["Koule", "tažné zařízení", false],
    ["Pohon všech kol", "4x4", true, true],
    ["AWD", "4x4", true, true],
    ["4×4", "4x4", true, true],
    ["4x4", "awd", true, true],
    ["Klima", "klimatizace", true, true],
    ["S klimatizací", "klima", true, true],
    ["Dvouzónová klimatizace", "“dvouzónová klimatizace”", true],
    ["Klima", "klimatizace", false],
    ["Klimatizace není", "klima", false, true],
    ["Automatická klimatizace", "klimatizace", true],
    ["DSG", '"automat"', false, true],
    ["Tažné zařízení", "„tažné zařízení“", true, true],
    ["Tažné", "„tažné zařízení“", false, true],
    ["Kožená   sedadla", '"kozena sedadla"', true],
    ["Kůže, výhřev", '"kůže, výhřev"', true],
    ["Kůže i výhřev", '"kůže, výhřev"', false],
    ["A+B", "A+B", true],
    ["AAB", "A+B", false]
];

for (const host of ["auto.bazos.cz", "motorky.bazos.cz"]) {
    const app = load(host);
    const evaluate = (ad, filters) => app.evaluateSingleAd(ad, filters,
        app.parseKeywords(filters.keywordsIn), app.parseKeywords(filters.keywordsOut));
    for (const [title, term, expected, keywordSynonyms = false] of cases) {
        const label = host + " / " + title + " / " + term;
        assert.equal(evaluate(listing(title), { keywordsIn: term, keywordSynonyms }), expected, label);
        assert.equal(evaluate(listing(title), { keywordsOut: term, keywordSynonyms }), !expected, label);
    }

    const filters = { keywordsIn: "ABS, klimatizace", keywordSynonyms: true };
    const ad = listing("Klima, bez ABS");
    assert.equal(evaluate(ad, filters), false);
    assert.equal(app.needsDetailData(ad._bssStats, filters, "klima, bez abs"), true);
    filters.keywordMode = "any";
    assert.equal(evaluate(ad, filters), true);
    assert.match(ad._bssStats.evidence.keywords.klimatizace.excerpt, /Klima/);
    assert.equal(app.needsDetailData(ad._bssStats, filters, "klima, bez abs"), false);
    assert.equal(evaluate(listing("ABS, klima"), { ...filters, keywordMode: "all" }), true);
    assert.equal(evaluate(listing("Bez ABS"), filters), false);
    assert.equal(evaluate(listing("bez ABS"), { keywordMode: "any", keywordsIn: " , " }), true);
    assert.equal(evaluate(ad, { ...filters, keywordsOut: "ABS, klima" }), false);
    assert.equal(app.needsDetailData(ad._bssStats, { keywordsOut: "bourané" }, "nebourane"), true);
    assert.equal(app.needsDetailData(ad._bssStats, { keywordsOut: "bourané" }, "bourane"), false);

    const detail = listing("Auto");
    assert.equal(evaluate(detail, filters), false);
    app.applyDetail({ ad: detail, listStats: detail._bssStats }, { title: "Auto", text: "bez ABS, klima" });
    assert.equal(evaluate(detail, filters), true);
    assert.equal(detail._bssStats.evidence.keywords.klimatizace.source, "detail");

    const fields = {};
    app.document.getElementById = id => fields[id] ??= { value: "", dataset: {}, checked: false };
    app.populateModels = app.updateSlidersUI = () => {};
    app.localStorage = { getItem: () => JSON.stringify(filters) };
    app.restoreSavedFilters();
    assert.equal(app.getFormFilters().keywordMode, "any");
    assert.equal(app.getFormFilters().keywordSynonyms, true);
    app.localStorage.getItem = () => "{}";
    app.restoreSavedFilters();
    assert.equal(app.getFormFilters().keywordMode, "all");
    assert.equal(app.getFormFilters().keywordSynonyms, false);
}
console.log("OK – " + cases.length + " výrazů v obou směrech na obou webech, režimy, detail a uložení.");
