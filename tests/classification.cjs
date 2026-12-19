// Spuštění z kořene projektu: node tests/classification.cjs
const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");

const car = load("auto.bazos.cz");
const moto = load("motorky.bazos.cz");
const cases = [
    [moto, "Plexi Honda CB500", "part"],
    [moto, "Yamaha 2021 + plexi", "vehicle"],
    [moto, "Výfuk Honda CBR", "part"],
    [moto, "Prodám kompletní pravou stupačku", "part"],
    [moto, "Originál kufry Yamaha", "part"],
    [car, "Různé díly BMW", "part"],
    [car, "Škoda 120 + náhradní díly 1982", "vehicle"],
    [moto, "Honda 2020, včetně kufrů a výfuku", "vehicle"],
    [moto, "Koupím kufry Yamaha", "wanted"],
    [car, "Octavia 2.0 TDI, tažné, 2019", "vehicle"],
    [car, "Škoda Octavia 2018, 110 kW, automatická převodovka", "vehicle"],
    [car, "Škoda Octavia III 2018", "vehicle"],
    [car, "Tažné zařízení na Octavii, číslo dílu", "part"],
    [car, "Rozprodám Octavii na díly", "part"],
    [car, "Koupím Octavii", "wanted"],
    [car, "Sada kol 5x112", "part"],
    [car, "Prodám kola", "part"],
    [car, "Náhradní díly Škoda Octavia", "part"],
    [car, "Octavia 2019, přidám sadu kol", "vehicle"],
    [car, "Prevodovka na Octavii 2018", "part"],
    [moto, "Prodám motorku, přidám náhradní díly", "vehicle"],
    [moto, "Koupim Yamaha MT-07", "wanted"],
    [moto, "Výfuk na Yamaha MT-07", "part"],
    ...["kamera", "navigace", "převodovka", "kola", "turbo", "DPF", "tažné"]
        .map(title => [car, title, "unknown"])
];
for (const [app, title, kind] of cases) {
    const ad = listing(title);
    const visible = kind === "vehicle" || kind === "unknown";
    assert.equal(app.evaluateSingleAd(ad, { hideParts: true }, [], []), visible, title);
    assert.equal(app.evaluateSingleAd(ad, { hideParts: false }, [], []), true, title);
    const stats = app.analyzeAdText(title, title);
    assert.equal(stats.classification.kind, kind, title);
    assert.ok(stats.classification.reason, title);
}
assert.equal(car.evaluateSingleAd(listing("Octavia 2.0 TDI, tažné, 2019"), { hideParts: true, fuel: "diesel" }, [], []), true);
assert.equal(car.evaluateSingleAd(listing("Octavia", "Koupím vůz od roku 2018"), { hideParts: true }, [], []), false);
assert.equal(moto.evaluateSingleAd(listing("Prodám motorku", "Přidám náhradní díly"), { hideParts: true }, [], []), true);

for (const app of [car, moto]) {
    const title = "Díly na TDI";
    const ad = listing(title);
    app.document.querySelectorAll = () => [ad];
    app.getFormFilters = () => ({ hideParts: true, powerMin: 80 });
    assert.equal(app.nextAdNeedingDetails(), null);
    app.getFormFilters = () => ({ hideParts: false, powerMin: 80 });
    const job = app.nextAdNeedingDetails();
    assert.equal(job?.ad, ad);
    const detail = app.analyzeAdText(title + " číslo dílu 123", title);
    ad._bssStats = app.mergeStats(job.listStats, detail);
    assert.equal(app.evaluateSingleAd(ad, { hideParts: false }, [], []), true);
    assert.equal(app.evaluateSingleAd(ad, { hideParts: true }, [], []), false);
    if (app === car) assert.ok(ad._bssStats.detectedFuels.includes("diesel"));

    const ambiguous = listing("Octavia");
    ambiguous._bssStats = app.mergeStats(app.analyzeAdText("Octavia", "Octavia"), detail);
    assert.equal(app.evaluateSingleAd(ambiguous, { hideParts: true }, [], []), false);
    assert.equal(app.evaluateSingleAd(ambiguous, { hideParts: false }, [], []), true);
}
console.log("OK – " + cases.length + " nadpisů, filtr nafty a doplnění detailů aut i motorek.");
