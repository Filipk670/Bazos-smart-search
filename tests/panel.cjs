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
    const advancedFilters = document.querySelector(".bss-advanced");
    check(advancedFilters.contains(el("power-min")) === IS_MOTO, "umístění výkonu");
    if (IS_MOTO) check(advancedFilters.contains(el("ccm-max")), "objem v pokročilých filtrech");
    for (const id of ["brand", "model", "year-from", "price-to", "km-max"]) {
        check(!advancedFilters.contains(el(id)) && el(id).getClientRects().length, "základní filtr " + id);
    }
    const native = document.querySelector('[name="hlokalita"]');
    check(native.hidden && el("radius").value === "35", "skrytý formulář Bazoše");
    const key = (input, key) => input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    const lookup = el("lookup");
    check(lookup, "hledání značky a modelu");
    lookup.focus();
    check(getComputedStyle(lookup).outlineStyle !== "none", "viditelný fokus");
    const luminance = color => color.match(/\d+/g).slice(0, 3).reduce((sum, channel, index) => {
        const c = channel / 255;
        const linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        return sum + linear * [0.2126, 0.7152, 0.0722][index];
    }, 0);
    for (const id of ["submit", "status", "year-label", "price-label", "lookup"]) {
        const style = getComputedStyle(el(id));
        const foreground = luminance(style.color);
        const background = style.backgroundColor === "rgba(0, 0, 0, 0)" ? 1 : luminance(style.backgroundColor);
        check((Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05) >= 4.5,
            "kontrast " + id);
    }
    for (const [query, brand, model] of IS_MOTO ? [["mt07", "yamaha", "MT-07"], ["yamaha", "yamaha", ""]]
        : [["oct", "skoda", "Octavia"], ["320d", "bmw", "Řada 3"], ["skoda", "skoda", ""]]) {
        edit("lookup", query);
        key(lookup, "ArrowDown");
        check(lookup.getAttribute("aria-activedescendant"), "aktivní nabídka " + query);
        key(lookup, "Enter");
        check(el("brand").value === brand && el("model").value === model, "výběr " + query);
    }
    if (!IS_MOTO) {
        for (const brand of ["seat", "cupra"]) {
            edit("lookup", brand + " leon");
            check(el("lookup-list").children.length === 1, "jednoznačná značka " + brand);
            const name = brand === "seat" ? "Seat" : "Cupra";
            check(el("lookup-list").firstElementChild.textContent === name + " Leon", "název v našeptávači " + name);
            key(lookup, "Enter");
            check(el("brand").selectedOptions[0].textContent === name, "název v nabídce " + name);
            check(el("brand").value === brand && el("model").value === "Leon", brand + " Leon");
            const models = Array.from(el("model").options, option => option.value);
            check(models.includes("Ateca") && models.includes("Ibiza") === (brand === "seat"), "modely " + brand);
            for (const model of ["Born", "Formentor", "Tavascan", "Terramar", "Raval"]) {
                check(models.includes(model) === (brand === "cupra"), brand + " / " + model);
            }
        }
        for (const model of ["Cupra Born", "Formentor"]) {
            fillFilterForm({ ...getFormFilters(), brand: "seat", model });
            check(el("brand").value === "cupra" && el("model").value === model.replace("Cupra ", ""), "starý filtr " + model);
        }
    }
    edit("lookup", IS_MOTO ? "Yamaha MT 07" : "BMW 320d");
    el("lookup-list").firstElementChild.click();
    check(el("model").value === (IS_MOTO ? "MT-07" : "Řada 3"), "výběr kliknutím");
    edit("lookup", "zzzzzz");
    check(el("lookup-list").hidden, "žádná shoda");
    edit("lookup", "bmw");
    key(lookup, "Escape");
    check(!lookup.value && el("lookup-list").hidden, "zrušení hledání");
    const km = el("km-max");
    km.focus();
    key(km, "ArrowDown");
    key(km, "ArrowDown");
    key(km, "Enter");
    const firstMileage = IS_MOTO ? 1000 : 25000;
    check(getFormFilters().kmMax === firstMileage && el("km-list").hidden, "předvolba nájezdu");
    check(el("km-list").lastElementChild.dataset.value === (IS_MOTO ? "75000" : "300000"), "nejvyšší předvolba");
    key(km, "ArrowUp");
    key(km, "Escape");
    check(el("km-list").hidden && getFormFilters().kmMax === firstMileage, "zrušení předvolby");
    key(km, "ArrowDown");
    check(key(km, "Tab") && el("km-list").hidden, "Tab nezachytí nabídka");
    el("undo").click();
    for (const input of document.querySelectorAll(".bss-range input, .bss-dual-slider input")) {
        check(input.getAttribute("aria-label"), "popisek " + input.id);
    }
    const panel = el("panel");
    const footer = el("load-more-wrap");
    check(footer && !panel.contains(el("progress")) && footer.contains(el("pause")) && footer.contains(el("status")), "průběh dole");
    if (IS_SK) check(!el("load-more-btn"), "bez stránkování");
    else check(!document.querySelector(".strankovani") && el("load-more-btn").textContent === "Načíst další", "nahrazení původního stránkování");
    if (IS_SK) {
        const advanced = panel.querySelector("details");
        advanced.open = true;
        check(innerWidth <= 560 && panel.scrollWidth <= panel.clientWidth, "šířka panelu " + innerWidth);
        advanced.open = false;
    }
    const ceiling = IS_SK ? 40000 : IS_MOTO ? 500000 : 1000000;
    check(sliderToPrice(1000) === ceiling && priceToSlider(ceiling) === 1000, "strop ceny");
    for (let i = 0; i <= 1000; i++) {
        const price = sliderToPrice(i);
        check(price <= ceiling && sliderToPrice(priceToSlider(price)) === price, "převod ceny " + i);
    }
    if (IS_MOTO && !IS_SK) {
        edit("price-max", "900");
        check(getFormFilters().priceMax === "450000", "cena motorky");
        edit("price-max", "1000");
        check(getFormFilters().priceMax === "500000", "horní mez motorky");
        edit("price-to", "");
    }
    key(el("price-min"), "ArrowRight");
    check(el("price-from").value === (IS_SK ? "200" : "5000"), "první krok ceny šipkou");
    key(el("price-min"), "ArrowLeft");
    check(el("price-min").getAttribute("aria-valuetext") === "Bez omezení", "návrat na začátek ceny");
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
    check(el("count").textContent === (IS_MOTO ? "(2)" : "(1)"), "počet pokročilých filtrů");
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
    localStorage.removeItem(STORAGE_KEY);
    el("undo").click();
    for (const key of ["year", "price", "power", ...(IS_MOTO ? ["ccm"] : [])]) {
        const slider = key === "year" || key === "price";
        const from = key + (slider ? "-from" : "-min"), to = key + (slider ? "-to" : "-max");
        edit(from, "2020");
        edit(to, "2010");
        advancedFilters.open = false;
        el("submit").click();
        if (IS_MOTO && !slider) check(advancedFilters.open, "rozbalení chybného pole " + key);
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
    check(!el("undo").hidden && el("count").textContent === (IS_MOTO ? "(3)" : "(2)"), "rozepsané volby");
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
    activeSearch.batch.add(ads[1]);
    ads.forEach(ad => evaluateSingleAd(ad, filters, [], []));
    updateStatusText();
    check(el("progress").textContent.includes("Žádné nové shody"), "zatím bez nové shody");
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
    check(el("status").textContent.includes("Shody 2 (+1)") && !el("progress").textContent.includes("Žádné nové shody"), "nová shoda po detailu");
    const badge = ads[1].querySelector("button.bss-tag-power");
    badge.click();
    check(/Detail.*jistota.*85 kW/s.test(ads[1].querySelector(".bss-evidence").textContent), "zdroj a jistota");
    badge.click();
    check(!ads[1].querySelector(".bss-evidence"), "zavření vysvětlení");
    ads.forEach(ad => ad.remove());
    const savedFetch = fetchDetailText, savedSleep = sleep;
    sleep = async () => {};
    for (const ad of ads.slice(0, 2)) {
        ad.innerHTML = '<h2 class="nadpis"><a href="/inzerat/1/test.php">Test</a></h2>';
        document.body.append(ad);
        delete ad._bssStats;
        delete ad._bssDetail;
        delete ad.dataset.bssDetail;
    }
    let release;
    fetchDetailText = () => new Promise(resolve => { release = resolve; });
    const pending = enrichAdsFromDetails(startSearch(filters));
    check(el("progress").textContent.includes("Detaily 0/2 · Čeká 1") && !el("pause").hidden, "fronta detailů");
    check(footer.scrollWidth <= footer.clientWidth, "šířka ovládání");
    el("pause").click();
    check(el("pause").textContent === "Pokračovat" && el("progress").textContent.includes("Čeká 2"), "zastavení detailů");
    fetchDetailText = async () => ({ title: "Test", text: "85 kW" });
    el("pause").click();
    release({ title: "Starý", text: "15 kW" });
    await pending;
    await new Promise(resolve => setTimeout(resolve, 0));
    check(el("progress").textContent.includes("Detaily 2/2") && !el("progress").textContent.includes("Čeká") && el("pause").hidden, "dokončení detailů");
    check(el("status").textContent.includes("Shody 2") && el("status").textContent.includes("Prohledáno 2"), "souhrn dole");
    check(ads[0]._bssStats.powerKw === 85, "opožděná odpověď");
    fetchDetailText = savedFetch;
    sleep = savedSleep;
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
    if (!IS_SK) {
        testLocation.href = searchOrigin(IS_SK) + "/";
        fillFilterForm({ hideParts: false });
        const row = id => '<div class="inzeraty inzeratyflex"><h2 class="nadpis"><a href="/inzerat/' +
            id + '/test.php">Vozidlo ' + id + '</a></h2></div>';
        footer.insertAdjacentHTML("beforebegin", row(1));
        sleep = async () => {};
        const requests = [];
        window.fetch = async url => {
            requests.push(url);
            return { ok: true, text: async () => Array.from({ length: 29 }, (_, i) => row(i + 2)).join("") +
                '<div class="strankovani"><b class="cisla">2</b><a href="/80/">3</a></div>' };
        };
        await processCurrentPageAds();
        check(requests.length === 1 && requests[0].endsWith("/40/"), "odkaz po nahrazení stránkování");
        check(activeSearch.visibleCount === 30 && !el("load-more-btn").hidden, "30 výsledků a ruční pokračování");
    }
}

for (const host of ["auto.bazos.cz", "motorky.bazos.cz", "auto.bazos.sk", "motocykle.bazos.sk"]) {
    const page = join(root, host + ".html");
    const source = readFileSync("content.js", "utf8").replaceAll("window.location", "testLocation");
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="img-src 'none'"><style>${readFileSync("style.css")}</style>
        <input hidden name="hlokalita"><input hidden name="humkreis" value="35">
        <div class="listainzerat inzeratyflex"></div>
        ${host.endsWith(".cz") ? '<div class="strankovani">Stránka: <b class="cisla">1</b><a href="/40/">2</a></div>' : ''}<output></output>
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
        host.endsWith(".sk") ? "--window-size=420,900" : "--window-size=1320,900",
        "--user-data-dir=" + join(root, "profile"), "--virtual-time-budget=1500", "--dump-dom", pathToFileURL(page).href],
        { windowsHide: true, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "ignore"] });
    assert.equal(html.match(/<output>(.*?)<\/output>/)?.[1], "OK", host);
    console.log("OK – panel " + host);
}
