// Visa d'une demande : l'avis devient obligatoire et une confirmation est demandée
// quand le valideur refuse (port du onclick="confirm(…)" de ?page=valider).
(function () {
  'use strict';
  var form = document.getElementById('form-visa');
  if (!form) return;
  form.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[name=decision]');
    if (b) document.getElementById('avis').required = b.value === 'refuse';
  });
  form.addEventListener('submit', function (ev) {
    var b = ev.submitter;
    var msg = b && b.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) ev.preventDefault();
  });
})();
