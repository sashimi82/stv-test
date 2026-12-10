'use strict';
/* ---------- Zugang: Gerät an eine Rolle binden, Administration mit Code schützen (Testversion) ----------
   Wird auf jeder Seite vor dem eigentlichen Seitenskript geladen:
   <script src="zugang.js" data-rolle="stv|leitung|admin|index" data-app="stv.js"></script>
   Hinweis: Die Seiten sind öffentlich abrufbar. Die Bindung verhindert Fehlbedienung,
   ist aber kein Schutz gegen jemanden, der den Browserspeicher gezielt löscht. Geschützt
   sind die Daten der Administration: Sie liegen nur verschlüsselt im Browser. */
(function () {
  const ME = document.currentScript;
  const ROLLE = ME.dataset.rolle, APP = ME.dataset.app;
  const R_KEY = 'stvT_geraet_rolle';
  const ADM_KEY = 'stvT_adm_v1', ADM_ALT = 'adm_data_v1';
  // Nur Testphase: Code zum Wechseln der Rolle, ohne Daten zu löschen. Gespeichert ist nur der SHA-256-Wert.
  const WECHSEL_HASH = '2551eaca096ed0716e43892096761fb6dc8fdbe5ad852d78fcd3ad77abd05521';
  const ITER = 600000, MIN_LEN = 8, SPERRE_MIN = 15;
  const NAME = { stv: 'Stellvertretung', leitung: 'Leitung', admin: 'Administration' };
  const SEITE = { stv: 'stv.html', leitung: 'leitung.html', admin: 'admin.html' };
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { alert('Speichern nicht möglich: ' + e.message); return false; } },
    del: k => { try { localStorage.removeItem(k); } catch (e) { } }
  };
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = s => new TextEncoder().encode(s);
  const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const pruefeWechsel = async code => (await sha(String(code).trim().toLowerCase())) === WECHSEL_HASH;

  /* Einmalig: Daten der früheren Testversionen übernehmen (eigene Namen, damit sich Demo und Test nicht stören) */
  if (!ls.get('stvT_migriert')) {
    [['stv_data_v1', 'stvT_stv_data_v1'], ['lei_data_v1', 'stvT_lei_data_v1']].forEach(([a, b]) => { const v = ls.get(a); if (v && !ls.get(b)) ls.set(b, v); });
    ls.set('stvT_migriert', '1');
  }

  const rolle = () => { const r = ls.get(R_KEY); return r === 'alle' || SEITE[r] ? r : null; };
  const binden = r => ls.set(R_KEY, r);
  const ladeApp = () => { const s = document.createElement('script'); s.src = APP; document.body.appendChild(s); };
  const app = () => document.getElementById('app');

  /* ---------- Startseite ---------- */
  if (ROLLE === 'index') {
    const r = rolle();
    if (r && r !== 'alle') { location.replace(SEITE[r]); return; }
    const zeigen = () => {
      document.getElementById(rolle() === 'alle' ? 'voll' : 'hinweis').hidden = false;
      const rs = document.getElementById('rs');
      if (rs) rs.onclick = () => {
        if (!confirm('Alle Daten dieser Testversion (Stellvertretung, Leitung, Administration) auf diesem Gerät löschen? Die Geräte-Einstellung bleibt.')) return;
        ['stvT_stv_data_v1', 'stvT_lei_data_v1', ADM_KEY].forEach(ls.del); alert('Zurückgesetzt.');
      };
    };
    const tg = document.getElementById('tg');
    if (tg) tg.onclick = async () => {
      const c = prompt('Wechselcode der Testphase eingeben:'); if (c == null) return;
      if (!(await pruefeWechsel(c))) { alert('Code stimmt nicht.'); return; }
      binden('alle'); location.reload();
    };
    document.addEventListener('DOMContentLoaded', zeigen); if (document.readyState !== 'loading') zeigen();
    return;
  }

  /* ---------- Rollenseiten ---------- */

  function sperrSeite(r) {
    app().innerHTML = `<header class="top"><div><h1>Dieses Gerät ist für die ${h(NAME[r])} eingerichtet</h1></div><span class="role">${h(NAME[ROLLE])}</span></header>
    <div class="card"><p>Auf diesem Gerät öffnet sich nur der Zugang <b>${h(NAME[r])}</b>.</p>
      <a class="btn pri" href="${SEITE[r]}" style="margin-top:14px">Zur ${h(NAME[r])}</a></div>
    <div class="card"><h2>Testphase: Rolle wechseln</h2>
      <p class="sub">Nur in der Testversion. Die gespeicherten Daten bleiben erhalten. Im Betrieb wird ein Gerät stattdessen zurückgesetzt.</p>
      <label class="l" for="wc">Wechselcode</label><input id="wc" type="password" autocomplete="off" autocapitalize="off" spellcheck="false">
      <div class="err" id="we"></div>
      <div class="btngroup"><button id="w1">Gerät auf ${h(NAME[ROLLE])} umstellen</button><button id="w2">Testgerät: alle Rollen erlauben</button></div></div>`;
    const go = async ziel => {
      if (!(await pruefeWechsel(document.getElementById('wc').value))) { document.getElementById('we').textContent = 'Code stimmt nicht.'; return; }
      binden(ziel); location.reload();
    };
    document.getElementById('w1').onclick = () => go(ROLLE);
    document.getElementById('w2').onclick = () => go('alle');
  }

  /* ---------- Administration: Code und verschlüsselte Daten ---------- */
  async function schluessel(code, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc(code), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function verschluesseln(key, json) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc(json)));
    return { iv: toB64(iv), ct: toB64(ct) };
  }
  async function entschluesseln(key, box) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  const ladeBox = () => { try { const b = JSON.parse(ls.get(ADM_KEY)); return b && b.v === 1 && b.salt && b.ct ? b : null; } catch (e) { return null; } };

  let KEY = null, META = null, kette = Promise.resolve();
  async function speichernMit(key, meta, daten) {
    const box = await verschluesseln(key, JSON.stringify(daten));
    if (!ls.set(ADM_KEY, JSON.stringify({ ...meta, ...box }))) throw new Error('Speicher voll');
  }
  function freigeben(key, meta, daten) {
    KEY = key; META = meta;
    window.__ADM_D = daten;
    window.__ADM_SAVE = d => {
      const json = JSON.parse(JSON.stringify(d)), k = KEY, m = META;
      kette = kette.then(() => speichernMit(k, m, json)).catch(e => alert('Speichern nicht möglich: ' + e.message));
      return true;
    };
    window.admSperren = async () => { await kette; location.reload(); };
    window.admCodeAendern = codeAendern;
    // Automatisch sperren nach Inaktivität
    let zuletzt = Date.now();
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, () => { zuletzt = Date.now(); }, { passive: true }));
    setInterval(() => { if (Date.now() - zuletzt > SPERRE_MIN * 60000) window.admSperren(); }, 20000);
    ladeApp();
  }

  function adminTor() {
    const box = ladeBox();
    box ? entsperren(box) : einrichten();
  }

  function kopf(titel, unter) {
    return `<header class="top"><div><h1>${titel}</h1><div class="sub">${unter}</div></div><span class="role">Administration</span></header>`;
  }

  function einrichten() {
    app().innerHTML = kopf('Zugangscode festlegen', 'Administration · einmalig auf diesem Gerät') + `
    <div class="card"><p>Die Administration ist mit einem Code geschützt. Die Daten (Schlüssel, Visa-Archiv, Abrechnungen) liegen nur verschlüsselt in diesem Browser.</p>
      <label class="l" for="c1">Neuer Code (mindestens ${MIN_LEN} Zeichen)</label><input id="c1" type="password" autocomplete="new-password">
      <label class="l" for="c2">Code wiederholen</label><input id="c2" type="password" autocomplete="new-password">
      <div class="err" id="ce"></div>
      <button class="pri" id="cs" style="margin-top:14px">Code festlegen</button>
      <p class="note">Ohne Code lassen sich die Daten nicht mehr öffnen. Den Code gut aufbewahren und regelmässig eine Sicherung machen.</p></div>`;
    const c1 = document.getElementById('c1'), c2 = document.getElementById('c2'), ce = document.getElementById('ce'), bt = document.getElementById('cs');
    c1.focus();
    const los = async () => {
      if (c1.value.length < MIN_LEN) { ce.textContent = `Der Code braucht mindestens ${MIN_LEN} Zeichen.`; return; }
      if (c1.value !== c2.value) { ce.textContent = 'Die beiden Eingaben sind nicht gleich.'; return; }
      bt.disabled = true; ce.textContent = '';
      try {
        let daten = null;
        try { daten = JSON.parse(ls.get(ADM_ALT)); } catch (e) { }
        const salt = crypto.getRandomValues(new Uint8Array(16)), meta = { v: 1, salt: toB64(salt), iter: ITER };
        const key = await schluessel(c1.value, salt, ITER);
        await speichernMit(key, meta, daten || {});
        ls.del(ADM_ALT); // unverschlüsselte Altdaten entfernen
        c1.value = c2.value = '';
        freigeben(key, meta, daten && daten.keys ? daten : null);
      } catch (e) { bt.disabled = false; ce.textContent = 'Fehler: ' + e.message; }
    };
    bt.onclick = los; c2.addEventListener('keydown', e => { if (e.key === 'Enter') los(); });
  }

  function entsperren(box) {
    app().innerHTML = kopf('Administration gesperrt', 'Bitte Zugangscode eingeben') + `
    <div class="card"><label class="l" for="cc">Zugangscode</label><input id="cc" type="password" autocomplete="current-password">
      <div class="err" id="ce"></div>
      <button class="pri" id="co" style="margin-top:14px">Öffnen</button></div>
    <button class="small" id="cv" style="margin-top:6px;border:none;background:none;color:var(--tx2)">Code vergessen?</button>`;
    const cc = document.getElementById('cc'), ce = document.getElementById('ce'), bt = document.getElementById('co');
    cc.focus();
    let fehl = 0;
    const los = async () => {
      if (!cc.value) return;
      bt.disabled = true; ce.textContent = 'Wird geöffnet …';
      try {
        const salt = fromB64(box.salt), key = await schluessel(cc.value, salt, box.iter || ITER);
        const daten = await entschluesseln(key, box);
        cc.value = '';
        freigeben(key, { v: 1, salt: box.salt, iter: box.iter || ITER }, daten && daten.keys ? daten : null);
      } catch (e) {
        fehl++; const warte = Math.min(30, 2 ** Math.max(0, fehl - 2));
        ce.textContent = 'Code stimmt nicht.' + (fehl > 2 ? ` Nächster Versuch in ${warte} s.` : '');
        setTimeout(() => { bt.disabled = false; }, fehl > 2 ? warte * 1000 : 0);
      }
    };
    bt.onclick = los; cc.addEventListener('keydown', e => { if (e.key === 'Enter' && !bt.disabled) los(); });
    document.getElementById('cv').onclick = () => {
      if (!confirm('Ohne Code lassen sich die gespeicherten Daten nicht öffnen.\n\nNeu beginnen? Dabei werden alle Daten der Administration auf diesem Gerät gelöscht (Schlüssel, Visa-Archiv, Abrechnungen). Danach einen neuen Code festlegen und die letzte Sicherung einlesen.')) return;
      if (!confirm('Ganz sicher? Das lässt sich nicht rückgängig machen.')) return;
      ls.del(ADM_KEY); einrichten();
    };
  }

  function codeAendern() {
    sheet(`<h2>Zugangscode ändern</h2>
      <label class="l" for="ca">Bisheriger Code</label><input id="ca" type="password" autocomplete="current-password">
      <label class="l" for="cn1">Neuer Code (mindestens ${MIN_LEN} Zeichen)</label><input id="cn1" type="password" autocomplete="new-password">
      <label class="l" for="cn2">Neuen Code wiederholen</label><input id="cn2" type="password" autocomplete="new-password">
      <div class="err" id="ce2"></div>
      <div class="btnrow" style="margin-top:14px"><button class="cl">Abbrechen</button><button class="pri" id="cok">Ändern</button></div>`,
      (s, close) => {
        s.querySelector('.cl').onclick = close;
        const ce = s.querySelector('#ce2'), bt = s.querySelector('#cok');
        bt.onclick = async () => {
          const alt = s.querySelector('#ca').value, n1 = s.querySelector('#cn1').value, n2 = s.querySelector('#cn2').value;
          if (n1.length < MIN_LEN) { ce.textContent = `Der neue Code braucht mindestens ${MIN_LEN} Zeichen.`; return; }
          if (n1 !== n2) { ce.textContent = 'Die beiden neuen Eingaben sind nicht gleich.'; return; }
          bt.disabled = true; ce.textContent = 'Wird geprüft …';
          try {
            await kette;
            const box = ladeBox();
            await entschluesseln(await schluessel(alt, fromB64(box.salt), box.iter || ITER), box);
          } catch (e) { bt.disabled = false; ce.textContent = 'Der bisherige Code stimmt nicht.'; return; }
          const salt = crypto.getRandomValues(new Uint8Array(16)), meta = { v: 1, salt: toB64(salt), iter: ITER };
          const key = await schluessel(n1, salt, ITER);
          KEY = key; META = meta;
          window.__ADM_SAVE(window.__ADM_CUR ? window.__ADM_CUR() : window.__ADM_D);
          await kette; close(); toast('Zugangscode geändert');
        };
      });
  }

  /* ---------- Start ---------- */
  const r = rolle();
  if (!r) binden(ROLLE);
  if (!r || r === ROLLE || r === 'alle') { ROLLE === 'admin' ? adminTor() : ladeApp(); }
  else sperrSeite(r);
})();
