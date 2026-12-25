const assert = require("node:assert/strict");
const vm = require("node:vm");
const { load, listing } = require("./helpers.cjs");
const car = load("auto.bazos.cz");
const moto = load("motorky.bazos.cz");
for (const [title, offered, model] of [
    ["SEAT Leon Cupra 290", "seat", "Leon"], ["Seat Ibiza Cupra", "seat", "Ibiza"],
    ["Leon Cupra R", "seat", "Leon"], ["Cupra Leon VZ", "cupra", "Leon"],
    ["Seat Ateca FR", "seat", "Ateca"], ["CUPRA Ateca", "cupra", "Ateca"],
    ["Cupra Born", "cupra", "Born"], ["Formentor VZ", "cupra", "Formentor"],
    ["Seat Cupra Formentor", "cupra", "Formentor"], ["Ibiza Cupra", "seat", "Ibiza"],
    ["Vyměním Seat Leon za Cupra Born", "seat", "Leon"]
]) {
    for (const brand of ["seat", "cupra"]) {
        for (const selected of ["", model]) {
            assert.equal(car.evaluateSingleAd(listing(title), { brand, model: selected }, [], []),
                brand === offered, title + " / " + brand + " " + selected);
        }
    }
}
for (const [title, model, expected] of [
    ["Octavia 110kw", "110", false], ["Superb 135 kW", "135", false],
    ["Fabia 110 koní", "110", false], ["Kodiaq 2.0TDI 4×4, 110", "110", false],
    ["Škoda 110 R 46 kW", "110", true], ["Škoda 135", "135", true],
    ["VW T6.1 Multivan", "Transporter", false], ["VW T6.1 Multivan", "Multivan", true],
    ["VW California T6", "Caravelle", false], ["VW California T6", "California", true],
    ["VW T6.1", "Transporter", true]
]) assert.equal(car.modelMatches(car.normalizeText(title), model), expected, title + " / " + model);

for (const app of [car, moto]) {
    const data = vm.runInContext("ACTIVE_DATA", app);
    const missed = [];
    const wrong = [];
    let count = 0;
    for (const { name, models } of Object.values(data)) {
        for (const model of models) {
            const title = name + " " + model;
            const text = app.normalizeText(title);
            count++;
            if (!app.modelMatches(text, model)) missed.push(title);
            for (const other of models) {
                if (other !== model && app.modelMatches(text, other)) wrong.push([title, other]);
            }
        }
    }
    assert.deepEqual(missed, [], "Nerozpoznané názvy z databáze");
    assert.deepEqual(wrong, [], "Záměny modelů stejné značky");
    console.log("OK – " + count + " dvojic pro " + app.window.location.hostname);
}

