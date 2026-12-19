const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");

function setup() {
    const app = load("auto.bazos.cz");
    const ads = ["A", "B", "C"].map(name => {
        const ad = listing(name);
        ad.querySelector("h2.nadpis a").href = name;
        return ad;
    });
    const filters = { powerMin: 80 };
    app.document.querySelectorAll = () => ads;
    app.document.getElementById = () => null;
    app.getFormFilters = () => filters;
    app.setTimeout = fn => fn();
    return { app, ads, filters };
}

async function test() {
    const { app, ads, filters } = setup();
    const calls = [];
    ads[0].style.display = "none";
    app.fetchDetailText = async url => {
        calls.push(url);
        filters.powerMin = 100;
        if (url === "C") throw Object.assign(new Error(), { status: 503 });
        return { title: url, text: "81 kW" };
    };
    await app.enrichAdsFromDetails();
    assert.deepEqual(calls, ["B", "C", "C", "A"]);
    assert.equal(ads[0].style.display, "");
    assert.equal(ads[2].dataset.bssDetail, undefined);
    const priority = setup();
    priority.filters.keywordsIn = "klima";
    priority.ads.forEach(ad => { ad.style.display = "none"; });
    priority.ads[0].querySelector(".nadpis").textContent = "50 kW";
    assert.equal(priority.app.nextAdNeedingDetails().ad, priority.ads[1]);

    const other = setup();
    let release, signal;
    other.app.fetchDetailText = (url, s) => {
        signal = s;
        return new Promise(resolve => { release = resolve; });
    };
    const pending = other.app.enrichAdsFromDetails();
    other.app.startSearch({});
    assert.equal(signal.aborted, true);
    release({ title: "Starý výsledek", text: "81 kW" });
    await pending;
    assert.equal(other.ads[0]._bssDetail, undefined);

    const limited = setup();
    const seen = [];
    limited.app.fetchDetailText = async url => {
        seen.push(url);
        if (url === "A") throw Object.assign(new Error(), { status: 404 });
        if (url === "B") throw Object.assign(new Error(), { status: 429 });
    };
    await limited.app.enrichAdsFromDetails();
    assert.deepEqual(seen, ["A", "B"]);
    assert.equal(limited.ads[0].style.display, "none");
    assert.equal(limited.ads[1].dataset.bssDetail, undefined);
    await limited.app.enrichAdsFromDetails();
    assert.equal(seen.length, 2);
    console.log("OK – pořadí, neměnné filtry, opakování, zrušení, 404 a 429.");
}
test();
