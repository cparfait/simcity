// Formulaire public de demande de téléphone (port des scripts de ?page=demande) :
// annuaire (AD + référentiel) pour le demandeur, le bénéficiaire et l'agent remplacé,
// dotation actuelle en comptage anonymisé, garde-fou anti-doublon par e-mail.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; };
  var form = $('form-demande');
  if (!form) return;

  // La saisie rendue après un refus du serveur n'est montrée qu'une fois.
  document.cookie = 'simcity_demande_saisie=; Max-Age=0; path=/demande; SameSite=Lax';

  // ── Blocs Oui / Non ──
  function basculer() {
    form.querySelectorAll('input[type=radio][data-bascule]').forEach(function (r) {
      if (r.checked) $(r.getAttribute('data-bascule')).style.display = r.value ? 'block' : 'none';
    });
    // Motif exigé quand le téléphone est remplacé.
    var oui = $('replace_device_oui');
    form.querySelectorAll('input[name=replace_motif]').forEach(function (m, i) { m.required = i === 0 && oui.checked; });
  }
  form.addEventListener('change', function (ev) { if (ev.target.hasAttribute('data-bascule')) basculer(); });
  basculer();

  function annuaire(q) {
    return fetch('/api/annuaire?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : []; });
  }
  function equipement(email, nom) {
    return fetch('/api/demande/equipement?email=' + encodeURIComponent(email) + '&name=' + encodeURIComponent(nom), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : { found: false }; });
  }
  function suggestions(boite, items, badgeOutil, choisir) {
    if (!Array.isArray(items) || !items.length) { boite.style.display = 'none'; boite.innerHTML = ''; return; }
    boite.innerHTML = items.map(function (p, i) {
      return '<div class="suggest-item" data-i="' + i + '"><div class="s-name">' +
        esc(p.name || ((p.first_name || '') + ' ' + (p.last_name || ''))) +
        (badgeOutil && p.in_tool ? ' <span class="s-badge">déjà dans l\'outil</span>' : '') +
        (p.source === 'ad' ? ' <span class="s-badge s-ad">AD</span>' : '') + '</div>' +
        '<div class="s-meta">' + esc([p.fonction, p.email].filter(Boolean).join(' · ')) + '</div></div>';
    }).join('');
    boite.style.display = 'block';
    boite.querySelectorAll('.suggest-item').forEach(function (el) {
      el.addEventListener('mousedown', function (e) { e.preventDefault(); choisir(items[+el.getAttribute('data-i')]); });
    });
  }
  // Recherche différée ; 3 caractères au moins (seuil serveur des appelants anonymes).
  function surSaisie(champ, boite, badgeOutil, choisir, avant) {
    var minuteur = null;
    champ.addEventListener('input', function () {
      if (avant) avant();
      var q = champ.value.trim();
      clearTimeout(minuteur);
      if (q.length < 3) { boite.style.display = 'none'; boite.innerHTML = ''; return; }
      minuteur = setTimeout(function () {
        annuaire(q).then(function (items) { suggestions(boite, items, badgeOutil, choisir); })
          .catch(function () { boite.style.display = 'none'; });
      }, 250);
    });
  }
  function panneau(boite, email, nom) {
    if (!email && !nom) { boite.style.display = 'none'; boite.innerHTML = ''; return; }
    equipement(email, nom).then(function (j) {
      if (j && j.found) {
        boite.innerHTML = '<div class="equip-title">📦 Équipement déjà attribué à ' + esc(j.name) + '</div>' + (j.html || '');
        boite.style.display = 'block';
      } else { boite.style.display = 'none'; boite.innerHTML = ''; }
    }).catch(function () { boite.style.display = 'none'; });
  }

  // ── Bénéficiaire ──
  var prenom = $('bene-first'), nom = $('bene-last'), fonction = $('bene-fonction'),
    mail = $('bene-email'), sugB = $('bene-suggest'), eqB = $('bene-equip'), minB = null;
  function dotationB() {
    clearTimeout(minB);
    minB = setTimeout(function () {
      panneau(eqB, mail.value.trim(), nom.value.trim() ? (prenom.value.trim() + ' ' + nom.value.trim()).trim() : '');
    }, 300);
  }
  function choisirB(p) {
    prenom.value = p.first_name || ''; nom.value = p.last_name || '';
    if (p.fonction) fonction.value = p.fonction;
    mail.value = p.email || '';
    sugB.style.display = 'none'; dotationB();
  }
  surSaisie(prenom, sugB, true, choisirB);
  surSaisie(nom, sugB, true, choisirB);
  prenom.addEventListener('blur', function () { setTimeout(function () { sugB.style.display = 'none'; }, 150); });
  nom.addEventListener('blur', function () { setTimeout(function () { sugB.style.display = 'none'; }, 150); dotationB(); });
  mail.addEventListener('blur', dotationB);
  if (nom.value.trim() || mail.value.trim()) dotationB();

  // ── Demandeur : la sélection remplit son nom et son e-mail ──
  var dNom = $('req-name'), dMail = $('req-email'), sugD = $('req-suggest');
  surSaisie(dNom, sugD, false, function (p) {
    dNom.value = p.name || ((p.first_name || '') + ' ' + (p.last_name || '')).trim();
    if (p.email) { dMail.value = p.email; verifierExistantes(); }
    sugD.style.display = 'none';
  });
  dNom.addEventListener('blur', function () { setTimeout(function () { sugD.style.display = 'none'; }, 150); });

  // ── Agent remplacé ──
  var rNom = $('repl-name'), rMail = $('repl-email'), sugR = $('repl-suggest'), eqR = $('repl-equip'), minR = null;
  function dotationR() {
    clearTimeout(minR);
    minR = setTimeout(function () { panneau(eqR, rMail.value.trim(), rNom.value.trim()); }, 300);
  }
  surSaisie(rNom, sugR, true, function (p) {
    rNom.value = p.name || ((p.first_name || '') + ' ' + (p.last_name || '')).trim();
    rMail.value = p.email || '';
    sugR.style.display = 'none'; dotationR();
  }, function () { rMail.value = ''; }); // saisie manuelle : l'e-mail mémorisé ne vaut plus
  rNom.addEventListener('blur', function () { setTimeout(function () { sugR.style.display = 'none'; }, 150); dotationR(); });
  if (rNom.value.trim() || rMail.value.trim()) dotationR();

  // ── Garde-fou anti-doublon : un compte seulement, les liens partent par e-mail ──
  var boiteEx = $('req-existing');
  function verifierExistantes() {
    var v = dMail.value.trim();
    boiteEx.style.display = 'none'; boiteEx.innerHTML = '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return;
    fetch('/api/demande/existe?email=' + encodeURIComponent(v), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : { count: 0 }; })
      .then(function (j) {
        if (!j || !(j.count > 0)) return;
        boiteEx.innerHTML = '<div class="notice notice-warn">⚠️ Une ou plusieurs demandes sont déjà enregistrées avec cette adresse. ' +
          'Pour éviter un doublon, vérifiez leur avancement avant d\'en déposer une nouvelle.' +
          '<div style="margin-top:.6rem;"><button type="button" class="btn-soft" id="req-send">📧 Recevoir mes liens de suivi par e-mail</button>' +
          '<span id="req-sent" class="envoye" style="display:none;">✅ E-mail envoyé — consultez votre boîte.</span></div></div>';
        boiteEx.style.display = 'block';
        $('req-send').addEventListener('click', function () {
          var b = this; b.disabled = true;
          var fd = new FormData(); fd.append('email', v);
          fd.append('csrf_token', form.querySelector('[name=csrf_token]').value);
          fetch('/api/demande/liens', { method: 'POST', body: fd, credentials: 'same-origin' }).catch(function () {})
            .then(function () { b.style.display = 'none'; $('req-sent').style.display = 'inline'; });
        });
      }).catch(function () {});
  }
  dMail.addEventListener('blur', verifierExistantes);
  if (dMail.value.trim()) verifierExistantes();
})();
