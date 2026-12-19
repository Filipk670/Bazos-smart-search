const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");
const car = load("auto.bazos.cz");
const moto = load("motorky.bazos.cz");
const analyze = (title, description = "") => car.analyzeAdText(title + " " + description, title);
function check(stats, expected, message) {
    assert.deepEqual([...stats.detectedFuels].sort(), [...expected].sort(), message);
}

const cases = [
    ["Škoda Octavia TDI 16V", ["diesel"]],
    ["Škoda Superb TDI, výměna za Tesla Model 3", ["diesel"]],
    ["Vyměním Teslu Model 3 za Octavii TDI", ["ev"]],
    ["Octavia TSI, možná výměna za diesel", ["petrol"]],
    ["Vyměním Octavii TDI za benzín", ["diesel"]],
    ["Výměna oleje, 1.6 TDI", ["diesel"]],
    ["1.6 8V", []],
    ["16V", []],
    ["1.6 MPI 8V", ["petrol"]],
    ["1,6i", ["petrol"]],
    ["1,9D", ["diesel"]],
    ["Naftový motor", ["diesel"]],
    ["Vyměním 1,9 TDI za benzín", ["diesel"]],
    ["Diesel, nejedná se o benzín", ["diesel"]],
    ["Superb TDI, není na výměnu za benzín", ["diesel"]],
    ["Škoda TDI, možnost výměny za Tesla Model 3", ["diesel"]],
    ["Výměna za auto, ideálně Tesla Model 3", []],
    ["Benzín, ne 1.6 TDI", ["petrol"]],
    ["Není plug-in hybrid", []],
    ["Není to diesel ani benzín", []],
    ["Bez LPG a CNG", []],
    ["Benzín, diesel nechci", ["petrol"]],
    ["není diesel", []],
    ["neni to nafta, ale benzin", ["petrol"]],
    ["Benzín, ne diesel", ["petrol"]],
    ["Nafta, nikoliv benzín", ["diesel"]],
    ["Benzín bez LPG", ["petrol"]],
    ["Není hybrid, čistý elektromobil", ["ev"]],
    ["Benzín + LPG", ["petrol", "lpg"]],
    ["1.4 TSI / CNG", ["petrol", "cng"]],
    ["CNG", ["cng"]],
    ["Autoplyn", ["lpg"]],
    ["Plyn", ["gas"]],
    ["Tesla Model 3, baterie 16V", ["ev"]],
    ["Škoda Enyaq", ["ev"]],
    ["BEV", ["ev"]],
    ["Toyota hybrid", ["hybrid"]],
    ["Full hybrid HEV", ["hev"]],
    ["Plug-in hybrid", ["phev"]],
    ["Plug in hybrid PHEV, benzín", ["petrol", "phev"]],
    ["Mild-hybrid", ["mhev"]],
    ["Diesel MHEV", ["diesel", "mhev"]],
    ["Benzín nebo diesel", []]
];
for (const [title, expected] of cases) check(analyze(title), expected, title);
check(analyze("Superb TDI", "Vyměním za Tesla Model 3"), ["diesel"]);
check(analyze("Octavia TDI", "Druhé auto v rodině je Tesla Model 3"), ["diesel"]);
check(analyze("Octavia", "Výměna za Tesla Model 3. Palivo: benzín"), ["petrol"]);
check(moto.analyzeAdText("Honda benzín", "Honda"), []);

const merge = (a, b) => car.mergeStats(analyze(a), analyze(b));
check(merge("Octavia TDI", "Palivo: benzín"), ["petrol"]);
check(merge("TDI", "Není diesel"), []);
check(merge("TDI", "Výměna za Tesla Model 3"), ["diesel"]);
check(merge("Benzín", "LPG"), ["petrol", "lpg"]);
check(merge("CNG", "Benzín"), ["petrol", "cng"]);
check(merge("Hybrid", "PHEV"), ["phev"]);
check(merge("Benzín + LPG", "Diesel"), ["diesel"]);
check(merge("Elektro", "Nafta"), ["diesel"]);
check(merge("Nafta", "Tesla Model 3"), ["ev"]);
check(merge("TDI", "Není diesel, palivo: benzín"), ["petrol"]);
check(merge("Benzín + LPG", "Bez LPG"), ["petrol"]);

const matches = (title, fuel, includeUnknown = false) =>
    car.evaluateSingleAd(listing(title), { fuel, includeUnknown }, [], []);
assert.equal(matches("Není diesel", "diesel", true), false);
assert.equal(matches("16V", "petrol", true), true);
assert.equal(matches("TDI 16V", "petrol"), false);
assert.equal(matches("Benzín + LPG", "petrol"), true);
assert.equal(matches("Benzín + LPG", "lpg"), true);
assert.equal(matches("CNG", "lpg"), false);
assert.equal(matches("CNG", "gas"), true);
assert.equal(matches("LPG", "gas"), true);
for (const fuel of ["hev", "phev", "mhev"]) {
    assert.equal(matches(fuel, "hybrid"), true);
    assert.equal(matches(fuel, fuel), true);
}
assert.equal(matches("PHEV", "hev"), false);
assert.equal(matches("Hybrid", "phev"), false);
assert.equal(car.savedFuel({ fuel: "lpg" }), "gas");
assert.equal(car.savedFuel({ fuel: "lpg", separateFuels: true }), "lpg");
assert.equal(car.savedFuel({ fuel: "hybrid" }), "hybrid");
assert.equal(car.savedFuel({}), "");
console.log("OK – " + cases.length + " nadpisů, popisy, sloučení paliv a filtry.");
