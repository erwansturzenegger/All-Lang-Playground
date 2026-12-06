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
    btn.type = 'button'; btn.className = 'copy'; btn.textContent = label;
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
})();
