(function () {
  var d = document, h = d.documentElement;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  var t = d.getElementById('theme');
  if (t) t.addEventListener('click', function () {
    var dark = h.getAttribute('data-theme') === 'dark' ||
      (!h.getAttribute('data-theme') && matchMedia('(prefers-color-scheme:dark)').matches);
    var n = dark ? 'light' : 'dark';
    h.setAttribute('data-theme', n);
    set('theme', n);
  });

  var b = d.getElementById('fr-banner');
  if (b && !get('fr-banner-closed') && /^fr/i.test(navigator.language || '')) {
    b.hidden = false;
    b.querySelector('button').addEventListener('click', function () {
      b.hidden = true;
      set('fr-banner-closed', '1');
    });
  }

  var label = h.getAttribute('data-copy') || 'Copy', done = h.getAttribute('data-copied') || 'Copied';
  d.querySelectorAll('pre[data-copy]').forEach(function (pre) {
    var btn = d.createElement('button');
    btn.type = 'button'; btn.className = 'copy-btn'; btn.textContent = label;
    pre.classList.add('has-copy');
    btn.addEventListener('click', function () {
      var text = pre.querySelector('code').innerText;
      var ok = function () { btn.textContent = done; setTimeout(function () { btn.textContent = label; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, function () {});
      else {
        var r = d.createRange(); r.selectNodeContents(pre.querySelector('code'));
        var s = getSelection(); s.removeAllRanges(); s.addRange(r);
        try { d.execCommand('copy'); ok(); } catch (e) {}
      }
    });
    pre.appendChild(btn);
  });

  // troubleshooting: open the answer a link points to, filter answers by text
  function openHash() {
    var el = location.hash && d.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el && el.tagName === 'DETAILS') el.open = true;
  }
  openHash();
  window.addEventListener('hashchange', openHash);
  var f = d.getElementById('finder');
  if (f) {
    var inp = f.querySelector('input'), out = f.querySelector('output');
    var items = [].slice.call(d.querySelectorAll('.qa')), groups = [].slice.call(d.querySelectorAll('[data-group]'));
    f.hidden = false;
    inp.addEventListener('input', function () {
      var q = inp.value.trim().toLowerCase(), n = 0;
      items.forEach(function (it) {
        var hit = !q || it.textContent.toLowerCase().indexOf(q) >= 0;
        it.hidden = !hit;
        if (hit) { n++; if (q) it.open = true; }
      });
      groups.forEach(function (g) { g.hidden = !g.querySelector('.qa:not([hidden])'); });
      out.textContent = !q ? '' : n ? out.getAttribute('data-n').replace('{n}', n) : out.getAttribute('data-none');
    });
  }
})();
