// Bazoš Smart Search – content script

const IS_SK = window.location.hostname.endsWith(".sk");
const IS_MOTO = ["motorky.bazos.cz", "motocykle.bazos.sk"].includes(window.location.hostname);
const PRICE_UNIT = IS_SK ? "€" : "Kč";
const ACTIVE_DATA = IS_MOTO ? MOTO_DATA : CAR_DATA;
const STORAGE_KEY = IS_MOTO ? "bss_moto_filters" : "bss_car_filters";
const LOCATION_KEY = STORAGE_KEY + "_location";

const APP_VERSION = globalThis.chrome?.runtime?.getManifest?.().version;
const MIN_YEAR = 1970;
const SLIDER_MIN_YEAR = 1999;
const MAX_YEAR = new Date().getFullYear();
const MAX_PRICE = IS_SK ? 40000 : IS_MOTO ? 500000 : 1000000;
const MILEAGE_PRESETS = IS_MOTO
    ? [1000, 3000, 5000, 10000, 15000, 20000, 30000, 50000, 75000]
    : [25000, 50000, 100000, 150000, 200000, 250000, 300000];
const REQUEST_DELAY_MS = 800; // pauza mezi načítáním stránek, aby to nepůsobilo jako scraping
const AUTO_FETCH_THRESHOLD = 30;
const MAX_PAGES_PER_SCAN = 12;

let paginationState = null;
const visitedPages = new Set();
let activeSearch;
let searchId = 0;
const PAUSE_KEY = "bss_requests_paused_until";
let pausedUntil = 0;
let noMorePages = false;
const seenAdUrls = new Set();

// Cesty značek, které Bazoš nabízí přímo v levém menu (ověřeno na stránce).
// U ostatních značek hledáme přes hlavní vyhledávání na "/" s názvem značky.
const BAZOS_MENU_PATHS = new Set([
    "/alfa/", "/audi/", "/bmw/", "/citroen/", "/dacia/", "/fiat/", "/ford/", "/honda/", "/hyundai/", "/chevrolet/",
    "/kia/", "/mazda/", "/mercedes/", "/mitsubishi/", "/nissan/", "/opel/", "/peugeot/", "/renault/", "/seat/",
    "/suzuki/", "/skoda/", "/toyota/", "/volkswagen/", "/volvo/",
]);

function sleep(ms, signal) {
    return new Promise(resolve => {
        if (signal.aborted) return resolve();
        const cancel = () => { clearTimeout(timer); resolve(); };
        signal.addEventListener("abort", cancel, { once: true });
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", cancel);
            resolve();
        }, ms);
    });
}

function startSearch(filters) {
    if (activeSearch?.wakeTimer) clearTimeout(activeSearch.wakeTimer);
    activeSearch?.controller.abort();

    activeSearch = {
        id: ++searchId, filters: Object.freeze({ ...filters }), controller: new AbortController(),
        queue: [], skipped: new Set(), loadingPages: false, loadingDetails: false,
        stopped: false, scan: null, pages: 0, details: 0, currentJob: null,
        pageMessage: noMorePages ? "Konec stránek" : "", batch: new Set(), added: 0,
        initialLoad: false, visibleCount: 0
    };
    return activeSearch;
}

function interruptLoading(search) {
    search.controller.abort();
    if (search.currentJob) search.queue.unshift(search.currentJob);
    search.currentJob = null;
    search.loadingPages = search.loadingDetails = false;
}

function stopLoading() {
    const search = activeSearch;
    if (!search || search.stopped || !(search.loadingPages || search.loadingDetails)) return;
    search.stopped = true;
    interruptLoading(search);

    updateStatusText();
}

function resumeLoading() {
    const search = activeSearch;
    if (!search?.stopped || Date.now() < pausedUntil) return;
    // Staré požadavky si ponechají původní zrušený signál.
    search.controller = new AbortController();
    search.stopped = false;

    if (search.scan) return fetchUntilMatchesFound();
    return enrichAdsFromDetails(search);
}

function updateLoadingProgress(search) {
    const progress = document.getElementById("bss-progress");
    if (!progress || !search || search !== activeSearch) return;
    const busy = search.loadingPages || search.currentJob || (search.loadingDetails && search.queue.length);
    const button = document.getElementById("bss-pause");
    button.hidden = !busy && !search.stopped;
    button.textContent = search.stopped ? "Pokračovat" : "Zastavit";
    const limited = Date.now() < pausedUntil;
    button.disabled = limited;
    const more = document.getElementById("bss-load-more-btn");
    if (more) {
        more.hidden = !!(search.loadingPages || search.stopped || noMorePages || search.blocked);
        more.disabled = more.hidden || limited;
        more.textContent = search.retry ? "Zkusit znovu" : "Načíst další";
    }
    if (limited && !search.wakeTimer && progress.ownerDocument) {
        search.wakeTimer = setTimeout(() => {
            search.wakeTimer = null;
            if (activeSearch === search) updateStatusText();
        }, Math.min(pausedUntil - Date.now() + 50, 2147483647));
    }
    const parts = [];
    if (limited) parts.push("Limit Bazoše do " + new Date(pausedUntil).toLocaleTimeString("cs-CZ"));
    else if (search.stopped) parts.push("Zastaveno");
    else if (search.loadingPages) parts.push("Načítám stránku " + paginationState.number);
    if (!limited && search.pageMessage) parts.push(search.pageMessage);
    else if (!limited && !search.scan && search.batch.size && !search.added) parts.push("Žádné nové shody");
    const waiting = search.queue.length;
    const total = search.details + waiting + Number(!!search.currentJob);
    if (total) parts.push("Detaily " + search.details + "/" + total);
    if (waiting) parts.push("Čeká " + waiting);
    if (search.skipped.size) parts.push("Chyby detailů " + search.skipped.size);
    progress.textContent = parts.join(" · ");
}

function pauseRequests(response) {
    const header = response?.headers?.get("Retry-After");
    const deadline = header && !isNaN(Number(header)) ? Date.now() + Number(header) * 1000 : Date.parse(header);
    pausedUntil = Math.max(pausedUntil, Date.now() + 60000, deadline || 0);
    try { sessionStorage.setItem(PAUSE_KEY, String(pausedUntil)); } catch {}
    updateStatusText();
}

// Text viditelného obsahu bez <script>, <style>, <noscript> a <template> (jinak by se do textu dostala čísla z kódu stránky)
function visibleTextOf(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll("script, style, noscript, template, nav, form, [hidden], .velikost, .ztop, .paction, .teldetail, .listadvlevo, .listadvpravo, .inzeraty, .inzeratycena, .bss-ad-badges").forEach(node => node.remove());
    clone.querySelectorAll("br").forEach(node => node.replaceWith(" "));
    clone.querySelectorAll("p, div, li").forEach(node => node.after(" "));
    return clone.textContent.replace(/\s+/g, " ").trim();
}

// Inzeráty načtené z jiné stránky odstraníme skripty a událostmi (onclick…) před vložením do stránky
function sanitizeAdNode(node) {
    node.querySelectorAll("script, iframe, object, embed, link, meta, base").forEach((el) => el.remove());
    node.querySelectorAll("*").forEach((el) => {
        for (const attr of [...el.attributes]) {
            const isUrlAttr = attr.name === "href" || attr.name === "src";
            if (attr.name.startsWith("on") || (isUrlAttr && /^\s*javascript:/i.test(attr.value))) {
                el.removeAttribute(attr.name);
            }
        }
    });
    return node;
}

function normalizeText(str) {
    return str
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "");
}

// Čárka odděluje výrazy pouze mimo uvozovky. Uvozovky zároveň vypínají
// rozšíření o synonyma pro konkrétní výraz.
function parseKeywords(str = "") {
    const parts = str.replace(/[„“”]/g, '"').match(/(?:"[^"]*"|[^,"])+/g) ?? [];
    return parts.map(part => normalizeText(part.trim()).replace(/\s+/g, " "))
        .filter(part => part && part !== '""' && part !== '" "');
}

const KEYWORD_GROUPS = [
    ["tazne zarizeni", "tazne", "koule", "tazny hak", "taznym zarizenim", "tazneho zarizeni"],
    ["automaticka prevodovka", "automat", "automatickou prevodovkou", "automatickou prevodovku"],
    ["4x4", "4×4", "4 x 4", "awd", "4wd", "pohon vsech kol", "quattro", "4motion"],
    ["klimatizace", "klimatizaci", "klima", "climatronic", "a/c"]
];

function keywordAlternatives(term) {
    const group = KEYWORD_GROUPS.find(words => words.includes(term));
    if (!group) return [term];
    // Obecný dotaz zahrnuje konkrétní převodovky. Požadavek na DSG nesplní CVT.
    if (group.includes("automat")) return [...group, "dsg", "cvt", "tiptronic", "s tronic"];
    return group;
}

function isNegatedKeyword(text, start, end) {
    // Omezíme dosah záporu na blízké okolí ve stejné větě.
    const before = text.slice(Math.max(0, start - 80), start);
    const after = text.slice(end, end + 45);
    const denial = /\b(?:bez|nema|nemam|nemame|neni|nejsou|nebyl[aoiy]?|chybi|nikoliv?|ne|nefunkcni|zadn[eyai]|postrada)(?:\s+(?:ani|to|nikdy|vubec|zadn[eyai]|funkcni(?:ho)?|automaticke|manualni|dvouzonove))?\s*$/;
    if (denial.test(before)) return true;
    if (/\b(?:bez|nema|chybi)\s+\w+(?:\s+(?:ani|a|nebo)\s+\w+)*\s+(?:ani|a|nebo)\s+$/u.test(before)) return true;
    return /^\s*[:=–-]?\s*(?:ne|nema|neni(?!\s+problem)|chybi|nefunguje|(?:je\s+)?nefunkcni|nebyl[aoiy]?|mimo provoz)\b/.test(after);
}

function findKeyword(text, term, synonyms) {
    const quoted = /^"(.+)"$/.exec(term);
    const phrases = quoted ? [quoted[1].trim()] : synonyms ? keywordAlternatives(term) : [term];
    const pattern = phrases.map(phrase => phrase.split(" ").map(escapeRegex).join("\\s+")).join("|");
    const re = new RegExp("(?<![\\p{L}\\p{N}])(?:" + pattern + ")(?![\\p{L}\\p{N}])", "gu");
    for (const hit of text.matchAll(re)) {
        if (!isNegatedKeyword(text, hit.index, hit.index + hit[0].length)) return hit;
    }
    return null;
}

function checkKeywords(text, filters, required = parseKeywords(filters.keywordsIn), excluded = parseKeywords(filters.keywordsOut)) {
    const hits = new Map();
    for (const term of [...required, ...excluded]) {
        const hit = findKeyword(text, term, filters.keywordSynonyms);
        if (hit) hits.set(term, hit);
    }
    const found = term => hits.has(term);
    const satisfied = !required.length || (filters.keywordMode === "any" ? required.some(found) : required.every(found));
    return { hits, satisfied, blocked: excluded.some(found), hasExclusions: excluded.length > 0 };
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Model hledáme jen v části o nabízeném vozidle. „Vyměním X za Y“ ponechá X.
function offeredModelText(text) {
    return text
        .replace(/\b(?:vymenim|vymen[ayu]|vymenit|vymenil bych|vymenou)\b([^;!?\n]*?)\bza\b[^;!?\n]*/g, "$1")
        .replace(/\b(?:pasuje (?:na|do)|sedi na|kompatibilni s|vhodn[eya] pro|urcen[eya] pro|(?:dily|kola|pneu|vyfuk|prevodovka|tazne zarizeni) (?:na|pro|z))\b[^;!?\n]*/g, "")
        .trim();
}

function modelMatches(normalizedText, model) {
    return findOfferedModel(offeredModelText(normalizedText), model) !== null;
}

// Model se hledá jako celé slovo: "A1" nesedí na "A100", ale "Mazda 3" sedí na "mazda3", "mazda-3" i "mazda 3"
function findOfferedModel(normalizedText, model) {
    // Číselný model nesmí pocházet z výkonu, nájezdu ani z údaje za typem motoru.
    if (/^\d+$/.test(model)) {
        normalizedText = normalizedText
            .replace(/\b\d+(?:[. ,]\d{3})?(?=\s*(?:kw|w|koni|hp|ps|km|tkm|tis|kc|ccm)\b)/g, " ")
            .replace(/(?<![a-z])(?:tdi|tsi|hdi|dci|mpi)\s+(?:4[x×]4[ ,]+)?\d{2,3}\b/g, " ");
    }
    // Generace T6 apod. je společná více řadám. Přednost má uvedený název.
    if (["Transporter", "Multivan", "Caravelle"].includes(model) &&
        /\b(?:transporter\w*|multivana?|caravel+[ae]|california|doka)\b/.test(normalizedText)) {
        normalizedText = normalizedText.replace(/\bt[3-7](?:\.\d)?\b/g, " ");
    }
    // Alternativní označení (E320 = Třída E, 320d = Řada 3 ...) z data.js
    const aliases = Object.hasOwn(MODEL_ALIASES, model) ? MODEL_ALIASES[model]
        : Object.hasOwn(MODEL_CONTEXT_PATTERNS, model) ? MODEL_CONTEXT_PATTERNS[model] : null;
    if (aliases) {
        for (const src of aliases) {
            const hit = new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})(?!\\p{N})`, "u").exec(normalizedText);
            if (hit) return hit[0];
        }
        return null;
    }
    const tokens = normalizeText(model).split(/[\s.-]+/).filter(Boolean).map(escapeRegex);
    if (tokens.length === 0) return "";
    const pattern = tokens.join("[\\s.-]?");
    // Čistě číselný model (např. 107, 2107) nesmí sedět na část většího čísla ("107 000 km")
    const end = /^\d+$/.test(model) ? `${MODEL_CODE_END}(?![\\p{L}\\p{N}])` : "(?![\\p{L}\\p{N}])";
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}${end}`, "u");
    return re.exec(normalizedText)?.[0] ?? null;
}

function isPlausibleYear(y) {
    return Number.isInteger(y) && y >= MIN_YEAR && y <= MAX_YEAR;
}

// Motorky a slovenské ceny mají rovnoměrnou stupnici. U českých aut je předěl na 350 000 Kč.
function sliderToPrice(pos) {
    const val = Number(pos);
    if (IS_SK || IS_MOTO) {
        const step = IS_SK ? 200 : 5000;
        return Math.round(val * MAX_PRICE / (1000 * step)) * step;
    }
    if (val <= 500) {
        const raw = (val / 500) * 350000;
        return Math.round(raw / 5000) * 5000;
    }
    const raw = 350000 + ((val - 500) / 500) * 650000;
    return Math.round(raw / 10000) * 10000;
}

