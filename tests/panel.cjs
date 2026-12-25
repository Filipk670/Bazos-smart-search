// node tests/panel.cjs [cesta k prohlížeči Edge nebo Chrome]
const { execFileSync } = require("node:child_process");
const { readFileSync, writeFileSync, mkdtempSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const browser = process.argv[2] || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const root = mkdtempSync(join(tmpdir(), "bss-panel-"));

async function testPanel() {
    const el = key => document.getElementById("bss-" + key);
    const check = (condition, name) => { if (!condition) throw Error(name); };
    const edit = (name, value) => {
        el(name).value = value;
        el(name).dispatchEvent(new Event("input", { bubbles: true }));
        el(name).dispatchEvent(new Event("change", { bubbles: true }));
    };
    check(el("count").textContent === "(1)" && el("undo").hidden, "výchozí volby");
    check(!document.querySelector("details").open, "sbalení");
    check(el(IS_MOTO ? "ccm-min" : "fuel"), "pole pro daný web");
    const native = document.querySelector('[name="hlokalita"]');
    check(native.hidden && el("radius").value === "35", "skrytý formulář Bazoše");
    for (const key of ["year", "price"]) {
        check(el(key + "-label").textContent === "Bez omezení", "výchozí rozsah " + key);
        check(!el(key + "-from").value && !el(key + "-to").value, "prázdné meze");
    }
    edit("year-from", "1985");
    edit("price-to", "1 25 000");
    el("submit").click();
    check(el("price-to").validity.patternMismatch && !localStorage.getItem(STORAGE_KEY), "chybné skupiny číslic");
    edit("price-to", "1 250 000");
    edit("price-from", "123\u00a0456");
    edit("year-max", "2020");
    edit("power-min", "35,4");
    const precise = getFormFilters();
    check(precise.priceMin === "123456" && precise.priceMax === "1250000", "přesné ceny po změně roku");
    check(precise.yearMin === 1985 && precise.yearMax === 2020 && precise.powerMin === 35.4, "rok a výkon");
    el("submit").click();
    check(testLocation.searchParams.get("cenaod") === "123456" &&
        testLocation.searchParams.get("cenado") === "1250000", "přesné ceny v URL");
    edit("price-min", "250");
    check(getFormFilters().yearMin === 1985 && getFormFilters().priceMax === "1250000", "nezávislost jezdců");
    edit("year-from", "");
    edit("price-to", "");
    edit("power-min", "");
    restoreSavedFilters();
    check(JSON.stringify(getFormFilters()) === JSON.stringify(precise), "obnovení přesných mezí");
    testLocation.search = "";
    sessionStorage.removeItem(AUTOFETCH_KEY);
    localStorage.removeItem(STORAGE_KEY);
    el("undo").click();
    for (const key of ["year", "price", "power", ...(IS_MOTO ? ["ccm"] : [])]) {
        const slider = key === "year" || key === "price";
        const from = key + (slider ? "-from" : "-min"), to = key + (slider ? "-to" : "-max");
        edit(from, "2020");
        edit(to, "2010");
        el("submit").click();
        check(el(to).validity.customError && !localStorage.getItem(STORAGE_KEY), "obrácené meze " + key);
        edit(to, "2020");
        check(el(to).validity.valid, "shodné meze " + key);
        el("undo").click();
    }
    const sample = IS_SK ? "81109" : "78701";
    const town = IS_SK ? "Bratislava" : "Šumperk";
    window.fetch = async (url, opts) => ({
        ok: url === "/suggestpsc.php" && opts.body.get("qnaspsc") === town.slice(0, 3),
        text: async () => '<table><tr><td>Inzeráty v okolí</td><td>' + sample + ' - <b>' + town + '</b> - ' + town +
            '</td><td>' + sample + ' - ' + town + ' - ' + town + '</td><td>' + sample + ' - Jiná obec - ' + town + '</td></tr></table>'
    });
    el("place").click();
    edit("city", town.slice(0, 3));
    await new Promise(resolve => setTimeout(resolve, 400));
    check(el("places").childElementCount === 2 && el("places").lastElementChild.textContent.includes("Jiná obec"),
        "odstranění duplicit při zachování různých obcí se stejným PSČ");
    el("places").firstElementChild.click();
    check(el("place").value.replace(" ", "") === sample, "město na PSČ");
    el("undo").click();
    let locate, deny;
    Object.defineProperty(navigator, "geolocation", { value: {
        getCurrentPosition(ok, fail) { locate = ok; deny = fail; }
    } });
    el("place").focus();
    check(!locate && el("gps-popup").matches(":popover-open"), "nabídka bez žádosti o polohu");
    el("gps").click();
    deny({ code: 1 });
    check(!el("place").value && el("gps-status").textContent.includes("nebyla"), "zamítnutí");
    el("place").click();
    el("gps").click();
    locate({ coords: { latitude: 50.0902, longitude: 14.4169, accuracy: 10 } });
    check(el("place").value === "110 00", "GPS Praha");
    edit("radius", "25");
    el("show-map").click();
    check(el("map-popup").matches(":popover-open") && el("map").querySelector("img"), "mapa");
    check(el("map-title").textContent.includes("25 km"), "poloměr");
    const view = radiusMapView(50, 14, 25, 300);
    check(view.radius > 64 && view.radius <= 129, "měřítko mapy");
    check(radiusMapView(50, 14, 50, 300).zoom === view.zoom - 1, "změna okruhu");
    check(nearestPostalCode(48.2, 16.37) === null, "mimo Česko a Slovensko");
    check(nearestPostalCode(48.1504, 17.09) === "81101", "Bratislava");
    check(postalCenter("04001")[1] > 21, "Košice");
    el("close-map").click();
    el("place").click();
    el("gps").click();
    locate({ coords: { latitude: 48.7389, longitude: 21.2434, accuracy: 10 } });
    check(el("place").value === "040 01", "GPS Košice zachová úvodní nulu");
    el("show-map").click();
    check(!el("map").hidden && el("map-title").textContent.includes("040 01"), "mapa Slovenska");
    el("close-map").click();
    el("place").click();
    el("gps").click();
    edit("place", "99999");
    locate({ coords: { latitude: 50.0902, longitude: 14.4169, accuracy: 10 } });
    check(el("place").value === "99999", "ruční změna při čekání na GPS");
    el("show-map").click();
    check(el("map").hidden && !el("map").querySelector("img"), "neznámé PSČ");
    el("close-map").click();
    el("undo").click();
    edit("power-min", "67");
    edit("keywords-in", "<b>ABS</b>");
    check(!el("undo").hidden && el("count").textContent === "(2)", "rozepsané volby");
    check(!el("applied").textContent.includes("ABS"), "oddělené aktivní volby");
    el("undo").click();
    check(!el("power-min").value && el("undo").hidden, "vrácení změn");
    edit("keywords-in", "<b>ABS</b>");
    el("submit").click();
    check(el("applied").textContent.includes("<b>ABS</b>") && !el("applied").querySelector("b"), "text štítku");
    check(activeSearch.filters.keywordsIn && el("undo").hidden, "použití");
    edit("power-min", "55");
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    check(!el("undo").hidden && activeSearch.filters.powerMin === null, "návrat z detailu s rozepsanou změnou");
    el("undo").click();
    el("applied").lastElementChild.click();
    check(!activeSearch.filters.keywordsIn && activeSearch.filters.hideParts, "odebrání štítku");
    check(el("precision").value === "balanced", "výchozí přesnost");
    const ads = ["90 kW", "Bez údajů", "30 kW"].map(text => {
        const ad = document.createElement("div");
        ad.className = "inzeraty inzeratyflex";
        ad.innerHTML = '<div class="nadpis"></div><div class="popis"></div>';
        ad.firstChild.textContent = text;
        document.body.append(ad);
        return ad;
    });
    const filters = { precision: "balanced", powerMin: 60 };
    ads.forEach(ad => evaluateSingleAd(ad, filters, [], []));
    updateStatusText();
    const summary = el("counts").textContent;
    check(summary === "Potvrzené shody (1) · K ověření (1) · Skryté (1)", "počty");
    check(ads[1].style.display === "none" && ads[2].style.display === "none", "oddělení nabídek");
    el("review").click();
    el("reveal").click();
    check(ads.every(ad => !ad.style.display) && ads[2].querySelector(".bss-result-hidden"), "dočasný náhled");
    check(el("counts").textContent === summary, "náhled nemění počty");
    el("review").click();
    el("reveal").click();
    applyDetail({ ad: ads[1], listStats: ads[1]._bssStats }, { title: "Vozidlo", text: "Výkon 85 kW" });
    evaluateSingleAd(ads[1], filters, [], []);
    updateStatusText();
    check(el("counts").textContent.startsWith("Potvrzené shody (2) · K ověření (0)"), "přepočet po detailu");
    const badge = ads[1].querySelector("button.bss-tag-power");
    badge.click();
    check(/Detail.*jistota.*85 kW/s.test(ads[1].querySelector(".bss-evidence").textContent), "zdroj a jistota");
    badge.click();
    check(!ads[1].querySelector(".bss-evidence"), "zavření vysvětlení");
    ads.forEach(ad => ad.remove());
    edit("brand", IS_MOTO ? "yamaha" : "skoda");
    edit("place", IS_SK ? "040 01" : "110 00");
    edit("radius", "50");
    el("submit").click();
    check(testLocation.href.includes(IS_SK ? "hlokalita=04001&humkreis=50" : "hlokalita=11000&humkreis=50"), "lokalita");
    const next = readPagination({
        querySelector: () => ({
            querySelector: () => ({ textContent: "1" }),
            querySelectorAll: () => [{ textContent: IS_SK ? "Ďalšia" : "Další", getAttribute: () => "/40/?humkreis=25" }]
        })
    }, testLocation.href);
    check(new URL(next.url).searchParams.get("hlokalita") === testLocation.searchParams.get("hlokalita")
        && next.url.includes("humkreis=50"), "lokalita na další stránce");
    el("country").click();
    check(!el("place").value && el("radius").disabled, "celá země");
    el("place").click();
    el("last-place").click();
    check(el("radius").value === "50" && el("place").value, "obnovení lokality");
    edit("brand", IS_MOTO ? "honda" : "ford");
    el("submit").click();
    check(testLocation.searchParams.get("humkreis") === "50" && testLocation.searchParams.has("hlokalita"), "změna značky");
    el("country").click();
    el("submit").click();
    check(!testLocation.searchParams.has("hlokalita") && !testLocation.searchParams.has("humkreis"), "hledání bez omezení");
    edit("brand", IS_MOTO ? "yamaha" : "skoda");
    el("submit").click();
    testLocation.pathname = IS_MOTO ? "/" : "/skoda/40/";
    edit("brand", "");
    restoreSavedFilters();
    check(el("brand").value === (IS_MOTO ? "yamaha" : "skoda"), "obnovení výpisu");
    testLocation.pathname = IS_MOTO ? "/skutry/" : "/ford/";
    edit("brand", "");
    restoreSavedFilters();
    check(!el("brand").value, "jiná kategorie");
    el("reset").click();
    check(!localStorage.getItem(STORAGE_KEY) && testLocation.href === searchOrigin(IS_SK) + "/", "reset");
    edit("place", IS_SK ? "11000" : "811 09");
    edit("radius", "20");
    edit("price-to", IS_SK ? "36800" : "920000");
    edit("power-min", "67");
    check(!el("rate-wrap") && el("price-label").textContent.includes(IS_SK ? "Kč" : "€"), "měna cílového webu");
    el("submit").click();
    check(testLocation.origin === searchOrigin(!IS_SK), "přechod mezi zeměmi");
    check(testLocation.searchParams.get("hlokalita") === (IS_SK ? "11000" : "81109"), "PSČ");
    check(testLocation.searchParams.get("humkreis") === "20", "okruh");
    check(testLocation.searchParams.get("cenado") === (IS_SK ? "36800" : "920000"), "cena");
    check(JSON.parse(decodeURIComponent(testLocation.hash.slice(5))).powerMin === 67, "přenos výkonu");
    edit("power-min", "");
    history.replaceState = () => { testLocation.hash = ""; };
    restoreTransferredSearch();
    check(el("power-min").value === "67" && !testLocation.hash, "obnovení výkonu");
    check(el("price-to").value === testLocation.searchParams.get("cenado"), "obnovení ceny");
}

for (const host of ["auto.bazos.cz", "motorky.bazos.cz", "auto.bazos.sk", "motocykle.bazos.sk"]) {
    const page = join(root, host + ".html");
    const source = readFileSync("content.js", "utf8").replaceAll("window.location", "testLocation");
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="img-src 'none'"><style>${readFileSync("style.css")}</style>
        <input hidden name="hlokalita"><input hidden name="humkreis" value="35">
        <div class="listainzerat inzeratyflex"></div><output></output>
        <script>const testLocation = new URL("https://${host}/");
        // Lokální stránky v dočasném profilu sdílejí úložiště na rozdíl od čtyř domén.
        localStorage.clear();
        sessionStorage.clear();
        window.onerror = message => document.querySelector("output").textContent = message;</script>
        <script>${readFileSync("data.js")}</script><script>${readFileSync("postal-cz.js")}</script>
        <script>${readFileSync("postal-sk.js")}</script><script>${readFileSync("location.js")}</script><script>${source}</script>
        <script>(${testPanel})().then(() => document.querySelector("output").textContent = "OK",
          e => document.querySelector("output").textContent = e.message);</script>`);
    const html = execFileSync(browser, ["--headless", "--no-first-run", "--disable-background-networking",
        "--user-data-dir=" + join(root, "profile"), "--virtual-time-budget=1500", "--dump-dom", pathToFileURL(page).href],
        { windowsHide: true, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "ignore"] });
    assert.equal(html.match(/<output>(.*?)<\/output>/)?.[1], "OK", host);
    console.log("OK – panel " + host);
}
