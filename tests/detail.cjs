const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");
const car = load("auto.bazos.cz");
const moto = load("motorky.bazos.cz");
const fabia = "Škoda Fabia 1.2 TSI 2016, najeto 120 000 km";
const stats = car.analyzeAdText(fabia, fabia);
assert.equal(car.needsDetailData(stats, { powerMin: 80 }), true);
assert.equal(car.needsDetailData(stats, { fuel: "petrol" }), false);
assert.equal(car.needsDetailData(car.analyzeAdText("Auto"), {}), false);
assert.equal(car.needsDetailData(car.analyzeAdText("Auto"), { fuel: "diesel" }), true);
assert.equal(car.needsDetailData(car.analyzeAdText("Auto"), { yearMax: 2020 }), true);
assert.equal(car.needsDetailData(car.analyzeAdText("Najeto 185xxx"), { kmMax: 185500 }), true);
assert.equal(car.needsDetailData(stats, { kmMax: 130000 }), false);
assert.equal(car.needsDetailData(stats, { powerMin: 80, includeUnknown: true }), true);
assert.equal(moto.needsDetailData(moto.analyzeAdText("MT-07"), { ccmMax: 700 }), true);
assert.equal(moto.needsDetailData(moto.analyzeAdText("689 ccm"), { ccmMax: 700 }), false);

function queue(app, ad, filters) {
    app.document.querySelectorAll = () => [ad];
    app.getFormFilters = () => filters;
    return app.nextAdNeedingDetails();
}

const ad = listing(fabia);
assert.equal(queue(car, ad, {}), null);
assert.equal(ad.dataset.bssDetail, undefined);
assert.equal(queue(car, ad, { powerMin: 80 }).ad, ad);
assert.equal(queue(car, ad, { model: "Fabia" }), null);
assert.equal(queue(car, ad, { brand: "skoda", model: "Octavia" }), null);
assert.equal(queue(car, ad, { keywordsIn: "Fabia" }), null);
assert.equal(queue(car, ad, { keywordsOut: "havárie" }).ad, ad);

const tail = " servisní záznamy".repeat(500) + " panorama";
for (const kw of [79, 81]) {
    const item = listing("Škoda", "Zkrácený text…");
    const filters = { model: "Fabia", powerMin: 80, keywordsIn: "panorama" };
    const job = queue(car, item, filters);
    assert.equal(job.ad, item);
    car.applyDetail(job, { title: "Škoda", text: "Fabia " + kw + " kW" + tail });
    const evaluate = (input, output) => car.evaluateSingleAd(item, filters, input, output);
    assert.equal(evaluate(["panorama"], []), kw === 81);
    assert.equal(item._bssStats.evidence.model.source, "detail");
    assert.match(item._bssStats.evidence.model.excerpt, /Fabia/);
    assert.match(item._bssStats.evidence.keywords.panorama.excerpt, /panorama/);
    assert.equal(evaluate([], ["panorama"]), false);
    assert.equal(evaluate([], ["zkraceny"]), kw === 81);
    assert.equal(queue(car, item, filters), null);
    assert.equal(item._bssStats.evidence.powerKw.source, "detail");
    assert.ok(item._bssStats.evidence.powerKw.excerpt.includes(kw + " kW"));
    assert.equal(item._bssStats.evidence.powerKw.confidence, "high");
}

const conflict = listing("Fabia 81 kW", "Najeto 185xxx");
const job = queue(car, conflict, { keywordsIn: "klima" });
car.applyDetail(job, { title: "Fabia", text: "79 kW, klima, rok výroby 2019, TSI" });
assert.equal(car.evaluateSingleAd(conflict, { powerMin: 80 }, [], []), false);
assert.equal(conflict._bssStats.evidence.mileageKm.source, "listing");
assert.equal(conflict._bssStats.evidence.mileageKm.confidence, "low");
assert.equal(conflict._bssStats.evidence.year.source, "detail");
assert.equal(conflict._bssStats.evidence.detectedFuels.petrol.source, "detail");
assert.equal(moto.analyzeAdText("MT-07").evidence.ccm.confidence, "low");

// Minimální náhrada DOM pro ověření rozsahu čtených prvků a oddělení řádků.
function block(text) {
    return { cloneNode() {
        const clone = {
            textContent: text,
            querySelectorAll: selector => selector === "br" ? [{ replaceWith: value => {
                clone.textContent = text.replace("<br>", value);
            } }] : []
        };
        return clone;
    } };
}
const header = block("Fabia");
const description = block("81<br>kW" + tail);
const doc = { querySelector: key => ({
    "h1.nadpisdetail": header, ".popisdetail": description,
    ".popis": block("Podobný inzerát 200 kW")
})[key], body: block("Menu 300 kW Cena 18 000 Kč Kontakt") };
const detail = car.readAdDetail(doc);
assert.equal(detail.title, "Fabia");
assert.equal(detail.text, "81 kW" + tail);
assert.equal(car.readAdDetail({ querySelector: key => key === "h1.nadpisdetail" ? header : null }), null);

// Obě cesty musí číst týž dokument. Druhé načtení nesmí zkrátit text v cache.
async function checkReaders() {
    let rendered;
    header.closest = () => null;
    header.insertAdjacentElement = () => {};
    car.document = doc;
    car.buildBadges = stats => {
        rendered = stats;
        return { classList: { add() {} } };
    };
    car.initDetailBadges();
    assert.equal(rendered.powerKw, 81);
    assert.equal(rendered.evidence.powerKw.source, "detail");
    const storage = new Map();
    car.sessionStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
    car.URL = require("node:url").URL;
    car.window.location = new car.URL("https://auto.bazos.cz/");
    let requests = 0;
    car.fetch = async () => {
        requests++;
        return { ok: true, text: async () => "syntetický dokument" };
    };
    car.DOMParser = class { parseFromString() { return doc; } };
    for (let i = 0; i < 2; i++) {
        const fetched = await car.fetchDetailText("/inzerat/1");
        assert.equal(fetched.title, detail.title);
        assert.equal(fetched.text, detail.text);
    }
    assert.equal(requests, 1);
    // Ověření celé cesty od zamítnutého náhledu po zobrazení po získání výkonu.
    const item = listing(fabia);
    const filters = { powerMin: 80 };
    car.document.getElementById = () => null;
    car.setTimeout = callback => callback();
    assert.equal(car.evaluateSingleAd(item, filters, [], []), false);
    assert.equal(queue(car, item, filters).ad, item);
    await car.enrichAdsFromDetails();
    assert.equal(item.style.display, "");
    assert.equal(item._bssStats.powerKw, 81);
    assert.equal(item._bssStats.mileageKm, 120000);
    assert.equal(item.dataset.bssDetail, "1");
    assert.equal(requests, 1);
    car.Date = { now: () => Date.now() + 16 * 60000 };
    await car.fetchDetailText("/inzerat/1");
    assert.equal(requests, 2);
    console.log("OK – aktivní filtry, dlouhý detail, rozpory, zdroje, štítky a cache.");
}
checkReaders();