// Opačný převod ceny na pozici posuvníku (0–1000)
function priceToSlider(price) {
    const p = Math.max(0, Math.min(MAX_PRICE, Number(price) || 0));
    if (IS_SK || IS_MOTO) return Math.round(p / MAX_PRICE * 1000);
    if (p <= 350000) {
        return Math.round((p / 350000) * 500);
    }
    return Math.round(500 + ((p - 350000) / 650000) * 500);
}

function formatPriceLabel(price) {
    return `${price.toLocaleString("cs-CZ")} ${PRICE_UNIT}`;
}

function needsBrandCheck(brand) {
    return !IS_MOTO && (brand === "seat" || brand === "cupra");
}

// Jen názvy z katalogu, nikoli nejednoznačné kódy karoserií.
const seatCupraNames = new Map();
for (const brand of ["seat", "cupra"]) {
    for (const model of CAR_DATA[brand].models) {
        const name = normalizeText(model);
        seatCupraNames.set(name, seatCupraNames.has(name) ? "shared" : brand);
    }
}
const seatCupraModel = new RegExp("\\b(seat[ -]+)?(cupra[ -]*)?(" +
    [...seatCupraNames.keys()].map(escapeRegex).join("|") + ")\\b");

// Bazoš řadí do kategorie SEAT i vozy CUPRA. U starších SEATů je Cupra verzí modelu.
function seatOrCupra(title, normalized) {
    for (const source of [normalizeText(title), normalized]) {
        const text = offeredModelText(source).replace(/\b(leon|formentor)a\b/g, "$1")
            .replace(/\b(atec|ibiz)u\b/g, "$1a");
        const hit = seatCupraModel.exec(text);
        if (hit) {
            const [, seat, cupra, model] = hit;
            const brand = seatCupraNames.get(model);
            if (brand !== "shared") return brand;
            if (cupra) return "cupra";
            if (seat || /^leon[ -]+cupra\b/.test(text.slice(hit.index))) return "seat";
        }
        const make = text.match(/\b(seat|cupra)\b/);
        if (make) return make[1];
    }
    return null;
}

function hasActiveClientFilters(filters) {
    return Boolean(
        needsBrandCheck(filters.brand) ||
        filters.model ||
        filters.hideParts ||
        filters.fuel ||
        filters.ccmMin ||
        filters.ccmMax ||
        filters.powerMin != null ||
        filters.powerMax != null ||
        filters.yearMin ||
        filters.yearMax ||
        filters.kmMax != null ||
        filters.keywordsIn?.trim() ||
        filters.keywordsOut?.trim()
    );
}

function initSmartSearch() {
    if (window.location.pathname.includes("/inzerat/")) {
        initDetailBadges();
        markDetailBlocks();
        setupNativeToggles();
        return;
    }

    const listHeader = document.querySelector(".listainzerat.inzeratyflex");
    if (!listHeader) return;

    pausedUntil = Number(sessionStorage.getItem(PAUSE_KEY)) || 0;

    document.querySelectorAll(".inzeraty.inzeratyflex h2.nadpis a").forEach((a) => {
        seenAdUrls.add(adKey(a));
    });

    const panel = document.createElement("div");
    panel.id = "bss-panel";

    const vehicleFields = (IS_MOTO
        ? `
      <div class="bss-field">
        <label>Objem (ccm)</label>
        <div class="bss-range">
          <input type="number" id="bss-ccm-min" aria-label="Objem v cm³ od" placeholder="Od (např. 500)" min="0">
          <input type="number" id="bss-ccm-max" aria-label="Objem v cm³ do" placeholder="Do" min="0">
        </div>
      </div>
    `
        : `
      <div class="bss-field">
        <label for="bss-fuel">Palivo</label>
        <select id="bss-fuel">
          <option value="">Jakékoliv</option>
          <option value="diesel">Nafta</option>
          <option value="petrol">Benzín</option>
          <option value="gas">LPG / CNG</option>
          <option value="lpg">LPG</option>
          <option value="cng">CNG</option>
          <option value="hybrid">Hybrid (všechny)</option>
          <option value="hev">HEV</option>
          <option value="phev">PHEV</option>
          <option value="mhev">MHEV</option>
          <option value="ev">Elektro</option>
        </select>
      </div>
    `) + `
      <div class="bss-field">
        <label>Výkon (kW)</label>
        <div class="bss-range">
          <input type="text" inputmode="decimal" pattern="[0-9]+([.,][0-9]+)?" id="bss-power-min" aria-label="Výkon v kW od" placeholder="Od">
          <input type="text" inputmode="decimal" pattern="[0-9]+([.,][0-9]+)?" id="bss-power-max" aria-label="Výkon v kW do" placeholder="Do">
        </div>
      </div>
    `;

    const mileageField = `
      <div class="bss-field">
        <label for="bss-km-max">Max. nájezd (km)</label>
        <div class="bss-km-wrap">
          <input type="text" id="bss-km-max" inputmode="numeric" placeholder="Jakýkoliv" autocomplete="off">
          <ul class="bss-km-list" id="bss-km-list" hidden>
            <li data-value="">Jakýkoliv</li>
            ${MILEAGE_PRESETS.map(km => `<li data-value="${km}">Do ${formatKm(km)} km</li>`).join("")}
          </ul>
        </div>
      </div>
    `;

    panel.innerHTML = `
    <div class="bss-header">
      <div class="bss-title">
        <span>${IS_MOTO ? "🏍️" : "🚗"} Bazoš Smart Search</span>
        ${APP_VERSION ? `<span class="bss-badge">v${APP_VERSION}</span>` : ""}
      </div>
      <div class="bss-field bss-lookup">
        <input id="bss-lookup" type="text" autocomplete="off" aria-label="Najít značku nebo model"
               placeholder="${IS_MOTO ? 'Značka nebo model, např. MT07' : 'Značka nebo model, např. 320d'}">
        <ul id="bss-lookup-list" class="bss-km-list" hidden></ul>
        <span id="bss-lookup-info" role="status"></span>
      </div>

    </div>

    <div class="bss-grid${IS_MOTO ? " bss-moto-grid" : ""}">
      <div class="bss-field">
        <label for="bss-brand">Značka</label>
        <select id="bss-brand">
          <option value="">Všechny značky</option>
        </select>
      </div>

      <div class="bss-field">
        <label for="bss-model">Model</label>
        <select id="bss-model" disabled>
          <option value="">Nejprve vyber značku</option>
        </select>
      </div>

      ${IS_MOTO ? "" : vehicleFields}

      <div class="bss-field">
        <div class="bss-label-row">
          <label>Rok výroby</label>
          <span id="bss-year-label" class="bss-range-value">Bez omezení</span>
        </div>
        <div class="bss-range">
          <input type="number" id="bss-year-from" aria-label="Rok výroby od" placeholder="Od" min="${MIN_YEAR}" max="${MAX_YEAR}" step="1">
          <input type="number" id="bss-year-to" aria-label="Rok výroby do" placeholder="Do" min="${MIN_YEAR}" max="${MAX_YEAR}" step="1">
        </div>
        <div class="bss-dual-slider">
          <div class="bss-slider-track">
            <div id="bss-year-fill" class="bss-slider-fill"></div>
          </div>
          <input type="range" id="bss-year-min" aria-label="Rok výroby od, posuvník" min="${SLIDER_MIN_YEAR}" max="${MAX_YEAR}" value="${SLIDER_MIN_YEAR}" step="1">
          <input type="range" id="bss-year-max" aria-label="Rok výroby do, posuvník" min="${SLIDER_MIN_YEAR}" max="${MAX_YEAR}" value="${MAX_YEAR}" step="1">
        </div>
        <small class="bss-range-hint">Posuvník od ${SLIDER_MIN_YEAR}. Ručně od ${MIN_YEAR}.</small>
      </div>

      ${IS_MOTO ? "" : mileageField}

      <div class="bss-field">
        <div class="bss-label-row">
          <label>Cena</label>
          <span id="bss-price-label" class="bss-range-value"></span>
        </div>
        <div class="bss-range">
          <input type="text" inputmode="numeric" id="bss-price-from" aria-label="Cena od" placeholder="Od (${PRICE_UNIT})" pattern="[0-9]+|[0-9]{1,3}(?:[   ][0-9]{3})+" title="Celá cena, například 125 000">
          <input type="text" inputmode="numeric" id="bss-price-to" aria-label="Cena do" placeholder="Do (${PRICE_UNIT})" pattern="[0-9]+|[0-9]{1,3}(?:[   ][0-9]{3})+" title="Celá cena, například 125 000">
        </div>
        <div class="bss-dual-slider">
          <div class="bss-slider-track">
            <div id="bss-price-fill" class="bss-slider-fill"></div>
          </div>
          <input type="range" id="bss-price-min" aria-label="Cena od, posuvník" min="0" max="1000" value="0" step="1">
          <input type="range" id="bss-price-max" aria-label="Cena do, posuvník" min="0" max="1000" value="1000" step="1">
        </div>
        <small class="bss-range-hint">Posuvník do ${MAX_PRICE.toLocaleString("cs-CZ")}. Vyšší cenu zadejte ručně.</small>
      </div>

      ${IS_MOTO ? mileageField : ""}
      <div class="bss-location">
        <div class="bss-field">
          <label for="bss-place">PSČ / město</label>
          <input id="bss-place" type="text" inputmode="numeric" placeholder="123 45" maxlength="6" pattern="[0-9]{3} ?[0-9]{2}">
          <div id="bss-gps-popup" class="bss-popup" popover>
            <label for="bss-city">Najít obec · Bazoš.${IS_SK ? "sk" : "cz"}</label>
            <input id="bss-city" type="text" autocomplete="off" placeholder="${IS_SK ? "Např. Bratislava" : "Např. Brno"}">
            <div id="bss-places" aria-live="polite"></div>
            <button type="button" id="bss-last-place" hidden></button>
            <button type="button" id="bss-gps">◎ Použít moji polohu</button>
            <small>Po povolení polohy pro Bazoš doplníme nejbližší PSČ. Před hledáním ho zkontrolujte.</small>
          </div>
        </div>
        <div class="bss-field">
          <div class="bss-label-row">
            <label for="bss-radius">Okruh</label>
            <button type="button" id="bss-show-map" aria-controls="bss-map-popup">Mapa</button>
          </div>
          <div class="bss-range bss-radius">
            <input id="bss-radius" type="number" min="0" aria-label="Okruh v kilometrech">
            <span aria-hidden="true">km</span>
          </div>
          <div id="bss-map-popup" class="bss-popup" popover>
            <div class="bss-label-row">
              <strong id="bss-map-title"></strong>
              <button type="button" id="bss-close-map" aria-label="Zavřít mapu">×</button>
            </div>
            <div id="bss-map"></div>
            <small id="bss-map-note" role="status"></small>
            <small>PSČ © <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a> · Mapa © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small>
          </div>
        </div>
        <button type="button" id="bss-country">${IS_SK ? "Celé Slovensko" : "Celá ČR"}</button>
        <small id="bss-gps-status" role="status"></small>
        <small id="bss-site-note" role="status"></small>
      </div>
    </div>

    <details class="bss-advanced">
      <summary>Pokročilé filtry <span id="bss-count"></span></summary>
      <div class="bss-grid">
      ${IS_MOTO ? vehicleFields : ""}
      <div class="bss-field">
        <label for="bss-keywords-in">Musí obsahovat (čárkou)</label>
        <input aria-describedby="bss-phrase-help" type="text" id="bss-keywords-in" placeholder="${IS_MOTO ? "např. A2, ABS, kufr" : "např. 4x4, tažné, DSG"}">
      </div>

      <div class="bss-field">
        <label for="bss-keywords-out">Nesmí obsahovat (čárkou)</label>
        <input aria-describedby="bss-phrase-help" type="text" id="bss-keywords-out" placeholder="např. bourané, bez TP, AAA">
      </div>
    </div>

    <div class="bss-keyword-options">
      <label for="bss-keyword-mode">Požadované výrazy</label>
      <select id="bss-keyword-mode">
        <option value="all">Všechny</option>
        <option value="any">Alespoň jeden</option>
      </select>
      <label class="bss-checkbox" title="Tažné zařízení, automatická převodovka, 4x4 a klimatizace">
        <input type="checkbox" id="bss-keyword-synonyms">
        Hledat i synonyma
      </label>
      <span id="bss-phrase-help">Přesnou frázi dejte do uvozovek, např. „servisní knížka“. Synonyma se na ni nevztahují.</span>
    </div>

      <div class="bss-checkboxes">
        <label class="bss-checkbox">
          <input type="checkbox" id="bss-hide-parts" checked>
          🧹 Skrýt náhradní díly a poptávky (výkup)
        </label>
        <div class="bss-field">
          <label for="bss-precision">Přesnost hledání</label>
          <select id="bss-precision" aria-describedby="bss-precision-help">
            <option value="strict">Přísná – pouze potvrzené shody</option>
            <option value="balanced" selected>Vyvážená – nejisté nabídky zvlášť</option>
            <option value="extended">Rozšířená – zobrazit i nejisté nabídky</option>
          </select>
          <small id="bss-precision-help">Platí pro výkon, rok, nájezd a ${IS_MOTO ? "objem motoru" : "palivo"}. Chybějící nebo odhadnutý údaj může vyžadovat ověření. Rozpor s filtrem nabídku vždy vyřadí.</small>
        </div>
      </div>
    </details>
    <div id="bss-applied" aria-label="Použité filtry"></div>

    <details id="bss-results">
      <summary id="bss-counts">Přehled výsledků</summary>
      <div id="bss-reasons"></div>
      <label id="bss-review-label"><input type="checkbox" id="bss-review"> Ukázat nabídky k ověření</label>
      <label><input type="checkbox" id="bss-reveal"> Dočasně ukázat skryté nabídky</label>
    </details>
    <div class="bss-footer">
      <div role="status"><span id="bss-draft"></span>
        <button type="button" id="bss-undo" hidden>Vrátit změny</button>
      </div>
      <div class="bss-actions">
        <button type="button" id="bss-reset" class="bss-btn bss-btn-secondary">Vymazat filtry i lokalitu</button>
        <button type="button" id="bss-submit" class="bss-btn bss-btn-primary">Filtrovat inzeráty</button>
      </div>
    </div>
  `;

    listHeader.parentNode.insertBefore(panel, listHeader);

    createLoadingFooter(listHeader);
    setupDropdowns();
    setupSliders();
    setupVehicleLookup();
    setupKmPicker();
    restoreSavedFilters();
    restoreTransferredSearch();
    setupButtons(setupFilterSummary(panel));
    document.getElementById("bss-pause").addEventListener("click", () => {
        if (activeSearch?.stopped) resumeLoading();
        else stopLoading();
    });
    for (const id of ["bss-review", "bss-reveal"]) {
        document.getElementById(id).addEventListener("change", () => {
            document.querySelectorAll(".inzeraty.inzeratyflex").forEach(showResult);
        });
    }
    setupLocationPreview(panel);
    setupNativeToggles();
    markEmailButton();
    processCurrentPageAds();
}

