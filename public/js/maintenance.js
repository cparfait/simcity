// Maintenance : case « tout sélectionner » des fichiers orphelins.
(function () {
  'use strict';
  document.addEventListener('change', function (ev) {
    var c = ev.target.getAttribute && ev.target.getAttribute('data-tout-cocher');
    if (!c) return;
    document.querySelectorAll('.' + c).forEach(function (x) { x.checked = ev.target.checked; });
  });
})();
