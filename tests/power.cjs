const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");

for (const host of ["auto.bazos.cz", "motorky.bazos.cz"]) {
    const app = load(host);
    const analyze = text => app.analyzeAdText(text, text);
    const matches = (text, filters) => app.evaluateSingleAd(listing(text), filters, [], []);
    assert.equal(analyze("Yamaha MT-07 35,4 kW").powerKw, 35.4);
    assert.equal(analyze("34.8kW").powerKw, 34.8);
    assert.equal(analyze("35,025 kW").powerKw, 35.025);
    assert.equal(matches("35,4 kW", { powerMax: 35 }), false);
    assert.equal(matches("34,8 kW", { powerMax: 35 }), true);
    assert.equal(matches("34,8 kW", { powerMin: 35 }), false);
    assert.equal(matches("35,4 kW", { powerMin: 35.4, powerMax: 35.4 }), true);
    assert.equal(matches("35,401 kW", { powerMax: 35.4 }), false);
    assert.equal(analyze("Baterie 55 kWh").powerKw, null);
    assert.equal(matches("Bez údaje", { powerMin: 35, includeUnknown: true }), true);
    assert.equal(matches("Bez údaje", { powerMin: 35 }), false);
    assert.ok(Math.abs(analyze("100 PS").powerKw - 73.549875) < 1e-8);
    assert.ok(Math.abs(analyze("100 HP").powerKw - 74.56998716) < 1e-8);
    assert.equal(analyze("100,5 koní").powerKw, analyze("100.5 PS").powerKw);
    assert.equal(analyze("150 PS / 110 kW").powerKw, 110);
    assert.equal(matches("47 PS", { powerMax: 35 }), true);
    assert.equal(matches("47 HP", { powerMax: 35 }), false);
    assert.equal(matches("100 PS", { powerMax: 73.549 }), false);
    assert.equal(matches("100 PS", { powerMax: 73.55 }), true);

    const tp = "V TP 35 kW, otevřená na 55 kW";
    for (const text of [tp, "Otevřená na 55 kW, v TP 35 kW", "35 kW v TP, reálně 55 kW"]) {
        const stats = analyze(text);
        assert.equal(stats.powerKw, 55, text);
        assert.equal(stats.power.tp.kw, 35, text);
        assert.equal(stats.power.seller.kw, 55, text);
        assert.equal(matches(text, { powerMax: 35 }), false);
    }
    assert.equal(analyze("V TP 35 kW").powerKw, 35);
    assert.equal(analyze("V TP 35 kW (48 PS)").powerKw, 35);
    assert.equal(analyze("V TP 35 kW / 48 PS").powerKw, 35);
    assert.equal(analyze("V TP 35 kW, otevřená na 75 PS / 55 kW").powerKw, 55);
    assert.equal(analyze("V TP 35 kW, otevřená na 55 kW (75 PS)").power.seller.kw, 55);
    const merged = app.mergeStats(analyze("V TP 35 kW"), analyze("Otevřená na 55 kW"));
    assert.equal(merged.power.tp.kw, 35);
    assert.equal(merged.powerKw, 55);
    assert.equal(app.mergeStats(analyze(tp), analyze("Bez údaje")).powerKw, 55);
    assert.equal(app.mergeStats(analyze("110 kW"), analyze("150 PS")).powerKw, 110);

    app.document.createElement = () => ({ children: [], appendChild(el) { this.children.push(el); } });
    const badge = stats => app.buildBadges(stats).children.find(el => el.className.includes("tag-power"));
    const title = "Dacia Duster 1.0 TCe 90,67 kW,2021,1.maj - TOP";
    const description = "Motor 1.0 TCe o výkonu 67 kW (91 koní), manuální převodovka.";
    const duster = app.analyzeAdText(title + " " + description, title);
    assert.equal(duster.powerKw, 67);
    assert.equal(badge(duster).textContent.includes("90"), false);
    assert.match(badge(duster).textContent, /67 kW/);
    assert.equal(app.evaluateSingleAd(listing(title, description), { powerMin: 80 }, [], []), false);
    assert.equal(app.evaluateSingleAd(listing(title, description), { powerMax: 67 }, [], []), true);
    assert.equal(app.mergeStats(analyze(title), analyze(description)).powerKw, 67);
    assert.equal(analyze("Výkon 90,67 kW").powerKw, 90.67);
    assert.equal(analyze("Výkon 90,67 kW, jiná verze 75 kW").powerKw, 90.67);
    assert.equal(analyze("Výkon 35,025 kW, jiná verze 25 kW").powerKw, 35.025);
    assert.match(badge(analyze("35.4 kW")).textContent, /35,4 kW/);
    assert.match(badge(analyze("100 PS")).textContent, /73,55 kW/);
    assert.match(badge(merged).textContent, /55 kW/);
    assert.match(badge(merged).textContent, /TP.*35 kW/);

    const values = { "bss-power-min": "34,8", "bss-power-max": "35.4" };
    app.document.getElementById = id => ({ value: values[id] ?? "", dataset: {} });
    assert.equal(app.getFormFilters().powerMin, 34.8);
    assert.equal(app.getFormFilters().powerMax, 35.4);
    values["bss-power-max"] = "";
    assert.equal(app.getFormFilters().powerMax, null);
    assert.equal(app.parsePowerLimit("35,4,5"), null);
    assert.equal(app.parsePowerLimit("-10"), null);
    assert.equal(app.parsePowerLimit("0"), 0);
    assert.equal(matches("35 kW", { powerMax: 0 }), false);
    if (host === "motorky.bazos.cz") {
        assert.equal(analyze("11,4 kW").powerKw, 11.4);
        assert.equal(matches("11,4 kW", { powerMax: 11 }), false);
        assert.equal(matches("11,4 kW", { powerMax: 11.4 }), true);
    }
}
console.log("OK – desetinné limity, kW, PS, HP, TP, detail a štítky pro auta i motorky.");