const examples = [
    ["vw", "LT", "VW LT"],
    ["vw", "LT", "Volkswagen LT35"],
    ["mercedes", "SL", "Mercedes SL"],
    ["mercedes", "ML", "MB ML 320 CDI"],
    ["mercedes", "CL", "Mercedes-Benz CL500"],
    ["mercedes", "Třída E", "Mercedes E 320"],
    ["bmw", "Řada 3", "BMW 320d"],
    ["lexus", "RX", "Lexus RX450h"],
    ["lexus", "IS", "Lexus IS 300h"],
    ["lexus", "IS", "IS300h"],
    ["renault", "Thalia", "Renault Thalie"],
    ["opel", "Insignia", "Prodám Opel Insignii"],
    ["peugeot", "308", "Peugeot 308 r.v. 2008"],
    ["peugeot", "308", "Peugeot 308 2008"],
    ["peugeot", "2008", "Peugeot 2008 1.2 PureTech"],
    ["peugeot", "2008", "Peugeot e-2008, 2021"],
    ["skoda", "Octavia", "Škoda Oktávka, výměna oleje"],
    ["skoda", "Octavia", "Vyměním Octavii za Superb"],
    ["skoda", "Octavia", "Octavia, přidám kola na Superb"],
    ["vw", "LT", "Chevrolet Cruze LT", false],
    ["lexus", "IS", "Lexus RX, this is a car", false],
    ["lexus", "RX", "Mazda RX-8", false],
    ["lexus", "GS", "BMW GS 1200", false],
    ["mercedes", "SL", "Mercedes SLK", false],
    ["mercedes", "CL", "Mercedes CLA", false],
    ["mercedes", "ML", "Mercedes C 220, olej 500 ml", false],
    ["peugeot", "2008", "Peugeot 308 r.v. 2008", false],
    ["peugeot", "2008", "Peugeot 308 2008", false],
    ["peugeot", "2008", "Peugeot 308 model 2008", false],
    ["peugeot", "308", "Peugeot 207, najeto 308 000 km", false],
    ["peugeot", "2008", "Peugeot 207, první registrace 05/2008", false],
    ["peugeot", "2008", "Peugeot 308, rok výroby 2008", false],
    ["skoda", "Octavia", "Superb, výměna za Octavii", false],
    ["skoda", "Octavia", "Fabia, vyměním za Octavia III", false],
    ["skoda", "Octavia", "Kola, pasuje na Škoda Octavia", false],
    ["skoda", "Octavia", "Náhradní díly na Octavia", false],
    ["skoda", "Octavia", "Superb, kompatibilní s Octavia", false],
    ["audi", "A1", "Audi A100", false],
    ["kia", "Soul", "Kia e-Soul", false],
    ["ford", "Ka", "Ford Ka+", false]
];
for (const [brand, model, title, expected = true] of examples) {
    assert.equal(car.evaluateSingleAd(listing(title), { brand, model }, [], []), expected, title + " / " + model);
}
for (const title of ["Yamaha MT-07", "Yamaha MT07", "Yamaha MT 07"]) {
    assert.equal(moto.evaluateSingleAd(listing(title), { brand: "yamaha", model: "MT-07" }, [], []), true);
}
assert.equal(moto.evaluateSingleAd(listing("Yamaha MT-09", "Výměna za MT-07"), { model: "MT-07" }, [], []), false);
assert.equal(moto.analyzeAdText("MT-09, výměna za MT-07").ccm, null);
assert.equal(moto.analyzeAdText("MT-09 r.v. 2019, výměna za MT-07").ccm, 847);

// Spuštění skutečné obsluhy tlačítka se simulovanou navigací, bez požadavků na Bazoš.
function search(app, brand, model, location = {}, prices = {}) {
    let submit;
    app.document.getElementById = id => ({
        reportValidity: () => true,
        addEventListener(event, fn) { if (id === "bss-submit") submit = fn; }
    });
    app.document.querySelector = selector => location[selector];
    app.getFormFilters = () => ({ brand, model, ...prices });
    app.localStorage = app.sessionStorage = { setItem() {} };
    app.URLSearchParams = URLSearchParams;
    app.window.location.href = "";
    app.setupButtons();
    submit();
    return app.window.location.href;
}
assert.equal(search(car, "renault", "Thalia"), "https://auto.bazos.cz/renault/");
assert.equal(search(car, "seat", "Leon"), "https://auto.bazos.cz/seat/");
assert.equal(search(car, "cupra", "Leon"), "https://auto.bazos.cz/?hledat=Cupra");
assert.equal(search(car, "mercedes", "Třída E"), "https://auto.bazos.cz/mercedes/");
assert.match(search(car, "lexus", "IS"), /hledat=Lexus$/);
assert.match(search(moto, "yamaha", "MT-07"), /hledat=Yamaha\+MT-07$/);
assert.match(search(moto, "honda", "CB 500"), /hledat=Honda\+CB\+500$/);
assert.match(search(moto, "jawa", "350"), /hledat=Jawa\+350$/);
assert.match(search(car, "peugeot", "2008"), /hledat=2008$/);
assert.match(search(car, "peugeot", "308"), /hledat=308$/);
const area = { '[name="hlokalita"]': { value: "11000" }, '[name="humkreis"]': { value: "50" } };
assert.equal(search(car, "skoda", "Octavia", area, { priceMax: "200000" }),
    "https://auto.bazos.cz/skoda/?hlokalita=11000&humkreis=50&cenado=200000");
car.window.location.search = "?hlokalita=60200&humkreis=75";
assert.equal(search(car, "ford", "Focus", {}, { priceMin: "50000" }),
    "https://auto.bazos.cz/ford/?hlokalita=60200&humkreis=75&cenaod=50000");
console.log("OK – alternativní názvy, výměny, díly a vyhledávací adresy.");
