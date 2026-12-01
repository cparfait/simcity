// Parc (lignes, matériels) : port des fonctions d'index.php — bascules eSIM / SIM vierge /
// téléphone perso, proposition de statut, sélecteur d'utilisateur, historique, archivage,
// changement de SIM, actions en masse. Délégation par data-* (CSP sans 'unsafe-inline').
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function griser(el, oui) { if (!el) return; el.style.opacity = oui ? '.4' : '1'; el.style.pointerEvents = oui ? 'none' : ''; }

  // ── Bascules du formulaire de ligne ───────────────────────
  function basculerEsim(act) {
    var on = $(act + '-esim') && $(act + '-esim').checked;
    [act + '-esim-fields', act + '-esim-code'].forEach(function (i) { if ($(i)) $(i).style.display = on ? '' : 'none'; });
  }
  function basculerSimVierge(act) {
    var chk = $(act + '-sim_vierge');
    if (!chk) return;
    griser($(act + '-phone-wrapper'), chk.checked);
    griser($(act + '-status-wrapper'), chk.checked);
    if (chk.checked) {
      if ($(act + '-phone_number')) $(act + '-phone_number').value = '';
      if ($(act + '-status')) $(act + '-status').value = 'Stock';
    }
  }
  function basculerPerso(act) {
    var chk = $(act + '-personal_device');
    if (!chk) return;
    griser($(act + '-device-wrapper'), chk.checked);
    if (chk.checked && $(act + '-device_id')) $(act + '-device_id').value = '';
  }
  var BASCULES = { esim: basculerEsim, sim_vierge: basculerSimVierge, personal_device: basculerPerso };
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    var b = t.getAttribute && t.getAttribute('data-bascule');
    if (b && BASCULES[b]) BASCULES[b](t.getAttribute('data-act'));
    if (t.id === 'swap-sim-stock') simDuStock(t);
    if (t.matches && t.matches('[data-masse]')) {
      t.closest('tr').style.background = t.checked ? 'var(--primary-dim)' : '';
      majMasse(t.getAttribute('data-masse'));
    }
    if (t.matches && t.matches('[data-masse-tout]')) toutCocher(t.getAttribute('data-masse-tout'), t.checked);
  });
  // Ouverture d'un formulaire d'ajout : les bascules repartent de zéro.
  document.addEventListener('simcity:modale', function (ev) {
    if (ev.detail.id === 'modal-add-line') { basculerPerso('add'); basculerSimVierge('add'); basculerEsim('add'); }
    if (ev.detail.id === 'modal-add-line' || ev.detail.id === 'modal-add-device') {
      if ($('add-agent_search')) $('add-agent_search').value = '';
      if ($('add-agent_id')) $('add-agent_id').value = '';
    }
  });
  // Formulaire de modification : nom de l'agent, bascules, téléphone déjà associé.
  document.addEventListener('simcity:modifier', function (ev) {
    var ent = ev.detail.ent, data = ev.detail.data;
    if (ent !== 'line' && ent !== 'device') return;
    if ($('edit-agent_search')) {
      $('edit-agent_search').value = data.agent_id ? ((data.last_name || '') + ' ' + (data.first_name || '')).trim() : '';
    }
    if (ent === 'line') {
      basculerPerso('edit'); basculerEsim('edit');
      // Le téléphone de la ligne (Déployé) n'est pas dans la liste (filtrée sur le stock) :
      // il y est ajouté pour ne pas être remis en stock à chaque modification.
      var sel = $('edit-device_id');
      if (sel && data.device_id) {
        var existe = Array.prototype.some.call(sel.options, function (o) { return o.value == data.device_id; });
        if (!existe) {
          var lib = '(Actuellement assigné) ' + (data.brand || '') + ' ' + (data.model_name || '') + ' — S/N: ' + (data.serial_number || data.imei || data.device_id);
          sel.add(new Option(lib, data.device_id));
        }
        sel.value = data.device_id;
      }
    }
  });

  // ── Proposition de statut à l'enregistrement ──────────────
  var resoudre = null;
  function proposer(cfg) {
    $('sp-icon').className = 'bi bi-' + cfg.icone;
    $('sp-title').innerHTML = '<i class="bi bi-' + cfg.icone + '"></i> ' + esc(cfg.titre);
    $('sp-message').innerHTML = cfg.message;
    $('sp-keep').textContent = cfg.garder;
    $('sp-activate').innerHTML = '<i class="bi bi-check-lg"></i> ' + esc(cfg.activer);
    window.SimCity.ouvrir('modal-status-proposal');
    return new Promise(function (r) { resoudre = r; });
  }
  var PROPOSITIONS = {
    ligne: { icone: 'sim', valeur: 'Active', titre: 'Activer la ligne ?',
      message: "Cette ligne est affectée à un utilisateur mais son statut est encore <strong>« En Stock (non activée) »</strong>.<br><br>Souhaitez-vous la passer en <strong>« Active »</strong> ?",
      garder: 'Garder en stock', activer: 'Activer la ligne' },
    materiel: { icone: 'phone', valeur: 'Deployed', titre: 'Déployer le matériel ?',
      message: "Ce matériel est affecté à un utilisateur mais son statut est encore <strong>« En Stock »</strong>.<br><br>Souhaitez-vous le passer en <strong>« Déployé »</strong> ?",
      garder: 'Garder en stock', activer: 'Déployer le matériel' }
  };
  document.addEventListener('submit', function (ev) {
    var form = ev.target;
    var type = form.getAttribute && form.getAttribute('data-controle');
    if (!type || form._propose) return;
    var act = form.getAttribute('data-act');
    if (type === 'ligne' && $(act + '-sim_vierge') && $(act + '-sim_vierge').checked) return; // SIM vierge : reste en stock
    var agt = $(act + '-agent_id'), st = $(act + '-status');
    if (!(agt && st && agt.value !== '' && st.value === 'Stock')) return;
    ev.preventDefault();
    var cfg = PROPOSITIONS[type];
    proposer(cfg).then(function (choix) {
      if (choix === 'cancel') return;
      if (choix === 'activate') st.value = cfg.valeur;
      form._propose = true;
      form.requestSubmit();
    });
  });

  // ── Sélecteur d'utilisateur (bindAgentPicker) ─────────────
  document.addEventListener('input', function (ev) {
    var inp = ev.target;
    var p = inp.getAttribute && inp.getAttribute('data-agent-picker');
    if (!p) return;
    var hid = $(p + '-agent_id'), box = $(p + '-agent_suggest');
    hid.value = ''; // texte modifié : la sélection ne vaut plus
    var q = inp.value.trim();
    clearTimeout(inp._minuteur);
    if (q.length < 2) { box.style.display = 'none'; box.innerHTML = ''; return; }
    inp._minuteur = setTimeout(function () {
      fetch('/api/agents/recherche?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (items) {
          items = Array.isArray(items) ? items : [];
          box.innerHTML = items.map(function (a, i) {
            return '<div class="adp-item" data-i="' + i + '"><strong>' + esc(a.name) + '</strong><br><span class="muted petit">' +
              esc([a.service_name, a.email].filter(Boolean).join(' · ') || 'Aucun service') + '</span></div>';
          }).join('') + '<div class="adp-item adp-create"><span class="txt-primary"><strong>➕ Créer « ' + esc(q) + ' »</strong></span><br><span class="muted petit">Nouvel utilisateur au référentiel</span></div>';
          box.style.display = 'block';
          box._items = items; box._q = q;
        }).catch(function () { box.style.display = 'none'; });
    }, 250);
  });
  document.addEventListener('mousedown', function (ev) {
    var item = ev.target.closest('.adp-item');
    if (!item) return;
    var box = item.closest('.adp-box');
    var p = box.id.replace('-agent_suggest', '');
    ev.preventDefault();
    box.style.display = 'none';
    if (item.classList.contains('adp-create')) {
      // Création d'un utilisateur au référentiel : modale « + » de l'agent.
      var morceaux = box._q.split(/\s+/);
      var btn = document.createElement('button');
      btn.setAttribute('data-action', 'ajout-rapide'); btn.setAttribute('data-entite', 'agent'); btn.setAttribute('data-cible', p + '-agent_id');
      document.body.appendChild(btn); btn.click(); btn.remove();
      var champs = $('qa-fields');
      if (champs) {
        if (morceaux.length > 1) {
          champs.querySelector('[name=first_name]').value = morceaux.slice(0, -1).join(' ');
          champs.querySelector('[name=last_name]').value = morceaux[morceaux.length - 1];
        } else champs.querySelector('[name=last_name]').value = box._q;
      }
      return;
    }
    var a = box._items[+item.getAttribute('data-i')];
    $(p + '-agent_search').value = a.name; $(p + '-agent_id').value = a.id;
    // Le service de l'agent est repris (modifiable ensuite).
    if ($(p + '-service_id') && a.service_id) $(p + '-service_id').value = a.service_id;
  });
  document.addEventListener('focusout', function (ev) {
    var inp = ev.target;
    var p = inp.getAttribute && inp.getAttribute('data-agent-picker');
    if (!p) return;
    setTimeout(function () {
      $(p + '-agent_suggest').style.display = 'none';
      if ($(p + '-agent_id').value === '') inp.value = ''; // pas de sélection : aucun agent
    }, 180);
  });
  // Agent créé par la modale « + » : son nom va dans le champ de recherche.
  document.addEventListener('simcity:ajout-rapide', function (ev) {
    var cible = ev.detail.cible || '';
    if (!/-agent_id$/.test(cible)) return;
    var p = cible.replace('-agent_id', '');
    if ($(p + '-agent_id')) $(p + '-agent_id').value = ev.detail.id;
    if ($(p + '-agent_search')) $(p + '-agent_search').value = ev.detail.label;
  });

  // ── Actions des lignes du tableau ─────────────────────────
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'historique') historique(JSON.parse(el.getAttribute('data-historique') || '[]'));
    else if (a === 'ouvrir-ligne') { var b = el.closest('tr').querySelector('.btn-edit'); if (b) b.click(); }
    else if (a === 'archiver-ligne') archiverLigne(el);
    else if (a === 'archiver-materiel') archiverMateriel(el);
    else if (a === 'sim-swap') simSwap(el);
    else if (a === 'historique-sim') historiqueSim();
    else if (a === 'proposition') { window.SimCity.fermer('modal-status-proposal'); var r = resoudre; resoudre = null; if (r) r(el.getAttribute('data-choix')); }
    else if (a === 'masse-appliquer') appliquerMasse(el.getAttribute('data-type'));
    else if (a === 'masse-annuler') annulerMasse(el.getAttribute('data-type'));
  });

  function historique(data) {
    var c = $('history-content');
    if (!data.length) c.innerHTML = '<span class="muted">Aucun historique disponible.</span>';
    else c.innerHTML = '<ul class="liste-historique">' + data.map(function (h) {
      var badge = h.agent_name ? '<span class="badge badge-muted badge-mini"><i class="bi bi-person"></i> ' + esc(h.agent_name) + '</span>' : '';
      return '<li><strong class="txt-primary petit">' + esc(h.dt) + '</strong>' + badge + '<br><span>' + esc(h.action_desc) + '</span><br><span class="muted petit">Par : ' + esc(h.author || 'Système') + '</span></li>';
    }).join('') + '</ul>';
    window.SimCity.ouvrir('modal-history');
  }

  function preparerArchivage(prefixe, id, lieId, libelle) {
    $('archive-' + prefixe + '-id').value = id;
    var autre = prefixe === 'line' ? 'device' : 'line';
    var sec = $('archive-' + prefixe + '-' + autre + '-section');
    if (sec) {
      sec.style.display = lieId ? '' : 'none';
      $('archive-' + prefixe + '-' + autre + '-label').textContent = libelle || '';
      $('archive-' + prefixe + '-' + autre + '-id').value = lieId || '';
      $('archive-' + prefixe + '-also-' + autre).checked = false;
    }
    var form = document.querySelector('#modal-archive-' + prefixe + ' form');
    form.querySelector('select[name="archive_reason"]').value = '';
    var ta = form.querySelector('textarea'); if (ta) ta.value = '';
    window.SimCity.ouvrir('modal-archive-' + prefixe);
  }
  function archiverLigne(el) { preparerArchivage('line', el.getAttribute('data-id'), el.getAttribute('data-device'), el.getAttribute('data-libelle')); }
  function archiverMateriel(el) { preparerArchivage('device', el.getAttribute('data-id'), el.getAttribute('data-line'), el.getAttribute('data-libelle')); }

  // ── Changement de SIM ─────────────────────────────────────
  var ligneSwap = null;
  function simSwap(el) {
    ligneSwap = el.getAttribute('data-id');
    var esim = el.getAttribute('data-esim') === '1';
    var tel = el.getAttribute('data-phone'), iccid = el.getAttribute('data-iccid');
    $('swap-line-id').value = ligneSwap; $('swap-stock-sim-id').value = '';
    $('swap-phone').textContent = tel ? tel.replace(/(\d{2})(?=\d)/g, '$1 ').trim() : 'Sans numéro';
    $('swap-old-iccid').textContent = iccid || '—'; $('swap-old-iccid-confirm').textContent = iccid || '—';
    ['swap-new-iccid', 'swap-new-pin', 'swap-new-puk', 'swap-new-eid', 'swap-new-code'].forEach(function (i) { $(i).value = ''; });
    var stock = $('swap-sim-stock'); stock.value = ''; simDuStock(stock);
    $('swap-eid-row').style.display = esim ? '' : 'none';
    $('swap-code-row').style.display = esim ? '' : 'none';
    $('swap-esim-badge').style.display = esim ? 'inline' : 'none';
    $('sim-history-panel').style.display = 'none'; $('sim-history-panel').innerHTML = '';
    window.SimCity.ouvrir('modal-sim-swap');
  }
  function simDuStock(sel) {
    var opt = sel.options[sel.selectedIndex];
    var choisie = opt.value !== '';
    $('swap-new-iccid').value = choisie ? opt.value : '';
    $('swap-new-pin').value = choisie ? (opt.getAttribute('data-pin') || '') : '';
    $('swap-new-puk').value = choisie ? (opt.getAttribute('data-puk') || '') : '';
    $('swap-stock-sim-id').value = choisie ? (opt.getAttribute('data-id') || '') : '';
    $('swap-new-iccid').required = !choisie;
    $('swap-iccid-row').style.display = choisie ? 'none' : '';
    $('swap-manual-iccid-sep').style.display = choisie ? 'none' : '';
    var esim = opt.getAttribute('data-esim') === '1';
    if (choisie) {
      $('swap-eid-row').style.display = esim ? '' : 'none';
      $('swap-code-row').style.display = esim ? '' : 'none';
      $('swap-esim-badge').style.display = esim ? 'inline' : 'none';
    }
  }
  function historiqueSim() {
    var p = $('sim-history-panel');
    p.innerHTML = '<span class="muted">⏳ Chargement...</span>'; p.style.display = 'block';
    fetch('/api/lignes/' + encodeURIComponent(ligneSwap) + '/sim', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (rows) {
        if (!rows.length) { p.innerHTML = '<span class="muted">Aucun changement de SIM antérieur.</span>'; return; }
        p.innerHTML = '<table class="table-sim"><thead><tr><th>Date</th><th>Ancien IMEI/ICCID</th><th>Nouvel IMEI/ICCID</th><th>Motif</th><th>Par</th></tr></thead><tbody>' +
          rows.map(function (r) {
            return '<tr><td>' + esc(r.dt) + '</td><td class="txt-warning mono">' + esc(r.old_iccid || '—') + '</td><td class="txt-success mono">' + esc(r.new_iccid || '—') + '</td><td>' + esc(r.reason || '—') + '</td><td>' + esc(r.author || '—') + '</td></tr>';
          }).join('') + '</tbody></table>';
      }).catch(function () { p.innerHTML = '<span class="txt-danger">❌ Erreur de chargement.</span>'; });
  }

  // ── Actions en masse ──────────────────────────────────────
  function majMasse(type) {
    var cochees = document.querySelectorAll('.bulk-chk-' + type + ':checked');
    var toutes = document.querySelectorAll('.bulk-chk-' + type);
    $('bulk-bar-' + type).style.display = cochees.length ? 'flex' : 'none';
    $('bulk-count-' + type).textContent = cochees.length + ' sélectionné(s)';
    var tout = $('chk-all-' + type);
    if (tout) {
      tout.indeterminate = cochees.length > 0 && cochees.length < toutes.length;
      tout.checked = toutes.length > 0 && cochees.length === toutes.length;
    }
  }
  function toutCocher(type, etat) {
    document.querySelectorAll('.bulk-chk-' + type).forEach(function (c) {
      if (c.closest('tr').style.display !== 'none') { c.checked = etat; c.closest('tr').style.background = etat ? 'var(--primary-dim)' : ''; }
    });
    majMasse(type);
  }
  function annulerMasse(type) {
    document.querySelectorAll('.bulk-chk-' + type).forEach(function (c) { c.checked = false; c.closest('tr').style.background = ''; });
    var tout = $('chk-all-' + type); if (tout) { tout.checked = false; tout.indeterminate = false; }
    majMasse(type);
  }
  function appliquerMasse(type) {
    var form = $('bulk-form-' + type);
    var action = form.querySelector('select[name="bulk_action"]').value;
    if (!action) { window.alert('Veuillez choisir une action.'); return; }
    var cochees = document.querySelectorAll('.bulk-chk-' + type + ':checked');
    if (!cochees.length) { window.alert('Aucun élément sélectionné.'); return; }
    if (!window.confirm('Confirmer : ' + (action === 'archive' ? 'archiver' : 'restaurer') + ' les ' + cochees.length + ' élément(s) sélectionné(s) ?')) return;
    var zone = $('bulk-ids-' + type); zone.innerHTML = '';
    cochees.forEach(function (c) {
      var i = document.createElement('input'); i.type = 'hidden'; i.name = 'bulk_ids[]'; i.value = c.value; zone.appendChild(i);
    });
    form.submit();
  }

  // ── Ouvertures depuis l'adresse ───────────────────────────
  var params = new URLSearchParams(location.search);
  if (params.get('open_line')) {
    var b = document.querySelector('.btn-edit[data-line-id="' + CSS.escape(params.get('open_line')) + '"]');
    if (b) { b.click(); b.closest('tr').scrollIntoView({ block: 'center' }); }
  }
  if (params.get('open')) {
    window.SimCity.ouvrir(params.get('open'));
    if (params.get('phone') && $('add-phone_number')) {
      var d = params.get('phone').replace(/\D/g, '');
      if (d.length === 11 && d.indexOf('33') === 0) d = '0' + d.slice(2);
      $('add-phone_number').value = (d.match(/.{1,2}/g) || []).join(' ');
    }
  }
})();
