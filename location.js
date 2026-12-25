const BSS_POSTAL = { ...BSS_POSTAL_CZ, ...BSS_POSTAL_SK };

// PSČ označuje oblast. Medián souřadnic omezuje vliv vzdálených obcí.
function postalCenter(code) {
    const points = BSS_POSTAL[code];
    if (!points) return null;
    return [0, 1].map(axis => {
        const values = points.map(p => p[axis]).sort((a, b) => a - b);
        const mid = Math.floor(values.length / 2);
        return (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2;
    });
}

function nearestPostalCode(lat, lon) {
    const scale = Math.cos(lat * Math.PI / 180);
    let best = 15; // mimo dosah obcí nenabízet vzdálené PSČ
    let result = null;
    for (const [code, points] of Object.entries(BSS_POSTAL)) {
        for (const [y, x] of points) {
            const km = 111.2 * Math.hypot(lat - y, (lon - x) * scale);
            // Více slovenských pošt může mít totožný bod. Preferujeme PSČ končící 01.
            if (km < best || (km === best && result && BSS_POSTAL_SK[code] &&
                code.endsWith("01") && !result.endsWith("01"))) {
                best = km;
                result = code;
            }
        }
    }
    return result;
}

// Web Mercator, velikost dlaždice 256 px. Okruh zabírá nejvýše 86 % šířky.
function radiusMapView(lat, lon, km, size) {
    const rad = lat * Math.PI / 180;
    const circumference = 40075.017 * Math.cos(rad);
    const zoom = Math.max(0, Math.min(16, Math.floor(Math.log2(size * 0.43 * circumference / (256 * km)))));
    const world = 256 * 2 ** zoom;
    return {
        zoom, radius: km * world / circumference,
        x: (lon + 180) * world / 360,
        y: (1 - Math.asinh(Math.tan(rad)) / Math.PI) * world / 2
    };
}

function setupLocationPreview(panel) {
    const el = key => panel.querySelector("#bss-" + key);
    const place = el("place"), radius = el("radius");
    const gps = el("gps"), status = el("gps-status"), gpsPopup = el("gps-popup");
    const popup = el("map-popup"), map = el("map"), note = el("map-note");
    const code = () => place.value.replace(/\s/g, "");
    const open = box => box.matches(":popover-open");

    function position(box) {
        const anchor = place.closest(".bss-location").getBoundingClientRect();
        const x = anchor.right - box.offsetWidth;
        const below = anchor.bottom + 6;
        const above = anchor.top - box.offsetHeight - 6;
        const y = below + box.offsetHeight <= innerHeight - 8 || above < 8 ? below : above;
        box.style.left = Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8)) + "px";
        box.style.top = Math.max(8, Math.min(y, innerHeight - box.offsetHeight - 8)) + "px";
    }

    const last = el("last-place"), city = el("city"), places = el("places");
    function choosePlace(postal, distance) {
        if (distance != null) radius.value = distance;
        if (!radius.value) radius.value = "25";
        place.value = postal.slice(0, 3) + " " + postal.slice(3);
        place.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function offerLocation() {
        last.hidden = true;
        try {
            const saved = JSON.parse(localStorage.getItem(LOCATION_KEY));
            if (saved && /^\d{5}$/.test(saved.hlokalita) && /^\d+$/.test(saved.humkreis)) {
                last.textContent = "Poslední PSČ " + saved.hlokalita + " · " + saved.humkreis + " km";
                last.onclick = () => choosePlace(saved.hlokalita, saved.humkreis);
                last.hidden = false;
            }
        } catch { /* Neplatná uložená volba nebrání ručnímu zadání. */ }
        if (!open(gpsPopup)) gpsPopup.showPopover();
        position(gpsPopup);
    }
    let lookup, debounce;
    function stopLookup() {
        clearTimeout(debounce);
        lookup?.abort();
        places.replaceChildren();
    }
    gpsPopup.addEventListener("toggle", () => {
        if (!open(gpsPopup)) {
            stopLookup();
            city.value = "";
        }
    });
    city.addEventListener("input", () => {
        stopLookup();
        const query = city.value.trim();
        if (query.length < 2) return;
        places.textContent = "Hledám obce…";
        lookup = new AbortController();
        const { signal } = lookup;
        debounce = setTimeout(async () => {
            try {
                const response = await fetch("/suggestpsc.php", {
                    method: "POST", body: new URLSearchParams({ qnaspsc: query }), signal
                });
                if (!response.ok) throw Error();
                const doc = new DOMParser().parseFromString(await response.text(), "text/html");
                if (signal.aborted) return;
                places.replaceChildren();
                // Z odpovědi nepřebíráme HTML ani obsluhu kliknutí z Bazoše.
                const seen = new Set();
                for (const cell of doc.querySelectorAll("td")) {
                    const label = cell.textContent.trim().replace(/\s+/g, " ");
                    const match = label.match(/^(\d{3})\s?(\d{2})\s*-/);
                    if (!match) continue;
                    const key = match[1] + match[2] + label.slice(match[0].length).trim().toLowerCase();
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const option = document.createElement("button");
                    option.type = "button";
                    option.textContent = label;
                    option.addEventListener("click", () => choosePlace(match[1] + match[2]));
                    places.append(option);
                }
                if (!places.childElementCount) places.textContent = "Obec nenalezena. Zkuste PSČ.";
            } catch {
                if (!signal.aborted) places.textContent = "Obce se nepodařilo načíst. Zadejte PSČ ručně.";
            }
            if (!signal.aborted && open(gpsPopup)) position(gpsPopup);
        }, 300);
    });
    place.addEventListener("focus", offerLocation);
    place.addEventListener("click", offerLocation);
    let request = 0;
    function cancel() {
        request++;
        gps.disabled = false;
        status.textContent = "";
    }
    place.addEventListener("input", () => {
        cancel();
        gpsPopup.hidePopover();
    });
    document.querySelector('[name="hlokalita"]')?.addEventListener("input", cancel);
    for (const id of ["undo", "submit", "reset"]) el(id).addEventListener("click", cancel);
    gps.addEventListener("click", () => {
        if (!navigator.geolocation || !window.isSecureContext) {
            status.textContent = "Poloha není dostupná. Použijte HTTPS nebo zadejte PSČ ručně.";
            return;
        }
        const token = ++request;
        gps.disabled = true;
        gpsPopup.hidePopover();
        status.textContent = "Zjišťuji polohu…";
        navigator.geolocation.getCurrentPosition(({ coords }) => {
            if (request !== token) return;
            gps.disabled = false;
            const postal = nearestPostalCode(coords.latitude, coords.longitude);
            if (!postal || coords.accuracy > 10000) {
                status.textContent = "Polohu nelze přiřadit k PSČ v Česku ani na Slovensku. Zadejte ho ručně.";
                return;
            }
            choosePlace(postal);
            status.textContent = "Nejbližší PSČ je orientační. Zkontrolujte ho.";
        }, error => {
            if (request !== token) return;
            gps.disabled = false;
            status.textContent = error.code === 1 ? "Poloha nebyla povolena. Zadejte PSČ ručně."
                : "Polohu se nepodařilo zjistit. Zadejte PSČ ručně.";
        }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    });

    function draw() {
        const center = postalCenter(code());
        const km = Number(radius.value);
        map.replaceChildren();
        map.hidden = !center || !radius.validity.valid || km <= 0 || km > 1000;
        el("map-title").textContent = map.hidden ? "Okruh hledání" : place.value + " · " + km + " km";
        note.textContent = !center ? "Zadejte platné české nebo slovenské PSČ." : map.hidden
            ? "Náhled je dostupný pro 1 až 1 000 km." : "Orientační okruh od středu oblasti PSČ.";
        position(popup);
        if (map.hidden) return;
        const size = map.clientWidth;
        const { x, y, radius: r, zoom } = radiusMapView(...center, km, size);
        const left = x - size / 2, top = y - size / 2;
        for (let col = Math.floor(left / 256); col * 256 < left + size; col++) {
            for (let row = Math.floor(top / 256); row * 256 < top + size; row++) {
                const tile = new Image();
                tile.alt = "";
                tile.style.left = Math.round(col * 256 - left) + "px";
                tile.style.top = Math.round(row * 256 - top) + "px";
                tile.onerror = () => {
                    if (map.contains(tile)) note.textContent = "Část mapy se nepodařilo načíst.";
                };
                tile.src = "https://tile.openstreetmap.org/" + zoom + "/" + col + "/" + row + ".png";
                map.append(tile);
            }
        }
        map.style.setProperty("--diameter", 2 * r + "px");
    }

    function showMap() {
        if (!open(popup)) popup.showPopover();
        draw();
    }
    el("show-map").addEventListener("click", showMap);
    el("close-map").addEventListener("click", () => popup.hidePopover());
    radius.addEventListener("click", showMap);
    let timer;
    radius.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => { if (document.activeElement === radius) showMap(); }, 350);
    });
    window.addEventListener("scroll", () => {
        for (const box of [gpsPopup, popup]) if (open(box)) position(box);
    }, { passive: true });
    window.addEventListener("resize", () => {
        if (open(popup)) draw();
        if (open(gpsPopup)) position(gpsPopup);
    });
}
