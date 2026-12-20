/* Shared data + admin sign-in helpers (RW). Load after status-config.js. */
/* Shows a message on the page instead of leaving it blank if something goes wrong. */
window.addEventListener("error", function (event) {
  var main = document.querySelector("main");
  if (!main || main.dataset.errorShown) return;
  main.dataset.errorShown = "1";
  var note = document.createElement("p");
  note.className = "empty";
  note.textContent = "Something went wrong while loading this page: " + event.message;
  main.prepend(note);
});

/* =========================================================
   Eurovision Rewind - shared helpers
   Used by participants.html, matrix.html and country.html
   (and, if present, by artists.html and results.html for heart flags).

   Keep this file in the same folder as the pages, next to status-config.js.
========================================================= */

(function () {
  "use strict";

  const CFG = window.STATUS_CONFIG || {};
  const configured = Boolean(CFG.dbUrl && CFG.apiKey && !/YOUR-/.test(CFG.dbUrl + CFG.apiKey));
  const BASE = (CFG.dbUrl || "").replace(/\/$/, "");

  /* ---------- Heart flags ----------
     Every country is shown by a heart image. The file is found from the country name:
       "North Macedonia" -> images/hearts/north-macedonia.png
     A different file can be set for any country with participants.html?add (Hearts tab). */

  const HEART_FOLDER = "images/hearts/";
  const HEART_EXT = ".png";

  const VOTE_GROUPS = [
    { key: "jury", label: "Jury" },
    { key: "tele", label: "Televote" }
  ];
  const VOTE_POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1];

  // Editions that always exist. More can be added with results.html?data.
  const EDITIONS_BASE = [
    { year: 2026, city: "Vienna, Austria" },
    { year: 2027, city: "Zagreb, Croatia" },
    { year: 2028, city: "Yerevan, Armenia" },
    { year: 2029, city: "Zürich, Switzerland" }
  ];

  const listOf = (value) => Array.isArray(value) ? value : Object.values(value || {});

  const same = (a, b) => slug(a) === slug(b);

  function slug(name) {
    return String(name || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function safeImage(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(text)) return text;
    if (/^https?:\/\//i.test(text)) return text;
    if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return "";
    return text;
  }

  const imageSrc = (value) => {
    const safe = safeImage(value);
    return /^data:/i.test(safe) ? safe : encodeURI(safe).replace(/%25([0-9A-F]{2})/g, "%$1");
  };

  /* ---------- Loading data (cached in the browser, refreshed from the database) ---------- */

  const NODES = {
    hearts: "hearts",
    results: "results-data",
    participants: "participants",
    artists: "artists",
    statuses: "statuses"
  };

  const store = {};

  function cached(name) {
    if (name in store) return store[name];
    try {
      store[name] = JSON.parse(localStorage.getItem("rw:" + name) || "null");
    } catch (error) {
      store[name] = null;
    }
    return store[name];
  }

  function keep(name, data) {
    store[name] = data;
    try {
      if (data && Object.keys(data).length) localStorage.setItem("rw:" + name, JSON.stringify(data));
      else localStorage.removeItem("rw:" + name);
    } catch (error) { /* storage full or blocked */ }
  }

  function load(name) {
    if (!configured) return Promise.resolve(cached(name));

    return fetch(BASE + "/" + NODES[name] + ".json", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { keep(name, data); return data; })
      .catch(() => cached(name));
  }

  /* ---------- Heart lookups ---------- */

  // Preview a set of heart replacements without saving it in the browser.
  const setHearts = (map) => { store.hearts = map; };

  const heartMap = () => {
    const raw = cached("hearts");
    return raw && typeof raw === "object" ? raw : {};
  };

  // override (a row's own heart) -> the replacement set for this country -> images/hearts/<country>.png
  function heartPath(country, override) {
    return safeImage(override) || safeImage(heartMap()[slug(country)]) || HEART_FOLDER + slug(country) + HEART_EXT;
  }

  /* ---------- Flags and fallbacks ----------
     images/flags/<country>.<png|svg|webp|jpg> is only used by the History tab,
     to read the colours of a country. Hearts always come from images/hearts. */

  const FLAG_FOLDER = "images/flags/";
  const IMAGE_EXTS = ["png", "svg", "webp", "jpg", "jpeg"];
  const HEART_PATH = "M50 86C22 62 5 46 5 28 5 14 16 5 29 5 38 5 46 10 50 18 54 10 62 5 71 5 84 5 95 14 95 28 95 46 78 62 50 86Z";

  // "north-macedonia" -> "North-Macedonia" (file names are case sensitive on GitHub Pages)
  const titleSlug = (name) => slug(name).split("-").filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("-");

  function canLoad(src) {
    return new Promise((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(true);
      probe.onerror = () => resolve(false);
      probe.src = imageSrc(src);
    });
  }

  // Tries every file at once and returns the first one (in list order) that exists.
  async function firstThatLoads(list) {
    const found = await Promise.all(list.map(canLoad));
    const index = found.indexOf(true);
    return index >= 0 ? list[index] : "";
  }

  const lookups = new Map();
  const lookup = (key, find) => {
    if (!lookups.has(key)) lookups.set(key, find());
    return lookups.get(key);
  };

  // The flag image of a country ("" when there is none).
  const findFlag = (country) => lookup("flag:" + slug(country), () => {
    const key = slug(country);
    const title = titleSlug(country);
    return firstThatLoads([
      ...IMAGE_EXTS.map((ext) => FLAG_FOLDER + key + "." + ext),
      ...IMAGE_EXTS.map((ext) => FLAG_FOLDER + title + "." + ext)
    ]);
  });

  // The heart is not under its usual name: try other spellings, still inside images/hearts.
  const findBackup = (country) => lookup("backup:" + slug(country), async () => {
    const key = slug(country);
    const words = key.split("-").filter(Boolean);
    const cap = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1));
    const plain = String(country || "").trim();
    const names = [
      key, cap.join("-"), cap.join("_"), cap.join(" "),
      words.join("_"), words.join(""), words.join(" "), plain, plain.toLowerCase()
    ].filter((name, i, all) => name && all.indexOf(name) === i);

    const list = [];
    names.forEach((name) => IMAGE_EXTS.forEach((ext) => list.push(HEART_FOLDER + name + "." + ext)));

    const heart = await firstThatLoads(list);
    return heart ? { src: heart } : null;
  });

  // Last resort: a plain heart with the country's letters.
  function placeholderHeart(country) {
    const words = String(country || "").trim().split(/\s+/).filter(Boolean);
    const letters = (words.length > 1 ? words.slice(0, 2).map((word) => word[0]).join("") : (words[0] || "").slice(0, 2))
      .toUpperCase().replace(/[<>&"']/g, "");
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 90">'
      + '<path d="' + HEART_PATH + '" fill="#7b6be8" fill-opacity="0.55" stroke="#ffffff" stroke-opacity="0.7" stroke-width="3"/>'
      + '<text x="50" y="52" text-anchor="middle" font-family="Montserrat, sans-serif" font-size="22" font-weight="700" fill="#ffffff">'
      + letters + "</text></svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  // The heart comes from images/hearts. If the file is not there, other spellings of the
  // name are tried; if there is still nothing, a plain heart with the country's letters.
  function heartImg(country, className, override) {
    const image = document.createElement("img");
    image.className = className || "heart-img";
    image.src = imageSrc(heartPath(country, override));
    image.alt = "";
    image.decoding = "async";

    let stage = 0;
    image.addEventListener("error", () => {
      if (stage === 0) {
        stage = 1;
        findBackup(country).then((found) => {
          if (found) image.src = imageSrc(found.src);
          else { stage = 2; image.src = placeholderHeart(country); }
        });
      } else if (stage === 1) {
        stage = 2;
        image.src = placeholderHeart(country);
      }
    });

    return image;
  }

  /* ---------- Results and votes ---------- */

  function cleanVotes(votes, self) {
    if (!votes) return undefined;
    const out = {};

    VOTE_GROUPS.forEach(({ key }) => {
      const raw = votes[key];
      if (!raw) return;
      const list = listOf(raw);
      // no votes for yourself, and no country twice in one list
      const seen = new Set();
      const names = VOTE_POINTS.map((_, i) => {
        const name = String(list[i] || "").trim();
        if (!name || same(name, self) || seen.has(slug(name))) return "";
        seen.add(slug(name));
        return name;
      });
      if (names.some(Boolean)) out[key] = names;
    });

    return Object.keys(out).length ? out : undefined;
  }

  function normRow(item) {
    return {
      country: String(item.country),
      points: item.points,
      ...(item.heart ? { heart: String(item.heart) } : {}),
      ...(item.voterOnly ? { voterOnly: true } : {}),
      ...(cleanVotes(item.votes, item.country) ? { votes: cleanVotes(item.votes, item.country) } : {})
    };
  }

  // Finalists sorted by points (stable, so the published order breaks ties), equal points share a rank
  function rankRows(rows) {
    const finalists = rows.map((row, i) => ({ row, i })).filter((x) => !x.row.voterOnly)
      .sort((a, b) => (Number(b.row.points) || 0) - (Number(a.row.points) || 0) || a.i - b.i)
      .map((x) => x.row);
    let previous = null;
    let rank = 0;
    finalists.forEach((row, i) => {
      const points = Number(row.points) || 0;
      if (points !== previous) { rank = i + 1; previous = points; }
      row.rank = rank;
    });
    return finalists.concat(rows.filter((row) => row.voterOnly));
  }

  // { 2028: { city, grand: [rows], rounds: [{ name, rows }] } }
  function normalizeResults(data) {
    const out = {};

    Object.keys(data || {}).forEach((year) => {
      if (!Number.isInteger(Number(year))) return;
      const value = data[year];
      const rows = (list) => rankRows(listOf(list).filter((item) => item && item.country).map(normRow));

      out[year] = {
        city: value && !Array.isArray(value) && value.city ? String(value.city) : "",
        grand: Array.isArray(value) ? rows(value) : rows(value && value.grand),
        rounds: Array.isArray(value) ? [] : listOf(value && value.rounds)
          .filter((round) => round && round.name)
          .map((round) => ({ name: String(round.name), rows: rows(round.rows) }))
      };
    });

    return out;
  }

  // Points one country gave another. group: "jury", "tele" or "total" (all groups added together).
  function pointsFor(giver, receiver, group) {
    const keys = group === "total" ? VOTE_GROUPS.map((item) => item.key) : [group];
    let sum = 0;

    keys.forEach((key) => {
      const list = (giver.votes && giver.votes[key]) || [];
      const position = list.findIndex((name) => same(name, receiver));
      if (position >= 0) sum += VOTE_POINTS[position];
    });

    return sum;
  }

  const groupsWithVotes = (rows) =>
    VOTE_GROUPS.filter(({ key }) => rows.some((row) => row.votes && row.votes[key]));

  /* ---------- Editions ---------- */

  // Every year that has a name, results or participants.
  function editions(results, participants) {
    const map = new Map(EDITIONS_BASE.map((edition) => [edition.year, edition.city]));

    Object.keys(results || {}).forEach((year) => {
      const city = results[year].city;
      if (city) map.set(Number(year), city);
      else if (!map.has(Number(year))) map.set(Number(year), "");
    });

    Object.keys(participants || {}).forEach((year) => {
      if (Number.isInteger(Number(year)) && !map.has(Number(year))) map.set(Number(year), "");
    });

    return [...map.entries()].map(([year, city]) => ({ year, city })).sort((a, b) => a.year - b.year);
  }

  /* ---------- Participants ---------- */

  const LINK_HOSTS = {
    spotify: ["open.spotify.com", "spotify.link", "spoti.fi", "play.spotify.com"],
    youtube: ["youtube.com", "youtu.be"]
  };

  // A Spotify / YouTube address, or "" when it is empty or points somewhere else
  function cleanLink(value, kind) {
    let text = String(value || "").trim().slice(0, 300);
    if (!text) return "";
    if (!/^https?:\/\//i.test(text)) text = "https://" + text;
    try {
      const url = new URL(text);
      const host = url.hostname.toLowerCase();
      const ok = (LINK_HOSTS[kind] || []).some((h) => host === h || host.endsWith("." + h));
      if (!ok || (url.protocol !== "https:" && url.protocol !== "http:")) return "";
      url.protocol = "https:";
      return url.href;
    } catch (error) {
      return "";
    }
  }

  function brandSvg(kind) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const add = (tag, attrs) => {
      const node = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach((k) => node.setAttribute(k, attrs[k]));
      svg.append(node);
    };
    if (kind === "spotify") {
      add("circle", { cx: 12, cy: 12, r: 11, fill: "currentColor" });
      ["M6.4 9.1c3.8-1.1 8.1-.7 11.4 1.2", "M7.2 12.3c3.2-.9 6.6-.5 9.3 1.1", "M8 15.3c2.5-.6 5-.3 7 .9"].forEach((d) =>
        add("path", { d, fill: "none", stroke: "#15131f", "stroke-width": 1.7, "stroke-linecap": "round" }));
    } else {
      add("rect", { x: 1.5, y: 4.5, width: 21, height: 15, rx: 4.5, fill: "currentColor" });
      add("path", { d: "M10 8.8v6.4l5.4-3.2z", fill: "#15131f" });
    }
    return svg;
  }

  // Buttons to the song on Spotify and YouTube (null when the entry has no links)
  function linkButtons(entry, className) {
    const items = [["spotify", "Spotify"], ["youtube", "YouTube"]].filter(([key]) => cleanLink(entry && entry[key], key));
    if (!items.length) return null;
    const box = document.createElement("div");
    box.className = className || "p-links";
    items.forEach(([key, label]) => {
      const a = document.createElement("a");
      a.className = "plink plink-" + key;
      a.href = cleanLink(entry[key], key);
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.setAttribute("aria-label", (entry.song ? "Listen to " + entry.song : "Listen") + " on " + label + " (opens in a new tab)");
      a.append(brandSvg(key), document.createTextNode(label));
      box.append(a);
    });
    return box;
  }

  function normEntry(item) {
    const number = (value) => (Number.isFinite(Number(value)) && value !== "" && value !== null ? Number(value) : 0);

    return {
      country: String(item.country || "").trim().slice(0, 60),
      artist: String(item.artist || "").trim().slice(0, 80),
      song: String(item.song || "").trim().slice(0, 100),
      semi: String(item.semi || "").trim().slice(0, 40),
      inFinal: item.inFinal === undefined ? true : Boolean(item.inFinal),
      semiOrder: number(item.semiOrder),
      finalOrder: number(item.finalOrder),
      spotify: cleanLink(item.spotify, "spotify"),
      youtube: cleanLink(item.youtube, "youtube")
    };
  }

  // { 2029: [entries] }
  function normalizeParticipants(data) {
    const out = {};

    Object.keys(data || {}).forEach((year) => {
      if (!Number.isInteger(Number(year))) return;
      const value = data[year];
      const list = listOf(Array.isArray(value) ? value : value && value.entries)
        .filter((item) => item && item.country)
        .map(normEntry);
      if (list.length) out[year] = list;
    });

    return out;
  }

  /* ---------- Demo data (shown only until you publish real results) ---------- */

  const SAMPLE = [
    ["France", 248], ["Ukraine", 177], ["Georgia", 176], ["Armenia", 175],
    ["Spain", 152], ["Albania", 145], ["North Macedonia", 141], ["Poland", 139],
    ["Netherlands", 93], ["Malta", 92], ["Italy", 73], ["Portugal", 73],
    ["Croatia", 70], ["Azerbaijan", 66], ["Cyprus", 50], ["Montenegro", 49]
  ];

  function sampleResults() {
    const names = SAMPLE.map(([name]) => name);
    const hash = (text) => [...text].reduce((sum, char) => sum + char.charCodeAt(0), 0);

    const pick = (name, index, seed) => names
      .filter((other) => other !== name)
      .map((other) => [other, (hash(other) * (index + 3) + seed * 7) % 97])
      .sort((a, b) => a[1] - b[1])
      .slice(0, 10)
      .map(([other]) => other);

    const rows = SAMPLE.map(([country, points], index) =>
      normRow({ country, points, votes: { jury: pick(country, index, 1), tele: pick(country, index, 5) } }));

    return { 2028: { city: "Yerevan, Armenia", grand: rows, rounds: [], sample: true } };
  }

  function sampleParticipants() {
    return {
      2028: SAMPLE.map(([country], index) => normEntry({
        country,
        artist: "Artist",
        song: "Song Title",
        semi: index < 8 ? "Semi-final 1" : "Semi-final 2",
        inFinal: true,
        semiOrder: (index % 8) + 1,
        finalOrder: index + 1
      }))
    };
  }

  /* ---------- Admin sign-in (the same login as the other editors) ---------- */

  const SESSION_KEY = "statusAdminSession";
  let session = null;

  try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (error) { session = null; }

  function saveSession(next) {
    session = next;
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  }

  async function signIn(email, password) {
    const response = await fetch(
      "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + CFG.apiKey,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true })
      }
    );
    const data = await response.json();
    if (!response.ok) throw new Error("Wrong email or password.");

    saveSession({
      email: data.email,
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresAt: Date.now() + Number(data.expiresIn) * 1000
    });
  }

  async function getToken() {
    if (!session) throw new Error("Sign in first.");
    if (session.expiresAt - Date.now() > 60000) return session.idToken;

    const response = await fetch(
      "https://securetoken.googleapis.com/v1/token?key=" + CFG.apiKey,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(session.refreshToken)
      }
    );
    const data = await response.json();

    if (!response.ok) {
      saveSession(null);
      throw new Error("Your session ended. Please sign in again.");
    }

    saveSession({
      ...session,
      idToken: data.id_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + Number(data.expires_in) * 1000
    });

    return session.idToken;
  }

  // Writes a whole node ("participants", "hearts") to the database.
  async function publish(name, payload) {
    const token = await getToken();
    const response = await fetch(BASE + "/" + NODES[name] + ".json?auth=" + encodeURIComponent(token), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      let detail = "";
      try { detail = (await response.json()).error || ""; } catch (error) { detail = ""; }

      throw new Error(
        /permission/i.test(detail)
          ? 'Permission denied. Add the "' + NODES[name] + '" rule in Firebase (see the instructions) and Publish.'
          : "Could not save (error " + response.status + (detail ? ": " + detail : "") + ")."
      );
    }

    keep(name, payload);
  }

  window.RW = {
    configured,
    HEART_FOLDER, HEART_EXT, VOTE_GROUPS, VOTE_POINTS, EDITIONS_BASE,
    listOf, same, slug, safeImage, imageSrc,
    cached, load, keep, setHearts, heartMap, heartPath, heartImg, findFlag, FLAG_FOLDER,
    cleanVotes, normRow, normalizeResults, pointsFor, groupsWithVotes,
    editions, normEntry, normalizeParticipants, cleanLink, linkButtons,
    sampleResults, sampleParticipants,
    signedIn: () => Boolean(session),
    userEmail: () => (session && session.email) || "",
    signIn, signOut: () => saveSession(null), publish
  };
})();
