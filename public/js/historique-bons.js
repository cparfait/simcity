// Historique des bons : recherche texte et filtre d'état cumulés (port de historySearch /
// historyState / historyApply).
(function () {
  'use strict';
  var requete = '', etat = '';
  function appliquer() {
    var visibles = 0;
    document.querySelectorAll('.history-pair-card').forEach(function (c) {
      var ok = (!requete || c.getAttribute('data-search').indexOf(requete) !== -1) &&
               (!etat || c.getAttribute('data-state') === etat);
      c.style.display = ok ? '' : 'none';
      if (ok) visibles++;
    });
    var el = document.getElementById('count-history');
    if (el) el.textContent = (requete || etat) ? visibles + ' résultat(s)' : '';
  }
  var champ = document.getElementById('history-search');
  if (champ) champ.addEventListener('input', function () { requete = champ.value.toLowerCase().trim(); appliquer(); });
  document.addEventListener('click', function (ev) {
    var puce = ev.target.closest('.hist-chip');
    if (!puce) return;
    etat = puce.getAttribute('data-state');
    document.querySelectorAll('.hist-chip').forEach(function (c) {
      var actif = c.getAttribute('data-state') === etat;
      c.classList.toggle('badge-info', actif);
      c.classList.toggle('badge-muted', !actif);
    });
    appliquer();
  });
})();
