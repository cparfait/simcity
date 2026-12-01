// Tableau de bord : recherche globale (lignes, matériels, agents, y compris via
// l'historique) — port de doGlobalSearch de ?page=dashboard.
(function () {
  'use strict';
  var champ = document.getElementById('dash-search');
  if (!champ) return;
  var res = document.getElementById('dash-search-results');
  var effacer = document.getElementById('dash-clear');
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var BADGES = {
    'Ligne': '<span class="badge badge-recherche br-ligne"><i class="bi bi-telephone"></i> Ligne</span>',
    'Matériel': '<span class="badge badge-recherche br-materiel"><i class="bi bi-phone"></i> Matériel</span>',
    'Agent': '<span class="badge badge-recherche br-agent"><i class="bi bi-person"></i> Agent</span>'
  };
  var minuteur = null, derniere = '';
  function chercher() {
    var q = champ.value.trim();
    effacer.style.display = q ? 'block' : 'none';
    clearTimeout(minuteur);
    if (q.length < 2) { res.style.display = 'none'; return; }
    minuteur = setTimeout(function () {
      derniere = q;
      res.innerHTML = '<div class="recherche-etat">⏳ Recherche en cours...</div>';
      res.style.display = 'block';
      fetch('/api/recherche?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (q !== derniere) return; // réponse d'une saisie dépassée
          if (!Array.isArray(data) || !data.length) {
            res.innerHTML = '<div class="recherche-etat">Aucun résultat trouvé pour "' + esc(q) + '"</div>';
            return;
          }
          res.innerHTML = '<table class="data-table"><tbody>' + data.map(function (r) {
            return '<tr class="ligne-resultat" data-lien="' + esc(r.link) + '"><td class="col-type">' + (BADGES[r.type] || '') + '</td>' +
              '<td><strong class="resultat-titre">' + esc(r.title) + '</strong><br><span class="muted">' + esc(r.subtitle) + '</span></td>' +
              '<td class="droite"><span class="resultat-voir">Voir →</span></td></tr>';
          }).join('') + '</tbody></table>';
        })
        .catch(function () { res.innerHTML = '<div class="recherche-etat txt-danger">❌ Erreur de recherche</div>'; });
    }, 300);
  }
  champ.addEventListener('input', chercher);
  effacer.addEventListener('click', function () { champ.value = ''; chercher(); champ.focus(); });
  res.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-lien]');
    if (tr) location.href = tr.getAttribute('data-lien');
  });
})();
