const assert = require("node:assert/strict");
const { load, listing } = require("./helpers.cjs");

for (const host of ["auto.bazos.cz", "motorky.bazos.cz", "auto.bazos.sk", "motocykle.bazos.sk"]) {
    const app = load(host);
    const moto = host.startsWith("moto");
    for (const precision of ["strict", "balanced", "extended"]) {
        function check(text, filters, state, reason) {
            const ad = listing(text);
            const visible = app.evaluateSingleAd(ad, { ...filters, precision }, [], []);
            assert.equal(ad._bssResult.state, state, host + " " + precision + " " + text);
            assert.equal(visible, state === "confirmed" || (state === "review" && precision === "extended"));
            assert.equal(ad.style.display === "none", !visible);
            assert.match(ad._bssResult.reason, reason);
        }
        const unknown = precision === "strict" ? "hidden" : "review";
        check("90 kW", { powerMin: 90 }, "confirmed", /^$/);
        check("Bez údajů", { powerMin: 80 }, unknown, /Výkon/);
        check("Bez údajů", { yearMin: 2015 }, unknown, /Rok/);
        check("Najeto 18x xxx km", { kmMax: 185000 }, unknown, /Nájezd/);
        check("Najeto 18x xxx km", { kmMax: 175000, powerMin: 50 }, "hidden", /Nájezd/);
        check("Díly na vůz 35 kW", { hideParts: true, powerMin: 60 }, "hidden", /Díly/);
        check("Jiný model", { model: "Octavia", powerMin: 60 }, "hidden", /Model/);
        if (moto) {
            check("Bez údajů", { ccmMin: 400 }, unknown, /Objem/);
            check("Yamaha MT-07", { ccmMin: 400 }, unknown, /Objem/);
            check("125 ccm", { ccmMin: 400, yearMin: 2020 }, "hidden", /Objem/);
        } else {
            check("Bez údajů", { fuel: "diesel" }, unknown, /Palivo/);
            check("Benzín", { fuel: "diesel", powerMin: 60 }, "hidden", /palivo/);
        }
    }
}
console.log("OK – režimy přesnosti, jeden hlavní důvod a přednost rozporu na všech čtyřech webech.");
