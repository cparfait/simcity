// Visa DSI dessiné (Référentiels → Comptes Admin), port du script de la modale
// « modal-signature » d'index.php.
(function () {
  'use strict';
  var canvas = document.getElementById('dsiSigCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var trace = false, signee = false;
  var enregistrer = document.getElementById('dsi-sig-save');

  function dimensionner() {
    var w = canvas.parentElement.clientWidth || 500;
    canvas.width = w * devicePixelRatio; canvas.height = 140 * devicePixelRatio;
    canvas.style.width = w + 'px'; canvas.style.height = '140px';
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  }
  function pos(e) {
    var r = canvas.getBoundingClientRect(); var s = e.touches ? e.touches[0] : e;
    return { x: s.clientX - r.left, y: s.clientY - r.top };
  }
  function debut(e) { e.preventDefault(); trace = true; var p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); }
  function bouge(e) {
    if (!trace) return; e.preventDefault();
    var p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); signee = true; enregistrer.disabled = false;
  }
  function fin(e) { e.preventDefault(); trace = false; }
  function effacer() { ctx.clearRect(0, 0, canvas.width, canvas.height); signee = false; enregistrer.disabled = true; }
  canvas.addEventListener('mousedown', debut); canvas.addEventListener('mousemove', bouge); canvas.addEventListener('mouseup', fin);
  canvas.addEventListener('touchstart', debut, { passive: false });
  canvas.addEventListener('touchmove', bouge, { passive: false });
  canvas.addEventListener('touchend', fin, { passive: false });

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'signature-effacer') effacer();
    if (a !== 'signature-dsi') return;
    var actuelle = el.getAttribute('data-signature') || '';
    document.getElementById('sig-admin-id').value = el.getAttribute('data-id');
    document.getElementById('sig-admin-name').textContent = el.getAttribute('data-nom');
    var bloc = document.getElementById('sig-current');
    bloc.style.display = actuelle ? 'flex' : 'none';
    if (actuelle) document.getElementById('sig-current-img').src = actuelle;
    document.getElementById('sig-canvas-label').textContent = actuelle ? 'Remplacer la signature' : 'Dessiner la signature';
    window.SimCity.ouvrir('modal-signature');
    dimensionner(); // le cadre doit être visible pour connaître sa largeur
    effacer();
  });

  document.getElementById('dsi-sig-form').addEventListener('submit', function (e) {
    var b = e.submitter;
    if (b && b.name === 'delete_signature') {
      if (!window.confirm(b.getAttribute('data-confirmer') || 'Confirmer ?')) e.preventDefault();
      return;
    }
    if (!signee) { e.preventDefault(); window.alert('Dessinez la signature dans le cadre.'); return; }
    document.getElementById('dsi-sig-data').value = canvas.toDataURL('image/png');
  });
})();
