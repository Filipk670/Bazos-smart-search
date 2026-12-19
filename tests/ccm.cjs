const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");
const moto = load("motorky.bazos.cz");
const car = load("auto.bazos.cz");
const analyze = (title, description = "") => moto.analyzeAdText(title + " " + description, title);

const examples = [
    ["MT-03 2014", 660], ["MT-03 2015", null], ["MT03 2016", 321], ["MT-03", null],
    ["MT-03 2014/2016", null], ["MT-03 STK 2024", null],
    ["MT-09 2018", 847], ["MT-09 2020", 847], ["MT 09 2021", 890], ["MT-09", null],
    ["MT-09, první registrace 2021", null], ["MT-09 2020/2021", null],
    ["MT-09 r.v. 2020, modelový rok 2021", 890],
    ["MT-03 r.v. 2014/2016", null], ["MT-09 2019, STK 2024/05", 847],
    ["MT-09 2022, najeto 1 800 km", 890],
    ["XSR900 2021", 847], ["XSR 900 2022", 890], ["XSR900", null],
    ["Africa Twin 1989", 647], ["Africa Twin 1990", 742], ["Africa Twin 2003", 742],
    ["Africa Twin 2012", null], ["Africa Twin 2016", 998], ["Africa Twin 2019", 998],
    ["Africa Twin 2020", 1084], ["Africa Twin", null], ["Africa Twin CRF1000L", 998],
    ["Africa Twin CRF1000L 2023", null],
    ["Honda CRF 1100 L Africa Twin", 1084], ["Honda XRV750", 742],
    ["KTM Duke 390 2023", 373], ["KTM 390 Duke 2024", 398.7], ["KTM 390 Duke", null],
    ["Adventure 390 2024", 373.2], ["KTM 390 Adventure R 2025", 398.7],
    ["Street Triple 2016", 674.8], ["Street Triple RS 2017", 765], ["Street Triple S 2019", null],
    ["Street Triple 660", 660], ["Street Triple", null], ["Speed Triple 2020", 1050],
    ["Speed Triple 2021", 1160], ["Speed Triple 1200 RS", 1160], ["Speed Triple", null],
    ["Yamaha MT-07", 689], ["MT-09 2019, výměna za MT-07 689 ccm", 847],
    ["Yamaha MT-03, 320 cm³", 320, false], ["MT-03 2015 650cc", 650, false],
    ["MT-09 2023, 889 ccm", 889, false], ["KTM 390 Duke 398,7 cm3", 398.7, false],
    ["Objem 398.7 cc", 398.7, false], ["Objem 1 084 cm³", 1084, false],
    ["Bez modelu 12000 ccm", null], ["Výfuk pasuje na MT-07", null]
];
for (const [title, expected, inferred = expected !== null] of examples) {
    const stats = analyze(title);
    assert.equal(stats.ccm, expected, title);
    assert.equal(stats.ccmInferred, inferred, title);
}
assert.equal(car.analyzeAdText("MT-03 650 ccm", "MT-03").ccm, null);
const direct = analyze("MT-03 2016, 320 cm³");
const estimate = analyze("MT-03 2016");
for (const [list, detail] of [[direct, estimate], [estimate, direct]]) {
    const merged = moto.mergeStats(list, detail);
    assert.equal(merged.ccm, 320);
    assert.equal(merged.ccmInferred, false);
}
assert.equal(moto.mergeStats(analyze("MT-09"), analyze("Rok výroby 2019")).ccm, 847);
assert.equal(moto.mergeStats(analyze("MT-09 2021"), analyze("Rok výroby 2020")).ccm, 847);
assert.equal(moto.mergeStats(analyze("MT-09 2020/2021"), analyze("Rok výroby 2020")).ccm, 847);
assert.equal(moto.mergeStats(analyze("Africa Twin"), analyze("CRF1100L")).ccm, 1084);
const matches = (title, filters) => moto.evaluateSingleAd(listing(title), filters, [], []);
assert.equal(matches("MT-09 2019", { ccmMax: 850 }), true);
assert.equal(matches("MT-09 2021", { ccmMax: 850 }), false);
assert.equal(matches("MT-09", { ccmMin: 800, includeUnknown: false }), false);
assert.equal(matches("MT-09", { ccmMin: 800, includeUnknown: true }), true);
assert.equal(matches("KTM 390 Duke 2024", { model: "Duke 390", ccmMax: 398 }), false);
assert.equal(matches("KTM 390 Duke 2024", { model: "Duke 390", ccmMax: 399 }), true);
moto.document.createElement = () => ({ children: [], appendChild(el) { this.children.push(el); } });
const badge = stats => moto.buildBadges(stats).children.find(el => el.className.includes("tag-ccm"));
assert.match(badge(analyze("KTM 390 Duke 2024")).textContent, /≈.*398,7/);
assert.doesNotMatch(badge(direct).textContent, /≈/);
console.log("OK – " + examples.length + " textů, přednost přímého objemu, detail a limity.");