// Tabulka s prodejcem nemá vlastní třídu, označíme ji, aby šla zarovnat jako zbytek detailu
function markDetailBlocks() {
    document.querySelectorAll("td.listadvlevo, td.listadvpravo").forEach((td) => {
        const table = td.closest("table");
        if (table) table.classList.add("bss-detail-table");
    });
}

// Tlačítko "Nové inzeráty e-mailem" je mimo kontejner výpisu, takže při skrytém menu zůstane u kraje.
// Označíme ho třídou, aby dostalo stejné boční okraje jako výpis.
function markEmailButton() {
    const candidates = document.querySelectorAll("button, input[type=button], input[type=submit], a");
    for (const el of candidates) {
        const text = el.tagName === "INPUT" ? el.value : el.textContent;
        if (/e-?mailem/i.test(text || "")) {
            el.classList.add("bss-email-btn");
            return;
        }
    }
}

function createLoadingFooter(listHeader) {
    const pagination = document.querySelector(".strankovani");
    const wrap = document.createElement("div");
    wrap.id = "bss-load-more-wrap";
    wrap.innerHTML = `
      <div class="bss-loading">
        <div role="status" aria-atomic="true">
          <div id="bss-status"></div>
          <div id="bss-progress"></div>
        </div>
        <div class="bss-loading-actions">
          <button type="button" id="bss-pause" hidden>Zastavit</button>
          ${pagination ? '<button type="button" id="bss-load-more-btn">Načíst další</button>' : ""}
        </div>
      </div>`;
    if (pagination) {
        // První odkaz přečteme před nahrazením navigace. Další pocházejí z načtených výpisů.
        visitedPages.add(window.location.href);
        paginationState = readPagination(document, window.location.href);
        pagination.replaceWith(wrap);
        wrap.querySelector("#bss-load-more-btn").addEventListener("click", () => {
            if (activeSearch) activeSearch.initialLoad = false;
            fetchUntilMatchesFound(5, MAX_PAGES_PER_SCAN);
        });
    } else {
        const ads = document.querySelectorAll(".inzeraty.inzeratyflex");
        (ads[ads.length - 1] || listHeader).after(wrap);
    }
}

function setupDropdowns() {
    const brandSelect = document.getElementById("bss-brand");
    for (const [key, data] of Object.entries(ACTIVE_DATA)) {
        const option = document.createElement("option");
        option.value = key;
        option.textContent = data.name;
        brandSelect.appendChild(option);
    }

    brandSelect.addEventListener("change", () => {
        populateModels(brandSelect.value);
    });
}

function populateModels(selectedBrand, selectedModel = "") {
    const modelSelect = document.getElementById("bss-model");
    modelSelect.innerHTML = "";

    if (!selectedBrand || !ACTIVE_DATA[selectedBrand]) {
        modelSelect.disabled = true;
        modelSelect.innerHTML = `<option value="">Nejprve vyber značku</option>`;
        return;
    }

    modelSelect.disabled = false;
    modelSelect.innerHTML = `<option value="">Všechny modely (${ACTIVE_DATA[selectedBrand].name})</option>`;

    ACTIVE_DATA[selectedBrand].models.forEach((model) => {
        const option = document.createElement("option");
        option.value = model;
        option.textContent = model;
        if (model === selectedModel) option.selected = true;
        modelSelect.appendChild(option);
    });
}

function clampYear(v) {
    return Math.max(SLIDER_MIN_YEAR, Math.min(MAX_YEAR, v));
}

// Formát tisíců s mezerou: 100000 -> 100 000
function formatKm(n) {
    return Number.isFinite(n) ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") : "";
}

function parseKmLimit(value) {
    const digits = value.replace(/\D/g, "");
    return digits ? Number(digits) : null;
}

// Fokus zůstává na vstupu. Čtečka sleduje zvýrazněnou položku přes aria-activedescendant.
function setupPicker(input, list, choose, refresh) {
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-controls", list.id);
    input.setAttribute("aria-autocomplete", refresh ? "list" : "none");
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", input.getAttribute("aria-label") || input.labels[0].textContent);
    let active;
    function highlight(item) {
        active?.setAttribute("aria-selected", "false");
        active = item;
        input.removeAttribute("aria-activedescendant");
        if (!item) return;
        item.setAttribute("aria-selected", "true");
        input.setAttribute("aria-activedescendant", item.id);
        item.scrollIntoView({ block: "nearest" });
    }
    function close() {
        highlight(null);
        list.hidden = true;
        input.setAttribute("aria-expanded", "false");
    }
    function open() {
        close();
        refresh?.();
        if (!list.children.length) return;
        Array.from(list.children).forEach((item, index) => {
            item.id = list.id + "-" + index;
            item.setAttribute("role", "option");
            item.setAttribute("aria-selected", "false");
        });
        list.hidden = false;
        input.setAttribute("aria-expanded", "true");
    }
    function select(item) {
        close();
        choose(item);
    }
    close();
    input.addEventListener("focus", open);
    input.addEventListener("click", () => { if (list.hidden) open(); });
    input.addEventListener("input", open);
    input.addEventListener("blur", close);
    list.addEventListener("mousedown", event => event.preventDefault());
    list.addEventListener("click", event => {
        const item = event.target.closest("li");
        if (item) select(item);
    });
    input.addEventListener("keydown", event => {
        if (event.isComposing) return;
        const key = event.key;
        if (key === "Tab") return close();
        if (key === "Escape") {
            if (list.hidden && !refresh) return;
            close();
        } else if (key === "ArrowDown" || key === "ArrowUp") {
            if (list.hidden) open();
            if (list.hidden) return;
            highlight(key === "ArrowDown" ? active?.nextElementSibling || list.firstElementChild
                : active?.previousElementSibling || list.lastElementChild);
        } else if (key === "Enter" && !list.hidden && (active || refresh)) {
            select(active || list.firstElementChild);
        } else return;
        event.preventDefault();
    });
}

function setupVehicleLookup() {
    const input = document.getElementById("bss-lookup");
    const list = document.getElementById("bss-lookup-list");
    const info = document.getElementById("bss-lookup-info");
    const compact = text => normalizeText(text).replace(/[\s.-]+/g, "");
    const catalog = Object.entries(ACTIVE_DATA).flatMap(([brand, { name, models }]) =>
        ["", ...models].map(model => ({
            brand, model, make: normalizeText(name), label: model ? name + " " + model : name,
            full: compact(name + model), short: compact(model),
            aliases: (MODEL_ALIASES[model] || MODEL_CONTEXT_PATTERNS[model] || [])
                .map(pattern => new RegExp("^(?:" + pattern + ")$", "u"))
        })));
    const clear = () => { input.value = ""; info.textContent = ""; };
    input.addEventListener("blur", clear);
    input.addEventListener("keydown", event => { if (event.key === "Escape") clear(); });
    setupPicker(input, list, item => {
        const { brand, model } = item.dataset;
        document.getElementById("bss-brand").value = brand;
        populateModels(brand, model);
        clear();
        info.textContent = "Vybráno " + item.textContent;
        document.getElementById("bss-model").dispatchEvent(new Event("change", { bubbles: true }));
    }, () => {
        list.replaceChildren();
        info.textContent = "";
        const raw = normalizeText(input.value.trim()), query = compact(raw);
        if (!query) return;
        const matches = [];
        for (const entry of catalog) {
            const { full, short, aliases, make } = entry;
            if (needsBrandCheck(entry.brand) && /^(seat|cupra)\s/.test(raw) && !raw.startsWith(make + " ")) continue;
            const code = raw.startsWith(make + " ") ? raw.slice(make.length).trim() : raw;
            const rank = full === query || short === query ? 0
                : aliases.some(re => re.test(code)) ? 1
                : short.startsWith(query) || full.startsWith(query) ? 2
                : short.includes(query) ? 3 : 4;
            if (rank < 4) matches.push({ entry, rank });
        }
        matches.sort((a, b) => a.rank - b.rank);
        for (const { entry } of matches.slice(0, 10)) {
            const item = document.createElement("li");
            item.textContent = entry.label;
            item.dataset.brand = entry.brand;
            item.dataset.model = entry.model;
            list.append(item);
        }
        if (!matches.length) info.textContent = "Žádná shoda";
    });
}

function setupKmPicker() {
    const input = document.getElementById("bss-km-max");
    const list = document.getElementById("bss-km-list");
    input.addEventListener("input", () => { input.value = input.value.replace(/\D/g, ""); });
    input.addEventListener("blur", () => { input.value = formatKm(parseKmLimit(input.value)); });
    setupPicker(input, list, item => {
        input.value = formatKm(parseKmLimit(item.dataset.value));
        input.dispatchEvent(new Event("change", { bubbles: true }));
    });
}

// Několik sousedních poloh se zaokrouhluje na stejnou cenu.
function stepPrice(event) {
    const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    const slider = event.currentTarget;
    const current = sliderToPrice(slider.value);
    let position = slider.valueAsNumber;
    do {
        position += direction;
        if (position < Number(slider.min) || position > Number(slider.max)) return;
    } while (sliderToPrice(position) === current);
    slider.value = position;
    slider.dispatchEvent(new Event("input", { bubbles: true }));
}

// Přesné meze drží vstupní pole. Jezdce jen zobrazují nejbližší dostupnou polohu.
function setupSliders() {
    for (const key of ["year", "price"]) {
        for (const lower of [true, false]) {
            const slider = document.getElementById("bss-" + key + (lower ? "-min" : "-max"));
            const field = document.getElementById("bss-" + key + (lower ? "-from" : "-to"));
            if (key === "price") slider.addEventListener("keydown", stepPrice);
            slider.addEventListener("input", () => {
                const pos = Number(slider.value);
                const value = key === "price" ? sliderToPrice(pos) : pos;
                const edge = lower ? (key === "year" ? SLIDER_MIN_YEAR : 0) : (key === "year" ? MAX_YEAR : MAX_PRICE);
                const explicitMax = key === "price" && !lower && IS_MOTO && !IS_SK;
                field.value = value === edge && !explicitMax ? "" : String(value);
                updateSlidersUI();
            });
            field.addEventListener("input", updateSlidersUI);
            field.addEventListener("change", updateSlidersUI);
        }
    }
    updateSlidersUI();
}

function priceDigits(value) {
    return value.replace(/\s/g, "");
}

function updateSlidersUI() {
    for (const key of ["year", "price"]) {
        const get = suffix => document.getElementById("bss-" + key + "-" + suffix);
        const price = key === "price";
        const min = get("min"), max = get("max");
        const read = field => {
            const digits = price ? priceDigits(field.value) : field.value;
            return /^\d+$/.test(digits) ? Number(digits) : null;
        };
        const from = read(get("from")), to = read(get("to"));
        const position = price ? priceToSlider : clampYear;
        min.value = from === null ? min.min : position(from);
        max.value = to === null ? max.max : position(to);
        const pct = slider => 100 * (slider.valueAsNumber - Number(slider.min)) / (slider.max - slider.min);
        const left = pct(min), right = pct(max);
        get("fill").style.left = left + "%";
        get("fill").style.width = Math.max(0, right - left) + "%";
        min.style.zIndex = left > 95 ? "3" : "2";

        const format = price ? formatPriceLabel : String;
        min.setAttribute("aria-valuetext", from === null ? "Bez omezení" : format(from));
        max.setAttribute("aria-valuetext", to === null ? "Bez omezení" : format(to));
        get("label").textContent = from === null && to === null ? "Bez omezení"
            : from === null ? "Do " + format(to)
            : to === null ? "Od " + format(from)
            : format(from) + " – " + format(to);
    }
}

function validateRanges(filters) {
    for (const [prefix, label, end] of [
        ["year", "Rok výroby", "to"], ["price", "Cena", "to"],
        ["power", "Výkon", "max"], ["ccm", "Objem", "max"]
    ]) {
        const field = document.getElementById("bss-" + prefix + "-" + end);
        if (!field) continue;
        const min = filters[prefix + "Min"], max = filters[prefix + "Max"];
        const reversed = min != null && max != null && min !== "" && max !== "" && Number(min) > Number(max);
        field.setCustomValidity(reversed ? label + " – hodnota „Od“ nesmí být vyšší než „Do“." : "");
    }
}

function getFormFilters() {
    const fuelEl = document.getElementById("bss-fuel");
    const ccmMinEl = document.getElementById("bss-ccm-min");
    const ccmMaxEl = document.getElementById("bss-ccm-max");
    return {
        brand: document.getElementById("bss-brand").value,
        model: document.getElementById("bss-model").value,
        fuel: fuelEl ? fuelEl.value : "",
        ccmMin: ccmMinEl ? parseInt(ccmMinEl.value, 10) || null : null,
        ccmMax: ccmMaxEl ? parseInt(ccmMaxEl.value, 10) || null : null,
        powerMin: parsePowerLimit(document.getElementById("bss-power-min").value),
        powerMax: parsePowerLimit(document.getElementById("bss-power-max").value),
        yearMin: Number(document.getElementById("bss-year-from").value) || null,
        yearMax: Number(document.getElementById("bss-year-to").value) || null,
        kmMax: parseKmLimit(document.getElementById("bss-km-max").value),
        priceMin: priceDigits(document.getElementById("bss-price-from").value),
        priceMax: priceDigits(document.getElementById("bss-price-to").value),
        keywordsIn: document.getElementById("bss-keywords-in").value,
        keywordsOut: document.getElementById("bss-keywords-out").value,
        keywordMode: document.getElementById("bss-keyword-mode").value === "any" ? "any" : "all",
        keywordSynonyms: document.getElementById("bss-keyword-synonyms").checked,
        hideParts: document.getElementById("bss-hide-parts").checked,
        precision: document.getElementById("bss-precision").value || "balanced"
    };
}

function restoreSavedFilters() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;

    try {
        const filters = JSON.parse(saved);
        const path = window.location.pathname?.replace(/\/\d+\/?$/, "/");
        const brandPath = ACTIVE_DATA[filters.brand]?.path;
        const category = filters.categoryPath ?? (!IS_MOTO && BAZOS_MENU_PATHS.has(brandPath) ? brandPath : "/");
        if (path && path !== category && !path.startsWith("/inzeraty/")) return;
        fillFilterForm(filters);
    } catch (e) {
        console.error("Chyba při načítání uložených filtrů:", e);
    }
}

