// Paramètres : aperçu des gabarits d'e-mails, mini-éditeur visuel des corps, circuits de
// validation, port LDAP qui suit la case LDAPS (port des scripts de ?page=refs&tab=settings).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function csrf() { var e = document.querySelector('[data-csrf]'); return e ? e.getAttribute('data-csrf') : ''; }

  // ── Port LDAP : 636 coché, 389 décoché (un port saisi à la main est respecté) ──
  var ssl = $('ldap-use-ssl'), port = $('ldap-port');
  if (ssl && port && !port.disabled) {
    ssl.addEventListener('change', function () {
      var v = port.value.trim();
      if (v === '' || v === '0' || v === '389' || v === '636') port.value = ssl.checked ? 636 : 389;
    });
  }

  // ── Aperçu d'un gabarit (valeurs non enregistrées) ──
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-action="apercu-gabarit"]');
    if (!b) return;
    var tk = b.getAttribute('data-tpl');
    var form = b.closest('form');
    var val = function (n) { var e = form.querySelector('[name="' + n + '[' + tk + ']"]'); return e ? e.value : ''; };
    fetch('/api/apercu-gabarit', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf() },
      body: JSON.stringify({
        tpl: tk, subject: val('tpl_subject'), title: val('tpl_title'), body: val('tpl_body'),
        banner_color: $('mail-banner-c1').value, banner_color2: $('mail-banner-c2').value,
        banner_gradient: $('mail-banner-grad').checked ? '1' : '0'
      })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.error) { window.alert((j && j.error) || 'Aperçu indisponible.'); return; }
      $('mail-preview-label').textContent = b.getAttribute('data-libelle');
      $('mail-preview-subject').textContent = j.subject;
      // Cadre recréé à chaque aperçu : réaffecter srcdoc d'un cadre sandboxé reste blanc ailleurs.
      var ancien = $('mail-preview-frame'), neuf = ancien.cloneNode(false);
      neuf.srcdoc = j.html; ancien.replaceWith(neuf);
      window.SimCity.ouvrir('modal-mail-preview');
    }).catch(function () { window.alert("Erreur réseau pendant l'aperçu."); });
  });

  // ── Mini-éditeur visuel des corps de gabarits ──
  // Le <textarea> reste la source envoyée ; une zone éditable synchronisée offre gras,
  // italique, souligné, taille, couleur, lien, liste, variables, et le passage au code HTML.
  document.querySelectorAll('textarea[data-editeur]').forEach(function (ta) {
    var cadre = document.createElement('div'); cadre.className = 'editeur';
    var barre = document.createElement('div'); barre.className = 'editeur-barre';
    var ed = document.createElement('div'); ed.className = 'editeur-zone'; ed.contentEditable = 'true';
    ed.innerHTML = ta.value;
    var sync = function () { ta.value = ed.innerHTML; };
    ed.addEventListener('input', sync); ed.addEventListener('blur', sync);
    var plage = null;
    var garder = function () { var s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) plage = s.getRangeAt(0).cloneRange(); };
    ed.addEventListener('keyup', garder); ed.addEventListener('mouseup', garder); ed.addEventListener('blur', garder);
    var cmd = function (c, v) { document.execCommand('styleWithCSS', false, true); document.execCommand(c, false, v || null); ed.focus(); sync(); };
    var bouton = function (html, titre, fn) {
      var b = document.createElement('button'); b.type = 'button'; b.innerHTML = html; b.title = titre; b.className = 'editeur-bouton';
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', fn); barre.appendChild(b); return b;
    };
    bouton('<strong>G</strong>', 'Gras', function () { cmd('bold'); });
    bouton('<em>I</em>', 'Italique', function () { cmd('italic'); });
    bouton('<u>S</u>', 'Souligné', function () { cmd('underline'); });
    var taille = document.createElement('select'); taille.className = 'editeur-liste';
    taille.innerHTML = '<option value="">Taille</option><option value="1">Petit</option><option value="3">Normal</option><option value="5">Grand</option><option value="6">Très grand</option>';
    taille.addEventListener('change', function () { if (taille.value) { cmd('fontSize', taille.value); taille.value = ''; } });
    barre.appendChild(taille);
    var couleur = document.createElement('input'); couleur.type = 'color'; couleur.value = '#374151'; couleur.title = 'Couleur du texte'; couleur.className = 'editeur-couleur';
    couleur.addEventListener('input', function () { cmd('foreColor', couleur.value); });
    barre.appendChild(couleur);
    bouton('<i class="bi bi-link-45deg"></i>', 'Insérer un lien', function () { var u = window.prompt('URL du lien :', 'https://'); if (u) cmd('createLink', u); });
    bouton('<i class="bi bi-list-ul"></i>', 'Liste à puces', function () { cmd('insertUnorderedList'); });
    bouton('<i class="bi bi-eraser"></i>', 'Effacer la mise en forme', function () { cmd('removeFormat'); });
    var vars = {};
    try { vars = JSON.parse(ta.getAttribute('data-variables') || '{}'); } catch (e) { vars = {}; }
    if (Object.keys(vars).length) {
      var sel = document.createElement('select'); sel.className = 'editeur-liste editeur-variables';
      sel.title = "Insérer une variable — remplacée automatiquement à l'envoi";
      sel.innerHTML = '<option value="">{ } Variable…</option>' + Object.keys(vars).map(function (k) {
        return '<option value="{' + k + '}">{' + k + '} — ' + esc(vars[k]) + '</option>';
      }).join('');
      sel.addEventListener('change', function () {
        if (!sel.value) return;
        if (ta.style.display !== 'none') {
          var p = ta.selectionStart || ta.value.length;
          ta.value = ta.value.slice(0, p) + sel.value + ta.value.slice(ta.selectionEnd || p);
        } else {
          ed.focus();
          if (plage) { var s = getSelection(); s.removeAllRanges(); s.addRange(plage); }
          document.execCommand('insertText', false, sel.value); sync(); garder();
        }
        sel.value = '';
      });
      barre.appendChild(sel);
    }
    var vide = document.createElement('span'); vide.style.flex = '1'; barre.appendChild(vide);
    bouton('<i class="bi bi-code-slash"></i>', 'Basculer visuel / code HTML', function () {
      if (ta.style.display !== 'none') { ed.innerHTML = ta.value; ta.style.display = 'none'; ed.style.display = 'block'; }
      else { sync(); ed.style.display = 'none'; ta.style.display = 'block'; }
    }).classList.add('txt-primary');
    cadre.appendChild(barre); cadre.appendChild(ed);
    ta.parentNode.insertBefore(cadre, ta); cadre.appendChild(ta);
    ta.style.display = 'none'; ta.classList.add('editeur-code');
  });

  // ── Circuits de validation ──
  var corps = document.querySelector('#preset-table tbody');
  function ajouterEtape(e) {
    if (!corps) return;
    var tr = document.createElement('tr');
    tr.innerHTML = '<td class="drag-cell"><i class="bi bi-grip-vertical"></i></td>' +
      '<td><input type="text" name="step_label[]" placeholder="ex : Direction du service"></td>' +
      '<td class="relatif"><input type="text" class="circuit-name" name="step_name[]" placeholder="Prénom Nom" autocomplete="off"><div class="adp-box circuit-suggest"></div></td>' +
      '<td><input type="email" class="circuit-email" name="step_email[]" placeholder="valideur@collectivite.fr"></td>' +
      '<td><button type="button" class="btn-icon btn-del" title="Retirer cette étape" data-action="circuit-retirer"><i class="bi bi-x-lg"></i></button></td>';
    if (e) {
      tr.querySelector('[name="step_label[]"]').value = e.label || '';
      tr.querySelector('[name="step_name[]"]').value = e.name || '';
      tr.querySelector('[name="step_email[]"]').value = e.email || '';
    }
    corps.appendChild(tr);
  }
  function reinitialiser() {
    $('cp-id').value = ''; $('cp-name').value = '';
    $('cp-form-title').textContent = 'Nouveau circuit';
    $('cp-submit-label').textContent = 'Enregistrer le circuit';
    $('cp-cancel').style.display = 'none';
    corps.innerHTML = ''; ajouterEtape();
  }
  if (corps) reinitialiser();
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'circuit-ajouter') ajouterEtape();
    else if (a === 'circuit-retirer') el.closest('tr').remove();
    else if (a === 'circuit-annuler') reinitialiser();
    else if (a === 'circuit-modifier') {
      var c = JSON.parse(el.getAttribute('data-circuit'));
      $('cp-id').value = c.id; $('cp-name').value = c.name || '';
      $('cp-form-title').textContent = 'Modifier le circuit « ' + (c.name || '') + ' »';
      $('cp-submit-label').textContent = 'Mettre à jour le circuit';
      $('cp-cancel').style.display = '';
      corps.innerHTML = '';
      (c.steps || []).forEach(ajouterEtape);
      if (!(c.steps || []).length) ajouterEtape();
      $('circuit-preset-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
  // Autocomplétion annuaire (AD + référentiel) sur le nom du valideur.
  document.addEventListener('input', function (ev) {
    var inp = ev.target;
    if (!inp.classList || !inp.classList.contains('circuit-name')) return;
    var boite = inp.parentElement.querySelector('.circuit-suggest');
    var q = inp.value.trim();
    clearTimeout(inp._t);
    if (q.length < 2) { boite.style.display = 'none'; return; }
    inp._t = setTimeout(function () {
      fetch('/api/annuaire?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
        .then(function (r) { return r.json(); }).then(function (items) {
          if (!Array.isArray(items) || !items.length) { boite.style.display = 'none'; return; }
          boite.innerHTML = items.map(function (p, i) {
            return '<div class="adp-item" data-i="' + i + '"><strong>' + esc(p.name) + '</strong>' + (p.source === 'ad' ? ' <span class="txt-info petit">AD</span>' : '') +
              '<br><span class="muted petit">' + esc([p.fonction, p.email].filter(Boolean).join(' · ')) + '</span></div>';
          }).join('');
          boite.style.display = 'block';
          boite.querySelectorAll('.adp-item').forEach(function (el) {
            el.addEventListener('mousedown', function (e) {
              e.preventDefault();
              var p = items[+el.getAttribute('data-i')];
              inp.value = p.name || '';
              var mail = inp.closest('tr').querySelector('.circuit-email');
              if (mail && p.email) mail.value = p.email;
              boite.style.display = 'none';
            });
          });
        }).catch(function () { boite.style.display = 'none'; });
    }, 250);
  });
  document.addEventListener('focusout', function (ev) {
    if (ev.target.classList && ev.target.classList.contains('circuit-name')) {
      var b = ev.target.parentElement.querySelector('.circuit-suggest');
      setTimeout(function () { if (b) b.style.display = 'none'; }, 150);
    }
  });
  // Groupes AD (groupe requis, super-administrateurs) : suggestions de l'annuaire en tapant.
  document.addEventListener('input', function (ev) {
    var inp = ev.target;
    if (!inp.matches || !inp.matches('input[data-groupes-ad]') || inp.readOnly) return;
    var boite = inp.parentElement.querySelector('.adp-box');
    var q = inp.value.trim();
    clearTimeout(inp._groupes);
    if (!boite) return;
    if (q.length < 2 || q.indexOf('=') >= 0) { boite.style.display = 'none'; return; }
    inp._groupes = setTimeout(function () {
      fetch('/api/annuaire/groupes?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (groupes) {
          if (inp.value.trim() !== q) return;
          if (!Array.isArray(groupes) || !groupes.length) {
            boite.innerHTML = '<div class="adp-item muted">Aucun groupe trouvé (compte de service et base DN enregistrés ?)</div>';
            boite.style.display = 'block';
            return;
          }
          boite.innerHTML = groupes.map(function (g, i) {
            return '<div class="adp-item" data-i="' + i + '"><strong>' + esc(g.nom) + '</strong>' +
              (g.description ? ' <span class="muted petit">— ' + esc(g.description) + '</span>' : '') +
              '<br><span class="muted petit">' + esc(g.dn) + '</span></div>';
          }).join('');
          boite.style.display = 'block';
          boite.querySelectorAll('.adp-item[data-i]').forEach(function (el) {
            el.addEventListener('mousedown', function (e) {
              e.preventDefault();
              inp.value = groupes[+el.getAttribute('data-i')].nom;
              boite.style.display = 'none';
            });
          });
        })
        .catch(function () { boite.style.display = 'none'; });
    }, 250);
  });
  document.addEventListener('focusout', function (ev) {
    var inp = ev.target;
    if (!inp.matches || !inp.matches('input[data-groupes-ad]')) return;
    var boite = inp.parentElement.querySelector('.adp-box');
    if (boite) setTimeout(function () { boite.style.display = 'none'; }, 150);
  });
})();
