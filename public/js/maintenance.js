// Maintenance : « tout sélectionner » des orphelins, purge à confirmer, rapprochement
// manuel des utilisateurs d'un CSV (recherche au référentiel).
(function () {
  'use strict';
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    var c = t.getAttribute && t.getAttribute('data-tout-cocher');
    if (c) document.querySelectorAll('.' + c).forEach(function (x) { x.checked = t.checked; });
    var b = t.getAttribute && t.getAttribute('data-bascule-affiche');
    if (b) document.getElementById(b).style.display = t.checked ? 'block' : 'none';
  });
  var csv = document.getElementById('form-import-csv');
  if (csv) csv.addEventListener('submit', function (ev) {
    if (document.getElementById('imp-trunc').checked && !window.confirm("Vider TOUTE la base avant l'import ? Cette opération est irréversible.")) ev.preventDefault();
  });

  document.querySelectorAll('#import-review .imp-map').forEach(function (tr) {
    var champ = tr.querySelector('.imp-map-search'), cache = tr.querySelector('input[type=hidden]'),
      boite = tr.querySelector('.adp-box'), etat = tr.querySelector('.imp-map-state'), minuteur = null;
    var masquer = function () { boite.style.display = 'none'; boite.innerHTML = ''; };
    var marquer = function () {
      if (cache.value) { etat.textContent = '→ rapproché'; etat.className = 'imp-map-state badge badge-success'; }
      else { etat.textContent = 'sera créé'; etat.className = 'imp-map-state badge badge-warning'; }
    };
    champ.addEventListener('input', function () {
      cache.value = ''; marquer();
      var q = champ.value.trim(); clearTimeout(minuteur);
      if (q.length < 2) { masquer(); return; }
      minuteur = setTimeout(function () {
        fetch('/api/agents/recherche?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
          .then(function (r) { return r.json(); })
          .then(function (items) {
            items = Array.isArray(items) ? items : [];
            boite.innerHTML = items.length ? items.map(function (a, i) {
              return '<div class="adp-item" data-i="' + i + '"><strong>' + esc(a.name) + '</strong><br><span class="muted petit">' +
                esc([a.service_name, a.email].filter(Boolean).join(' · ') || 'Aucun service') + '</span></div>';
            }).join('') : '<div class="adp-item muted">Aucun résultat — sera créé</div>';
            boite.style.display = 'block';
            boite.querySelectorAll('.adp-item[data-i]').forEach(function (el) {
              el.addEventListener('mousedown', function (e) {
                e.preventDefault();
                var a = items[+el.getAttribute('data-i')];
                champ.value = a.name; cache.value = a.id; masquer(); marquer();
              });
            });
          }).catch(masquer);
      }, 250);
    });
    champ.addEventListener('blur', function () { setTimeout(masquer, 150); });
  });
})();
