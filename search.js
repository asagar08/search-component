/* =============================================================
   Asian Paints — Colour Search  ·  search.js  (jQuery)
   -------------------------------------------------------------
   Data source: apclourcatalogue.json  ->  { success, shade:[ ... ] }
   Keys used verbatim from your JSON:
     entityName   shadeFamily   entityCode   shadeHexCode
     pageUrl      featureTag    popularity   filterTitle{
                    "color temperature":[], "tonality":[], "room":[] }
   ============================================================= */

(function ($) {
  "use strict";

  /* ---------------- Config ---------------- */
  var CONFIG = {
    dataUrl:      "apclourcatalogue.json",
    searchAllUrl: "https://www.asianpaints.com/search.html?q=", // "See all results" target
    perCategory:  6,   // best-results shown before "See all"
    suggestMax:   6,   // left-column colour suggestions
    debounceMs:   250
  };

  /* Exact JSON key map — change here if your keys ever change */
  var K = {
    name:   "entityName",
    family: "shadeFamily",
    code:   "entityCode",
    hex:    "shadeHexCode",
    url:    "pageUrl",
    tag:    "featureTag",
    pop:    "popularity",
    filter: "filterTitle",
    fTemp:  "color temperature",
    fTone:  "tonality",
    fRoom:  "room"
  };

  /* Static scaffold (matches the reference; not part of the shade data) */
  var TRENDING = ["Beige", "White", "Grey", "Cream", "Sage Green", "Ivory", "Off Whites", "Greens"];
  var SUGGESTIONS = [
    "Colour Inspiration", "Interior Textures", "Exterior Textures",
    "Wallpaper", "Blogs", "Shade Card"
  ];
  var QUICK_LINKS = [
    { label: "Beautiful Homes Painting Service", icon: "roller" },
    { label: "Interior Design Solution",         icon: "house"  },
    { label: "Budget Calculators",               icon: "calc"   },
    { label: "Home Colour Guide",                icon: "guide"  }
  ];

  /* ---------------- State ---------------- */
  var SHADES = [];        // raw records
  var INDEX  = [];        // { rec, name, family, code, temp[], tone[], room[], hay, pop }
  var focusables = [];    // DOM nodes navigable by arrow keys
  var activeIdx  = -1;

  /* ---------------- Small helpers ---------------- */
  function titleCase(s) {
    return (s || "").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  /* wrap query hits in <em> for the suggestion list */
  function highlight(text, q) {
    if (!q) return esc(text);
    var i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + "<em>" + esc(text.slice(i, i + q.length)) +
           "</em>" + esc(text.slice(i + q.length));
  }
  function lc(s) { return (s || "").toLowerCase(); }

  var icons = {
    trend: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
    roller:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="12" height="6" rx="1.5"/><path d="M15 7h4v4h-6v3"/><rect x="10" y="14" width="6" height="7" rx="1.5"/></svg>',
    house: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></svg>',
    calc:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h.01M8 15h2M12 15h2M16 15h.01M8 18h2"/></svg>',
    guide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M14 3v5h5"/><path d="M8 13h6M8 16h4"/></svg>'
  };

  /* ---------------- Build search index ---------------- */
  function buildIndex() {
    INDEX = SHADES.map(function (rec) {
      var f = rec[K.filter] || {};
      var temp = (f[K.fTemp] || []).map(lc);
      var tone = (f[K.fTone] || []).map(lc);
      var room = (f[K.fRoom] || []).map(lc);
      var name = lc(rec[K.name]);
      var fam  = lc(rec[K.family]);
      var code = lc(rec[K.code]);
      return {
        rec: rec,
        name: name, family: fam, code: code,
        temp: temp, tone: tone, room: room,
        pop: parseInt(rec[K.pop], 10) || 9999,
        hay: [name, fam, code, temp.join(" "), tone.join(" "),
              room.join(" "), lc(rec[K.tag])].join(" ")
      };
    });
  }

  /* ---------------- Scoring ----------------
     All whitespace tokens must be present somewhere (AND match).
     Score rewards name/code precision over facet-only hits.        */
  function scoreItem(it, q, tokens) {
    for (var t = 0; t < tokens.length; t++) {
      if (it.hay.indexOf(tokens[t]) === -1) return 0;   // token missing -> drop
    }
    var s = 0;
    if (it.name === q)               s += 120;
    else if (it.name.indexOf(q) === 0) s += 70;
    else if (it.name.indexOf(q) > 0)   s += 45;

    if (it.code === q)               s += 110;
    else if (it.code.indexOf(q) === 0) s += 55;

    tokens.forEach(function (tok) {
      if (it.family.indexOf(tok) > -1)                    s += 28;
      if (it.temp.indexOf(tok) > -1)                      s += 18;
      if (it.tone.indexOf(tok) > -1)                      s += 18;
      if (it.room.some(function (r){ return r.indexOf(tok) > -1; })) s += 16;
      if (it.name.indexOf(tok) > -1)                      s += 12;
    });
    if (it.rec[K.tag]) s += 4;             // featured shades edge ahead on ties
    return s;
  }

  function search(query) {
    var q = lc(query).trim();
    var tokens = q.split(/\s+/).filter(Boolean);
    var scored = [];
    for (var i = 0; i < INDEX.length; i++) {
      var sc = scoreItem(INDEX[i], q, tokens);
      if (sc > 0) scored.push({ it: INDEX[i], sc: sc });
    }
    scored.sort(function (a, b) {
      return b.sc - a.sc || a.it.pop - b.it.pop;   // score desc, then popularity
    });
    return scored.map(function (x) { return x.it.rec; });
  }

  /* Derive left-column "Colours" suggestions from the matched set.
     Real, data-driven: families + dominant temperature/tonality.   */
  function buildSuggestions(results, q) {
    var famCount = {}, tempSet = {}, toneSet = {};
    results.slice(0, 120).forEach(function (rec) {
      var f = rec[K.filter] || {};
      famCount[rec[K.family]] = (famCount[rec[K.family]] || 0) + 1;
      (f[K.fTemp] || []).forEach(function (x){ tempSet[x] = 1; });
      (f[K.fTone] || []).forEach(function (x){ toneSet[x] = 1; });
    });
    var fams = Object.keys(famCount).sort(function (a, b) { return famCount[b] - famCount[a]; });
    var temps = Object.keys(tempSet), tones = Object.keys(toneSet);

    var out = [], seen = {};
    function push(label) {
      var key = label.toLowerCase();
      if (label && !seen[key]) { seen[key] = 1; out.push(label); }
    }
    fams.forEach(function (fam) {
      var famT = titleCase(fam);
      push(famT);
      temps.forEach(function (t){ push(titleCase(t) + " " + famT); });
      tones.forEach(function (t){ push(titleCase(t) + " " + famT); });
    });
    return out.slice(0, CONFIG.suggestMax);
  }

  /* ---------------- Recent searches (localStorage, guarded) ------ */
  var RECENT_KEY = "ap_recent_searches";
  function getRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; }
    catch (e) { return []; }
  }
  function pushRecent(term) {
    term = (term || "").trim();
    if (!term) return;
    try {
      var list = getRecent().filter(function (t){ return t.toLowerCase() !== term.toLowerCase(); });
      list.unshift(term);
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
    } catch (e) { /* private mode — ignore */ }
  }

  /* ---------------- Renderers ---------------- */
  function cardHtml(rec) {
    var name = titleCase(rec[K.name]);
    var tag  = rec[K.tag];
    return '' +
      '<a class="ap-card" href="' + esc(rec[K.url]) + '" data-nav="1">' +
        '<div class="ap-card__swatch" style="background:' + esc(rec[K.hex]) + '">' +
          (tag ? '<span class="ap-card__tag">' + esc(tag) + '</span>' : '') +
        '</div>' +
        '<div class="ap-card__name">' + esc(name) + '</div>' +
        '<div class="ap-card__code">' + esc(rec[K.code]) + '</div>' +
      '</a>';
  }

  function renderResults(results, query) {
    var $r = $("#ap-right");
    if (!results.length) {
      $r.html(
        '<div class="ap-right-head"><h3>Best Results</h3></div>' +
        '<div class="ap-results"><div class="ap-empty">' +
          '<strong>No colours match &ldquo;' + esc(query) + '&rdquo;</strong>' +
          '<span>Try a shade family (reds, greens), a room, or a code like X202.</span>' +
        '</div></div>'
      );
      return;
    }
    var shown = results.slice(0, CONFIG.perCategory);
    var head = '<div class="ap-right-head"><h3>Best Results</h3>' +
               '<span>' + results.length + ' shade' + (results.length > 1 ? 's' : '') + '</span></div>';
    var grid = '<div class="ap-results">' + shown.map(cardHtml).join("") + '</div>';
    var seeAll = '<div class="ap-seeall-wrap"><a class="ap-seeall" data-nav="1" href="' +
                 esc(CONFIG.searchAllUrl + encodeURIComponent(query || "")) + '">' +
                 'See all results ' + icons.arrow + '</a></div>';
    $r.html(head + grid + seeAll);
  }

  /* Empty (pre-typing) left column */
  function renderIdleLeft() {
    var recent = getRecent();
    var html = "";

    if (recent.length) {
      html += '<div class="ap-group"><h2 class="ap-h">Recent Searches</h2><div class="ap-pills">' +
        recent.map(function (t) {
          return '<button class="ap-pill" data-term="' + esc(t) + '">' + icons.clock + esc(t) + '</button>';
        }).join("") + '</div></div>';
    }

    html += '<div class="ap-group"><h2 class="ap-h">Trending Queries</h2><div class="ap-pills">' +
      TRENDING.map(function (t) {
        return '<button class="ap-pill" data-term="' + esc(t) + '">' + icons.trend + esc(t) + '</button>';
      }).join("") + '</div></div>';

    html += '<div class="ap-group"><h2 class="ap-h">Suggestions</h2><div class="ap-list">' +
      SUGGESTIONS.map(function (s) {
        return '<a href="#" data-static="1">' + esc(s) + '</a>';
      }).join("") + '</div></div>';

    html += '<div class="ap-group"><h2 class="ap-h">Quick links</h2><div class="ap-quick">' +
      QUICK_LINKS.map(function (q) {
        return '<a href="#" data-static="1"><span class="ap-quick__ico">' +
               icons[q.icon] + '</span><span>' + esc(q.label) + '</span></a>';
      }).join("") + '</div></div>';

    $("#ap-left").html(html);
  }

  /* Typed left column: data-driven colour suggestions */
  function renderTypedLeft(results, query) {
    var suggestions = buildSuggestions(results, query);
    var html = "";

    if (suggestions.length) {
      html += '<div class="ap-group"><h2 class="ap-h">Colours</h2><div class="ap-list">' +
        suggestions.map(function (label) {
          return '<button data-term="' + esc(label) + '">' + highlight(label, query) +
                 '</button>';
        }).join("") + '</div></div>';
    } else {
      html += '<div class="ap-group"><h2 class="ap-h">Colours</h2>' +
              '<p style="font-size:14px;color:#9a938a;margin:4px 0 0;">No colour families for this term.</p></div>';
    }

    /* nav scaffold kept to mirror the reference (not driven by shade data) */
    html += '<div class="ap-group"><h2 class="ap-h">Explore</h2><div class="ap-list">' +
      ['Interior Textures', 'Exterior Textures', 'Wallpaper', 'Blogs'].map(function (s) {
        return '<a href="#" data-static="1">' + highlight(s, query) + '</a>';
      }).join("") +
      '<span class="ap-showmore" data-static="1">Show more</span></div></div>';

    $("#ap-left").html(html);
  }

  /* ---------------- Main render dispatch ---------------- */
  function render(query) {
    var q = (query || "").trim();
    if (!q) {
      renderIdleLeft();
      renderResults(curatedBest(), "");
      $("#ap-status").text("");
    } else {
      var results = search(q);
      renderTypedLeft(results, q);
      renderResults(results, q);
      $("#ap-status").text(results.length + " results for " + q);
    }
    collectFocusables();
  }

  /* Curated best for the idle state: colour-of-the-year > recommended > popular */
  function curatedBest() {
    var rank = { "colour of the year": 0, "recommended": 1 };
    return SHADES.slice().sort(function (a, b) {
      var ra = rank[lc(a[K.tag])] != null ? rank[lc(a[K.tag])] : 2;
      var rb = rank[lc(b[K.tag])] != null ? rank[lc(b[K.tag])] : 2;
      return ra - rb || (parseInt(a[K.pop],10)||9999) - (parseInt(b[K.pop],10)||9999);
    }).slice(0, CONFIG.perCategory);
  }

  /* ---------------- Keyboard navigation ---------------- */
  function collectFocusables() {
    focusables = $("#ap-body").find("a[data-nav], button[data-term], a[data-static], span[data-static], .ap-seeall").toArray();
    activeIdx = -1;
    clearActive();
  }
  function clearActive() { $(".ap-focus").removeClass("ap-focus"); }
  function setActive(idx) {
    clearActive();
    if (idx < 0 || idx >= focusables.length) { activeIdx = -1; return; }
    activeIdx = idx;
    var el = focusables[idx];
    $(el).addClass("ap-focus");
    if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }
  function move(delta) {
    if (!focusables.length) return;
    var next = activeIdx + delta;
    if (next < 0) next = focusables.length - 1;
    if (next >= focusables.length) next = 0;
    setActive(next);
  }
  function activateCurrent() {
    if (activeIdx < 0) return false;
    var el = focusables[activeIdx];
    var $el = $(el);
    if ($el.is("[data-term]")) { runTerm($el.data("term")); return true; }
    if ($el.is("[data-nav]"))  { window.location.href = el.getAttribute("href"); return true; }
    return true; // static: no-op nav in this demo
  }

  /* ---------------- Actions ---------------- */
  function runTerm(term) {
    $("#ap-input").val(term);
    toggleClear();
    pushRecent(term);
    render(term);
    $("#ap-input").focus();
  }

  var debounceTimer = null;
  function onInput() {
    var val = $("#ap-input").val();
    toggleClear();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () { render(val); }, CONFIG.debounceMs);
  }

  function toggleClear() {
    $("#ap-clear").toggle(!!$("#ap-input").val().length);
  }

  function openOverlay() {
    $("#ap-overlay").addClass("is-open");
    $("#ap-open").attr("aria-expanded", "true");
    render("");                       // idle state
    setTimeout(function () { $("#ap-input").focus(); }, 30);
    $("body").css("overflow", "hidden");
  }
  function closeOverlay() {
    $("#ap-overlay").removeClass("is-open");
    $("#ap-open").attr("aria-expanded", "false");
    $("body").css("overflow", "");
    clearActive();
  }

  /* ---------------- Boot ---------------- */
  function bindEvents() {
    $("#ap-open").on("click", openOverlay);
    $("#ap-close").on("click", closeOverlay);

    $("#ap-input").on("input", onInput);

    $("#ap-clear").on("click", function () {
      $("#ap-input").val("").focus();
      toggleClear();
      render("");
    });

    /* delegated clicks for dynamic content */
    $("#ap-body")
      .on("click", "[data-term]", function () { runTerm($(this).data("term")); })
      .on("mouseenter", "a[data-nav], button[data-term], a[data-static], .ap-seeall", function () {
        setActive(focusables.indexOf(this));
      });

    /* keyboard */
    $("#ap-input").on("keydown", function (e) {
      switch (e.key) {
        case "ArrowDown": e.preventDefault(); move(1); break;
        case "ArrowUp":   e.preventDefault(); move(-1); break;
        case "Enter":
          if (activeIdx > -1) { e.preventDefault(); activateCurrent(); }
          else {
            var v = $(this).val().trim();
            if (v) { pushRecent(v); window.location.href = CONFIG.searchAllUrl + encodeURIComponent(v); }
          }
          break;
        case "Escape":    e.preventDefault(); closeOverlay(); break;
      }
    });

    /* close on outside click (mousedown so it fires before focus shifts) */
    $(document).on("mousedown", function (e) {
      if (!$("#ap-overlay").hasClass("is-open")) return;
      if ($(e.target).closest("#ap-panel, #ap-open").length === 0) closeOverlay();
    });
  }

  function loadData() {
    $.getJSON(CONFIG.dataUrl)
      .done(function (data) {
        SHADES = (data && data.shade) ? data.shade : [];
        buildIndex();
        bindEvents();
      })
      .fail(function () {
        bindEvents();
        $("#ap-right").html('<div class="ap-empty"><strong>Couldn&rsquo;t load the colour catalogue.</strong>' +
          '<span>Serve this folder over HTTP so ' + esc(CONFIG.dataUrl) + ' can be fetched.</span></div>');
      });
  }

  $(loadData);

})(jQuery);
