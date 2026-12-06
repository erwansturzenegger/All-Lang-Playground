(function () {
  var d = document, root = d.getElementById('catalog'), live = d.getElementById('langs-live');
  if (!root && !live) return;
  var lang = d.documentElement.lang === 'fr' ? 'fr' : 'en';
  var base = root.getAttribute('data-base') || '';
  function get(url) { return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var T = lang === 'fr'
    ? { none: 'Aucun plugin ne correspond.', ver: 'Versions', size: 'Image', all: 'Tous les tags', rel: 'Registre de la version', stat: 'plugins', fb: 'Catalogue du dépôt (pas encore de release publiée).', err: 'Catalogue indisponible.' }
    : { none: 'No plugin matches.', ver: 'Versions', size: 'Image', all: 'All tags', rel: 'Registry of release', stat: 'plugins', fb: 'Catalogue from the repository (no release published yet).', err: 'Catalogue unavailable.' };
  if (live) {
    // home page: refresh the static language list from the published registry (the static list stays on failure)
    var lb = live.getAttribute('data-base') || '';
    get(lb + 'plugins/index.json').then(function (j) {
      var ps = (j.plugins || []).filter(function (p) { return p.type === 'language'; });
      if (!ps.length) return;
      ps.sort(function (a, b) { return (a.tiobe || 999) - (b.tiobe || 999); });
      var bash = live.lastElementChild;
      live.innerHTML = ps.map(function (p) { return '<div><b>' + esc(p.icon || '') + ' ' + esc(p.name) + '</b><span>' + esc((p.description || {})[lang] || '') + '</span></div>'; }).join('');
      live.appendChild(bash);
    }).catch(function () {});
  }
  if (!root) return;
  var q = d.getElementById('q'), tag = d.getElementById('tag'), body = d.getElementById('rows'), info = d.getElementById('info');
  var all = [];

  function load() {
    return get(base + 'plugins/index.json').then(function (j) {
      if (j.plugins && j.plugins.length) return { j: j, fb: false };
      throw new Error('empty');
    }).catch(function () {
      return get(base + 'assets/plugins-fallback.json').then(function (j) { return { j: j, fb: true }; });
    });
  }

  function sizeOf(p) {
    var m = 0, imgs = p.images || {};
    Object.keys(imgs).forEach(function (k) { if (imgs[k].sizeMB > m) m = imgs[k].sizeMB; });
    return m ? m + ' MB' : '-';
  }

  function render() {
    var s = q.value.trim().toLowerCase(), t = tag.value;
    var rows = all.filter(function (p) {
      var hay = (p.name + ' ' + p.id + ' ' + (p.tags || []).join(' ') + ' ' + ((p.description || {})[lang] || '')).toLowerCase();
      return (!s || hay.indexOf(s) >= 0) && (!t || (p.tags || []).indexOf(t) >= 0);
    });
    body.innerHTML = rows.length ? rows.map(function (p) {
      var vs = Object.keys(p.images || {}).join(', ') || '-';
      return '<tr><td>' + (p.tiobe || '-') + '</td><td><b>' + esc(p.icon || '') + ' ' + esc(p.name) + '</b><br><span class="muted">' + esc((p.description || {})[lang] || '') + '</span></td>' +
        '<td>' + (p.tags || []).map(function (x) { return '<span class="pill">' + esc(x) + '</span>'; }).join(' ') + '</td>' +
        '<td>' + esc(vs) + '</td><td>' + sizeOf(p) + '</td><td><code>' + esc(p.id) + '</code></td></tr>';
    }).join('') : '<tr><td colspan="6">' + T.none + '</td></tr>';
  }

  load().then(function (r) {
    all = (r.j.plugins || []).slice().sort(function (a, b) { return (a.tiobe || 999) - (b.tiobe || 999) || a.name.localeCompare(b.name); });
    var tags = {};
    all.forEach(function (p) { (p.tags || []).forEach(function (x) { tags[x] = 1; }); });
    tag.innerHTML = '<option value="">' + T.all + '</option>' + Object.keys(tags).sort().map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
    info.textContent = all.length + ' ' + T.stat + ' - ' + (r.fb ? T.fb : T.rel + ' ' + (r.j.release || ''));
    q.addEventListener('input', render); tag.addEventListener('change', render);
    render();
  }).catch(function () { info.textContent = T.err; });
})();
