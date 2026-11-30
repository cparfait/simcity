// Signature publique d'un bon : cadre de signature tactile / souris (port du script de
// ?page=sign). Après une signature réussie, prévient les autres onglets SimCity.
(function () {
  'use strict';
  if (document.querySelector('[data-signe]')) {
    try { localStorage.setItem('simcity_bon_signed', String(Date.now())); } catch (e) {}
    return;
  }
  var canvas = document.getElementById('sigCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var bouton = document.getElementById('btnSign');
  var trace = false, signe = false;
  function dimensionner() {
    var w = canvas.parentElement.clientWidth;
    canvas.width = w * devicePixelRatio; canvas.height = 200 * devicePixelRatio;
    canvas.style.width = w + 'px'; canvas.style.height = '200px';
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  }
  dimensionner();
  function pos(e) { var r = canvas.getBoundingClientRect(); var s = e.touches ? e.touches[0] : e; return { x: s.clientX - r.left, y: s.clientY - r.top }; }
  function debut(e) { e.preventDefault(); trace = true; var p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); }
  function bouge(e) { e.preventDefault(); if (!trace) return; var p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); signe = true; bouton.disabled = false; }
  function fin(e) { e.preventDefault(); trace = false; }
  canvas.addEventListener('mousedown', debut); canvas.addEventListener('mousemove', bouge); canvas.addEventListener('mouseup', fin);
  canvas.addEventListener('touchstart', debut, { passive: false });
  canvas.addEventListener('touchmove', bouge, { passive: false });
  canvas.addEventListener('touchend', fin, { passive: false });
  document.getElementById('btnClear').addEventListener('click', function () {
    ctx.clearRect(0, 0, canvas.width, canvas.height); signe = false; bouton.disabled = true;
  });
  document.getElementById('sigForm').addEventListener('submit', function (e) {
    if (!signe) { e.preventDefault(); window.alert('Veuillez signer dans le cadre.'); return; }
    document.getElementById('sig_data').value = canvas.toDataURL('image/png');
  });
})();
