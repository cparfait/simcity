// Bon imprimable et fiche agent : copier le lien de signature, imprimer, confirmer
// (port de copySignLink et des onsubmit="confirm(…)" d'index.php).
(function () {
  'use strict';
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'imprimer') window.print();
    if (a !== 'copier-lien') return;
    var url = el.getAttribute('data-url');
    function secours() { window.prompt('Copiez le lien de signature :', url); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        var t = el.innerHTML; el.textContent = '✅ Lien copié';
        setTimeout(function () { el.innerHTML = t; }, 1800);
      }, secours);
    } else secours();
  });
  // Sur le bon imprimable, simcity.js n'est pas chargé : confirmations gérées ici
  // (testé à la soumission : l'ordre de chargement des scripts n'est pas garanti).
  document.addEventListener('submit', function (ev) {
    if (window.SimCity) return;
    var msg = ev.target.getAttribute && ev.target.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) ev.preventDefault();
  });
})();