function fillFilterForm(filters) {
    // Starší uložené filtry měly obě značky pod klíčem seat.
    if (!IS_MOTO && filters.brand === "seat" && typeof filters.model === "string") {
        const model = filters.model.replace(/^Cupra /, "");
        if (seatCupraNames.get(normalizeText(model)) === "cupra") {
            filters = { ...filters, brand: "cupra", model };
        }
    }
    document.getElementById("bss-brand").value = filters.brand || "";
    populateModels(filters.brand, filters.model);

    if (!IS_MOTO && document.getElementById("bss-fuel")) {
        document.getElementById("bss-fuel").value = savedFuel(filters);
    }
    if (IS_MOTO && document.getElementById("bss-ccm-min")) {
        document.getElementById("bss-ccm-min").value = filters.ccmMin || "";
        document.getElementById("bss-ccm-max").value = filters.ccmMax || "";
    }

    document.getElementById("bss-power-min").value = filters.powerMin ?? "";
    document.getElementById("bss-power-max").value = filters.powerMax ?? "";

    document.getElementById("bss-year-from").value = filters.yearMin ?? "";
    document.getElementById("bss-year-to").value = filters.yearMax ?? "";
    document.getElementById("bss-km-max").value = formatKm(filters.kmMax);
    document.getElementById("bss-price-from").value = filters.priceMin ?? "";
    document.getElementById("bss-price-to").value = filters.priceMax ?? "";

    document.getElementById("bss-keywords-in").value = filters.keywordsIn || "";
    document.getElementById("bss-keywords-out").value = filters.keywordsOut || "";
    document.getElementById("bss-keyword-mode").value = filters.keywordMode === "any" ? "any" : "all";
    document.getElementById("bss-keyword-synonyms").checked = Boolean(filters.keywordSynonyms);
    document.getElementById("bss-hide-parts").checked = filters.hideParts !== false;
    document.getElementById("bss-precision").value = filters.precision || (filters.includeUnknown ? "extended" : "balanced");

    updateSlidersUI();
}

function savedFuel(filters) {
    // Před rozdělením filtrů znamenalo „lpg“ společnou volbu LPG / CNG.
    return filters.fuel === "lpg" && !filters.separateFuels ? "gas" : filters.fuel || "";
}

function filterChips(filters, fuelLabel) {
    const chips = [];
    const add = (label, clear, advanced = false) => chips.push({ label, clear, advanced });
    if (filters.brand) add(ACTIVE_DATA[filters.brand].name, { brand: "", model: "" });
    if (filters.model) add(filters.model, { model: "" });
    if (filters.fuel) add(fuelLabel, { fuel: "" });
    for (const [prefix, label, unit] of [
        ["price", "Cena", " " + PRICE_UNIT], ["year", "Rok", ""], ["km", "Nájezd", " km"],
        ["power", "Výkon", " kW"], ["ccm", "Objem", " cm³"]
    ]) {
        for (const [suffix, direction] of [["Min", "od"], ["Max", "do"]]) {
            const key = prefix + suffix;
            const value = filters[key];
            if (value == null || value === "") continue;
            const number = prefix === "year" ? value : Number(value).toLocaleString("cs-CZ");
            add(`${label} ${direction} ${number}${unit}`, { [key]: null }, IS_MOTO && (prefix === "power" || prefix === "ccm"));
        }
    }
    if (filters.hlokalita) {
        const radius = filters.humkreis ? " · " + filters.humkreis + " km" : "";
        add("PSČ " + filters.hlokalita + radius, { hlokalita: "", humkreis: "" });
    }
    if (filters.hideParts) add("Bez dílů a poptávek", { hideParts: false }, true);
    if (filters.precision !== "balanced") add(filters.precision === "strict" ? "Přísná přesnost" : "I nejisté údaje", { precision: "balanced" }, true);
    if (filters.keywordsIn.trim()) add("Obsahuje " + filters.keywordsIn, { keywordsIn: "" }, true);
    if (filters.keywordsOut.trim()) add("Bez výrazů " + filters.keywordsOut, { keywordsOut: "" }, true);
    if (filters.keywordMode === "any") add("Alespoň jeden výraz", { keywordMode: "all" }, true);
    if (filters.keywordSynonyms) add("Synonyma", { keywordSynonyms: false }, true);
    return chips;
}

function siteForPostcode(code) {
    if (typeof BSS_POSTAL_SK !== "undefined" && Object.hasOwn(BSS_POSTAL_SK, code)) return true;
    if (typeof BSS_POSTAL_CZ !== "undefined" && Object.hasOwn(BSS_POSTAL_CZ, code)) return false;
    return IS_SK;
}

function searchOrigin(sk) {
    if (IS_MOTO) return sk ? "https://motocykle.bazos.sk" : "https://motorky.bazos.cz";
    return sk ? "https://auto.bazos.sk" : "https://auto.bazos.cz";
}

// Domény nesdílejí localStorage. Fragment URL se neposílá serveru.
function restoreTransferredSearch() {
    if (!window.location.hash?.startsWith("#bss=")) return;
    try {
        const data = JSON.parse(decodeURIComponent(window.location.hash.slice(5)));
        const filters = {};
        for (const key of Object.keys(getFormFilters())) {
            const value = data[key];
            if (value === null || ["boolean", "string", "number"].includes(typeof value)) filters[key] = value;
        }
        if (filters.brand && !Object.hasOwn(ACTIVE_DATA, filters.brand)) return;
        fillFilterForm({ ...filters, separateFuels: true });
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            ...getFormFilters(), separateFuels: true, categoryPath: window.location.pathname
        }));
    } catch (error) {
        console.warn("Nepodařilo se obnovit přenesené hledání.", error);
    } finally {
        history.replaceState(history.state, "", window.location.pathname + window.location.search);
    }
}

function setupFilterSummary(panel) {
    const field = name => document.getElementById("bss-" + name);
    const place = field("place"), radius = field("radius");
    const current = new URLSearchParams(window.location.search);
    const location = () => ({
        hlokalita: place.value.replace(/\s/g, ""),
        humkreis: place.value.trim() ? radius.value : ""
    });
    const read = () => ({ ...getFormFilters(), ...location() });
    const chips = filters => filterChips(filters, field("fuel")?.selectedOptions[0]?.textContent);
    let applied;

    function update() {
        radius.disabled = !place.value.trim();
        field("country").disabled = radius.disabled;
        const draft = read();
        validateRanges(draft);
        const target = siteForPostcode(draft.hlokalita);
        const note = field("site-note");
        note.textContent = target !== IS_SK ? "Po použití se otevře Bazoš." + (target ? "sk" : "cz") + "." : "";
        const unit = target ? "€" : "Kč";
        field("price-from").placeholder = "Od (" + unit + ")";
        field("price-to").placeholder = "Do (" + unit + ")";
        field("price-label").textContent = field("price-label").textContent.replace(/Kč|€/g, unit);
        for (const id of ["price-min", "price-max"]) {
            const slider = field(id);
            slider.setAttribute("aria-valuetext", slider.getAttribute("aria-valuetext").replace(/Kč|€/g, unit));
        }
        const dirty = Object.keys(draft).some(key => draft[key] !== applied[key]) ||
            !!panel.querySelector("input:invalid");
        field("count").textContent = "(" + chips(draft).filter(chip => chip.advanced).length + ")";
        field("draft").textContent = dirty ? "Změny čekají na použití" : "";
        field("undo").hidden = !dirty;
        for (const button of field("applied").querySelectorAll("button")) button.disabled = dirty;
    }

    function fill(filters) {
        fillFilterForm({ ...filters, separateFuels: true });
        place.value = filters.hlokalita;
        radius.value = filters.humkreis || "25";
        update();
    }

    function apply() {
        applied = read();
        if (siteForPostcode(applied.hlokalita) !== IS_SK) {
            applied.hlokalita = "";
            applied.humkreis = "";
        }
        const list = field("applied");
        list.replaceChildren();
        const items = chips(applied);
        if (items.length) list.append("Aktivní filtry");
        for (const { label, clear } of items) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label + " ×";
            button.setAttribute("aria-label", "Odebrat filtr " + label);
            button.addEventListener("click", () => {
                fill({ ...applied, ...clear });
                field("submit").click();
            });
            list.append(button);
        }
        update();
    }

    for (const [key, input] of [["hlokalita", place], ["humkreis", radius]]) {
        const native = document.querySelector(`[name="${key}"]`);
        input.value = current.get(key) ?? native?.value.trim() ?? "";
        const sync = () => {
            input.value = native.value;
            update();
        };
        native?.addEventListener("input", sync);
        native?.addEventListener("change", sync);
    }
    if (!radius.value) radius.value = "25";
    if (place.value && siteForPostcode(location().hlokalita) === IS_SK) rememberLocation(location());
    field("country").addEventListener("click", () => {
        place.value = "";
        place.dispatchEvent(new Event("input", { bubbles: true }));
    });
    field("undo").addEventListener("click", () => fill(applied));
    panel.addEventListener("input", update);
    panel.addEventListener("change", update);
    window.addEventListener("pageshow", update);
    apply();
    return {
        apply, location,
        valid: () => {
            if (place.value && !radius.value) radius.value = "25";
            validateRanges(getFormFilters());
            const invalid = panel.querySelector("input:invalid");
            const advanced = invalid?.closest("details");
            if (advanced) advanced.open = true;
            return !invalid || invalid.reportValidity();
        }
    };
}

function rememberLocation({ hlokalita, humkreis }) {
    if (/^\d{5}$/.test(hlokalita)) {
        localStorage.setItem(LOCATION_KEY, JSON.stringify({ hlokalita, humkreis: humkreis || "25" }));
    }
}

function setupButtons(summary) {

    document.getElementById("bss-submit").addEventListener("click", () => {
        if (summary && !summary.valid()) return;
        const filters = getFormFilters();

        const brand = ACTIVE_DATA[filters.brand];
        const ownPage = !IS_MOTO && brand && BAZOS_MENU_PATHS.has(brand.path);
        const targetPath = ownPage ? brand.path : "/";
        // Bazoš u MT-07 najde i MT07 a MT 07. Odlišné názvy (např. E320 / Třída E)
        // ale potřebují širší dotaz a následné rozlišení v prohlížeči.
        const variants = Object.hasOwn(MODEL_ALIASES, filters.model);
        const brandQuery = IS_MOTO ? brand?.brandQuery : brand?.name;
        const searchQuery = [ownPage ? "" : brandQuery, variants ? "" : filters.model].filter(Boolean).join(" ");

        const params = new URLSearchParams();
        if (searchQuery) params.set("hledat", searchQuery);
        const current = new URLSearchParams(window.location.search);
        for (const key of ["hlokalita", "humkreis"]) {
            const field = document.querySelector(`[name="${key}"]`);
            const value = summary ? summary.location()[key] : field?.value.trim() ?? current.get(key);
            if (value && (key === "hlokalita" || params.has("hlokalita"))) params.set(key, value.replace(/\s/g, ""));
        }
        const targetSK = siteForPostcode(params.get("hlokalita"));
        const switching = targetSK !== IS_SK;
        if (summary) rememberLocation(summary.location());
        if (!switching) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...filters, separateFuels: true, categoryPath: targetPath }));
        }
        if (filters.priceMin) params.set("cenaod", filters.priceMin);
        if (filters.priceMax) params.set("cenado", filters.priceMax);

        const queryString = params.toString();
        const transfer = switching ? "#bss=" + encodeURIComponent(JSON.stringify(filters)) : "";
        const targetUrl = searchOrigin(targetSK) + targetPath + (queryString ? "?" + queryString : "") + transfer;

        if (window.location.href === targetUrl) {
            processCurrentPageAds();
            summary?.apply();
        } else {
            activeSearch?.controller.abort();
            window.location.href = targetUrl;
        }
    });

    document.getElementById("bss-reset").addEventListener("click", () => {
        activeSearch?.controller.abort();
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(LOCATION_KEY);
        window.location.href = searchOrigin(IS_SK) + "/";
    });
}

function isStandalonePart(subject, description) {
    // Rozhoduje předmět nabídky, samotná zmínka o výbavě v popisu nestačí.
    const item = subject.replace(/^(?:prodam|nabizim|v zaruce)\b[\s–-]*/, "")
        .replace(/^(?:(?:original(?:ni)?|kompletni|pravy|prava|pravou|levy|leva|levou|predni|zadni|moto) )+/, "");
    if (/^(?:blatnik|naraznik|vyfuk|vidlice|karburatory?|stupack[ayu]|brzdov[ey] kotouc|spojkove pruziny|dratena kola|nadrze|nosic[e]?|brasny|kufry|samolepk[ay]|helma|bunda|dres|pas na nadrz|doplnky na|latka na calouneni|virtual cockpit|ruzne dily)\b/.test(item)) return true;
    if (/^(?:plexi|membrana karburatoru|(?:horni a spodni |horni |spodni )?padaci ram)\b/.test(item) ||
        /\bhlava \+ valec\b/.test(item)) return true;
    if (/^(?:motor|prevodovka) [a-z]{3,4}$/.test(item) && /^prodam\b/.test(description)) return true;
    if (/^prodam (?:kompletni motor|karburatory|zavazicka|kufry)\b/.test(description) ||
        /^prodam motor\b/.test(subject)) return true;
    if (/\b(?:nahradni dily|nd)$/.test(subject) && !/\b(?:pridam|plus|s|a|bez)\b|\+/.test(subject)) return true;
    return /^original\b/.test(description) && /\b(?:blatnik|naraznik|kapota|svetla)\b/.test(subject);
}

function classifyAd(normalized, titleText, year, mileageKm, powerKw) {
    const text = normalized.replace(/\s+/g, " ").trim();
    const title = normalizeText(titleText).replace(/\s+/g, " ").trim();
    const description = text.startsWith(title) ? text.slice(title.length).trim() : text;
    if (WANTED_REGEX.test(title) || WANTED_REGEX.test(description.split(/[,.!]/, 1)[0])) {
        return { kind: "wanted", reason: "poptávka nebo výkup" };
    }
    if (PART_SALE_REGEX.test(text)) {
        return { kind: "part", reason: "prodej dílů nebo číslo dílu" };
    }

    // Příslušenství přiložené k vozidlu není předmětem nabídky.
    const subject = title.split(/\b(?:pridam|pridavam|prilozim|vcetne|k tomu)\b/)[0].trim();
    if (isStandalonePart(subject, description)) {
        return { kind: "part", reason: "samostatný díl nebo příslušenství" };
    }
    if (/^(?:nahradni dily|dily|nd|sada pneumatik)\b/.test(subject)) {
        return { kind: "part", reason: "nabídka dílů v nadpisu" };
    }
    const part = PART_TITLE_REGEX.exec(subject);
    if (part) {
        const after = subject.slice(part.index + part[0].length);
        const before = subject.slice(0, part.index);
        const forModel = /^(?: zarizeni)? (?:na|pro|z|do) \w/.test(after);
        const offered = /^prodam (?:nahradni |originalni |zimni |letni |alu )?$/.test(before)
            || /^prodam (?:sadu|kola|disky)\b/.test(subject);
        if (forModel || offered || PART_SET_REGEX.test(subject) || PART_CONTEXT_REGEX.test(text)) {
            return { kind: "part", reason: "díl s údajem o prodeji nebo kompatibilitě" };
        }
    }
    if (year !== null || mileageKm !== null || powerKw !== null ||
        /\bprodam (?:auto|vuz|motorku|motocykl)\b/.test(text)) {
        return { kind: "vehicle", reason: "údaje vozidla nebo nabídka celého vozidla" };
    }
    return { kind: "unknown", reason: "nedostatek údajů" };
}

