const assert = require("node:assert/strict");
const { URL } = require("node:url");
const { load } = require("./helpers.cjs");
const home = "https://auto.bazos.cz/skoda/";
const second = home + "40/?humkreis=50";
const third = home + "80/?humkreis=50";
const link = (textContent, href) => ({ textContent, getAttribute: () => href });
function page(number, next, ids) {
    const nav = {
        querySelector: () => ({ textContent: String(number) }),
        querySelectorAll: () => next ? [link("Další", next)] : [link("1", home)]
    };
    const ads = ids.map(id => ({
        id, dataset: {}, style: {}, querySelector: () => link("Octavia", "/inzerat/" + id + "/auto.php")
    }));
    return { querySelector: () => nav, querySelectorAll: () => ads };
}

function setup(responses) {
    const app = load("auto.bazos.cz");
    const calls = [], inserted = [], btn = {};
    app.document = page(1, "/skoda/40/?humkreis=50", [1]);
    const anchor = { parentNode: { insertBefore(ad) {
        inserted.push(ad.id);
        app.document.querySelectorAll().push(ad);
    } } };
    const progress = {};
    const nodes = { "bss-load-more-wrap": anchor, "bss-load-more-btn": btn, "bss-progress": progress, "bss-pause": {} };
    app.document.getElementById = id => nodes[id] ?? null;
    app.window.location = new URL(home);
    app.URL = URL;
    app.setTimeout = fn => fn();
    app.getFormFilters = () => ({ model: "Octavia" });
    app.sanitizeAdNode = ad => ad;
    app.evaluateSingleAd = () => true;
    app.DOMParser = class { parseFromString(doc) { return doc; } };
    app.fetch = async url => {
        calls.push(url);
        const doc = responses.shift();
        return { ok: typeof doc !== "number", status: doc, text: async () => doc };
    };
    return { app, calls, inserted, btn, progress };
}

async function test() {
    const paused = setup([page(2, third, [2]), page(3, null, [3])]);
    const request = paused.app.fetch;
    let late;
    paused.app.fetch = url => url === third ? new Promise(resolve => { late = resolve; }) : request(url);
    const first = paused.app.fetchUntilMatchesFound();
    await new Promise(resolve => setImmediate(resolve));
    assert.match(paused.progress.textContent, /Načítám stránku 3/);
    paused.app.stopLoading();
    assert.deepEqual(paused.inserted, [2]);
    paused.app.fetch = request;
    await paused.app.resumeLoading();
    late({ ok: true, text: async () => page(3, null, [99]) });
    await first;
    assert.deepEqual(paused.inserted, [2, 3]);
    assert.deepEqual(paused.calls, [second, third]);
    assert.match(paused.progress.textContent, /Konec stránek/);
    const zero = setup([page(2, third, [2])]);
    zero.app.evaluateSingleAd = ad => {
        ad.style.display = "none";
        return false;
    };
    await zero.app.fetchUntilMatchesFound(5, 1);
    assert.match(zero.progress.textContent, /Žádné nové shody/);
    for (const filters of [{ model: "Octavia" }, { hideParts: true }, {}]) {
        const { app } = setup([]);
        app.getFormFilters = () => filters;
        const targets = [];
        app.fetchUntilMatchesFound = target => targets.push(target);
        app.processCurrentPageAds();
        assert.deepEqual(targets, [29], "jedna shoda, zbývá 29");
        app.document.querySelectorAll = () => page(1, second, Array.from({ length: 30 }, (_, i) => i + 1)).querySelectorAll();
        app.processCurrentPageAds();
        assert.deepEqual(targets, [29], "při 30 shodách už nevyžadovat další stránku");
    }
    const sparse = setup(Array.from({ length: 16 }, (_, i) =>
        page(i + 2, home + (i + 2) * 40 + "/", [10 * i + 2, 10 * i + 3, 10 * i + 4, 10 * i + 4])));
    sparse.app.evaluateSingleAd = ad => {
        const matches = ad.id % 10 !== 3;
        ad._bssResult = { state: matches ? "confirmed" : "hidden", matches };
        return matches;
    };
    await sparse.app.processCurrentPageAds();
    assert.equal(sparse.calls.length, 15, "počet shod bez duplicit a skrytých nabídek");
    const few = setup([page(2, null, [2, 3])]);
    await few.app.processCurrentPageAds();
    assert.deepEqual(few.inserted, [2, 3]);
    assert.match(few.progress.textContent, /Konec stránek/);
    const lost = setup([page(2, third, [31])]);
    const rows = lost.app.document.querySelectorAll();
    rows.push(...page(1, second, Array.from({ length: 29 }, (_, i) => i + 2)).querySelectorAll());
    lost.app.collectDetailJobs = (search, ads) => {
        if (ads.includes(rows[0]) && !rows[0].dataset.bssDeleted) search.queue.push({ ad: rows[0], link: {} });
    };
    lost.app.fetchDetailText = async () => { throw Object.assign(new Error(), { status: 404 }); };
    await lost.app.processCurrentPageAds();
    assert.deepEqual(lost.inserted, [31], "nahrazení smazané nabídky po načtení detailu");
    const { app, calls, inserted, btn } = setup([503, page(2, third, [2, 2]), page(3, null, [2, 3])]);
    await app.fetchUntilMatchesFound();
    assert.match(app.document.getElementById("bss-progress").textContent, /Chyba načítání/);
    assert.equal(btn.disabled, false);
    await app.fetchUntilMatchesFound();
    assert.deepEqual(calls, [second, second, third]);
    assert.deepEqual(inserted, [2, 3]);
    assert.equal(btn.disabled, true);
    assert.equal(btn.hidden, true);
    assert.match(app.document.getElementById("bss-progress").textContent, /konec/i);
    for (const bad of [429, 404, page(2, third, []), { ...page(2, third, [2]), querySelector: () => null }]) {
        const retry = setup([bad, page(2, null, [2])]);
        await retry.app.fetchUntilMatchesFound();
        assert.equal(retry.btn.disabled, bad === 429);
        assert.equal(retry.btn.textContent, "Zkusit znovu");
        assert.doesNotMatch(retry.progress.textContent, /konec|všechny/i);
        if (bad === 429) {
            await retry.app.fetchUntilMatchesFound();
            assert.deepEqual(retry.calls, [second]);
            retry.app.Date = { now: () => Date.now() + 61000 };
        }
        await retry.app.fetchUntilMatchesFound();
        assert.deepEqual(retry.calls, [second, second]);
    }
    const cycle = setup([page(2, second, [2])]);
    await cycle.app.fetchUntilMatchesFound();
    assert.deepEqual(cycle.calls, [second]);
    assert.match(cycle.progress.textContent, /opakují/);
    const duplicate = setup([page(2, third, [2]), page(3, null, [2])]);
    await duplicate.app.fetchUntilMatchesFound();
    assert.deepEqual(duplicate.inserted, [2]);
    assert.match(duplicate.progress.textContent, /opakují/);
    const stale = setup([]);
    let release;
    stale.app.fetch = () => new Promise(resolve => { release = resolve; });
    const pending = stale.app.fetchUntilMatchesFound();
    await Promise.resolve();
    await Promise.resolve();
    stale.app.startSearch({ model: "Fabia" });
    release({ ok: true, text: async () => page(2, null, [2]) });
    await pending;
    assert.deepEqual(stale.inserted, []);
    console.log("OK – potvrzení filtrů, odkazy, opakování po chybě, duplicity, cyklus a konec.");
}
test();
