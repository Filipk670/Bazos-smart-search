// Z kořene repozitáře: node tests/quality.cjs
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { listing } = require("./helpers.cjs");

const baseline = "5a6ddbb3f47f39b26eb03784a7462bdbdacd7c4f";
function loadVersion(revision) {
    const read = path => revision
        ? execFileSync("git", ["show", revision + ":" + path], { encoding: "utf8" })
        : readFileSync(path, "utf8");
    const source = read("data.js") + "\n" + read("content.js").replace(/initSmartSearch\(\);\s*$/, "");
    const sites = {};
    for (const [site, hostname] of Object.entries({ auto: "auto.bazos.cz", moto: "motorky.bazos.cz" })) {
        const app = vm.createContext({ window: { location: { hostname } }, document: {} });
        vm.runInContext(source, app);
        app.renderBadges = () => {};
        app.brands = vm.runInContext("ACTIVE_DATA", app);
        sites[site] = app;
    }
    return sites;
}

const seen = new Set();
function samples(split) {
    const rows = readFileSync("tests/fixtures/quality-" + split + ".jsonl", "utf8").trim().split(/\r?\n/).map(JSON.parse);
    for (const row of rows) {
        const key = row.title.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 23);
        assert.ok(key && !seen.has(key), "Duplicitní nadpis: " + row.title);
        seen.add(key);
        assert.ok(["auto", "moto"].includes(row.site));
        assert.ok(["car", "motorcycle", "part", "wanted"].includes(row.category));
        assert.equal(row.show, ["car", "motorcycle"].includes(row.category));
        assert.equal(typeof row.description, "string");
        for (const field of ["power", "km", "year"]) assert.ok(row[field] === null || Number.isFinite(row[field]));
    }
    return rows;
}

function measure(rows, sites) {
    const counts = {};
    function count(label, success) {
        const entry = counts[label] ??= [0, 0];
        entry[0] += Number(success);
        entry[1]++;
    }
    function field(name, actual, expected) {
        count(name + " – neurčeno", actual == null);
        if (actual != null) count(name + " – správně z určených", actual === expected);
        if (expected != null) count(name + " – správně ze známých", actual === expected);
    }
    for (const row of rows) {
        const app = sites[row.site];
        const text = row.title + " " + row.description;
        const ad = listing(row.title, row.description);
        const stats = ad._bssStats = app.analyzeAdText(text, row.title);
        const visible = app.evaluateSingleAd(ad, { hideParts: true }, [], []);
        if (stats.classification) {
            const kind = stats.classification.kind;
            count("Neurčená kategorie", kind === "unknown");
            if (kind !== "unknown") count("Kategorie – správně z určených",
                kind === (row.show ? "vehicle" : row.category));
            if (kind === "part") count("Díly – správně z určených", row.category === "part");
        }
        count("Správné rozhodnutí filtru", visible === row.show);
        if (!visible) count("Díly a poptávky mezi skrytými", !row.show);
        if (visible) count("Vozidla mezi zobrazenými", row.show);
        if (!row.show) {
            count(row.category === "part" ? "Skryté díly" : "Skryté poptávky", !visible);
            continue;
        }
        count("Nalezená vozidla", visible);
        count("Chybně skrytá vozidla", !visible);
        count(row.site === "auto" ? "Chybně skrytá auta" : "Chybně skryté motorky", !visible);
        const powerMin = row.site === "auto" ? 80 : 35;
        if (row.power >= powerMin) {
            count("Nalezená vozidla s limitem výkonu", app.evaluateSingleAd(ad, { hideParts: true, powerMin }, [], []));
        }
        // Značka je ve formuláři známá. Nepoužíváme očekávaný model jako dotaz.
        const models = app.brands[row.brand]?.models ?? [];
        const normalized = app.normalizeText(text);
        const hits = models.filter(model => app.modelMatches(normalized, model));
        field("Model", hits.length ? hits.join("+") : null, row.model);
        count("Model v nabídce filtrů", models.includes(row.model));
        field("Výkon", stats.powerKw, row.power);
        field("Rok", stats.year, row.year);
        field("Nájezd", stats.mileageKm, row.km);
        if (row.site === "auto") field("Palivo", stats.detectedFuels.join("+") || null, row.fuel);
    }
    return counts;
}

const dev = samples("dev");
const control = samples("control");
assert.ok(control.length >= 500);
const before = loadVersion(baseline);
const previous = loadVersion("5dc5b11");
const after = loadVersion();
const format = ([n, total] = [0, 0]) => total ? n + "/" + total + " (" + (100 * n / total).toFixed(1).replace(".", ",") + " %)" : "—";
for (const [name, rows] of [["Kontrolní", control], ["Ladicí", dev]]) {
    const a = measure(rows, before);
    const p = measure(rows, previous);
    const b = measure(rows, after);
    console.log("## " + name + " vzorek (" + rows.length + ")\n");
    console.log("| Ukazatel | 0.7.0 | Před úpravou (5dc5b11) | Po úpravě |\n|---|---:|---:|---:|");
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort((x, y) => x.localeCompare(y, "cs"));
    for (const key of keys) {
        console.log("| " + key + " | " + format(a[key]) + " | " + format(p[key]) + " | " + format(b[key]) + " |");
    }
    console.log("");
}