function isHiddenByType(stats, filters) {
    const kind = stats.classification.kind;
    return filters.hideParts && (kind === "part" || kind === "wanted");
}

// Kontext vztahujeme vždy k jednomu číslu. Cena nebo servis u sousedního
// údaje tak nevyřadí skutečný stav tachometru.
function detectMileage(normalized) {
    const text = normalized.replace(/\s+/g, " ")
        .replace(/\b\d{1,3}[. ]\d[o0]{2}(?=\s*km\b)/g, n => n.replace(/o/g, "0"))
        .replace(/\b(?:pocet najetych kilometru|stav tachom?\b\.?)\s*:? */g, "stav tachometru: ")
        .replace(/\bcca\.?\s*(?=\d)/g, "cca ")
        .replace(/\bcca\./g, "cca")
        .replace(/\bnajeto (\d{1,3} \d{3}) k\s*\.{3}$/, "najeto $1")
        .replace(/(\d)\s*t\.\s*km\b/g, "$1tkm")
        .replace(/\b(najeto|najezd) (\d{1,3})t\./g, "$1 $2 tis.")
        .replace(/\bnajazdom\b/g, "najezdem")
        .replace(/\bpocet km\s*:/g, "stav tachometru:")
        .replace(/\bca\.\s*(?=\d)/g, "cca ")
        .replace(/\b(\d{1,3})\. (?=tisic\b)/g, "$1 ")
        .replace(/(\b(?:19|20)\d{2}\/\d{2,3}tis)(?=\/\d+ mist\b)/g, "$1 km")
        .replace(/\b(\d{1,3})\.(?=tkm\b|tis\b)/g, "$1 ")
        .replace(/\b(?:km\s*:|kilometre\b|stav tach\.|naj\.(?=\s*\d))\s*/g, "najeto ")
        .replace(/\bnejeto\b/g, "najeto");
    // Číslo (včetně maskovaných míst), násobek tisíce a jednotka km.
    const pattern = /(?<![a-z0-9])(\d[\dx]{0,2}[ .,][\dx]{3}|\d[\dx]{0,6})(?![\dx])(?:\s*(tisic(?:u|e)?|tis\.?|t(?=\s*km)|k(?![a-z])))?(?:\s*(km|kilometr[a-z]*))?(?![a-z0-9])/g;
    const odometer = /\b(?:stav (?:tachometru|km|kilometru)|tachometr|na (?:budiku|tachometru|tachu))\b/;
    const label = /\b(?:najet[oaey]|najezd(?:em)?|ujeto)\b/;
    const unrelated = /\b(?:rozvod\w*|servis(?!ni knizka|ovan)\w*|olej\w*|interval\w*|dojezd\w*|zaruk\w*|zaruc[ei]|garance|spotreba|vymen\w*|kazd\w*|pred|rychlost[i]?|cena|cenovka|za (?:posledni )?(?:rok|\d+ (?:roky|let|mesicu))|rocne)\b/;
    let best = null;
    let previousEnd = 0;
    for (const match of text.matchAll(pattern)) {
        const [raw, number, scale, unit] = match;
        const end = match.index + raw.length;
        const before = text.slice(Math.max(previousEnd, match.index - 65), match.index)
            .split(/\b(?:vyrobeno|rok vyroby|auto ma|vozidlo ma|rok \d{4}|pravidelny servis|po (?:prvnim )?servise a ma)\b|(?:^| )[-–] (?=najeto)|\bv (?:tovarni )?zaruce\b(?=[^;]*\bnajeto\b)/).pop()
            .split(/[,;!?|]|\.(?= )|\b(?:kc|czk|eur)\b|(?=\bdolozeny najezd\b)/).pop().trim();
        const after = text.slice(end, end + 35).trimStart();
        if (/^(?:\/\s*h|h\b|kc\b|czk\b|eur\b|€|kw\b|ccm\b|cm3\b|koni\b)/.test(after)) continue;
        if (!unit && /^[,.](?:\s*-|\d)/.test(after)) continue;
        if (/(?:l|litru?)\s*\/$/.test(before)) continue;
        if (/^(?:mt\s*h|mh|moto\s*h(?:od\w*)?|hodin\w*|zpatky|zpet)\b/.test(after)) continue;
        if (/\b(?:posledni proveden\w*|posledni \d+\/\d+ pri|pri najezdu|na tlumici|dojazd\w*)\b/.test(before) ||
            /(?:^|[.:] )pneu najeto\b/.test(before) ||
            /^(?:probehla vymena|byl menen|byly meneny)\b/.test(after)) continue;
        if (/^(?:od|po) (?:posledni\w* |velke\w* )?(?:servis\w*|vymen\w*|oprav\w*)\b/.test(after)) continue;
        if (unit && /^\s*:/.test(after)) continue;
        if (/\b(?:desmo|servis) (?:delan\w*|proveden\w*)/.test(before)) continue;
        if (/\b(?:prodam|nabizim)\b[^.!?]{0,40}\b(?:vzduchovy filtr|sadu pneumatik|sadu kol)\b/.test(text)) continue;

        // V „Octavia 3 najeto 850 km“ patří popisek až k následujícímu číslu.
        const onDial = odometer.test(before) || (unit && /^(?:na (?:budiku|tachometru|tachu)|stav tachometru(?!\s*:?\s*\d))\b/.test(after));
        const explicit = label.test(before) || (unit && /^najeto\b/.test(after));
        const miles = !unit && /^(?:mil|mile|miles|mili|mi)\b/.test(after);
        if (!unit && !onDial && !explicit) continue;
        // Po useknutém „nájezd“ může následovat název motorky s objemem.
        if (!unit && !scale && !onDial && !/(?:najet[oaey]|najezd(?:em)?|ujeto)[\s:≈~=-]*(?:(?:cca|asi|zhruba|priblizne|poctivych|pouze|jen) *)?$/.test(before)) continue;
        previousEnd = end;
        if (/\bfiltr\w* (?:ma|najel)\b/.test(before)) continue;
        const context = before.replace(/\b(?:\d+ rychlosti|vymenim)\b/g, "");
        if (!onDial && unrelated.test(context)) continue;
        if (!onDial && /\bmotor(?:u|em)?\b(?!\s+\d[.,]\d)/.test(before)) continue;

        const digits = number.replace(/[ .,]/g, "");
        // Krátký konec výpisu („najeto 10…“) může být začátek tisíců.
        if (!unit && !scale && !onDial && /^\d{1,2}$/.test(digits) && /^[.…]*$/.test(after)) continue;
        if (scale && digits.length > 3) continue;
        if (!unit && !scale && isPlausibleYear(Number(digits))) continue;
        const multiplier = (scale ? 1000 : 1) * (miles ? 1.609344 : 1);
        const min = Math.round(Number(digits.replace(/x/g, "0")) * multiplier);
        const max = Math.round(Number(digits.replace(/x/g, "9")) * multiplier);
        const approximate = min !== max || /\b(?:cca|asi|zhruba|priblizne)\b|[~≈]/.test(before);
        const priority = onDial ? 3 : explicit ? 2 : 1;
        // U stejného údaje vyhrává přesný zápis i nad výslovně označenou zkratkou.
        const rounded = !!scale || approximate;
        const sameThousands = best && Math.floor(best.min / 1000) === Math.floor(min / 1000);
        const preferPrecision = sameThousands && best.rounded !== rounded && priority < 3 && best.priority < 3;
        if (!best || (preferPrecision ? !rounded :
            priority > best.priority || (priority === best.priority && best.approximate && !approximate))) {
            best = { min, max, approximate, priority, rounded, excerpt: raw.trim() + (miles ? " mil" : "") };
        }
    }
    return best;
}

// Pořadí zdrojů určuje, který rok se použije pro filtr i štítek.
const YEAR_LABELS = {
    production: "Rok výroby",
    registration: "První registrace",
    model: "Modelový rok",
    stated: "Uvedený rok",
    title: "Rok z nadpisu",
    date: "Datum bez upřesnění"
};

function selectYear(years) {
    const yearSource = Object.keys(YEAR_LABELS).find(key => years[key] != null) ?? null;
    return { years, yearSource, year: yearSource ? years[yearSource] : null };
}

