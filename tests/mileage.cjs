const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");

const examples = [
    ["Rozvody před 20 tis. km, najeto 186 000 km", 186000],
    ["Najeto 850 km", 850],
    ["Octavia 3 najeto 850 km", 850],
    ["Najeto 396xxx", 396000, 396999],
    ["18x xxx km", 180000, 189999],
    ["0 km", 0],
    ["stav kilometrů 4620", 4620],
    ["185tkm", 185000],
    ["185 000km", 185000],
    ["185.000 km", 185000],
    ["185,000 kilometrů", 185000],
    ["Nájezd 185k", 185000],
    ["na budíku 185 tisíc", 185000],
    ["najeto cca 185 tis.", 185000],
    ["Najeto cca. 185 tis.", 185000],
    ["Servisní knížka najeto 850 km", 850],
    ["Motor 2.0 TDI, najeto 185 000 km", 185000],
    ["Rok 2018 185 000 km", 185000],
    ["185 000 km, záruka 5 let nebo 100 000 km", 185000],
    ["Cca 185 tis. km", 185000],
    ["Najeto 115 000 km, stav tachometru 185 000", 185000],
    ["Stav tachometru 185000, motor má najeto 25000 km", 185000],
    ["Motor po výměně má najeto 40 000 km, auto najeto 180 000 km", 180000],
    ["Nájezd 185 000 km, rozvody při 170 000 km", 185000],
    ["Servis po 15 000 km. 180 000 km", 180000],
    ["Dojezd 450 km, najeto 0 km", 0],
    ["185 000 km na tachometru", 185000],
    ...["Bez údaje", "Cena 185k", "185 tisíc Kč", "cca 185 tis.", "185k",
        "Cena 185 000 Kč", "185 kW", "Rozvody před 20 tis. km", "Servis v 80 000 km",
        "Výměna motoru ve 145000 km", "Motor má najeto 50 tisíc km", "Dojezd 1000 km",
        "Záruka až do 100 000 km", "Interval výměny oleje 15 000 km", "Olej každých 10 tis. km",
        "Max. 220 km/h", "Najeto 180 km / h", "100 kmh", "Spotřeba 5 l/100 km",
        "Záruka 5 let nebo 100 000 km", "Najeto 10 000 km po výměně motoru",
        "Najeto 185.000,- Kč", "Po výměně oleje najeto 850 km", "Za rok najeto 20000 km",
        "STK 05/2026", "Najeto 185 kW", "Najeto 185 tis. Kč"].map(text => [text, null])
];

for (const host of ["auto.bazos.cz", "motorky.bazos.cz"]) {
    const app = load(host);
    const analyze = text => app.analyzeAdText(text, text);
    for (const [text, min, max = min] of examples) {
        const stats = analyze(text);
        assert.equal(stats.mileageKm, min, host + " " + text);
        assert.equal(stats.mileage?.max ?? null, max, text);
    }

    const matches = (text, kmMax, includeUnknown) =>
        app.evaluateSingleAd(listing(text), { kmMax, includeUnknown }, [], []);
    for (const include of [false, true]) {
        assert.equal(matches("Najeto 396xxx", 395999, include), false);
        assert.equal(matches("Najeto 396xxx", 396000, include), include);
        assert.equal(matches("Najeto 396xxx", 396500, include), include);
        assert.equal(matches("Najeto 396xxx", 396999, include), true);
        assert.equal(matches("0 km", 0, include), true);
        assert.equal(matches("1 km", 0, include), false);
        assert.equal(matches("Neznámý", 0, include), include);
    }
    app.document.createElement = () => ({ children: [], appendChild(el) { this.children.push(el); } });
    const badge = stats => app.buildBadges(stats).children.find(el => el.className.includes("tag-km"));
    const range = analyze("Najeto 396xxx");
    assert.match(badge(range).textContent, /≈.*396\s000.*396\s999/);
    assert.match(badge(analyze("Najeto cca 185 tis.")).textContent, /≈/);
    assert.doesNotMatch(badge(analyze("0 km")).textContent, /≈/);
    assert.deepEqual(app.mergeStats(range, analyze("Dojezd 500 km")).mileage, range.mileage);
    assert.equal(app.mergeStats(range, analyze("Najeto 396123 km")).mileage.max, 396123);
    assert.equal(app.formatKm(0), "0");
    assert.equal(app.formatKm(null), "");
    assert.equal(app.parseKmLimit("0"), 0);
    assert.equal(app.parseKmLimit(""), null);
    assert.equal(app.parseKmLimit("185 000"), 185000);
    assert.equal(app.hasActiveClientFilters({ kmMax: 0, keywordsIn: "", keywordsOut: "" }), true);
}
console.log("OK – " + examples.length + " textů pro každý web, limity, štítky a detail.");
