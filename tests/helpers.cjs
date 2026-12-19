const { readFileSync } = require("node:fs");
const vm = require("node:vm");

function load(hostname) {
    const context = vm.createContext({ window: { location: { hostname } }, document: {}, AbortController, clearTimeout });
    vm.runInContext(readFileSync("data.js", "utf8"), context);
    const source = readFileSync("content.js", "utf8");
    vm.runInContext(source.replace(/initSmartSearch\(\);\s*$/, ""), context);
    context.renderBadges = () => {};
    return context;
}

function listing(title, description = "") {
    const nodes = {
        ".nadpis": { textContent: title },
        ".popis": { textContent: description },
        "h2.nadpis a": { href: "/inzerat/1" }
    };
    return { dataset: {}, style: {}, querySelector: key => nodes[key] };
}

module.exports = { load, listing };