function detectYears(normalized, title) {
    const years = {};
    const excerpts = {};
    const description = normalized.startsWith(title) ? normalized.slice(title.length) : normalized;
    // Nadpis a popis zpracujeme zvlášť, aby se kontext nepřenášel přes jejich hranici.
    for (const [part, isTitle] of [[title, true], [description, false]]) {
        const text = part.replace(/\s+/g, " ").replace(/\b(rv|my)(?=\d{4}\b)/g, "$1 ");
        const dates = /(?<![a-z0-9])(?:(?:(\d{1,2})\s*[./-]\s*)?(0?[1-9]|1[0-2])\s*[./-]\s*)?((?:19|20)\d{2})(?![a-z0-9])/g;
        let previousEnd = 0;
        for (const match of text.matchAll(dates)) {
            const [, day, month, rawYear] = match;
            const year = Number(rawYear);
            const before = text.slice(previousEnd, match.index).split(/[,;!?]/).pop()
                .trim().replace(/[\s:=(–-]+$/, "");
            previousEnd = match.index + match[0].length;
            if (!isPlausibleYear(year)) continue;
            const after = text.slice(previousEnd).trimStart();
            if (/^(?:km\b|kc\b|eur\b|€|ccm\b|cm[³3]|cc\b|kw\b|[,.]-)/.test(after)) continue;

            let source;
            if (/\b(?:r\.?\s*v\.?|rok vyroby|vyroben[oaey]?|vyroba)(?: v roce)?$/.test(before)) {
                source = "production";
            } else if (/\b(?:registrace|registrovan[oaey]?|(?:do|v) provozu)(?: od| v roce)?$/.test(before)) {
                source = "registration";
            } else if (/\b(?:modelovy rok|modelovy rocnik|my)$/.test(before)) {
                source = "model";
            } else {
                if (day || (before === "/" && /\bstk\b[^,;!?]*$/.test(text.slice(0, match.index)))) continue;
                if (/\b(?:stk|technick\w*|emise|servis\w*|vymen\w*|rozvod\w*|olej\w*|oprava|vlozen\w*|pridan\w*|aktualizovan\w*|najeto|najezd|cena|registrace)\b/.test(before)) continue;
                if (year === 2008 && /\bpeugeot(?: e)?$/.test(before)) continue;
                if (year === 2000 && /\bhonda s$/.test(before)) continue;
                if (/\b(?:rok|rocnik)$/.test(before)) source = "stated";
                else if (month) source = "date";
                else if (isTitle) source = "title";
                else continue;
            }
            years[source] ??= year;
            excerpts[source] ??= (before.slice(-32) + " " + match[0]).trim();
        }
    }
    const result = selectYear(years);
    return { ...result, yearExcerpt: excerpts[result.yearSource] };
}

const FUEL_GROUPS = { gas: ["lpg", "cng"], hybrid: ["hev", "phev", "mhev"] };

function matchesFuel(stats, fuel, includeUnknown) {
    const matches = key => key === fuel || FUEL_GROUPS[fuel]?.includes(key);
    if (stats.detectedFuels.some(matches)) return true;
    if (stats.excludedFuels.some(key => key === fuel || FUEL_GROUPS[key]?.includes(fuel))) return false;
    return !stats.detectedFuels.length && Boolean(includeUnknown);
}

// Přednost má přesnější zdroj. Druhý může doplnit např. LPG k benzínu,
// nikoli přidat naftu k benzínu nebo spalovací motor k čistému elektromobilu.
function combineFuels(primary, secondary) {
    const excludedFuels = [...new Set([...primary.excludedFuels, ...secondary.excludedFuels])];
    const fuels = new Set();
    for (const key of [...primary.detectedFuels, ...secondary.detectedFuels]) {
        if (excludedFuels.some(no => no === key || FUEL_GROUPS[no]?.includes(key))) continue;
        if (fuels.has("ev") || (key === "ev" && fuels.size)) continue;
        if (key === "diesel" && (fuels.has("petrol") || fuels.has("gas") || fuels.has("lpg") || fuels.has("cng"))) continue;
        if (fuels.has("diesel") && ["petrol", "gas", "lpg", "cng"].includes(key)) continue;
        if (Object.values(FUEL_GROUPS).some(group => group.includes(key) && group.some(k => fuels.has(k)))) continue;
        fuels.add(key);
    }
    for (const [generic, specific] of Object.entries(FUEL_GROUPS)) {
        if (specific.some(key => fuels.has(key))) fuels.delete(generic);
    }
    return { detectedFuels: [...fuels], excludedFuels };
}

// Vzory připravíme jednou pro všechny inzeráty. Delší shoda má přednost
// před svou částí (např. „plug-in hybrid“ před „hybrid“).
const FUEL_SCANNERS = [...Object.entries(FUEL_PATTERNS), ["ev", { regex: ELECTRIC_ONLY_REGEX }]]
    .map(([key, { regex }]) => [key, new RegExp(regex.source, regex.flags + "g")]);

function readFuelText(text, explicit, ordinary, excerpts) {
    const negated = /\b(?:neni|nejde o|nejedna se o|ne|nikoliv?|bez|zadny|zadna|nechci)(?: to)?(?: zadny)?(?: \d[.,]\d)?\s*$/;
    for (const sentence of text.split(/[;!?\n]|\.(?=\s|$)/)) {
        // „Vyměním Octavii za …“ zachová nabízené auto i jeho motor.
        const offer = sentence.replace(/\b(?:vymenim|vymen[ayu]|vymenit|vymenil bych|vymenou)\b(.*?)\bza\b.*$/, "$1");
        for (const clause of offer.split(/,(?!\d)/)) {
            const target = /\bpalivo\b/.test(clause) ? explicit : ordinary;
            const hits = [];
            for (const [key, regex] of FUEL_SCANNERS) {
                for (const match of clause.matchAll(regex)) {
                    hits.push({ key, start: match.index, end: match.index + match[0].length });
                }
            }
            hits.sort((a, b) => a.start - b.start || b.end - a.end);
            let previousEnd = 0;
            let negative = false;
            for (const { key, start, end } of hits) {
                if (start < previousEnd) continue;
                const before = clause.slice(previousEnd, start);
                negative = negated.test(before) || (negative && /^\s*(?:ani|a|\/)\s*$/.test(before))
                    || /^\s+nechci\b/.test(clause.slice(end));
                const list = negative ? target.excludedFuels : target.detectedFuels;
                list.push(key);
                if (!negative) excerpts[key] ??= clause.slice(start, end);
                previousEnd = end;
            }
        }
    }
}

function detectFuels(normalized, title) {
    const empty = () => ({ detectedFuels: [], excludedFuels: [] });
    if (IS_MOTO) return empty();
    const explicit = empty();
    const heading = empty();
    const body = empty();
    const excerpts = {};
    readFuelText(title, explicit, heading, excerpts);
    readFuelText(normalized.startsWith(title) ? normalized.slice(title.length) : normalized, explicit, body, excerpts);
    for (const source of [heading, body, explicit]) {
        // Bez dalšího důkazu nerozhodujeme mezi dvěma různými motorizacemi.
        if (source.detectedFuels.includes("diesel") && source.detectedFuels.includes("petrol")) {
            source.detectedFuels = source.detectedFuels.filter(key => key !== "diesel" && key !== "petrol");
        }
    }
    return { ...combineFuels(explicit, combineFuels(heading, body)), fuelExcerpts: excerpts };
}

// PS a české „koně“ jsou metrické, HP značí mechanickou koňskou sílu.
const KW_PER_UNIT = { kw: 1, ps: 0.73549875, koni: 0.73549875, hp: 0.7456998715822702 };

function parsePowerLimit(value) {
    if (!/^\d+(?:[.,]\d+)?$/.test(value)) return null;
    const number = Number(value.replace(",", "."));
    return Number.isFinite(number) ? number : null;
}

// V rámci stejného zdroje má přímý údaj v kW přednost před přepočtem.
function preferredPower(first, second) {
    if (!first || (second?.unit === "kw" && first.unit !== "kw")) return second;
    // „TCe 90,67 kW“ může spojit označení motoru a výkon. Čárku bereme
    // jako oddělovač jen tehdy, když další údaj v kW potvrzuje druhé číslo.
    if (first.unit === "kw" && second?.unit === "kw") {
        const suffix = first.excerpt?.match(/,([1-9]\d{1,2})\s*kw$/i);
        if (suffix && Number(suffix[1]) === second.kw) return second;
    }
    return first;
}

function selectPower(power) {
    const selected = power.seller ?? power.stated ?? power.tp;
    return { power, powerKw: selected?.kw ?? null };
}

function detectPower(text) {
    const pattern = /(?<!\d)(?<!\d[.,])(\d{1,4}(?:[.,]\d+)?)\s*(kw|ps|hp|koni)(?![a-z0-9])/g;
    const tp = /(?:\b(?:v|dle|podle|ve)\s+)?\b(?:tp|technickem prukazu|technicaku|papirech)\s*[:=-]?\s*$/;
    const seller = /\b(?:otevren[ayo]?|odskrcen[ayo]?|omezen[ayo]?|skrcen[ayo]?|realne|skutecny vykon|aktualne|po uprave|ve skutecnosti)(?:\s+na)?\s*[:=-]?\s*$/;
    const power = {};
    let previousEnd = 0;
    let previousRole = null;
    for (const match of text.matchAll(pattern)) {
        const value = Number(match[1].replace(",", "."));
        const unit = match[2];
        const before = text.slice(previousEnd, match.index);
        previousEnd = match.index + match[0].length;
        const after = text.slice(previousEnd);
        if (unit === "kw") {
            if (value < (IS_MOTO ? 4 : 25) || value > 800) continue;
        } else if (value < (IS_MOTO ? 5 : 35) || value > 1000) continue;

        let role = "stated";
        if (seller.test(before)) role = "seller";
        else if (tp.test(before) || /^\s*\(?v\s+tp\b(?!\s*[:=-]?\s*\d)/.test(after)) role = "tp";
        // „V TP 35 kW (48 PS)“ popisuje jediný výkon ve dvou jednotkách.
        else if (previousRole && /^\s*[(=/]\s*$/.test(before) && power[previousRole].unit !== unit) {
            role = previousRole;
        }
        const reading = { value, unit, kw: value * KW_PER_UNIT[unit], excerpt: match[0] };
        power[role] = preferredPower(power[role], reading);
        previousRole = role;
    }
    return selectPower(power);
}

function mergePower(list, detail) {
    const power = {};
    for (const role of ["tp", "seller", "stated"]) {
        const reading = preferredPower(detail[role], list[role]);
        if (reading) power[role] = reading;
    }
    return selectPower(power);
}

// Extrakce výkonu, paliva, roku výroby, nájezdu (km) a objemu (ccm) z textu inzerátu
function analyzeAdText(text, titleText = "", source = "listing") {
    // Odstraníme datum vložení inzerátu, např. "[29.10. 2026]", aby nepletlo rok výroby
    const stripDate = (str) => str.replace(/\[\s*\d{1,2}\.\d{1,2}\.\s*\d{4}\s*\]/g, "");
    const cleanText = stripDate(text);
    const cleanTitle = stripDate(titleText);
    const normalized = normalizeText(cleanText);

    const { power, powerKw } = detectPower(normalized);

    // 3. Rok výroby
    const yearInfo = detectYears(normalized, normalizeText(cleanTitle));
    const year = yearInfo.year;

    // 4. Nájezd v km
    const mileage = detectMileage(normalized);
    const mileageKm = mileage?.min ?? null;

    // 5. Objem v ccm (jen motorky)
    const volume = IS_MOTO ? detectCcm(normalized, yearInfo) : { ccm: null, ccmInferred: false };

    // 6. Palivo (jen auta)
    const fuels = detectFuels(normalized, normalizeText(cleanTitle));

    const classification = classifyAd(normalized, cleanTitle, year, mileageKm, powerKw);
    const { yearExcerpt, ...yearStats } = yearInfo;
    const { fuelExcerpts, ...fuelStats } = fuels;
    const { ccmExcerpt, ...volumeStats } = volume;
    const evidence = { detectedFuels: {} };
    const note = (match, confidence) => ({ source, excerpt: excerptOf(cleanText, normalized, match), confidence });
    const reading = power.seller ?? power.stated ?? power.tp;
    if (reading) evidence.powerKw = note(reading.excerpt, reading.unit === "kw" ? "high" : "medium");
    if (year !== null) evidence.year = note(yearExcerpt, yearInfo.yearSource === "production" ? "high" : "medium");
    if (mileage) evidence.mileageKm = note(mileage.excerpt, mileage.approximate ? "low" : mileage.priority > 1 ? "high" : "medium");
    if (volume.ccm !== null) evidence.ccm = note(ccmExcerpt, volume.ccmInferred ? "low" : "high");
    for (const fuel of fuels.detectedFuels) evidence.detectedFuels[fuel] = note(fuelExcerpts[fuel], "medium");
    return { power, powerKw, ...yearStats, mileage, mileageKm, ...volumeStats, ...fuelStats, classification, evidence };
}

function excerptOf(text, normalized, match, index = match ? normalized.indexOf(match) : -1) {
    if (index < 0) return match || text.slice(0, 80);
    return text.slice(Math.max(0, index - 24), index + match.length + 24).trim();
}

// Varianta (např. CRF1000L) může určit generaci i bez roku.
function inferCcmFromModel(normalizedText, year = null, evidence = {}) {
    const offered = offeredModelText(normalizedText);
    // Samotný rozsah „2020/2021“ generaci neurčuje. Samostatný rok z detailu ano.
    const withoutRanges = offered.replace(/\b(?:19|20)\d{2}\s*[-–/]\s*(?:19|20)\d{2}\b/g, "");
    if (year != null && offered.includes(String(year)) && !withoutRanges.includes(String(year))) year = null;
    for (const [model, spec] of Object.entries(MOTO_CCM)) {
        const hit = findOfferedModel(offered, model);
        if (hit === null) continue;
        evidence.ccmExcerpt = hit;
        if (typeof spec === "number") return spec;

        const variants = spec.filter(row => row.variant?.test(offered));
        if (variants.length > 1) return null;
        if (year == null) return variants[0]?.ccm ?? null;
        const candidates = (variants.length ? variants : spec).filter(row =>
            (row.from == null || year >= row.from) && (row.to == null || year <= row.to) &&
            (variants.length || !row.requires || row.requires.test(offered)));
        return candidates.length === 1 ? candidates[0].ccm : null;
    }
    return null;
}

function detectCcm(text, yearInfo) {
    const offered = offeredModelText(text);
    // Údaj o objemu může být desetinný nebo s mezerou mezi tisíci a stovkami.
    const pattern = /(?<!\d)(?<!\d[.,])(\d\s\d{3}|\d{2,4})(?:[.,](\d+))?\s*(?:ccm|cm[³3]|cc)(?![a-z0-9])/g;
    for (const [raw, whole, fraction] of offered.matchAll(pattern)) {
        const ccm = Number(whole.replace(/\s/g, "") + "." + (fraction ?? "0"));
        if (ccm >= 49 && ccm <= 2500) return { ccm, ccmInferred: false, ccmExcerpt: raw };
    }

    // Datum registrace může být opožděné. Při změně generace rozhoduje modelový rok.
    return estimateCcm(offered, yearInfo);
}

function estimateCcm(text, yearInfo) {
    const { model, production, stated, title } = yearInfo.years;
    const info = {};
    const ccm = inferCcmFromModel(text, model ?? production ?? stated ?? title, info);
    return { ccm, ccmInferred: ccm !== null, ccmText: text, ...info };
}

function mergeCcm(list, detail, yearInfo) {
    if (!IS_MOTO) return { ccm: null, ccmInferred: false };
    // Údaj s jednotkou má i ve výpisu přednost před katalogovým odhadem z detailu.
    for (const stats of [detail, list]) {
        if (stats.ccm !== null && !stats.ccmInferred) return { ccm: stats.ccm, ccmInferred: false };
    }
    // Rok a model mohou být v různých částech inzerátu.
    return estimateCcm([detail.ccmText, list.ccmText].join("\n"), yearInfo);
}

function listingText(ad) {
    const title = ad.querySelector(".nadpis")?.textContent ?? "";
    const description = ad.querySelector(".popis")?.textContent ?? "";
    return { title, rawText: `${title} ${description}` };
}

function evaluateSingleAd(ad, filters, mustHaveWords, mustNotHaveWords) {
    if (ad.dataset.bssDeleted === "1") return false;
    if (ad._bssDetail && ad._bssExpires <= Date.now()) {
        delete ad._bssDetail;
        delete ad._bssStats;
        delete ad._bssVin;
        delete ad.dataset.bssDetail;
    }
    const { title, rawText } = ad._bssDetail ?? listingText(ad);
    const normalizedText = normalizeText(rawText);

    const adStats = ad._bssStats ??= analyzeAdText(rawText, title);
    const vin = ad._bssVin !== undefined ? ad._bssVin : findVinInText(rawText);
    const mode = filters.precision || (filters.includeUnknown ? "extended" : "strict");
    let conflict = "", uncertain = "";
    if (isHiddenByType(adStats, filters)) {
        conflict = adStats.classification.kind === "part" ? "Díly a příslušenství" : "Poptávka";
    }

    // 1. Model – jako celé slovo (viz modelMatches)
    const textEvidence = (match, confidence, index) => ({
        source: ad._bssDetail ? "detail" : "listing",
        excerpt: excerptOf(rawText, normalizedText, match, index), confidence
    });
    if (needsBrandCheck(filters.brand)) {
        const make = seatOrCupra(title, normalizedText);
        if (!make) uncertain ||= "Značka – chybí údaj";
        else if (make !== filters.brand) conflict ||= "Jiná značka – " + ACTIVE_DATA[make].name;
    }
    const modelHit = filters.model ? findOfferedModel(offeredModelText(normalizedText), filters.model) : null;
    adStats.evidence.model = modelHit ? textEvidence(modelHit, "medium") : null;
    if (filters.model && !modelHit) conflict ||= "Model nenalezen";

    // Chybějící údaj nesmí zakrýt rozpor s dalším filtrem.
    function range(label, value, min, max, inferred = false) {
        if (min == null && max == null) return;
        if (value == null) uncertain ||= label + " – chybí údaj";
        else if ((min != null && value < min) || (max != null && value > max)) {
            conflict ||= label + " mimo rozsah";
        } else if (inferred && filters.precision) uncertain ||= label + " – odhad";
    }
    range("Výkon", adStats.powerKw, filters.powerMin, filters.powerMax);
    range("Rok", adStats.year, filters.yearMin, filters.yearMax, adStats.yearSource !== "production");
    if (filters.kmMax != null) {
        const km = adStats.mileage;
        if (!km) uncertain ||= "Nájezd – chybí údaj";
        else if (km.min > filters.kmMax) conflict ||= "Nájezd nad limitem";
        else if (km.max > filters.kmMax) uncertain ||= "Nájezd – rozsah přesahuje limit";
        else if (filters.precision && km.approximate && km.min === km.max) uncertain ||= "Nájezd – odhad";
    }
    if (!IS_MOTO && filters.fuel) {
        if (!matchesFuel(adStats, filters.fuel, true)) conflict ||= "Nevyhovující palivo";
        else if (!adStats.detectedFuels.length) uncertain ||= "Palivo – chybí údaj";
    }
    if (IS_MOTO) range("Objem", adStats.ccm, filters.ccmMin, filters.ccmMax, adStats.ccmInferred);

    // 6. Režim všechna / alespoň jedno platí jen pro požadované výrazy.
    const keywords = checkKeywords(normalizedText, filters, mustHaveWords, mustNotHaveWords);
    adStats.evidence.keywords = Object.create(null);
    for (const [term, hit] of keywords.hits) {
        adStats.evidence.keywords[term] = textEvidence(hit[0], hit[0] === term ? "high" : "medium", hit.index);
    }
    if (keywords.blocked) conflict ||= "Zakázaný výraz";
    if (!keywords.satisfied) conflict ||= "Chybí požadovaný výraz";

    const state = conflict || (uncertain && mode === "strict") ? "hidden" : uncertain ? "review" : "confirmed";
    const matches = state === "confirmed" || (state === "review" && mode === "extended");
    ad._bssResult = { state, reason: conflict || uncertain, matches };
    renderBadges(ad, adStats, vin);
    showResult(ad);
    return matches;
}

function showResult(ad) {
    const result = ad._bssResult;
    if (!result || ad.dataset.bssDeleted) return;
    const toggle = result.state === "review" ? "bss-review" : "bss-reveal";
    const visible = result.matches || document.getElementById?.(toggle)?.checked;
    ad.style.display = visible ? "" : "none";
}

function processCurrentPageAds() {
    for (const id of ["bss-review", "bss-reveal"]) {
        const toggle = document.getElementById(id);
        if (toggle) toggle.checked = false;
    }
    const search = startSearch(getFormFilters());
    const ads = document.querySelectorAll(".inzeraty.inzeratyflex");
    if (!ads.length) {
        updateStatusText();
        return;
    }

    const { filters } = search;
    const mustHaveWords = parseKeywords(filters.keywordsIn);
    const mustNotHaveWords = parseKeywords(filters.keywordsOut);

    ads.forEach((ad) => {
        evaluateSingleAd(ad, filters, mustHaveWords, mustNotHaveWords);
    });

    search.initialLoad = !!document.getElementById("bss-load-more-btn") && !noMorePages;
    updateStatusText();
    if (needsMoreResults(search)) {
        return fetchUntilMatchesFound(AUTO_FETCH_THRESHOLD - search.visibleCount);
    }
    return enrichAdsFromDetails(search);
}

function needsMoreResults(search) {
    return search.initialLoad && search.visibleCount < AUTO_FETCH_THRESHOLD &&
        !noMorePages && !search.stopped && !search.controller.signal.aborted && Date.now() >= pausedUntil;
}

function updateStatusText() {
    const allAds = document.querySelectorAll(".inzeraty.inzeratyflex");
    const counts = { confirmed: 0, review: 0, hidden: 0 };
    const reasons = new Map();
    let added = 0;
    allAds.forEach(ad => {
        const result = ad._bssResult;
        const deleted = ad.dataset?.bssDeleted;
        const state = deleted ? "hidden" : result?.state ?? (ad.style.display === "none" ? "hidden" : "confirmed");
        counts[state]++;
        if (state === "confirmed" && activeSearch?.batch.has(ad)) added++;
        if (state === "confirmed") return;
        const group = state === "review" ? "K ověření" : "Skryté";
        const reason = group + " · " + (deleted ? "Inzerát odstraněn" : result?.reason || "Ostatní");
        reasons.set(reason, (reasons.get(reason) || 0) + 1);
    });
    if (activeSearch) {
        activeSearch.added = added;
        // Dočasné zobrazení skrytých inzerátů nesmí snížit počet hledaných nabídek.
        activeSearch.visibleCount = counts.confirmed + (activeSearch.filters.precision === "extended" ? counts.review : 0);
    }
    updateLoadingProgress(activeSearch);
    const summary = document.getElementById("bss-counts");
    if (summary) {
        summary.textContent = `Potvrzené shody (${counts.confirmed}) · K ověření (${counts.review}) · Skryté (${counts.hidden})`;
        document.getElementById("bss-reasons").textContent = [...reasons]
            .map(([reason, count]) => reason + " (" + count + ")").join("\n");
        document.getElementById("bss-review-label").hidden = !counts.review || activeSearch?.filters.precision === "extended";
    }

    const status = document.getElementById("bss-status");
    if (status) {
        const delta = added ? " (+" + added + ")" : "";
        const pages = activeSearch?.pages ? " · Stránky navíc " + activeSearch.pages : "";
        status.textContent = allAds.length
            ? "Shody " + counts.confirmed + delta + " · Prohledáno " + allAds.length + pages
            : "Žádné inzeráty ve výpisu";
    }
}

function adKey(link) {
    const href = link?.getAttribute("href");
    if (!href) return null;
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return null;
    return url.pathname.match(/^\/inzerat\/(\d+)(?:\/|$)/)?.[1] ?? null;
}

// Na Bazoši se počet inzerátů na stránce může měnit. Další krok určuje odkaz.
function readPagination(doc, base) {
    const nav = doc.querySelector(".strankovani");
    if (!nav) return { reason: "layout" };
    const number = Number(nav.querySelector(".cisla")?.textContent);
    const links = [...nav.querySelectorAll("a[href]")];
    const next = links.find(a => a.rel === "next" || /^(další|ďalšia)(?:\s|$)/iu.test(a.textContent.trim()))
        ?? links.find(a => number > 0 && Number(a.textContent) === number + 1);
    if (!next) {
        const last = number > 1 && links.length && links.every(a =>
            (Number(a.textContent) > 0 && Number(a.textContent) < number) || /^předchozí/i.test(a.textContent.trim()));
        return { reason: last ? "end" : "layout" };
    }
    const href = next.getAttribute("href");
    if (!href) return { reason: "layout" };
    const url = new URL(href, base);
    if (url.origin !== window.location.origin) return { reason: "layout" };
    const current = new URL(base).searchParams;
    if (current.get("hlokalita")) {
        for (const key of ["hlokalita", "humkreis"]) {
            if (current.get(key) && current.get(key) !== url.searchParams.get(key)) {
                url.searchParams.set(key, current.get(key));
            }
        }
    }
    url.hash = "";
    return { url: url.href, number: number > 0 ? number + 1 : Number(next.textContent) || "?" };
}



async function fetchUntilMatchesFound(targetNewMatches = 5, maxPagesToScan = MAX_PAGES_PER_SCAN) {
    const search = activeSearch ?? startSearch(getFormFilters());
    if (search.stopped || search.controller.signal.aborted || search.loadingPages || noMorePages || Date.now() < pausedUntil) return;

    const anchor = document.getElementById("bss-load-more-wrap");
    if (!anchor?.parentNode || !document.getElementById("bss-load-more-btn")) {
        return enrichAdsFromDetails(search);
    }

    // Při ručním načtení dalších stránek dostanou výpisy přednost před detaily.
    if (search.loadingDetails) {
        interruptLoading(search);
        search.controller = new AbortController();
    }
    const { filters, controller: { signal } } = search;
    if (!search.queue.length) collectDetailJobs(search, document.querySelectorAll(".inzeraty.inzeratyflex"));
    search.loadingPages = true;
    const mustHaveWords = parseKeywords(filters.keywordsIn);
    const mustNotHaveWords = parseKeywords(filters.keywordsOut);

    if (!search.scan && !search.initialLoad) search.batch.clear();
    const scan = search.scan ??= { targetNewMatches, maxPagesToScan, newlyMatchedCount: 0, pagesScanned: 0 };
    search.pageMessage = "";
    let stopReason = null;
    if (!paginationState) {
        visitedPages.add(window.location.href);
        paginationState = readPagination(document, window.location.href);
    }

    while (scan.newlyMatchedCount < scan.targetNewMatches && scan.pagesScanned < scan.maxPagesToScan) {
        const { url, reason } = paginationState;
        if (reason || visitedPages.has(url)) {
            stopReason = reason || "cycle";
            break;
        }
        updateStatusText();
        await sleep(REQUEST_DELAY_MS, signal);
        if (signal.aborted) return;
        if (Date.now() < pausedUntil) { stopReason = "error"; break; }
        try {
            const response = await fetch(url, { signal });
            if (signal.aborted) return;
            if (response.status === 429) pauseRequests(response);
            if (!response.ok) {
                stopReason = "error";
                break;
            }
            const base = response.url || url;
            if (new URL(base).origin !== window.location.origin) {
                stopReason = "layout";
                break;
            }
            if (visitedPages.has(base)) {
                stopReason = "cycle";
                break;
            }
            const html = await response.text();
            if (signal.aborted) return;
            const doc = new DOMParser().parseFromString(html, "text/html");
            const rows = [...doc.querySelectorAll(".inzeraty.inzeratyflex")].map(ad => ({
                ad, key: adKey(ad.querySelector("h2.nadpis a"))
            }));
            if (!rows.length || rows.some(row => !row.key)) {
                stopReason = "layout";
                break;
            }
            const following = readPagination(doc, base);
            if (following.reason === "layout") {
                stopReason = "layout";
                break;
            }
            let added = 0;
            const newAds = [];
            for (const { ad, key } of rows) {
                if (seenAdUrls.has(key)) continue;
                sanitizeAdNode(ad);
                const matches = evaluateSingleAd(ad, filters, mustHaveWords, mustNotHaveWords);
                anchor.parentNode.insertBefore(ad, anchor);
                seenAdUrls.add(key);
                newAds.push(ad);
                search.batch.add(ad);
                added++;
                if (matches) scan.newlyMatchedCount++;
            }
            if (!added) {
                stopReason = "cycle";
                break;
            }

            // Teprve úspěšně zpracovaná stránka posune kurzor pro další kliknutí.
            collectDetailJobs(search, newAds);
            scan.pagesScanned++;
            search.pages++;
            visitedPages.add(url).add(base);
            paginationState = following;
            if (following.reason || visitedPages.has(following.url)) {
                stopReason = following.reason || "cycle";
                break;
            }
        } catch (err) {
            if (signal.aborted) return;
            console.error("Chyba při načítání stránky Bazoše:", err);
            stopReason = "error";
            break;
        }
    }

    noMorePages = stopReason === "end";
    if (stopReason) search.initialLoad = false;
    search.loadingPages = false;
    search.scan = null;
    search.blocked = stopReason === "cycle" && visitedPages.has(paginationState.url);
    search.retry = ["error", "layout", "cycle"].includes(stopReason);
    search.pageMessage = {
        end: "Konec stránek",
        error: "Chyba načítání stránky",
        layout: "Nerozpoznané stránkování",
        cycle: "Stránky se opakují"
    }[stopReason] || "";
    updateStatusText();


    return enrichAdsFromDetails(search);
}

// Sestaví řadu štítků z výsledků analyzeAdText (používá se v seznamu i na detailu inzerátu)
function buildBadges(stats, vin = null) {
    const container = document.createElement("div");
    container.className = "bss-ad-badges";
    // Odkaz na historii vozidla je vždy jako první štítek (pokud je VIN v textu)
    if (vin) container.appendChild(buildVinCheckLink(vin));

    const add = (cls, text, title = "", evidence = null) => {
        const tag = document.createElement(evidence ? "button" : "span");
        tag.className = `bss-tag ${cls}`;
        tag.textContent = text;
        if (evidence) {
            const source = evidence.source === "combined" ? "Výpis a detail" : evidence.source === "detail" ? "Detail" : "Výpis";
            const level = { high: "vysoká", medium: "střední", low: "nízká" }[evidence.confidence];
            title = [title, source + " · jistota " + level, evidence.excerpt].filter(Boolean).join("\n");
            tag.type = "button";
            tag.setAttribute?.("aria-expanded", "false");
            tag.addEventListener?.("click", () => {
                const expanded = tag.getAttribute("aria-expanded") === "true";
                container.querySelector(".bss-evidence")?.remove();
                container.querySelectorAll("button").forEach(button => button.setAttribute("aria-expanded", "false"));
                if (expanded) return;
                const info = document.createElement("span");
                info.className = "bss-evidence";
                info.textContent = title;
                tag.setAttribute("aria-expanded", "true");
                tag.after(info);
            });
        }
        if (title) tag.title = title;
        container.appendChild(tag);
    };

    if (stats.year !== null) {
        const source = stats.yearSource;
        const prefix = source === "registration" || source === "model" ? YEAR_LABELS[source] + " " : "";
        const details = Object.keys(YEAR_LABELS)
            .filter(key => stats.years[key] != null)
            .map(key => `${YEAR_LABELS[key]}: ${stats.years[key]}`);
        add("bss-tag-year", `📅 ${prefix}${stats.year}`, details.join("\n"), stats.evidence.year);
    }
    if (stats.powerKw !== null) {
        const { seller, stated, tp } = stats.power;
        const reading = seller ?? stated ?? tp;
        const format = item => item.kw.toLocaleString("cs-CZ", { maximumFractionDigits: 2 }) + " kW";
        const label = reading === tp ? "TP " : seller ? "Prodejce " : "";
        const extra = tp && reading !== tp ? ` · TP ${format(tp)}` : "";
        const original = reading.unit === "koni" ? "koní" : reading.unit.toUpperCase();
        const title = `Výkon použitý pro filtr: ${reading.value.toLocaleString("cs-CZ")} ${original}`;
        add("bss-tag-power", `⚡ ${label}${format(reading)}${extra}`, title, stats.evidence.powerKw);
    }
    if (stats.ccm !== null) {
        add(
            "bss-tag-ccm",
            `🔧 ${stats.ccmInferred ? "≈ " : ""}${stats.ccm.toLocaleString("cs-CZ")} cm³`,
            stats.ccmInferred ? "Katalogový odhad podle modelu a dostupných údajů o generaci" : "",
            stats.evidence.ccm
        );
    }
    stats.detectedFuels.forEach((key) => add("bss-tag-fuel", `⛽ ${FUEL_PATTERNS[key].label}`, "", stats.evidence.detectedFuels[key]));
    if (stats.mileage) {
        const { min, max, approximate } = stats.mileage;
        const value = min === max ? formatKm(min) : `${formatKm(min)}–${formatKm(max)}`;
        add("bss-tag-km", `🛣️ ${approximate ? "≈ " : ""}${value} km`, "", stats.evidence.mileageKm);
    }

    const hasAnyParam =
        stats.powerKw !== null || stats.year !== null || stats.mileageKm !== null || stats.ccm !== null || stats.detectedFuels.length > 0;
    if (!hasAnyParam) add("bss-tag-unknown", "ℹ️ Bez parametrů v textu");

    return container;
}

function renderBadges(ad, stats, vin = null) {
    const oldBadges = ad.querySelector(".bss-ad-badges");
    if (oldBadges) oldBadges.remove();

    const descEl = ad.querySelector(".popis");
    if (!descEl) return;

    const badges = buildBadges(stats, vin);
    const result = ad._bssResult;
    if (result?.reason) {
        const note = document.createElement("span");
        note.className = "bss-result-" + result.state;
        note.textContent = (result.state === "review" ? "K ověření · " : "Skryto · ") + result.reason;
        badges.prepend(note);
    }
    descEl.parentNode.insertBefore(badges, descEl);
}

// Detail inzerátu: štítky hned pod nadpisem, nad fotkami a popisem (funguje i na mobilu)
// ---- Odkaz na kontrolu historie vozidla podle VIN (autokuk.cz/vin/<VIN>) ----
// VIN = 17 znaků bez I, O, Q; musí obsahovat aspoň jedno písmeno a jednu číslici
const VIN_REGEX = /(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/g;
const VIN_CHECK_URL = "https://autokuk.cz/vin/";

function findVinInText(text) {
    const matches = (text || "").toUpperCase().match(VIN_REGEX) || [];
    return matches.find((m) => /[A-Z]/.test(m) && /[0-9]/.test(m)) || null;
}

function buildVinCheckLink(vin) {
    const link = document.createElement("a");
    link.className = "bss-vin-check";
    link.textContent = "🔍 Historie vozidla";
    link.title = `Otevře autokuk.cz pro VIN ${vin}`;
    link.href = VIN_CHECK_URL + encodeURIComponent(vin);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
}

function readAdDetail(doc) {
    const header = doc.querySelector("h1.nadpisdetail");
    const description = doc.querySelector(".popisdetail");
    // Chybějící blok nenahrazujeme textem celé stránky ani podobnými inzeráty.
    if (!header || !description) return null;
    const title = visibleTextOf(header);
    return title ? { title, text: visibleTextOf(description) } : null;
}

function initDetailBadges() {
    if (document.querySelector(".bss-detail-badges")) return;
    const detail = readAdDetail(document);
    if (!detail) return;
    const h1 = document.querySelector("h1.nadpisdetail");
    const fullText = `${detail.title} ${detail.text}`;
    const stats = analyzeAdText(fullText, detail.title, "detail");
    const vin = findVinInText(fullText);

    const bar = buildBadges(stats, vin);
    bar.classList.add("bss-detail-badges");

    const headerRow = h1.closest(".listainzerat, .inzeratydetail") || h1;
    headerRow.insertAdjacentElement("afterend", bar);
}


// ---- Doplnění údajů z detailu inzerátu ----
// Starší cache obsahovala i okolní stránku a zkracovala dlouhé popisy.
const DETAIL_CACHE_KEY = IS_MOTO ? "bss_moto_detail_cache_v2" : "bss_car_detail_cache_v2";
const DETAIL_DELAY_MS = 1500;
const DETAIL_TTL_MS = 15 * 60 * 1000;

function needsDetailData(stats, filters, normalized = "", title = "") {
    const keywords = checkKeywords(normalized, filters);
    if (keywords.blocked) return false;
    if (needsBrandCheck(filters.brand)) {
        const make = seatOrCupra(title, normalized);
        if (!make) return true;
        if (make !== filters.brand) return false;
    }
    if (filters.model && !modelMatches(normalized, filters.model)) {
        // Zkrácený výpis bez modelu ověříme. Jednoznačný nadpis jiné řady přeskočíme.
        const brand = ACTIVE_DATA[filters.brand];
        const heading = normalizeText(title).trim();
        const anotherModel = brand?.models.some(model => {
            if (model === filters.model || normalizeText(filters.model).startsWith(normalizeText(model))) return false;
            const name = normalizeText(brand.name + " " + model);
            return heading.startsWith(name) && !/^[a-z0-9]/.test(heading.slice(name.length));
        });
        return !anotherModel;
    }
    if ((filters.powerMin != null || filters.powerMax != null) && stats.powerKw === null) return true;
    if ((filters.yearMin || filters.yearMax) && stats.yearSource !== "production") return true;
    if (filters.kmMax != null && (!stats.mileage || stats.mileage.approximate)) return true;
    if (IS_MOTO && (filters.ccmMin || filters.ccmMax) && (stats.ccm === null || stats.ccmInferred)) return true;
    if (!IS_MOTO && filters.fuel && !stats.detectedFuels.length && !stats.excludedFuels.includes(filters.fuel)) return true;
    // Vyloučené slovo může být až za koncem náhledu.
    return !keywords.satisfied || keywords.hasExclusions;
}

function readDetailCache() {
    try {
        return JSON.parse(sessionStorage.getItem(DETAIL_CACHE_KEY) || "{}");
    } catch (e) {
        return {};
    }
}

async function fetchDetailText(url, signal) {
    if (new URL(url, window.location.href).origin !== window.location.origin) {
        throw new Error("Detail mimo Bazoš se nestahuje");
    }
    const cache = readDetailCache();
    if (cache[url]?.expires > Date.now()) return { ...cache[url].value, expires: cache[url].expires };

    const response = await fetch(url, { signal });
    signal?.throwIfAborted();
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status, response });

    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    signal?.throwIfAborted();
    const value = readAdDetail(doc);
    if (!value) throw new Error("Nenalezen nadpis nebo popis detailu");
    for (const key of Object.keys(cache)) {
        if (!(cache[key]?.expires > Date.now())) delete cache[key];
    }
    cache[url] = { value, expires: Date.now() + DETAIL_TTL_MS };
    const keys = Object.keys(cache);
    if (keys.length > 300) delete cache[keys[0]]; // omezíme velikost cache v sessionStorage
    try {
        sessionStorage.setItem(DETAIL_CACHE_KEY, JSON.stringify(cache));
    } catch (e) {
        // plná nebo nedostupná paměť – cache jen nepoužijeme
    }
    return { ...value, expires: cache[url].expires };
}

// Hodnoty z detailu mají přednost; když chybí, použije se výpis
function mergeStats(listStats, detailStats) {
    const mileage = (listStats.mileage?.priority ?? 0) > (detailStats.mileage?.priority ?? 0)
        ? listStats.mileage : detailStats.mileage;
    const yearInfo = selectYear({ ...listStats.years, ...detailStats.years });
    const merged = {
        ...mergePower(listStats.power, detailStats.power),
        ...yearInfo,
        mileage,
        mileageKm: mileage?.min ?? null,
        ...mergeCcm(listStats, detailStats, yearInfo),
        ...combineFuels(detailStats, listStats),
        classification: detailStats.classification.kind === "unknown"
            ? listStats.classification : detailStats.classification,
    };
    const list = listStats.evidence;
    const detail = detailStats.evidence;
    const evidence = { detectedFuels: {} };
    if (merged.powerKw !== null) {
        const role = merged.power.seller ? "seller" : merged.power.stated ? "stated" : "tp";
        evidence.powerKw = merged.power[role] === detailStats.power[role] ? detail.powerKw : list.powerKw;
    }
    if (merged.year !== null) evidence.year = detailStats.yearSource === merged.yearSource ? detail.year : list.year;
    if (mileage) evidence.mileageKm = mileage === detailStats.mileage ? detail.mileageKm : list.mileageKm;
    for (const fuel of merged.detectedFuels) {
        evidence.detectedFuels[fuel] = detail.detectedFuels[fuel] ?? list.detectedFuels[fuel];
    }
    if (merged.ccm !== null) {
        const origin = [detailStats, listStats].find(s => s.ccm === merged.ccm && s.ccmInferred === merged.ccmInferred);
        evidence.ccm = origin?.evidence.ccm ?? {
            source: "combined", confidence: "low",
            excerpt: [listStats.ccmText, detailStats.ccmText].map(text => text.slice(0, 50)).join(" … ")
        };
    }
    return { ...merged, evidence };
}

// Viditelné nabídky první, pak neúplné a nakonec ty s již známým rozporem.
function detailPriority(ad, stats, filters) {
    if (ad._bssResult?.matches ?? (ad.style.display !== "none")) return 0;
    const outside = (value, min, max) => value != null &&
        ((min != null && value < min) || (max != null && value > max));
    const conflict = outside(stats.powerKw, filters.powerMin, filters.powerMax) ||
        (stats.yearSource === "production" && outside(stats.year, filters.yearMin, filters.yearMax)) ||
        (!stats.ccmInferred && outside(stats.ccm, filters.ccmMin, filters.ccmMax)) ||
        (!stats.mileage?.approximate && outside(stats.mileageKm, null, filters.kmMax));
    return conflict ? 2 : 1;
}

function collectDetailJobs({ filters, queue, skipped }, ads) {
    if (!hasActiveClientFilters(filters)) return;
    for (const ad of ads) {
        if (ad.dataset.bssDeleted || skipped.has(ad)) continue;
        if (ad.dataset.bssDetail === "1" && ad._bssExpires > Date.now()) continue;
        const link = ad.querySelector("h2.nadpis a");
        if (!link) continue;
        const { title, rawText } = listingText(ad);
        const listStats = ad._bssStats ??= analyzeAdText(rawText, title);
        if (isHiddenByType(listStats, filters)) continue;
        if (ad._bssDetail || needsDetailData(listStats, filters, normalizeText(rawText), title)) {
            queue.push({ ad, link, listStats, priority: detailPriority(ad, listStats, filters) });
        }
    }
    queue.sort((a, b) => a.priority - b.priority);
}

function nextAdNeedingDetails(search = activeSearch ?? { filters: getFormFilters(), queue: [], skipped: new Set() }) {
    if (!search.queue.length) collectDetailJobs(search, document.querySelectorAll(".inzeraty.inzeratyflex"));
    return search.queue.shift() ?? null;
}

function applyDetail({ ad, listStats }, { title, text, expires }) {
    const rawText = `${title} ${text}`;
    const detailStats = analyzeAdText(rawText, title, "detail");
    ad._bssStats = mergeStats(listStats, detailStats);
    ad._bssDetail = { title, rawText };
    ad._bssVin = findVinInText(rawText);
    ad.dataset.bssDetail = "1";
    ad._bssExpires = expires ?? Date.now() + DETAIL_TTL_MS;
}

async function enrichAdsFromDetails(search = activeSearch ?? startSearch(getFormFilters())) {
    const { filters, controller: { signal } } = search;
    if (search.loadingDetails || signal.aborted || search.stopped) return;
    if (Date.now() < pausedUntil) {
        if (!search.queue.length) collectDetailJobs(search, document.querySelectorAll(".inzeraty.inzeratyflex"));
        search.stopped = search.queue.length > 0;
        updateStatusText();
        return;
    }
    search.loadingDetails = true;
    try {
        while (!signal.aborted && !search.loadingPages && Date.now() >= pausedUntil) {
            const job = nextAdNeedingDetails(search);
            if (!job) break;
            search.currentJob = job;
            updateLoadingProgress(search);
            const { ad, link } = job;

            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    const detail = await fetchDetailText(link.href, signal);
                    if (signal.aborted) return;
                    applyDetail(job, detail);
                    evaluateSingleAd(ad, filters, parseKeywords(filters.keywordsIn), parseKeywords(filters.keywordsOut));
                    updateStatusText();
                    break;
                } catch (err) {
                    if (signal.aborted) return;
                    if (err.status === 429) {
                        pauseRequests(err.response);
                        stopLoading();
                        return;
                    }
                    if (err.status === 404 || err.status === 410) {
                        ad.dataset.bssDeleted = "1";
                        ad.style.display = "none";
                        updateStatusText();
                        break;
                    }
                    const transient = !err.status || err.status === 408 || err.status >= 500;
                    if (!transient || attempt > 0) {
                        search.skipped.add(ad);
                        break;
                    }
                    await sleep(2 * DETAIL_DELAY_MS, signal);
                    if (signal.aborted || search.loadingPages || Date.now() < pausedUntil) return;
                }
            }
            search.currentJob = null;
            search.details++;
            updateLoadingProgress(search);
            await sleep(DETAIL_DELAY_MS, signal);
            // Mezi dávkami výpisů ověříme i detail. Ten může shodu doplnit nebo vyřadit.
            if (needsMoreResults(search)) break;
        }
    } finally {
        if (!signal.aborted) {
            search.loadingDetails = false;
            if (!search.loadingPages) updateStatusText();
        }
    }
    if (!signal.aborted && needsMoreResults(search)) {
        return fetchUntilMatchesFound(AUTO_FETCH_THRESHOLD - search.visibleCount);
    }
}

