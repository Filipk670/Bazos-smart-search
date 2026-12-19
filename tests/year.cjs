const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");

const examples = [
    ["Peugeot 2008 1.2 PureTech", null],
    ["Peugeot 2008, 2019", 2019, "title"],
    ["Peugeot 2008/2019", 2019, "title"],
    ["Peugeot e-2008 2021", 2021, "title"],
    ["Peugeot 308 r.v. 2008", 2008, "production"],
    ["Peugeot 308 2008", 2008, "title"],
    ["Honda S2000", null],
    ["Honda S 2000", null],
    ["Honda S 2000 2006", 2006, "title"],
    ["Honda S2000, 2004", 2004, "title"],
    ["Yamaha MT-03 2016", 2016, "title"],
    ["Do provozu 2020, rok výroby 2019", 2019, "production"],
    ["První registrace 12/2020, vyrobeno 09/2019", 2019, "production"],
    ["R. V. 2018, modelový rok 2019", 2018, "production"],
    ["RV: 2017", 2017, "production"],
    ["RV2019", 2019, "production"],
    ["Rok výroby (2018)", 2018, "production"],
    ["Rok výroby 12/2019, registrace 2020", 2019, "production"],
    ["Rok vyroby: 2015", 2015, "production"],
    ["Rok 2015", 2015, "stated"],
    ["1. registrace 15. 3. 2020", 2020, "registration"],
    ["V provozu od 05/2019", 2019, "registration"],
    ["Modelový rok 2021", 2021, "model"],
    ["MY 2021", 2021, "model"],
    ["MY2020", 2020, "model"],
    ["STK 2024 / 2025", null],
    ["Octavia 05/2018", 2018, "date"],
    ["Octavia 2019, STK do 05/2024", 2019, "title"],
    ["STK 09/2023, Yamaha MT-03 2014", 2014, "title"],
    ["Servis 05/2021, vyrobeno 2017", 2017, "production"],
    ["Octavia 2018 [29.10. 2024]", 2018, "title"],
    ...["STK do 2024", "Technická do 5/2024", "Emise 09.2023", "Servis 05/2021",
        "Poslední servis v roce 2022", "Výměna rozvodů 2020", "Olej 2023",
        "Vloženo 12. 05. 2022", "Přidáno 2024", "[29.10. 2024]", "12.03.2022",
        "Najeto 2019 km", "Cena 2000 Kč", "Objem 1998 cm³", "Motor 2000 ccm",
        "Rok výroby 9999"].map(text => [text, null, null])
];

for (const host of ["auto.bazos.cz", "motorky.bazos.cz"]) {
    const app = load(host);
    const analyze = (title, description = "") => app.analyzeAdText(title + " " + description, title);
    for (const [title, year, source = null] of examples) {
        const stats = analyze(title);
        assert.equal(stats.year, year, host + " " + title);
        assert.equal(stats.yearSource, source, title);
    }
    const all = analyze("Modelový rok 2021", "Do provozu 2020, rok výroby 2019");
    assert.equal(all.years.production, 2019);
    assert.equal(all.years.registration, 2020);
    assert.equal(all.years.model, 2021);
    const first = analyze("Peugeot 2008, r.v. 2019");
    const second = analyze("První registrace 2020");
    for (const merged of [app.mergeStats(first, second), app.mergeStats(second, first)]) {
        assert.equal(merged.year, 2019);
        assert.equal(merged.yearSource, "production");
        assert.equal(merged.years.registration, 2020);
    }
    const matches = (title, filters) => app.evaluateSingleAd(listing(title), filters, [], []);
    assert.equal(matches("Peugeot 2008", { yearMin: 2015, includeUnknown: true }), true);
    assert.equal(matches("Peugeot 2008", { yearMin: 2015, includeUnknown: false }), false);
    assert.equal(matches("Do provozu 2020, rok výroby 2019", { yearMin: 2020 }), false);
    assert.equal(matches("Do provozu 2020, rok výroby 2019", { yearMax: 2019 }), true);
    app.document.createElement = () => ({ children: [], appendChild(el) { this.children.push(el); } });
    const badge = stats => app.buildBadges(stats).children.find(el => el.className.includes("tag-year"));
    assert.match(badge(second).textContent, /registrace 2020/i);
    assert.match(badge(all).title, /2019.*2020.*2021/s);
}
console.log("OK – " + examples.length + " textů pro každý web, zdroje roku, detail, filtry a štítky.");
