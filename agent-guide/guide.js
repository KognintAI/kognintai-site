/* AI Agent Guide front end.
 * - Talks to one API base URL (below). No data file is shipped to the browser.
 * - No cookies, no localStorage, no sessionStorage. Compare picks live in the URL (?cmp=a,b) and in memory
 *   (state.picks) while the page is open, so Back/Forward and "Back to results" keep the current picks.
 * - All data is inserted with textContent, never innerHTML.
 */
(function () {
  'use strict';

  // The Worker API on workers.dev.
  // CORS on the Worker allows kognintai.com and www.kognintai.com.
  var API_BASE = 'https://agent-guide.kognintai.workers.dev';
  var MAX_COMPARE = 4;
  var ID_RE = /^[a-z0-9_]{1,64}$/;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---- UI strings ----
  var T = {
    addCompare: 'Add to compare',
    removeCompare: 'Remove from compare',
    compareFull: 'Compare is full (4)',
    compareWord: 'Compare',
    compareFullShort: 'Full',
    loading: 'Loading…',
    resultsCount: function (n, page, pages) { return n === 1 ? '1 product found.' : n + ' products found.' + (pages > 1 ? ' Page ' + page + ' of ' + pages + '.' : ''); },
    noResults: 'No products match. Try a different search or clear the filters.',
    prev: '‹ Previous',
    next: 'Next ›',
    pageOf: function (page, pages) { return 'Page ' + page + ' of ' + pages; },
    colProduct: 'Product',
    colVendor: 'Vendor',
    colCoverage: 'Feature coverage',
    filtersN: function (n) { return '(' + n + ' on)'; },
    backResults: '← Back to results',
    rateLimited: 'Too many requests. Please wait a minute and try again.',
    netError: "Couldn't load results. Please try again.",
    notFound: "We couldn't find that product.",
    tierLead: 'Feature coverage',
    tierNone: 'Not in a group',
    tied: 'tied',
    official: 'Site',
    opensNew: '(opens in a new tab)',
    source: 'Source',
    verified: 'Verified',
    rollingOut: 'Rolling out as of',
    notFoundDocs: 'Not found in docs',
    notVerified: 'Not verified',
    staleNv: 'Not verified (older than 120 days)',
    disclosure: 'Disclosure',
    filterOnly: 'Filter fields (not rated)',
    sources: 'Sources',
    hideSources: 'Hide sources',
    noteLabel: 'Note',
    compareTitle: 'Compare products',
    compareNeedTwo: 'Add at least 2 products to compare.',
    compareCaption: 'Features side by side. Open “Sources” in a cell for the quote, source and date it was checked.',
    diffOnly: 'Show only differences',
    diffCount: function (d, n) { return d + ' of ' + n + ' features differ.'; },
    noDiff: 'These products have the same rating on every feature.',
    expandAll: 'Show all sources',
    collapseAll: 'Hide all sources',
    remove: 'Remove',
    trayEmpty: 'Add 2 to 4 products to compare.',
    trayCount: function (n) { return '(' + n + ' of ' + MAX_COMPARE + ')'; },
    nvCount: function (n) { return n + ' of 24 features not verified'; },
    feature: 'Feature',
    featNone: 'Any',
    featTicked: function (n) { return n === 1 ? '1 ticked' : n + ' ticked'; },
    removeFeat: 'Remove feature',
    poolTotal: function (n) { return n === 1 ? '1 product in total' : n + ' products in total'; },
    poolOverlap: 'Some products are in two groups, so the bars can add up to more than the total.',
    poolNoGroup: function (n) { return n === 1 ? '1 product is in no group.' : n + ' products are in no group.'; },
    poolPickBar: 'Pick a bar to filter by that group.',
    poolShowAll: 'Show all groups',
    poolCount: function (n) { return n === 1 ? '1 product' : n + ' products'; },
    poolPick: 'Filter by this group',
    poolActive: 'Group filter on; pick again to clear it',
    poolRangeNote: 'The range is the lowest to highest score, out of 100, of the products that match your filters.',
    poolRange: function (c) {
      if (!c.count || c.score_min == null || c.score_max == null) return '\u2013';
      var lo = Number(c.score_min).toFixed(1), hi = Number(c.score_max).toFixed(1);
      return (c.count === 1 || lo === hi) ? hi : lo + ' to ' + hi;
    },
    poolRangeAria: function (c) {
      if (!c.count || c.score_min == null || c.score_max == null) return 'no scores';
      var lo = Number(c.score_min).toFixed(1), hi = Number(c.score_max).toFixed(1);
      return (c.count === 1 || lo === hi) ? 'score ' + hi : 'scores ' + lo + ' to ' + hi;
    },
    details: 'Product details',
    showDetails: 'Show details',
    hideDetails: 'Hide details',
    codeLicence: 'Code licence',
    entryCost: 'Entry cost',
    releaseStage: 'Release stage',
    keyFacts: 'Key facts'
  };
  var RATING_CLASS = { 'Y': 'r-Y', 'P': 'r-P', 'N': 'r-N', 'not verified': 'r-nv' };
  // Cell labels. N splits into "Not found" (not found in docs) and "No".
  var RATING_WORD = { 'Y': 'Yes', 'P': 'Partial', 'N': 'No', 'not verified': 'Not verified' };
  var SEG_OK = ['suite', 'team', 'consumer']; // product group filter values (db-1.7.6: three groups; an old ?seg=oss link falls back to all groups)
  var SEG_SHORT_BY_KEY = { suite: 'Platform-native', team: 'Team & Enterprise', consumer: 'Personal' };
  var MAX_FEATS = 10; // most features that can be ticked at once (db-1.7.7: was 8)
  var FEAT_ID_RE = /^I\d{2}$/;
  var SEG_SHORT = {
    'Platform-native agents': 'Platform-native',
    'Team & Enterprise': 'Team & Enterprise',
    'Team & enterprise agent platform': 'Team & Enterprise',
    'Personal assistant': 'Personal',
    'Consumer / personal assistant': 'Personal'  // older name, kept so a not-yet-updated API still shows the new label
  };
  var COST_LABEL = { 'Y': 'Free option', 'P': 'Free trial', 'N': 'Paid only', 'not verified': 'Not verified' };
  var COST_OK = ['free', 'trial', 'paid', 'nv']; // entry cost filter values; older links used low (now trial) and higher (now paid)
  var COST_OLD = { low: 'trial', higher: 'paid' };
  var STAGE_LABEL = { 'Y': 'Generally available', 'P': 'Beta, preview or GA not confirmed', 'N': 'Withdrawn or discontinued' }; // db-1.7.7 labels
  var OS_FIELD_LABEL = { 'Y': 'Open source (OSI licence)', 'P': 'Source-available or mixed', 'N': 'Closed', 'not verified': 'Not verified' };

  var state = { meta: null, names: {}, seq: 0, picks: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function params() { return new URLSearchParams(location.search); }
  function fmtDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : (s || '');
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : null; }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }

  function featList(p) {
    // ticked features from the URL (feat=I05,I12), valid ids only, no repeats, at most MAX_FEATS
    var out = [];
    ((p || params()).get('feat') || '').split(',').forEach(function (s) {
      s = s.trim();
      if (FEAT_ID_RE.test(s) && out.indexOf(s) < 0 && out.length < MAX_FEATS) out.push(s);
    });
    return out;
  }
  function costParam(p) { var v = (p || params()).get('cost'); v = COST_OLD[v] || v; return COST_OK.indexOf(v) >= 0 ? v : ''; }
  // Code licence filter (?os=osi|mixed|closed|nv; db-1.7.7: label was "Source"). Older links: yes = osi, no = closed.
  var OS_OK = ['osi', 'mixed', 'closed', 'nv'];
  var OS_OLD = { yes: 'osi', no: 'closed' };
  function osParam(p) { var v = (p || params()).get('os'); v = OS_OLD[v] || v; return OS_OK.indexOf(v) >= 0 ? v : ''; }
  function segParam(p) { var v = (p || params()).get('seg'); return SEG_OK.indexOf(v) >= 0 ? v : ''; }
  // Results sort (?sort=tier|name|name-desc|checked). Tier is the default, so it is left out of the URL.
  var SORT_OK = ['tier', 'name', 'name-desc', 'checked'];
  function sortParam(p) { var v = (p || params()).get('sort'); return SORT_OK.indexOf(v) >= 0 ? v : 'tier'; }
  // Tier filter (?tier=1|2|3: Tier 1 only, Tier 2 or better, Tier 3 or better). Any tier is the default and is left out of the URL.
  var TIER_OK = ['1', '2', '3'];
  function tierParam(p) { var v = (p || params()).get('tier'); return TIER_OK.indexOf(v) >= 0 ? v : ''; }
  function featName(id) {
    var name = id;
    if (state.meta) state.meta.groups.forEach(function (g) { g.features.forEach(function (f) { if (f.id === id) name = f.name; }); });
    return name;
  }

  function parseCmp(v) {
    var out = [];
    (v || '').split(',').forEach(function (s) {
      s = s.trim();
      if (ID_RE.test(s) && out.indexOf(s) < 0 && out.length < MAX_COMPARE) out.push(s);
    });
    return out;
  }
  // Compare picks: read from the URL once when the page opens, then kept in memory and written back to the URL,
  // so moving between results, product and compare views (links, Back/Forward) never loses or revives picks.
  function cmpList() {
    if (state.picks == null) state.picks = parseCmp(params().get('cmp'));
    return state.picks.slice();
  }
  function setPicks(list) { state.picks = parseCmp((list || []).join(',')); }
  function urlWith(changes) {
    var p = params();
    if (!Object.prototype.hasOwnProperty.call(changes, 'cmp')) { var cur = cmpList(); if (cur.length) p.set('cmp', cur.join(',')); else p.delete('cmp'); }
    Object.keys(changes).forEach(function (k) {
      var v = changes[k];
      if (v == null || v === '') p.delete(k); else p.set(k, v);
    });
    var s = p.toString().replace(/%2C/g, ',');
    return s ? '?' + s : location.pathname;
  }
  function go(changes, opts) {
    if (Object.prototype.hasOwnProperty.call(changes, 'cmp')) setPicks(parseCmp(changes.cmp));
    history[(opts && opts.replace) ? 'replaceState' : 'pushState'](null, '', urlWith(changes));
    render(opts && opts.focus);
  }

  function api(path, qs) {
    var u = new URL(API_BASE + path);
    Object.keys(qs || {}).forEach(function (k) { if (qs[k] != null && qs[k] !== '') u.searchParams.set(k, qs[k]); });
    return fetch(u.toString(), { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) {
          if (!r.ok) { var e = new Error(body.error || 'error'); e.status = r.status; throw e; }
          return body;
        });
      });
  }
  function errText(e) { return e && e.status === 429 ? T.rateLimited : e && e.status === 404 ? T.notFound : T.netError; }

  // ---------- shared bits ----------
  function linkOut(url, text) {
    var u = safeUrl(url);
    if (!u) return el('span', { text: text });
    return el('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, [text, el('span', { class: 'vh', text: ' ' + T.opensNew })]);
  }
  function noGroupReason(note) {
    // public note: "not placed in any product group: <reason>" -> "Not in a group: <reason>"
    var m = /^not placed in any product group:\s*(.+)$/i.exec(note || '');
    var reason = m ? m[1] : (note || '');
    return reason ? reason.charAt(0).toUpperCase() + reason.slice(1) + (/[.!?]$/.test(reason) ? '' : '.') : '';
  }
  function groupTierCount(t) {
    // tier_count on the tier itself (API change); otherwise group_tier_counts from /api/meta, if present
    if (typeof t.tier_count === 'number' && t.tier_count > 0) return t.tier_count;
    var m = state.meta && state.meta.group_tier_counts;
    if (!m) return null;
    var n = (t.segment_key && m[t.segment_key]) || null;
    return typeof n === 'number' && n > 0 ? n : null;
  }
  function tierTip(t) {
    // tooltip text, e.g. the tier number, the group's tier count and the group's short name
    var n = groupTierCount(t);
    if (!n || typeof t.tier !== 'number') return '';
    var gname = (SEG_SHORT[t.segment] || SEG_SHORT_BY_KEY[t.segment_key] || t.segment);
    return 'Tier ' + t.tier + ' of ' + n + ' in ' + gname + ', by feature coverage';
  }
  // tiedSeg: in the results list and compare view, '(tied)' shows only on the picked group's chip; product pages pass undefined and always show it
  function tiersNode(tiers, noGroupNote, withReason, tiedSeg) {
    var p = el('span', { class: 'tiers' });
    p.appendChild(el('span', { class: 'vh', text: T.tierLead + ': ' }));
    if (!tiers || !tiers.length) {
      var chip = el('span', { class: 'tchip none', text: T.tierNone });
      p.appendChild(chip);
      var reasonText = withReason && noGroupNote ? noGroupReason(noGroupNote) : '';
      if (reasonText) p.appendChild(el('span', { class: 'nogroup-note', text: reasonText }));
      return p;
    }
    tiers.forEach(function (t) {
      var chip = el('span', { class: 'tchip', text: (SEG_SHORT[t.segment] || t.segment) + ' · Tier ' + t.tier + (t.tied && (tiedSeg === undefined || tiedSeg === t.segment_key) ? ' (' + T.tied + ')' : '') });
      var tip = tierTip(t);
      if (tip) {
        // title for mouse hover; visually hidden text so screen readers and touch users' assistive tech get the same words
        chip.setAttribute('title', tip);
        chip.appendChild(el('span', { class: 'vh', text: ' (' + tip + ')' }));
      }
      p.appendChild(chip);
    });
    return p;
  }
  function ratingInfo(c) {
    // returns {cls, text}
    if (c.rating === 'Y') return { cls: 'r-Y', text: RATING_WORD.Y };
    if (c.rating === 'P') return { cls: 'r-P', text: RATING_WORD.P };
    if (c.rating === 'N') return c.not_found_in_docs ? { cls: 'r-NF', text: 'Not found' } : { cls: 'r-N', text: RATING_WORD.N };
    return { cls: 'r-nv', text: T.notVerified };
  }
  function badge(c) {
    var r = typeof c === 'string' ? { cls: { 'Y': 'r-Y', 'P': 'r-P', 'N': 'r-N' }[c] || 'r-nv', text: RATING_WORD[c] || c } : ratingInfo(c);
    return el('span', { class: 'badge ' + r.cls, text: r.text });
  }
  function sourcesToggle(hasContent, kids) {
    if (!hasContent) return null;
    return el('details', { class: 'srcbox' }, [el('summary', { text: T.sources })].concat(kids));
  }
  function flags(cell) {
    var out = [];
    if (cell.rolling_out) out.push(el('span', { class: 'flag roll', text: T.rollingOut + ' ' + fmtDate(cell.rolling_out.date) + ': ' + cell.rolling_out.scope }));
    if (cell.stale) out.push(el('span', { class: 'flag nv', text: T.staleNv }));
    return out;
  }
  function sourcesList(sources) {
    var ul = el('ul', { class: 'src' });
    sources.forEach(function (s) {
      ul.appendChild(el('li', null, [
        s.quote ? el('blockquote', { text: '“' + s.quote + '”' }) : null,
        el('span', null, [T.source + ': ', linkOut(s.url, host(s.url))])
      ]));
    });
    return ul;
  }
  function addButton(id, name, compact) {
    if (!compact) {
      var b = el('button', { type: 'button', class: 'btn outline small', 'data-cmp-id': id, 'data-name': name });
      setButton(b);
      b.addEventListener('click', function () { toggleCompare(id, name); });
      return b;
    }
    var cb = el('input', { type: 'checkbox', 'data-cmp-id': id, 'data-name': name });
    var lab = el('label', { class: 'cmpcheck' }, [cb, el('span', { class: 'cmpword', text: T.compareWord })]);
    setCheckbox(cb);
    cb.addEventListener('change', function () { toggleCompare(id, name); });
    return lab;
  }
  function setCheckbox(cb) {
    var picks = cmpList(), id = cb.getAttribute('data-cmp-id'), name = cb.getAttribute('data-name');
    var on = picks.indexOf(id) >= 0, full = !on && picks.length >= MAX_COMPARE;
    cb.checked = on;
    cb.disabled = full;
    cb.setAttribute('aria-label', (on ? T.removeCompare : full ? T.compareFull : T.addCompare) + ': ' + name);
    cb.parentNode.classList.toggle('full', full);
  }
  function setButton(b) {
    var picks = cmpList(), id = b.getAttribute('data-cmp-id'), name = b.getAttribute('data-name');
    var on = picks.indexOf(id) >= 0, full = !on && picks.length >= MAX_COMPARE;
    var t = on ? T.removeCompare : full ? T.compareFull : T.addCompare;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.disabled = full;
    b.textContent = t;
    b.setAttribute('aria-label', t + ': ' + name);
  }
  // Keep in-page links (Back to results, product names) carrying the current picks, also for open-in-new-tab.
  function withPicks(href) {
    var u = new URL(href, location.href), cur = cmpList();
    if (cur.length) u.searchParams.set('cmp', cur.join(',')); else u.searchParams.delete('cmp');
    var s = u.searchParams.toString().replace(/%2C/g, ',');
    return s ? '?' + s : u.pathname;
  }
  function syncNavLinks() {
    Array.prototype.forEach.call(document.querySelectorAll('a[data-nav]'), function (a) { a.setAttribute('href', withPicks(a.getAttribute('href'))); });
  }
  function toggleCompare(id, name) {
    if (name) state.names[id] = name;
    var picks = cmpList(), i = picks.indexOf(id);
    if (i >= 0) picks.splice(i, 1); else if (picks.length < MAX_COMPARE) picks.push(id);
    setPicks(picks);
    history.replaceState(null, '', urlWith({ cmp: picks.join(',') }));
    syncNavLinks();
    if (params().get('view') === 'compare') renderCompare(false);
    Array.prototype.forEach.call(document.querySelectorAll('button[data-cmp-id]'), setButton);
    Array.prototype.forEach.call(document.querySelectorAll('input[type=checkbox][data-cmp-id]'), setCheckbox);
    renderTray();
  }

  // ---------- views ----------
  // Filter order (desktop swap): the Features and Release stage fields are moved in the DOM itself, so the Tab order
  // always matches what is on screen. Desktop (761px and wider): ... Code licence, Release stage, Features, Tier ...
  // Phones (760px and narrower): the markup order ... Code licence, Features, Release stage, Tier ... (unchanged).
  var filterOrder = (function () {
    const feat = document.querySelector('.filters > .featfield');
    const stage = $('stage') && $('stage').closest('.field');
    if (!feat || !stage) return null;
    const mq = window.matchMedia('(min-width:761px)');
    const apply = () => {
      const parent = feat.parentNode;
      const active = document.activeElement;
      const hadFocus = active && active !== document.body && (feat.contains(active) || stage.contains(active));
      const desktop = mq.matches;
      if (desktop && feat.previousElementSibling !== stage) parent.insertBefore(stage, feat);
      else if (!desktop && stage.previousElementSibling !== feat) parent.insertBefore(feat, stage);
      if (hadFocus && document.activeElement !== active) active.focus({ preventScroll: true });
    };
    apply();
    if (mq.addEventListener) mq.addEventListener('change', apply); else mq.addListener(apply);
    return apply;
  })();

  // Quick-scroll arrows (product view): buttons, so the URL and history are untouched; smooth only without reduced motion
  (function () {
    const qs = $('pqs'), tray = $('tray');
    if (!qs) return;
    const setTray = () => document.documentElement.style.setProperty('--tray-h', (tray && getComputedStyle(tray).display !== 'none' ? Math.ceil(tray.getBoundingClientRect().height) : 0) + 'px');
    if (tray && window.ResizeObserver) new ResizeObserver(setTray).observe(tray);
    setTray(); window.addEventListener('resize', setTray);
    qs.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-qs]');
      if (!btn) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const top = btn.dataset.qs === 'top' ? 0 : document.documentElement.scrollHeight;
      window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    });
  })();

  function show(which) {
    document.body.dataset.view = which; // the product view hides the two intro lines (guide.css)
    $('pqs').hidden = which !== 'product'; // quick-scroll arrows on the product view only
    $('search-view').hidden = which !== 'search';
    $('product-view').hidden = which !== 'product';
    $('compare-view').hidden = which !== 'compare';
  }

  function syncForm(p) {
    $('q').value = p.get('q') || '';
    $('seg').value = segParam(p);
    $('cost').value = costParam(p);
    $('os').value = osParam(p);
    ['stage'].forEach(function (k) { $(k).value = p.get(k) || ''; });
    $('sort').value = sortParam(p);
    $('tier').value = tierParam(p);
    var feats = featList(p);
    document.querySelectorAll('#featgroups input[type=checkbox]').forEach(function (cb) {
      cb.checked = feats.indexOf(cb.value) >= 0;
      cb.disabled = !cb.checked && feats.length >= MAX_FEATS;
    });
    $('level').value = p.get('level') === 'y' ? 'y' : 'yp';
    $('feat-count').textContent = feats.length ? T.featTicked(feats.length) : T.featNone;
    renderFeatChips(feats);
  }
  function buildFeaturePicker() {
    var box = $('featgroups');
    clear(box);
    if (!state.meta) return;
    state.meta.groups.forEach(function (g) {
      var fs = el('fieldset', { class: 'featgroup' }, [el('legend', { text: g.name })]);
      g.features.forEach(function (f) {
        var cb = el('input', { type: 'checkbox', value: f.id, id: 'fp-' + f.id });
        cb.addEventListener('change', function () {
          var feats = featList();
          if (cb.checked) { if (feats.indexOf(cb.value) < 0) feats.push(cb.value); }
          else feats = feats.filter(function (x) { return x !== cb.value; });
          if (feats.length > MAX_FEATS) { cb.checked = false; return; }
          go({ feat: feats.join(','), level: feats.length && $('level').value === 'y' ? 'y' : null, group: null, page: null, view: null, id: null }, { focus: false });
        });
        fs.appendChild(el('label', { class: 'featopt', for: 'fp-' + f.id }, [cb, el('span', { text: f.name })]));
      });
      box.appendChild(fs);
    });
  }
  function renderFeatChips(feats) {
    var wrap = $('featchips'), ul = $('featchip-list');
    clear(ul);
    wrap.hidden = feats.length === 0;
    feats.forEach(function (id) {
      var name = featName(id);
      var b = el('button', { type: 'button', class: 'fchip-x', 'aria-label': T.removeFeat + ': ' + name, text: '\u00d7' });
      b.addEventListener('click', function () {
        var rest = featList().filter(function (x) { return x !== id; });
        go({ feat: rest.join(','), level: rest.length && params().get('level') === 'y' ? 'y' : null, page: null }, { focus: false });
        // keep keyboard focus on the chips area after the chip is removed
        var next = $('featchip-list').querySelector('button');
        (next || $('featpick').querySelector('summary')).focus();
      });
      ul.appendChild(el('li', { class: 'fchip' }, [el('span', { text: name }), b]));
    });
  }
  function renderPool(r) {
    var ul = $('poolbars');
    clear(ul);
    var counts = r.group_counts || [];
    var max = Math.max.apply(null, [1].concat(counts.map(function (c) { return c.count; })));
    var active = segParam();
    $('pool-total').textContent = T.poolTotal(r.pool_total);
    var nogroup = typeof r.pool_total === 'number' ? r.pool_total - (typeof r.pool_grouped === 'number' ? r.pool_grouped : r.pool_total) : 0;
    $('pool-note').textContent = T.poolOverlap + (nogroup > 0 ? ' ' + T.poolNoGroup(nogroup) : '') + ' ' + T.poolRangeNote + ' ' + T.poolPickBar;
    var oldAll = document.getElementById('pool-showall'); if (oldAll) oldAll.parentNode.removeChild(oldAll);
    if (active) {
      var allBtn = el('button', { type: 'button', id: 'pool-showall', class: 'btn outline small', text: T.poolShowAll });
      allBtn.addEventListener('click', function () { go({ seg: null, page: null, view: null, id: null }, { focus: false }); });
      ul.parentNode.insertBefore(allBtn, ul.nextSibling);
    }
    counts.forEach(function (c) {
      var label = SEG_SHORT_BY_KEY[c.key] || c.name;
      var isActive = active === c.key;
      var b = el('button', {
        type: 'button', class: 'poolbar' + (isActive ? ' active' : ''), 'aria-pressed': isActive ? 'true' : 'false',
        'aria-label': label + ': ' + T.poolCount(c.count) + ', ' + T.poolRangeAria(c) + (isActive ? '. ' + T.poolActive : '. ' + T.poolPick)
      });
      var fill = el('span', { class: 'poolfill' });
      fill.style.width = (c.count / max * 100).toFixed(1) + '%';
      b.appendChild(el('span', { class: 'poolname', text: label }));
      b.appendChild(el('span', { class: 'pooltrack', 'aria-hidden': 'true' }, [fill]));
      b.appendChild(el('span', { class: 'poolnum', text: String(c.count) }));
      // db-1.7.9: low to high score of the matching products in this group (from /api/search group_counts).
      b.appendChild(el('span', { class: 'poolrange', 'aria-hidden': 'true', text: T.poolRange(c) }));
      b.addEventListener('click', function () {
        go({ seg: isActive ? null : c.key, page: null, view: null, id: null }, { focus: false });
        var again = $('poolbars').querySelector('[data-seg="' + c.key + '"]');
        if (again) again.focus();
      });
      var li = el('li', null, [b]);
      b.setAttribute('data-seg', c.key);
      ul.appendChild(li);
    });
  }

  function renderSearch(focus) {
    show('search');
    document.title = 'AI Agent Guide™ by KognintAI | Look up and compare AI agent products';
    var p = params();
    syncForm(p);
    var my = ++state.seq;
    var status = $('status'), list = $('results'), pager = $('pager');
    status.textContent = T.loading;
    var feats = featList(p);
    var qs = { q: p.get('q'), seg: segParam(p), os: osParam(p) || null, cost: costParam(p) || null, stage: p.get('stage'), feat: feats.join(','), level: feats.length ? (p.get('level') === 'y' ? 'y' : 'yp') : '', page: p.get('page'), sort: sortParam(p) === 'tier' ? '' : sortParam(p), tier: tierParam(p) };
    updateFilterCount(p);
    api('/api/search', qs).then(function (r) {
      if (my !== state.seq) return;
      clear(list); clear(pager);
      status.textContent = r.total ? (r.total === 1 ? '1 product found.' : r.total + ' products found.') : T.noResults;
      r.results.forEach(function (it) {
        state.names[it.id] = it.name;
        list.appendChild(el('tr', { class: 'result' }, [
          el('th', { scope: 'row', class: 'c-prod', 'data-label': T.colProduct }, [el('a', { href: urlWith({ view: 'product', id: it.id }), 'data-nav': '1', text: it.name })]),
          el('td', { class: 'c-vendor', 'data-label': T.colVendor, text: it.vendor || '' }),
          el('td', { class: 'c-tier', 'data-label': T.colCoverage }, [tiersNode(it.tiers, it.no_group_note, false, segParam() || null)]),
          el('td', { class: 'c-cmp', 'data-label': T.compareWord }, [addButton(it.id, it.name, true)])
        ]));
      });
      renderPool(r);
      updateOptionCounts(r.option_counts);
      // Pager: always shows "Page x of y", with Previous / Next.
      var prevOff = r.page <= 1, nextOff = r.page >= r.pages;
      pager.appendChild(prevOff
        ? el('span', { class: 'btn outline small off', 'aria-disabled': 'true', text: T.prev })
        : el('a', { class: 'btn outline small', href: urlWith({ page: r.page - 1 === 1 ? null : r.page - 1 }), 'data-nav': '1', 'data-focus': 'status', text: T.prev }));
      pager.appendChild(el('span', { class: 'pagelabel', text: T.pageOf(r.page, r.pages) }));
      pager.appendChild(nextOff
        ? el('span', { class: 'btn outline small off', 'aria-disabled': 'true', text: T.next })
        : el('a', { class: 'btn outline small', href: urlWith({ page: r.page + 1 }), 'data-nav': '1', 'data-focus': 'status', text: T.next }));
      if (focus === 'status') { status.setAttribute('tabindex', '-1'); status.focus(); }
      // Back to results: land on the results bar (count and sort) at the top of the results table, not the filters.
      if (focus === 'results') {
        var bar = document.querySelector('.resultsbar');
        status.setAttribute('tabindex', '-1'); status.focus({ preventScroll: true });
        // Re-align a few times while the group bars and fonts settle above it, unless the reader has scrolled since.
        var lastY = -1, align = function () {
          if (!bar || (lastY >= 0 && Math.abs(window.pageYOffset - lastY) > 2)) return;
          window.scrollTo(0, Math.max(0, bar.getBoundingClientRect().top + window.pageYOffset - 8)); lastY = window.pageYOffset;
        };
        align(); [120, 350, 800, 1500].forEach(function (t) { setTimeout(align, t); });
      }
    }).catch(function (e) {
      if (my !== state.seq) return;
      clear(list); clear(pager);
      status.textContent = errText(e); status.className = 'status err';
      setTimeout(function () { status.className = 'status'; }, 0);
    });
  }
  // Option counts (db-1.7.7): /api/search returns option_counts = { seg|cost|os|stage|tier: { value: n } }, each counted
  // with the other current filters but not its own. A zero option is greyed out and disabled, but an option that is
  // already selected stays enabled so it can be cleared. With an older API (no option_counts) the labels stay plain.
  var COUNT_SELECTS = ['seg', 'cost', 'os', 'stage', 'tier'];
  function updateOptionCounts(oc) {
    COUNT_SELECTS.forEach(function (id) {
      var sel = $(id), counts = oc && oc[id];
      Array.prototype.forEach.call(sel.options, function (o) {
        if (!o.hasAttribute('data-label')) o.setAttribute('data-label', o.textContent);
        var label = o.getAttribute('data-label');
        var n = counts && typeof counts[o.value] === 'number' ? counts[o.value] : null;
        o.textContent = n == null ? label : label + ' (' + n + ')';
        o.disabled = n === 0 && o.value !== sel.value;
        if (n === 0) o.setAttribute('data-zero', '1'); else o.removeAttribute('data-zero');
      });
    });
  }
  function updateFilterCount(p) {
    var n = ['q', 'seg', 'os', 'cost', 'stage', 'tier', 'feat'].filter(function (k) { return k === 'feat' ? featList(p).length > 0 : k === 'seg' ? !!segParam(p) : k === 'cost' ? !!costParam(p) : k === 'os' ? !!osParam(p) : k === 'tier' ? !!tierParam(p) : !!p.get(k); }).length;
    var fc = $('filters-count');
    fc.hidden = n === 0;
    fc.textContent = n ? T.filtersN(n) : '';
  }

  function factRow(label, valueNode) {
    if (valueNode == null || valueNode === '') return null;
    return el('div', null, [el('dt', { text: label }), el('dd', null, [typeof valueNode === 'string' ? document.createTextNode(valueNode) : valueNode])]);
  }
  function nvAware(text) {
    if (!text) return null;
    if (String(text).toLowerCase() === 'not verified') return el('span', { class: 'flag nv', text: T.notVerified });
    return String(text);
  }

  function evidenceBody(c) {
    var kids = [];
    if (c.note) kids.push(el('p', { class: 'note' }, [el('strong', { text: T.noteLabel + ': ' }), c.note]));
    if (c.sources && c.sources.length) kids.push(sourcesList(c.sources));
    if (c.verified_on) kids.push(el('p', { class: 'date', text: T.verified + ' ' + fmtDate(c.verified_on) }));
    return kids;
  }

  function featureArticle(f) {
    var c = f.cell;
    var art = el('article', { class: 'feat' });
    var head = el('div', { class: 'feat-row' });
    head.appendChild(el('span', { class: 'ratingcol' }, [c ? badge(c) : null]));
    head.appendChild(el('h4', { id: 'f-' + f.id, text: f.name }));
    art.appendChild(head);
    if (!c) return art;
    art.setAttribute('aria-labelledby', 'f-' + f.id);
    var fl = flags(c); if (fl.length) art.appendChild(el('div', { class: 'flags indent' }, fl));
    var ev = evidenceBody(c);
    var t = sourcesToggle(ev.length > 0, ev);
    if (t) { t.classList.add('indent'); art.appendChild(t); }
    return art;
  }

  function renderProduct(id, focus) {
    show('product');
    var view = $('product-view');
    clear(view);
    var back = el('a', { class: 'back', href: urlWith({ view: null, id: null }), 'data-nav': '1', 'data-focus': 'results', text: T.backResults });
    view.appendChild(back);
    var st = el('p', { class: 'status', role: 'status', text: T.loading });
    view.appendChild(st);
    if (!ID_RE.test(id || '')) { st.textContent = T.notFound; return; }
    var my = ++state.seq;
    api('/api/product', { id: id }).then(function (r) {
      if (my !== state.seq) return;
      var p = r.product;
      state.names[p.id] = p.name;
      document.title = p.name + ' | AI Agent Guide by KognintAI';
      view.removeChild(st);
      var h = el('h2', { id: 'prod-title', tabindex: '-1', text: p.name });
      var fil = p.filters || {};
      var stage = fil.release_maturity && STAGE_LABEL[fil.release_maturity.rating];
      var cost = fil.entry_cost && COST_LABEL[fil.entry_cost.rating];
      var licence = (fil.open_source && OS_FIELD_LABEL[fil.open_source.rating]) || p.open_source || null;
      // Vendor line: vendor name, then the official site (db-1.7.7: moved up from the actions row)
      var vline = el('p', { class: 'vendor' }, [p.vendor ? el('span', { class: 'vname', text: p.vendor }) : null]);
      if (p.url) vline.appendChild(el('span', { class: 'offsite' }, [p.vendor ? el('span', { class: 'sep', 'aria-hidden': 'true', text: ' · ' }) : null, linkOut(p.url, T.official + ': ' + host(p.url))]));
      // Three labelled fact pills, always visible
      var pills = el('ul', { class: 'factpills', 'aria-label': T.keyFacts });
      [[T.entryCost, cost], [T.codeLicence, licence], [T.releaseStage, stage]].forEach(function (x) {
        var v = x[1] || T.notVerified, nv = String(v).toLowerCase() === 'not verified';
        pills.appendChild(el('li', { class: 'factpill' + (nv ? ' nv' : '') }, [el('span', { class: 'fp-label', text: x[0] + ':' }), ' ', el('span', { class: 'fp-val', text: v })]));
      });
      view.appendChild(el('div', { class: 'prod-head' }, [
        h,
        vline,
        pills,
        // Pick note: after adding, say how many are picked and link back to results / to compare.
        el('div', { class: 'actions' }, [addButton(p.id, p.name), el('p', { class: 'cmpnote', id: 'cmp-note', 'aria-live': 'polite' })])
      ]));
      var latest = p.latest_release_date ? (safeUrl(p.latest_release_source) ? el('span', null, [fmtDate(p.latest_release_date) + ' (', linkOut(p.latest_release_source, host(p.latest_release_source)), ')']) : fmtDate(p.latest_release_date)) : null;
      // Rows by theme at four columns: group and tier with cost; licence and hosting; use; release and checking (tier row on top).
      var dl = el('dl', { class: 'facts' }, [
        factRow(T.tierLead, tiersNode(p.tiers, p.no_group_note, true)),
        factRow(T.entryCost, cost === 'Not verified' ? el('span', { class: 'flag nv', text: T.notVerified }) : cost),
        factRow('Entry price', p.entry_price),
        factRow('Pricing', p.pricing_model),
        factRow(T.codeLicence, p.open_source === 'Not verified' ? el('span', { class: 'flag nv', text: T.notVerified }) : p.open_source),
        factRow('Open or closed', nvAware(p.open_closed)),
        factRow('Licence', p.license),
        factRow('Hosting', p.hosting),
        factRow('Platforms', p.platforms),
        factRow('Channels', p.channels),
        factRow('Skill needed', p.skill_needed),
        factRow('Features not verified', T.nvCount(p.n_not_verified || 0)),
        factRow(T.releaseStage, stage),
        factRow('Latest dated release', latest),
        factRow('Release activity', p.release_cadence),
        factRow('Checked on', fmtDate(p.verified_on))
      ].filter(Boolean));
      // Product details (db-1.7.7): open by default at 1024px and wider; on smaller screens collapsed behind a
      // full-width Show details / Hide details button (aria-expanded), not a small disclosure arrow.
      var openNow = window.matchMedia('(min-width: 1024px)').matches;
      var panel = el('div', { class: 'factspanel', id: 'facts-panel' }, [dl]);
      panel.hidden = !openNow;
      var dbtn = el('button', { type: 'button', class: 'btn outline detailsbtn', id: 'details-btn', 'aria-controls': 'facts-panel', 'aria-expanded': openNow ? 'true' : 'false', text: openNow ? T.hideDetails : T.showDetails });
      dbtn.addEventListener('click', function () {
        var open = dbtn.getAttribute('aria-expanded') !== 'true';
        panel.hidden = !open;
        dbtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        dbtn.textContent = open ? T.hideDetails : T.showDetails;
      });
      view.appendChild(el('section', { class: 'factsbox', 'aria-labelledby': 'facts-title' }, [
        el('div', { class: 'factshead' }, [el('h3', { id: 'facts-title', text: T.details }), dbtn]), panel]));
      if (p.conflict_of_interest) view.appendChild(el('p', { class: 'callout' }, [el('strong', { text: T.disclosure + ': ' }), p.conflict_of_interest]));
      var allSrc = el('button', { type: 'button', class: 'btn outline xsmall', text: T.expandAll, 'aria-pressed': 'false' });
      allSrc.addEventListener('click', function () {
        var open = allSrc.getAttribute('aria-pressed') !== 'true';
        Array.prototype.forEach.call(view.querySelectorAll('details.srcbox'), function (d) { d.open = open; });
        allSrc.setAttribute('aria-pressed', open ? 'true' : 'false');
        allSrc.textContent = open ? T.collapseAll : T.expandAll;
      });
      view.appendChild(el('div', { class: 'cmptools' }, [allSrc]));
      r.groups.forEach(function (g) {
        var sec = el('section', { class: 'group', 'aria-labelledby': 'g-' + g.id });
        sec.appendChild(el('h3', { id: 'g-' + g.id, text: g.name }));
        g.features.forEach(function (f) { sec.appendChild(featureArticle(f)); });
        view.appendChild(sec);
      });
      // Filter-only fields: shown with evidence, not rated.
      var fsec = el('section', { class: 'group filtergroup', 'aria-labelledby': 'g-filters' });
      fsec.appendChild(el('h3', { id: 'g-filters', text: T.filterOnly }));
      [['open_source', T.codeLicence, OS_FIELD_LABEL], ['entry_cost', T.entryCost, COST_LABEL], ['release_maturity', T.releaseStage, STAGE_LABEL]].forEach(function (x) {
        var fe = fil[x[0]]; if (!fe) return;
        var art = el('article', { class: 'feat' });
        art.appendChild(el('div', { class: 'feat-row' }, [
          el('span', { class: 'ratingcol' }, [el('span', { class: 'badge ' + (fe.rating === 'not verified' ? 'r-nv' : 'r-fil'), text: x[2][fe.rating] || fe.rating })]),
          el('h4', { text: x[1] })]));
        var fev = evidenceBody(fe);
        var ft = sourcesToggle(fev.length > 0, fev);
        if (ft) { ft.classList.add('indent'); art.appendChild(ft); }
        fsec.appendChild(art);
      });
      view.appendChild(fsec);
      if (focus !== false) h.focus();
      renderTray();
    }).catch(function (e) { if (my === state.seq) st.textContent = errText(e); });
  }

  function compareCell(c, pname) {
    var td = el('td');
    if (!c) return td;
    var b = badge(c);
    b.appendChild(el('span', { class: 'vh', text: ' (' + pname + ')' }));
    td.appendChild(el('div', { class: 'celltop' }, [b]));
    var fl = flags(c); if (fl.length) td.appendChild(el('div', { class: 'flags' }, fl));
    var ev = evidenceBody(c);
    var t = sourcesToggle(ev.length > 0, ev);
    if (t) { t.querySelector('summary').setAttribute('aria-label', T.sources + ': ' + pname); td.appendChild(t); }
    return td;
  }

  function applyDiff(view) {
    var on = view.querySelector('#diff-only') && view.querySelector('#diff-only').checked;
    var rows = view.querySelectorAll('table.cmp tbody tr.frow');
    var shown = 0;
    Array.prototype.forEach.call(rows, function (tr) {
      var hide = on && tr.getAttribute('data-diff') === '0';
      tr.hidden = hide;
      if (!hide) shown++;
    });
    Array.prototype.forEach.call(view.querySelectorAll('table.cmp tbody tr.grp'), function (g) {
      var any = false, n = g.nextElementSibling;
      while (n && !n.classList.contains('grp')) { if (!n.hidden) any = true; n = n.nextElementSibling; }
      g.hidden = !any;
    });
    var st = view.querySelector('#diff-status');
    if (st) st.textContent = on ? (shown ? T.diffCount(shown, rows.length) : T.noDiff) : '';
  }

  function renderCompare(focus) {
    show('compare');
    document.title = 'Compare | AI Agent Guide by KognintAI';
    var view = $('compare-view');
    clear(view);
    view.appendChild(el('a', { class: 'back', href: urlWith({ view: null, id: null }), 'data-nav': '1', 'data-focus': 'results', text: T.backResults }));
    var h = el('h2', { id: 'cmp-title', tabindex: '-1', text: T.compareTitle });
    view.appendChild(el('div', { class: 'prod-head' }, [h]));
    var picks = cmpList();
    if (picks.length < 2) { view.appendChild(el('p', { class: 'status', text: T.compareNeedTwo })); if (focus !== false) h.focus(); return; }
    var st = el('p', { class: 'status', role: 'status', text: T.loading });
    view.appendChild(st);
    var my = ++state.seq;
    api('/api/compare', { ids: picks.join(',') }).then(function (r) {
      if (my !== state.seq) return;
      view.removeChild(st);
      var headRow = el('tr', null, [el('th', { scope: 'col', class: 'featcol', text: T.feature })]);
      r.products.forEach(function (p) {
        state.names[p.id] = p.name;
        // db-1.7.7: header cell content is a flex column so every Remove button sits on the same line at the bottom
        headRow.appendChild(el('th', { scope: 'col' }, [el('div', { class: 'cmphead' }, [
          el('div', { class: 'pname' }, [el('a', { href: urlWith({ view: 'product', id: p.id }), 'data-nav': '1', text: p.name })]),
          el('div', { class: 'date', text: p.vendor || '' }),
          tiersNode(p.tiers, p.no_group_note, true, segParam() || null),
          el('div', { class: 'cmpremove' }, [el('button', { type: 'button', class: 'btn outline xsmall', 'aria-label': T.remove + ': ' + p.name, text: T.remove, onclick: function () { toggleCompare(p.id); } })])
        ])]));
      });
      var table = el('table', { class: 'cmp cols-' + r.products.length, style: '--n:' + r.products.length }, [el('caption', { class: 'vh', text: T.compareCaption }), el('thead', null, [headRow])]);
      var tb = el('tbody');
      r.groups.forEach(function (g) {
        tb.appendChild(el('tr', { class: 'grp' }, [el('th', { scope: 'colgroup', colspan: String(r.products.length + 1) }, [el('span', { class: 'grplabel', text: g.name })])]));
        g.features.forEach(function (f) {
          var keys = f.cells.map(function (c) { return c ? (ratingInfo(c).text + '|' + (c.rolling_out ? 'r' : '')) : ''; });
          var differs = keys.some(function (k) { return k !== keys[0]; });
          var tr = el('tr', { class: 'frow', 'data-diff': differs ? '1' : '0' }, [el('th', { scope: 'row', class: 'featcol', text: f.name })]);
          f.cells.forEach(function (c, i) { tr.appendChild(compareCell(c, r.products[i].name)); });
          tb.appendChild(tr);
        });
      });
      table.appendChild(tb);

      var tools = el('div', { class: 'cmptools' });
      var diff = el('input', { type: 'checkbox', id: 'diff-only' });
      diff.addEventListener('change', function () { applyDiff(view); });
      var all = el('button', { type: 'button', class: 'btn outline xsmall', text: T.expandAll, 'aria-pressed': 'false' });
      all.addEventListener('click', function () {
        var open = all.getAttribute('aria-pressed') !== 'true';
        Array.prototype.forEach.call(view.querySelectorAll('table.cmp details.srcbox'), function (d) { d.open = open; });
        all.setAttribute('aria-pressed', open ? 'true' : 'false');
        all.textContent = open ? T.collapseAll : T.expandAll;
      });
      tools.appendChild(el('label', { class: 'toggle' }, [diff, el('span', { text: T.diffOnly })]));
      tools.appendChild(all);
      tools.appendChild(el('span', { id: 'diff-status', class: 'status', role: 'status', 'aria-live': 'polite' }));
      view.appendChild(el('p', { class: 'status', text: T.compareCaption }));
      view.appendChild(tools);
      view.appendChild(el('div', { class: 'tablewrap cmpwrap', role: 'region', 'aria-labelledby': 'cmp-title', tabindex: '0' }, [table]));
      alignCmpHeads(table);
      if (focus !== false) h.focus();
      renderTray();
    }).catch(function (e) { if (my === state.seq) st.textContent = errText(e); });
  }

  // Compare header: give every product header the same height so the tier chip and Remove sit on the same lines
  // at the bottom in every browser (Firefox ignores the 100%-height header box).
  function alignCmpHeads(table) {
    var heads = table.querySelectorAll('thead .cmphead');
    function run() {
      var max = 0;
      Array.prototype.forEach.call(heads, function (d) { d.style.minHeight = ''; });
      Array.prototype.forEach.call(heads, function (d) { max = Math.max(max, d.offsetHeight); });
      Array.prototype.forEach.call(heads, function (d) { d.style.minHeight = max + 'px'; });
    }
    run();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
    if (!alignCmpHeads.bound) { alignCmpHeads.bound = true; window.addEventListener('resize', function () { var t = document.querySelector('#compare-view table.cmp'); if (t) alignCmpHeads(t); }); }
  }

  function renderTray() {
    var picks = cmpList(), chips = $('chips');
    clear(chips);
    $('tray-count').textContent = T.trayCount(picks.length);
    $('tray-empty').hidden = picks.length > 0;
    $('tray-empty').textContent = T.trayEmpty;
    picks.forEach(function (id) {
      var name = state.names[id] || id;
      chips.appendChild(el('li', { class: 'chip' }, [name, el('button', { type: 'button', 'aria-label': T.remove + ': ' + name, text: '×', onclick: function () { toggleCompare(id); } })]));
    });
    var goBtn = $('tray-go');
    goBtn.setAttribute('href', urlWith({ view: 'compare', id: null }));
    goBtn.setAttribute('aria-disabled', picks.length >= 2 ? 'false' : 'true');
    $('tray-clear').hidden = picks.length === 0;
    var note = $('cmp-note');
    if (note && params().get('view') === 'product') {
      clear(note);
      var pid = params().get('id'), n = picks.length;
      if (n) {
        // Each part stays on one line: the count, the back link, and "or Compare now".
        note.appendChild(el('span', { class: 'nw', text: (picks.indexOf(pid) >= 0 ? 'Added ' : 'Picked ') + T.trayCount(n) + '.' }));
        if (n < MAX_COMPARE) { note.appendChild(document.createTextNode(' ')); note.appendChild(el('span', { class: 'nw' }, [el('a', { href: urlWith({ view: null, id: null }), 'data-nav': '1', 'data-focus': 'results', text: 'Back to results to add another' }), n >= 2 ? '' : '.'])); }
        if (n >= 2) { note.appendChild(document.createTextNode(' ')); note.appendChild(el('span', { class: 'nw' }, [n < MAX_COMPARE ? 'or ' : '', el('a', { href: urlWith({ view: 'compare', id: null }), 'data-nav': '1', text: 'Compare now' }), '.'])); }
      }
      note.hidden = !n;
    }
    var missing = picks.filter(function (id) { return !state.names[id]; });
    if (missing.length) {
      api('/api/names', { ids: missing.join(',') }).then(function (r) {
        var changed = false;
        (r.products || []).forEach(function (p) { if (!state.names[p.id]) { state.names[p.id] = p.name; changed = true; } });
        if (changed) renderTray();
      }).catch(function () { /* keep ids */ });
    }
  }

  function render(focus) {
    var p = params(), v = p.get('view');
    if (v === 'product') renderProduct(p.get('id'), focus);
    else if (v === 'compare') renderCompare(focus);
    else renderSearch(focus);
    renderTray();
  }

  // ---------- events ----------
  function submitSearch() {
    go({
      q: $('q').value.trim(), seg: $('seg').value, os: $('os').value, cost: $('cost').value, stage: $('stage').value, tier: $('tier').value,
      group: null, feat: featList().join(','), level: featList().length && $('level').value === 'y' ? 'y' : null,
      page: null, view: null, id: null
    }, { focus: false });
  }
  function init() {
    $('search-form').addEventListener('submit', function (e) { e.preventDefault(); submitSearch(); });
    ['seg', 'os', 'cost', 'stage', 'tier', 'level'].forEach(function (k) { $(k).addEventListener('change', submitSearch); });
    $('sort').addEventListener('change', function () {
      var v = $('sort').value;
      go({ sort: v === 'tier' ? null : v, page: null, view: null, id: null }, { focus: false });
    });
    $('clear').addEventListener('click', function () {
      go({ q: null, seg: null, os: null, cost: null, stage: null, tier: null, group: null, feat: null, level: null, page: null }, { focus: false });
      $('q').focus();
    });
    $('tray-go').addEventListener('click', function (e) {
      e.preventDefault();
      if (cmpList().length < 2) return;
      go({ view: 'compare', id: null });
    });
    $('tray-clear').addEventListener('click', function () { var inCmp = params().get('view') === 'compare'; go(inCmp ? { cmp: null, view: null, id: null } : { cmp: null }, { replace: !inCmp, focus: false }); });
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[data-nav]');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      history.pushState(null, '', withPicks(a.getAttribute('href')));
      render(a.getAttribute('data-focus') || undefined);
      if (!a.getAttribute('data-focus')) window.scrollTo(0, 0);
    });
    window.addEventListener('popstate', function () {
      // Back/Forward: the older history entry may hold older picks; keep the current ones.
      var want = withPicks(location.search || location.pathname);
      if (want !== (location.search || location.pathname)) history.replaceState(null, '', want);
      render(false);
    });
    var wide = window.matchMedia('(min-width: 761px)');
    var syncFiltersBox = function () { $('filters-box').open = wide.matches; };
    // Close the Features picker on Escape or a click outside it.
    document.addEventListener('keydown', function (e) {
      var fp = $('featpick');
      if (e.key === 'Escape' && fp.open) { fp.open = false; fp.querySelector('summary').focus(); }
    });
    document.addEventListener('click', function (e) {
      var fp = $('featpick');
      if (fp.open && !fp.contains(e.target)) fp.open = false;
    });
    syncFiltersBox();
    if (wide.addEventListener) wide.addEventListener('change', syncFiltersBox);

    api('/api/meta').then(function (m) {
      state.meta = m;
      $('dbv').textContent = m.db_version || '';
      buildFeaturePicker();
      render(false);
    }).catch(function (e) {
      $('dbv').textContent = '';
      $('status').textContent = errText(e);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