// ---- Volitelné skrytí původního menu kategorií a vyhledávání Bazoše ----
// Dva nezávislé přepínače v horní liště, oba defaultně VYPNUTO.
const NATIVE_TOGGLES = {
    menu: { key: "bss_hide_menu", id: "bss-hide-menu" },
    search: { key: "bss_hide_search", id: "bss-hide-search" },
};
const hiddenNodes = { menu: [], search: [] };

function findMenuBlocks() {
    const menu = document.querySelector(".menuleft");
    return menu && !menu.querySelector(".inzeraty.inzeratyflex") ? [menu] : [];
}

function findSearchBlocks() {
    const form = document.getElementById("formt");
    return form && !form.querySelector(".inzeraty.inzeratyflex") ? [form] : [];
}

const NATIVE_FINDERS = { menu: findMenuBlocks, search: findSearchBlocks };

const nativeHidden = { menu: false, search: false };

function applyNativeHide(kind, hide) {
    nativeHidden[kind] = hide;
    // Boční okraje se použijí jen když je něco skryté; po vypnutí se vrátí původní vzhled
    document.body.classList.toggle("bss-compact", nativeHidden.menu || nativeHidden.search);
    if (hide) {
        if (hiddenNodes[kind].length === 0) hiddenNodes[kind] = NATIVE_FINDERS[kind]();
        hiddenNodes[kind].forEach((node) => {
            node.style.display = "none";
        });
    } else {
        hiddenNodes[kind].forEach((node) => {
            node.style.display = "";
        });
        hiddenNodes[kind] = [];
    }
}

// Slogan "... bazar pro každého" – lišta s přepínači se vloží hned za něj
function findTaglineElement() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
        if (/bazar pro každého/i.test(node.nodeValue || "") && node.parentElement) {
            return node.parentElement;
        }
    }
    return null;
}

// Záložní kotva: logo Bazoše
function findLogoElement() {
    const candidates = document.querySelectorAll('a[href="/"], a[href="https://www.bazos.cz/"], a[href="https://auto.bazos.cz/"], a[href="https://motorky.bazos.cz/"]');
    for (const a of candidates) {
        if (a.querySelector("img, svg") || /bazoš/i.test(a.textContent || "")) return a;
    }
    return null;
}

function createNativeToggleBar() {
    const bar = document.createElement("div");
    bar.id = "bss-toggle-bar";
    bar.className = "bss-toggle-bar";
    bar.innerHTML = `
      <label class="bss-switch">
        <input type="checkbox" id="${NATIVE_TOGGLES.menu.id}">
        <span class="bss-slider" aria-hidden="true"></span>
        <span>Skrýt levé menu kategorií</span>
      </label>
      <label class="bss-switch">
        <input type="checkbox" id="${NATIVE_TOGGLES.search.id}">
        <span class="bss-slider" aria-hidden="true"></span>
        <span>Skrýt původní vyhledávání</span>
      </label>
    `;
    return bar;
}

function setupNativeToggles() {
    const bar = createNativeToggleBar();
    const anchor = findTaglineElement() || findLogoElement();
    if (anchor) {
        anchor.insertAdjacentElement("afterend", bar);
    } else {
        const panel = document.getElementById("bss-panel");
        if (panel) panel.parentNode.insertBefore(bar, panel);
    }

    Object.keys(NATIVE_TOGGLES).forEach((kind) => {
        const { key, id } = NATIVE_TOGGLES[kind];
        const box = document.getElementById(id);
        if (!box) return;

        let saved = false;
        try {
            saved = localStorage.getItem(key) === "1";
        } catch (e) {
            saved = false;
        }
        box.checked = saved;
        applyNativeHide(kind, saved);

        box.addEventListener("change", () => {
            try {
                localStorage.setItem(key, box.checked ? "1" : "0");
            } catch (e) {
                // localStorage nemusí být dostupný – přepínač funguje i bez uložení
            }
            applyNativeHide(kind, box.checked);
        });
    });
}

initSmartSearch();
