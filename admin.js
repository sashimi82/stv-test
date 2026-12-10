// Daten kommen entschlüsselt aus zugang.js (Zugangscode); gespeichert wird nur verschlüsselt.
let D = window.__ADM_D || { keys: {}, visa: {}, abgerechnet: {}, dateien: [] };
D.stamm = D.stamm || { personen: {}, datei: '', am: '' };
// Private Schlüssel zum Öffnen der verschlüsselten StV-Dateien. Ältere bleiben, damit alte Dateien lesbar bleiben.
D.stvKeys = D.stvKeys || [];
// Storno-Codes der Leitung (Variante 2): wirken, sobald das passende Visum im Archiv ist.
D.stornos = D.stornos || {};
// Abgleich: 'stv' = nur StV-Datei (Visum aus der Quittung zählt), 'beide' = jedes Visum muss in einer Leitungs-Datei vorliegen
D.modus = D.modus === 'beide' ? 'beide' : 'stv';
async function decryptStv(d) {
  const k = D.stvKeys.find(x => x.kid === d.kid);
  if (!k) throw new Error('Für diese Datei fehlt der passende Schlüssel (' + String(d.kid).slice(0, 8) + ').');
  try {
    const priv = await crypto.subtle.importKey('jwk', { ...k.jwk, alg: 'RSA-OAEP-256', ext: true }, RSA, false, ['decrypt']);
    const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, priv, unb64(d.schluessel));
    const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) }, aes, unb64(d.daten))));
  } catch (e) { throw new Error('Die Datei lässt sich nicht öffnen: Sie wurde verändert oder ist beschädigt.'); }
}
const persist = () => window.__ADM_SAVE ? window.__ADM_SAVE(D) : false;
window.__ADM_CUR = () => D;
askPersist();
const app = $('#app');
let TAB = 'pruefung', ROWS = [], LOADMSG = [];
const curKey = nr => { const k = (D.keys[nr] || []); return k[k.length - 1]; };
const findKey = (nr, id) => (D.keys[nr] || []).find(k => k.keyId === id);
const STAT = { ok: ['b-ok', '✓ stimmt'], pruefen: ['b-warn', '⚠ prüfen'], stvmod: ['b-err', '✗ StV-Datei verändert'], diff: ['b-warn', '⚠ Abweichung'], none: ['b-err', '✗ kein Visum'], storno: ['b-err', '✗ Visum storniert'], manip: ['b-err', '✗ Visum ungültig'], dup: ['b-gray', '⧉ schon abgerechnet'], manuell: ['b-acc', '✓ manuell anerkannt'] };

function render() {
  app.innerHTML = `<header class="top"><div><h1>Prüfung Stellvertretung</h1><div class="sub">Administration · alle Daten bleiben verschlüsselt in diesem Browser</div></div><div style="display:flex;gap:8px;align-items:center"><span class="role">Administration</span><button class="small" id="lock" title="Administration sperren">Sperren</button></div></header>
  <div class="tabs">${[['pruefung', 'Prüfung'], ['archiv', 'Visa-Archiv'], ['stamm', 'Stammdaten'], ['standorte', 'Standorte und Schlüssel'], ['zugaenge', 'Zugänge'], ['sicherung', 'Sicherung']].map(([k, t]) => `<button class="${TAB === k ? 'on' : ''}" data-t="${k}">${t}</button>`).join('')}</div>
  <div id="tab"></div>`;
  $$('.tabs button').forEach(b => b.onclick = () => { TAB = b.dataset.t; render(); });
  $('#lock').onclick = () => window.admSperren && window.admSperren();
  ({ pruefung: tabPruefung, archiv: tabArchiv, stamm: tabStamm, standorte: tabStandorte, zugaenge: tabZugaenge, sicherung: tabSicherung })[TAB]($('#tab'));
}

/* ---------- Standorte und Schlüssel ---------- */
function tabStandorte(el) {
  el.innerHTML = `<div class="card"><h2>Standorte und Schlüssel</h2>
  <p class="sub" style="margin-bottom:12px">Pro Betreuung einen Schlüssel erzeugen und den Einrichtungs-QR-Code mit dem Betreuungshandy scannen. Ein neuer Schlüssel sperrt den alten (z. B. wenn ein Handy verloren ging).</p>
  ${CONFIG.standorte.map(s => { const k = curKey(s.nr); return `<div class="srow"><div><b>${esc(s.name)}</b><div class="sub">${k ? 'Schlüssel Nr. ' + k.keyId + ' · erstellt ' + fmtStamp(k.erstellt) : 'noch kein Schlüssel'}</div></div>
    <div class="btngroup" style="margin-top:0">${k ? `<button class="small" data-qr="${s.nr}">Einrichtungs-QR zeigen</button>` : ''}<button class="small" data-new="${s.nr}">${k ? 'Neuer Schlüssel' : 'Schlüssel erzeugen'}</button></div></div>`; }).join('')}
  </div>`;
  const ak = D.stvKeys[D.stvKeys.length - 1], appKid = CONFIG.stvSchluessel && CONFIG.stvSchluessel.kid, passt = ak && ak.kid === appKid;
  el.insertAdjacentHTML('beforeend', `<div class="card"><h2>Verschlüsselung der StV-Abrechnungen</h2>
  <p class="sub" style="margin-bottom:12px">Die App der Stellvertretung verschlüsselt ihre Datei mit dem öffentlichen Schlüssel. Öffnen kann sie nur dieser Browser mit dem privaten Schlüssel.</p>
  ${!ak ? '<div class="info">Noch kein Schlüsselpaar. Bitte zuerst erzeugen, sonst kann die Stellvertretung keine Abrechnung senden.</div>'
    : `<div class="${passt ? 'ok-box' : 'info'}">Aktiver Schlüssel ${esc(ak.kid)}${passt ? ' · passt zur App' : ' · in der App ist ' + (appKid ? 'noch ' + esc(appKid) : 'noch kein Schlüssel') + ' eingetragen'}</div>`}
  <div class="btngroup"><button class="small" id="kp">Neues Schlüsselpaar erzeugen</button>${ak ? '<button class="small" id="kpub">Öffentlichen Schlüssel zeigen</button>' : ''}</div>
  <p class="note">Für den Betrieb einmal ein eigenes Paar erzeugen und den öffentlichen Schlüssel in <b>shared.js</b> (stvSchluessel) eintragen. Frühere Schlüssel bleiben gespeichert, damit ältere Dateien lesbar bleiben.</p></div>`);
  const showPub = k => sheet(`<h2>Öffentlicher Schlüssel ${esc(k.kid)}</h2><p class="sub">In shared.js bei <b>stvSchluessel</b> einsetzen. Dieser Teil darf öffentlich sein.</p><textarea id="pk" class="mono" readonly rows="8" style="font-size:12px">${esc(JSON.stringify({ kid: k.kid, jwk: { kty: k.jwk.kty, n: k.jwk.n, e: k.jwk.e } }))}</textarea><button class="pri" id="cp">Kopieren</button><button class="cl">Schliessen</button>`,
    (s, close) => { $('.cl', s).onclick = close; $('#cp', s).onclick = () => copyText($('#pk', s).value); });
  $('#kp', el).onclick = async () => {
    if (!confirm('Neues Schlüsselpaar erzeugen? Danach muss der öffentliche Schlüssel in der App (shared.js) eingetragen werden. Bis dahin verschlüsselt die App weiter mit dem bisherigen Schlüssel; dieser bleibt hier gespeichert.')) return;
    const kp = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey), kid = (await sha256Hex(jwk.n)).slice(0, 8);
    D.stvKeys.push({ kid, jwk: { kty: jwk.kty, n: jwk.n, e: jwk.e, d: jwk.d, p: jwk.p, q: jwk.q, dp: jwk.dp, dq: jwk.dq, qi: jwk.qi }, erstellt: nowLocalISO() }); persist(); render(); showPub(D.stvKeys[D.stvKeys.length - 1]);
  };
  if ($('#kpub', el)) $('#kpub', el).onclick = () => showPub(ak);
  $$('[data-new]', el).forEach(b => b.onclick = () => {
    const nr = +b.dataset.new, list = D.keys[nr] = D.keys[nr] || [];
    if (list.length && !confirm('Neuen Schlüssel für ' + standortName(nr) + ' erzeugen? Der bisherige wird gesperrt: Visa, die danach noch damit erteilt werden, sind markiert. Das Betreuungshandy muss neu eingerichtet werden.')) return;
    const now = nowLocalISO(); if (list.length) list[list.length - 1].gesperrtAb = now;
    list.push({ keyId: list.length + 1, secret: randomB32(26), erstellt: now, gesperrtAb: null }); persist(); render(); showSetup(nr);
  });
  $$('[data-qr]', el).forEach(b => b.onclick = () => showSetup(+b.dataset.qr));
}
function showSetup(nr) {
  const k = curKey(nr), txt = `${QR_SETUP}${nr}:${k.keyId}:${k.secret}`;
  sheet(`<h2>Einrichtung ${esc(standortName(nr))}</h2>
    <div class="info">Nur dem Leitungsteam zeigen. Wer diesen Code hat, kann für diesen Standort visieren.</div>
    <div class="card center"><div class="sub">Im Leitungsmodus «Einrichtungs-QR-Code scannen» wählen</div><div class="qrbox">${qrSVG(txt)}</div>
    <div class="sub">oder Code kopieren und im Leitungsmodus einfügen:</div>
    <textarea id="ct" class="mono" readonly rows="2" style="font-size:15px;margin-top:6px;text-align:center;resize:none">${txt}</textarea>
    <button class="pri" id="cp">Code kopieren</button></div>
    <button class="cl">Schliessen</button>`,
    (el, close) => { $('.cl', el).onclick = close; const ct = $('#ct', el); ct.onclick = () => ct.select(); $('#cp', el).onclick = () => copyText(txt); });
}

/* ---------- Eingelesene Dateien streng prüfen (nur erwartete Felder und Formate) ---------- */
const RX = { pnr: /^\d{6}$/, date: /^\d{4}-\d\d-\d\d$/, stamp: /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, hhmm: /^\d\d:\d\d$/, b32: /^[0-9A-Z]+$/ };
const txt = (s, n = 80) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n) : null;
const int = x => Number.isInteger(x) ? x : null;
function cleanVisa(v) {
  if (!v || typeof v !== 'object') return null;
  const c = {
    code: typeof v.code === 'string' && RX.b32.test(v.code) && v.code.length === 16 ? v.code : null,
    persNr: RX.pnr.test(v.persNr) ? v.persNr : null, datum: RX.date.test(v.datum) ? v.datum : null,
    von: int(v.von), bis: int(v.bis), funktion: CONFIG.funktionen.includes(v.funktion) ? v.funktion : null,
    mittag: typeof v.mittag === 'boolean' ? v.mittag : null, standortNr: int(v.standortNr), keyId: int(v.keyId),
    visiertVon: txt(v.visiertVon, 60), visiertAm: RX.stamp.test(v.visiertAm) ? v.visiertAm : null,
    pinTyp: ['stamm', 'ferien'].includes(v.pinTyp) ? v.pinTyp : null,
    ferienVon: v.ferienVon === '' || RX.date.test(v.ferienVon) ? v.ferienVon : null, ferienBis: v.ferienBis === '' || RX.date.test(v.ferienBis) ? v.ferienBis : null,
    nachtraeglichTage: int(v.nachtraeglichTage), storniert: typeof v.storniert === 'boolean' ? v.storniert : null,
    stornoAm: v.stornoAm === '' || RX.stamp.test(v.stornoAm) ? v.stornoAm : null,
    tag: typeof v.tag === 'string' && /^[0-9A-Z]{4}$/.test(v.tag) ? v.tag : null, sig: typeof v.sig === 'string' && /^[0-9A-Z]{16}$/.test(v.sig) ? v.sig : null,
  };
  return Object.values(c).some(x => x === null) ? null : c;
}
function cleanEintrag(e) {
  if (!e || typeof e !== 'object' || typeof e.code !== 'string') return null;
  const k = unpackEntry(e.code); if (k.err) return null;
  if (!RX.date.test(e.datum) || !RX.hhmm.test(e.von) || !RX.hhmm.test(e.bis) || !CONFIG.funktionen.includes(e.funktion) || typeof e.mittag !== 'boolean' || !Number.isInteger(e.standortNr)) return null;
  let q = null;
  if (e.quittung) {
    const Q = e.quittung, t = txt(String(Q.tag || '').toUpperCase(), 4); if (!t || !/^[0-9A-Z]{4}$/.test(t)) return null;
    q = { tag: t, name: txt(Q.name, 60) || '', am: txt(Q.am, 20) || '' };
    if (Q.sig !== undefined) { // vollständige Quittung (Variante 2): alle Felder streng prüfen
      if (typeof Q.sig !== 'string' || !/^[0-9A-Z]{16}$/.test(Q.sig) || !RX.stamp.test(Q.am) || !Number.isInteger(Q.keyId) || !['stamm', 'ferien'].includes(Q.pinTyp) || ![Q.ferienVon, Q.ferienBis].every(x => x === '' || RX.date.test(x))) return null;
      Object.assign(q, { sig: Q.sig, keyId: Q.keyId, pinTyp: Q.pinTyp, ferienVon: Q.ferienVon, ferienBis: Q.ferienBis });
    }
  }
  return { code: k.code, datum: e.datum, von: e.von, bis: e.bis, funktion: e.funktion, mittag: e.mittag, standortNr: e.standortNr, quittung: q };
}

/* ---------- Visum prüfen und ins Archiv legen (aus Leitungs-Datei oder aus der Quittung in der StV-Datei) ---------- */
const NACHWEIS = { leitung: 'Leitungs-Datei', quittung: 'nur Quittung', beide: 'Quittung + Leitungs-Datei', kurz: 'Kurzquittung (eingetippt)' };
async function addVisum(v, nachweis, quelle, jetzt, zeit, fremd) {
  const k = findKey(v.standortNr, v.keyId), id = v.code + '|' + v.visiertAm;
  let gueltig = false, grund = 'Unbekannter Schlüssel';
  if (k) {
    gueltig = !fremd && await visumSig(k.secret, v) === v.sig && await quittTag(k.secret, v.code) === v.tag;
    grund = gueltig ? '' : nachweis === 'quittung' ? 'Signatur der Quittung stimmt nicht: Quittung gefälscht oder verändert' : 'Signatur stimmt nicht: Datei wurde verändert';
    const c = unpackEntry(v.code);
    if (gueltig && (c.err || ['persNr', 'datum', 'von', 'bis', 'funktion', 'mittag', 'standortNr'].some(f => c[f] !== v[f]))) { gueltig = false; grund = 'Angaben passen nicht zum Code'; }
  }
  if (v.visiertAm > jetzt) zeit.push('Visum-Zeitstempel liegt in der Zukunft (Uhr des Betreuungshandys falsch?)');
  const neuV = { ...v, gueltig, grund, zeit, quelle, nachweis, importiertAm: jetzt, gesperrt: !!(k && k.gesperrtAb && v.visiertAm > k.gesperrtAb) };
  const alt = D.visa[id];
  // Dasselbe gültige Visum aus beiden Quellen: als «beide» vermerken.
  if (alt && gueltig && alt.gueltig && alt.sig === v.sig) { if ((alt.nachweis || 'leitung') !== nachweis) alt.nachweis = 'beide'; }
  // Ein gültiges Visum wird nie durch ein ungültiges ersetzt; ein Storno zählt nur mit gültiger Signatur.
  else if (!alt || (gueltig && (!alt.gueltig || (v.stornoAm || '') > (alt.stornoAm || '')))) { if (alt && !alt.gueltig && gueltig) D.visa[id + '|x' + alt.sig] = alt; D.visa[id] = neuV; }  // ungültige Quittung bleibt als Hinweis erhalten
  else if (!gueltig && alt.gueltig) D.visa[id + '|x' + v.sig] = neuV;
  return { neu: !alt, gueltig };
}
/** Storno-Codes anwenden: Die Signatur beweist, dass das Betreuungshandy storniert hat. Gibt die Anzahl neu stornierter Visa zurück. */
async function applyStornos() {
  // 1) Noch nicht zugeordnete Codes: passenden Einsatz suchen (Visa-Archiv und geladene StV-Einsätze, alle Schlüssel des Standorts)
  const offen = Object.values(D.stornos).filter(s => !s.code);
  if (offen.length) {
    const kand = new Map();
    for (const v of Object.values(D.visa)) kand.set(v.code, v.standortNr);
    for (const r of ROWS) kand.set(r.e.code, r.e.standortNr);
    for (const [code, nr] of kand) for (const k of D.keys[nr] || []) {
      const sig = await stornoSig(k.secret, code);
      for (const s of offen) if (!s.code && s.sig === sig) { s.code = code; s.erledigt = true; }
    }
  }
  // 2) Zugeordnete Codes sperren jedes gültige Visum dieses Einsatzes (auch wenn es erst später geladen wird)
  let n = 0;
  for (const s of Object.values(D.stornos)) if (s.code) for (const v of Object.values(D.visa))
    if (v.code === s.code && v.gueltig && !v.storniert) { v.storniert = true; v.stornoAm = s.am; v.stornoCode = true; n++; }
  return n;
}

/* ---------- Dateien laden ---------- */
async function loadFiles(files) {
  LOADMSG = []; let stv = 0, vis = 0, neu = 0, bad = 0, abgelehnt = 0;
  const jetzt = nowLocalISO();
  for (const f of files) {
    let d; try { if (f.size > 5e6) throw new Error(f.name + ' ist zu gross'); d = await readJSONFile(f); } catch (e) { LOADMSG.push(['b-err', e.message]); continue; }
    if (!d || typeof d !== 'object') { LOADMSG.push(['b-err', f.name + ': unbekannter Dateityp']); continue; }
    const fname = txt(f.name, 120) || 'Datei';
    if (d.typ === 'stv') { LOADMSG.push(['b-err', fname + ': unverschlüsselte StV-Datei. Nicht angenommen: Abrechnungen der Stellvertretungen kommen immer verschlüsselt aus der App.']); continue; }
    if (d.typ === 'stv-verschluesselt') {
      try { d = await decryptStv(d); if (!d || d.typ !== 'stv') throw new Error('Inhalt ist keine StV-Abrechnung.'); }
      catch (e) { LOADMSG.push(['b-err', fname + ': ' + e.message]); continue; }
    }
    if (d.typ === 'leitung' && Array.isArray(d.visa) && Number.isInteger(d.standortNr)) {
      vis++; let maxStamp = '', rueck = 0;
      const exportAm = RX.stamp.test(d.exportiertAm) ? d.exportiertAm : '';
      for (const raw of d.visa.slice(0, 5000)) {
        const v = cleanVisa(raw); if (!v) { abgelehnt++; continue; }
        // Zeitstempel-Hinweise (Uhr des Betreuungshandys): nur Bemerkungen, keine Fehler
        const zeit = [];
        if (exportAm && v.visiertAm > exportAm) zeit.push('Visum-Zeitstempel nach dem Export (Uhr verstellt?)');
        if (v.visiertAm < maxStamp) { rueck++; zeit.push('Zeitstempel früher als ein zuvor erteiltes Visum (Uhr zurückgestellt?)'); }
        if (v.visiertAm > maxStamp) maxStamp = v.visiertAm;
        const r = await addVisum(v, 'leitung', fname, jetzt, zeit, v.standortNr !== d.standortNr);
        if (r.neu) neu++; if (!r.gueltig) bad++;
      }
      if (rueck) LOADMSG.push(['b-warn', fname + ': ' + rueck + ' Visa mit Zeitstempel ausser der Reihe. Die Uhr des Betreuungshandys wurde vermutlich verstellt.']);
      D.dateien.push({ name: fname, typ: 'leitung', am: jetzt, n: d.visa.length });
    } else if (d.typ === 'stv' && Array.isArray(d.eintraege) && RX.pnr.test(d.persNr)) {
      stv++; const name = txt(d.name) || '(ohne Namen)';
      for (const raw of d.eintraege.slice(0, 2000)) {
        const e = cleanEintrag(raw); if (!e) { abgelehnt++; continue; }
        if (ROWS.some(x => x.e.code === e.code)) continue;
        const q = e.quittung;
        if (q && q.sig) { // Variante 2: das Visum steckt signiert in der Quittung
          const c = unpackEntry(e.code);
          const r = await addVisum({ code: c.code, persNr: c.persNr, datum: c.datum, von: c.von, bis: c.bis, funktion: c.funktion, mittag: c.mittag, standortNr: c.standortNr, keyId: q.keyId,
            visiertVon: q.name, visiertAm: q.am, pinTyp: q.pinTyp, ferienVon: q.ferienVon, ferienBis: q.ferienBis, nachtraeglichTage: Math.max(0, daysBetween(c.datum, q.am.slice(0, 10))),
            storniert: false, stornoAm: '', tag: q.tag, sig: q.sig }, 'quittung', fname, jetzt, []);
          if (r.neu) neu++; if (!r.gueltig) bad++;
        }
        // Quittung mit allen (auch gesperrten) Schlüsseln des Standorts prüfen: belegt das Visum auch ohne Leitungs-Datei
        e.qKey = 0; e.qPruefbar = !!(D.keys[e.standortNr] || []).length;
        if (e.quittung) for (const k of D.keys[e.standortNr] || []) if (await quittTag(k.secret, e.code) === e.quittung.tag) { e.qKey = k.keyId; break; }
        ROWS.push(makeRow({ persNr: d.persNr, name }, e, fname));
      }
      D.dateien.push({ name: fname, typ: 'stv', am: jetzt, n: d.eintraege.length });
    } else LOADMSG.push(['b-err', fname + ': unbekannter Dateityp']);
  }
  const nSt = await applyStornos();
  evalAll();
  persist();
  LOADMSG.unshift(['b-ok', `${stv} StV-Datei(en) und ${vis} Leitungs-Datei(en) geladen · ${neu} neue Visa im Archiv`]);
  if (nSt) LOADMSG.push(['b-warn', nSt + ' Visa per Storno-Code storniert.']);
  if (bad) LOADMSG.push(['b-err', bad + ' Visa mit ungültiger Signatur: diese Visa werden nicht anerkannt (siehe Visa-Archiv).']);
  if (abgelehnt) LOADMSG.push(['b-err', abgelehnt + ' Einträge mit unzulässigem Inhalt wurden nicht eingelesen (Datei beschädigt oder verändert).']);
  render();
}
function makeRow(d, e, quelle) {
  return { persNr: d.persNr, name: d.name, quelle, e: { ...e, vonM: hhmmToMin(e.von), bisM: hhmmToMin(e.bis) }, sel: false, status: '', v: null, hinweise: [], manuell: null };
}
/** Warnung: Einsatz ist nicht in Ordnung, bis die Administration ihn geprüft hat */
function warn(r, text) { r.hinweise.unshift(text); r.warn = true; r.sel = false; }
function evaluate(r) {
  const e = r.e; r.hinweise = []; r.v = null; r.diffs = []; r.warn = false;
  if (r.manuell) { r.status = 'manuell'; r.v = r.manuell.v || null; r.sel = true; return; }
  if (D.abgerechnet[e.code]) { r.status = 'dup'; r.hinweise.push('abgerechnet am ' + fmtStamp(D.abgerechnet[e.code].am)); r.sel = false; return; }
  const all = Object.values(D.visa);
  const same = all.filter(v => v.code === e.code);
  const stornoCode = Object.values(D.stornos).some(s => s.code === e.code);
  // Variante «StV- und Leitungs-Datei»: Visa, die nur aus der Quittung stammen, zählen nicht
  const zaehlt = D.modus === 'beide' ? same.filter(v => (v.nachweis || 'leitung') !== 'quittung') : same;
  // Eingetippte Kurzquittung (4 Zeichen, an den Code gebunden) gilt als Beleg, wenn sonst kein Visum zu diesem Code vorliegt.
  const kurz = D.modus === 'stv' && !same.length && e.qKey && !stornoCode ? { ...unpackEntry(e.code), code: e.code, keyId: e.qKey, tag: e.quittung.tag, visiertVon: (e.quittung.name || '?') + ' (laut Quittung)', visiertAm: '', pinTyp: '', nachweis: 'kurz' } : null;
  const ok = zaehlt.find(v => v.gueltig && !v.storniert) || kurz;
  if (ok) {
    r.status = 'ok'; r.v = ok; r.sel = true;
    const c = unpackEntry(e.code);
    // 1) Hat die Stellvertretung ihre Datei nach dem Visum verändert? (Code und Angaben passen nicht mehr zusammen)
    const mod = [];
    if (c.err || c.persNr !== r.persNr) mod.push(['Personalnummer', r.persNr, c.persNr || '?']);
    if (!c.err) {
      if (c.datum !== e.datum) mod.push(['Datum', fmtDateShort(e.datum) + e.datum.slice(0, 4), fmtDateShort(c.datum) + c.datum.slice(0, 4)]);
      if (c.von !== e.vonM || c.bis !== e.bisM) mod.push(['Zeit', e.von + '–' + e.bis, minToHHMM(c.von) + '–' + minToHHMM(c.bis)]);
      if (c.funktion !== e.funktion) mod.push(['Funktion', e.funktion, c.funktion]);
      if (c.mittag !== e.mittag) mod.push(['Mittagessen', e.mittag ? 'ja' : 'nein', c.mittag ? 'ja' : 'nein']);
      if (c.standortNr !== e.standortNr) mod.push(['Standort', standortName(e.standortNr), standortName(c.standortNr)]);
    }
    if (mod.length) {
      r.status = 'stvmod'; r.sel = false; r.diffs = mod;
      r.hinweise.push('Die Stellvertretung hat ihre Datei nach dem Visum verändert: ' + mod.map(([k, s, v]) => k + ' ' + s + ' statt ' + v + ' laut Visum').join(' · '));
      return;
    }
    // 2) Warnungen: Visum gültig, aber genauer hinschauen («prüfen»)
    if (ok.pinTyp === 'ferien' && (ok.visiertAm.slice(0, 10) < ok.ferienVon || ok.visiertAm.slice(0, 10) > ok.ferienBis)) warn(r, 'Visum ausserhalb der Ferien-PIN-Gültigkeit');
    if (ok.gesperrt) warn(r, 'mit gesperrtem Schlüssel visiert');
    if (e.quittung && e.quittung.tag && e.quittung.tag !== ok.tag) warn(r, 'Quittung auf dem Handy passt nicht zum Visum');
    if (same.some(v => !v.gueltig && v.nachweis === 'quittung')) warn(r, 'Quittung auf dem Handy wurde verändert');
    if (ok.visiertAm && ok.visiertAm < ok.datum) warn(r, 'Visum-Zeitstempel vor dem Einsatztag (Uhr verstellt?)');
    if (ok.zeit && ok.zeit.length) ok.zeit.forEach(z => warn(r, z));
    if (plausi(ok)) warn(r, 'unplausibel: ' + plausi(ok));
    // 3) Reine Information, kein Problem
    if (ok.pinTyp === 'ferien') r.hinweise.push('Ferien-PIN');
    if (ok.nachtraeglichTage >= CONFIG.nachtraeglichAbTagen) r.hinweise.push(ok.nachtraeglichTage + ' Tage nachträglich visiert');
    if (ok.visiertAm >= ok.datum && ok.visiertAm < ok.datum + 'T' + minToHHMM(ok.bis)) r.hinweise.push('vor Einsatzende visiert');
    if (!e.quittung) r.hinweise.push('ohne Quittung eingereicht');
    r.hinweise.push('Nachweis: ' + NACHWEIS[ok.nachweis || 'leitung']);
    return;
  }
  if (zaehlt.some(v => !v.gueltig)) { r.status = 'manip'; r.hinweise.push(zaehlt.find(v => !v.gueltig).grund); r.sel = false; return; }
  if (zaehlt.some(v => v.storniert) || (!same.length && stornoCode)) { r.status = 'storno'; r.sel = false; if (stornoCode) r.hinweise.push('storniert per Storno-Code der Leitung'); return; }
  const cand = all.find(v => v.gueltig && !v.storniert && (D.modus === 'stv' || (v.nachweis || 'leitung') !== 'quittung') && v.persNr === r.persNr && v.datum === e.datum && v.standortNr === e.standortNr);
  if (cand) {
    r.status = 'diff'; r.v = cand; r.sel = false;
    if (cand.von !== e.vonM || cand.bis !== e.bisM) r.diffs.push(['Zeit', e.von + '–' + e.bis, minToHHMM(cand.von) + '–' + minToHHMM(cand.bis)]);
    if (cand.funktion !== e.funktion) r.diffs.push(['Funktion', e.funktion, cand.funktion]);
    if (cand.mittag !== e.mittag) r.diffs.push(['Mittagessen', e.mittag ? 'ja' : 'nein', cand.mittag ? 'ja' : 'nein']);
    r.hinweise.push('Angaben weichen vom Visum ab: ' + r.diffs.map(([k, s, v]) => k + ' ' + s + ' statt ' + v + ' laut Visum').join(' · ') + '. Rückfrage nötig.');
    return;
  }
  r.status = 'none'; r.sel = false;
  if (D.modus === 'beide' && same.some(v => v.gueltig && !v.storniert)) { r.hinweise.push('Leitungs-Datei von ' + standortName(e.standortNr) + ' fehlt: Das Visum ist nur über die Quittung belegt (zählt in der Variante «nur StV-Datei»)'); return; }
  if (D.modus === 'beide' && same.some(v => !v.gueltig)) { r.hinweise.push('Leitungs-Datei fehlt, und die Quittung in der StV-Datei wurde verändert'); return; }
  if (e.qKey) r.hinweise.push('Leitungs-Datei fehlt, aber die Quittung ist echt (Schlüssel Nr. ' + e.qKey + '): Visum belegt');
  else { r.hinweise.push('Leitungs-Datei von ' + standortName(e.standortNr) + ' fehlt oder Einsatz nicht visiert'); if (e.quittung && e.qPruefbar) r.hinweise.push('Quittung auf dem Handy ist nicht gültig'); }
}
/* ---------- Storno-Code der Leitung (Variante 2) ---------- */
function stornoCard() {
  const offen = Object.entries(D.stornos).filter(([, s]) => !s.code);
  return `<details class="note" style="margin-top:28px"${offen.length ? ' open' : ''}><summary style="cursor:pointer">Storno-Code einer Leitung eintragen (selten nötig)</summary>
  <p class="note">Hat eine Leitung ein Visum storniert, zeigt das Betreuungshandy einen Storno-Code (6 Zeichen). Die Leitung gibt ihn per Telefon oder Mail durch. Die App sucht den passenden Einsatz und sperrt ihn dauerhaft.</p>
  <div style="display:flex;gap:8px;max-width:260px"><input id="sc" placeholder="XXX-XXX" autocomplete="off" spellcheck="false" style="font-size:14px"><button class="small" id="sca">Eintragen</button></div>
  ${offen.length ? `<p class="note">Noch nicht angewendet (der Einsatz ist noch nicht geladen, oder der Code ist vertippt):</p>` + offen.map(([id, s]) => `<div class="sub">${esc(fmtStorno(s.sig))} · eingetragen ${fmtStamp(s.am)} <button class="small" data-sx="${esc(id)}">entfernen</button></div>`).join('') : ''}</details>`;
}
function stornoEvents(el) {
  $('#sca', el).onclick = async () => {
    const c = b32norm($('#sc', el).value);
    if (!/^[0-9A-Z]{6}$/.test(c)) return alert('Der Storno-Code hat 6 Zeichen (Buchstaben und Ziffern).');
    const id = c;
    if (D.stornos[id]) return alert('Dieser Storno-Code ist schon eingetragen.');
    D.stornos[id] = { code: '', sig: c, am: nowLocalISO(), erledigt: false };
    await applyStornos(); persist(); evalAll();
    toast(D.stornos[id].code ? 'Storno zugeordnet: Einsatz gesperrt' : 'Gespeichert. Wirkt, sobald der Einsatz geladen ist.'); render();
  };
  $$('[data-sx]', el).forEach(b => b.onclick = () => { if (confirm('Storno-Code entfernen?')) { delete D.stornos[b.dataset.sx]; persist(); render(); } });
}
/** Prüfungen über mehrere Einsätze: Überschneidungen und Tagestotal pro Person (auch über Standorte hinweg) */
function crossCheck() {
  const act = ROWS.filter(r => r.status === 'ok');  // nur gültige, unveränderte Visa
  const by = {};
  act.forEach(r => (by[r.persNr + '|' + r.e.datum] = by[r.persNr + '|' + r.e.datum] || []).push(r));
  Object.values(by).forEach(list => {
    const z = list.map(r => ({ r, von: r.v.von, bis: r.v.bis }));
    z.forEach(a => z.forEach(b => { if (a !== b && overlaps(a, b)) warn(a.r, 'überschneidet sich mit ' + standortName(b.r.e.standortNr) + ' ' + minToHHMM(b.von) + '–' + minToHHMM(b.bis)); }));
    const tot = z.reduce((s, x) => s + x.bis - x.von, 0);
    if (tot > CONFIG.maxStundenTag * 60) list.forEach(r => warn(r, 'total ' + hours(0, tot) + ' Std. an diesem Tag'));
  });
}
const normName = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
function stammCheck(r) {
  r.stamm = null;
  if (!Object.keys(D.stamm.personen).length || ['dup', 'manuell', 'stvmod'].includes(r.status)) return;
  const p = D.stamm.personen[r.persNr];
  if (!p) { warn(r, 'Personalnummer nicht in den Stammdaten'); return; }
  r.stamm = p;
  const a = normName(p.name), b = normName(r.name);
  if (!a.length || !b.length || !a.every(w => b.includes(w)) && !b.every(w => a.includes(w))) warn(r, 'Name passt nicht zur Personalnummer (Stammdaten: ' + p.name + ')');
  const f = final(r).funktion;
  if (p.funktionen.length && !p.funktionen.includes(f)) warn(r, 'Funktion ' + f + ' laut Stammdaten nicht vorgesehen (' + p.funktionen.join(', ') + ')');
}
function evalAll() { ROWS.forEach(evaluate); crossCheck(); ROWS.forEach(stammCheck); ROWS.forEach(r => { if (r.status === 'ok' && r.warn) r.status = 'pruefen'; }); }
const final = r => { // Werte, die abgerechnet werden
  const fromV = v => ({ von: minToHHMM(v.von), bis: minToHHMM(v.bis), funktion: v.funktion, mittag: v.mittag, v });
  if (r.status === 'manuell' && r.manuell.v) return fromV(r.manuell.v);
  if (r.status === 'ok' || r.status === 'pruefen') return fromV(r.v);
  return { von: r.e.von, bis: r.e.bis, funktion: r.e.funktion, mittag: r.e.mittag, v: r.v };
};

/* ---------- Prüfung ---------- */
function tabPruefung(el) {
  const order = { stvmod: 0, manip: 1, diff: 2, pruefen: 3, none: 4, storno: 5, ok: 6, manuell: 7, dup: 8 };
  ROWS.sort((a, b) => order[a.status] - order[b.status] || a.persNr.localeCompare(b.persNr) || a.e.datum.localeCompare(b.e.datum));
  const sel = ROWS.filter(r => r.sel), selStd = sel.reduce((s, r) => s + hours(hhmmToMin(final(r).von), hhmmToMin(final(r).bis)), 0);
  const cnt = s => ROWS.filter(r => r.status === s).length;
  el.innerHTML = `
  <div class="modus"><span class="sub">Abgleich:</span><div class="seg"><button data-m="beide" class="${D.modus === 'beide' ? 'on' : ''}">StV- und Leitungs-Datei</button><button data-m="stv" class="${D.modus === 'stv' ? 'on' : ''}">nur StV-Datei</button></div>
  <span class="sub">${D.modus === 'stv' ? 'Das Visum steckt signiert in der Quittung der StV-Datei. Leitungs-Dateien sind freiwillig (z. B. für Stornos).' : 'Jedes Visum muss in einer Leitungs-Datei vorliegen. Visa nur aus der Quittung zählen nicht.'}</span></div>
  <label class="drop" id="drop">Dateien hierher ziehen oder <u>auswählen</u><br><span style="font-size:14px">StV-Dateien (stv_…json) und Leitungs-Dateien (visa_…json), beliebig gemischt</span><input type="file" id="fi" multiple accept=".json,application/json" hidden></label>
  ${LOADMSG.map(([c, m]) => `<div style="margin-top:10px"><span class="bd wrap ${c}">${esc(m)}</span></div>`).join('')}
  ${ROWS.length ? `<div class="card" style="margin-top:14px">
    <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px"><h2>Ergebnis</h2>
    <div class="sub">${cnt('ok') + cnt('manuell')} in Ordnung · ${cnt('pruefen') + cnt('diff')} zu prüfen · ${cnt('stvmod') + cnt('manip')} verändert · ${cnt('none') + cnt('storno')} ohne gültiges Visum · ${cnt('dup')} schon abgerechnet</div></div>
    <div class="scrollx"><table><tr><th></th><th>Person</th><th>Datum</th><th>Standort</th><th>Funktion</th><th>Zeit</th><th>Std.</th><th>Mittag</th><th>Status</th><th>Hinweise</th><th></th></tr>
    ${ROWS.map((r, i) => { const f = final(r); return `<tr class="${r.sel ? '' : ''}"><td><input type="checkbox" data-s="${i}" ${r.sel ? 'checked' : ''} ${['ok', 'manuell', 'pruefen'].includes(r.status) ? '' : 'disabled'} style="width:auto"></td>
      <td>${esc(r.stamm ? r.stamm.name : r.name)}<div class="sub">${esc(r.persNr)}${r.stamm && normName(r.stamm.name).join(' ') !== normName(r.name).join(' ') ? ' · in Datei: ' + esc(r.name) : ''}</div></td><td>${esc(fmtDateShort(r.e.datum) + r.e.datum.slice(0, 4))}</td><td>${esc(standortName(r.e.standortNr))}</td><td>${esc(f.funktion)}</td>
      <td style="white-space:nowrap">${esc(f.von)}–${esc(f.bis)}</td><td>${hours(hhmmToMin(f.von), hhmmToMin(f.bis))}</td><td>${f.mittag ? 'ja' : 'nein'}</td>
      <td><span class="bd ${STAT[r.status][0]}">${STAT[r.status][1]}</span></td><td class="sub">${r.warn || ['stvmod', 'diff', 'manip'].includes(r.status) ? `<b style="color:var(--${r.status === 'diff' || r.status === 'pruefen' ? 'warn' : 'err'})">${esc(r.hinweise[0])}</b>${r.hinweise.length > 1 ? ' · ' + esc(r.hinweise.slice(1).join(' · ')) : ''}` : esc(r.hinweise.join(' · '))}</td>
      <td><button class="small" data-d="${i}">Details</button></td></tr>`; }).join('')}
    </table></div>
    <div class="btnrow" style="margin-top:6px;flex-wrap:wrap">
      <button class="pri" id="abr" ${sel.length ? '' : 'disabled'}>${sel.length} ausgewählte abrechnen (${Math.round(selStd * 100) / 100} Std.) → Excel</button>
      <button id="erg">Prüfergebnis als Excel</button><button id="clr">Liste leeren</button></div>
    <p class="note">«Abrechnen» erstellt eine Excel-Datei (CSV) und merkt sich die Einsätze als abgerechnet. Werden sie nochmals eingereicht, erscheinen sie als «schon abgerechnet».</p>
  </div>` : '<p class="note" style="margin-top:14px">Tipp: Zuerst die Leitungs-Dateien laden, dann die StV-Dateien, oder alle zusammen. Visa werden im Archiv aufbewahrt, auch für spätere Monate.</p>'}
  ${stornoCard()}`;
  const fi = $('#fi', el), drop = $('#drop', el);
  fi.onchange = () => loadFiles([...fi.files]);
  drop.ondragover = e => { e.preventDefault(); drop.style.opacity = .7; };
  drop.ondragleave = () => drop.style.opacity = 1;
  drop.ondrop = e => { e.preventDefault(); drop.style.opacity = 1; loadFiles([...e.dataTransfer.files]); };
  stornoEvents(el);
  $$('.modus [data-m]', el).forEach(b => b.onclick = () => { D.modus = b.dataset.m; persist(); evalAll(); render(); });
  if (!ROWS.length) return;
  $$('[data-s]', el).forEach(c => c.onchange = () => { ROWS[+c.dataset.s].sel = c.checked; render(); });
  $$('[data-d]', el).forEach(b => b.onclick = () => details(ROWS[+b.dataset.d]));
  $('#clr', el).onclick = () => { if (confirm('Prüfliste leeren? (Visa-Archiv und Abrechnungen bleiben erhalten.)')) { ROWS = []; LOADMSG = []; render(); } };
  $('#erg', el).onclick = () => csv('pruefergebnis_' + todayISO() + '.csv', ROWS, true);
  $('#abr', el).onclick = () => {
    const s = ROWS.filter(r => r.sel); if (!s.length) return;
    if (!confirm(s.length + ' Einsätze abrechnen und als Excel-Datei speichern?')) return;
    csv('abrechnung_stv_' + todayISO() + '.csv', s, false);
    const am = nowLocalISO(); s.forEach(r => { const f = final(r); D.abgerechnet[r.e.code] = { am, persNr: r.persNr, datum: r.e.datum, stunden: hours(hhmmToMin(f.von), hhmmToMin(f.bis)) }; r.manuell = null; });
    persist(); evalAll(); toast(s.length + ' Einsätze abgerechnet'); render();
  };
}
function details(r) {
  const e = r.e, v = r.v;
  const line = (k, a, b, same) => `<tr><td class="sub">${k}</td><td ${b !== undefined && !(same ?? a === b) ? 'style="color:var(--err);font-weight:650"' : ''}>${esc(a)}</td><td style="font-weight:600">${b === undefined ? '' : esc(b)}</td></tr>`;
  const vz = v ? { zeit: minToHHMM(v.von) + '–' + minToHHMM(v.bis), funktion: v.funktion, mittag: v.mittag ? 'ja' : 'nein' } : {};
  sheet(`<h2>${esc(r.name)} · ${esc(r.persNr)} · ${fmtDate(e.datum)}</h2><div class="sub" style="margin-bottom:10px">${esc(standortName(e.standortNr))} · <span class="bd ${STAT[r.status][0]}">${STAT[r.status][1]}</span></div>
  <div class="card"><table><tr><th></th><th>Stellvertretung</th><th>${v ? 'Visum Leitung' : ''}</th></tr>
  ${line('Zeit', e.von + '–' + e.bis, v ? vz.zeit : undefined)}${line('Funktion', e.funktion, v ? vz.funktion : undefined)}${line('Mittagessen', e.mittag ? 'ja' : 'nein', v ? vz.mittag : undefined)}
  ${line('Quittung', e.quittung ? e.quittung.tag + ' (' + (e.quittung.name || '') + ')' : '–', v ? v.tag : undefined, !e.quittung || !v || e.quittung.tag === v.tag)}
  ${v ? line('Visiert von', '', v.visiertVon + ' · ' + fmtStamp(v.visiertAm) + (v.pinTyp === 'ferien' ? ' · Ferien-PIN' : '')) : ''}
  </table><p class="note">Quelle: ${esc(r.quelle)}${v ? ' · Visum aus ' + esc(v.quelle) : ''}</p></div>
  ${r.hinweise.length ? `<div class="info">${esc(r.hinweise.join(' · '))}</div>` : ''}
  ${['diff', 'stvmod'].includes(r.status) ? '<button class="pri" id="uv">Werte aus dem Visum übernehmen</button>' : ''}${r.status === 'pruefen' ? '<button class="pri" id="pk">Geprüft: in Ordnung, abrechnen</button>' : ''}
  ${r.status === 'none' && e.qKey ? '<button class="pri" id="qa">Anhand der echten Quittung anerkennen</button>' : ''}
  ${['none', 'diff', 'storno', 'stvmod'].includes(r.status) ? '<button id="ma">Trotzdem anerkennen (Angaben der Stellvertretung)</button>' : ''}
  ${r.status === 'manuell' ? '<button id="rv">Anerkennung zurücknehmen</button>' : ''}
  <a class="btn" href="mailto:?subject=${encodeURIComponent('Rückfrage Stellvertretungseinsatz ' + fmtDate(e.datum))}&body=${encodeURIComponent(`Guten Tag\n\nBeim Einsatz vom ${fmtDate(e.datum)} in ${standortName(e.standortNr)} (${r.name}, ${r.persNr}) haben wir eine Unklarheit:\n${r.hinweise.join('\n')}\n\nAngaben Stellvertretung: ${e.von}–${e.bis}, ${e.funktion}, Mittagessen ${e.mittag ? 'ja' : 'nein'}${v ? `\nVisum Leitung: ${vz.zeit}, ${vz.funktion}, Mittagessen ${vz.mittag}` : ''}\n\nBitte um kurze Rückmeldung.\n\nFreundliche Grüsse\nAdministration Stellvertretung`)}">Rückfrage per Mail</a>
  <button class="cl">Schliessen</button>`,
    (el, close) => {
      $('.cl', el).onclick = close;
      if ($('#uv', el)) $('#uv', el).onclick = () => { r.manuell = { v, grund: 'Visum übernommen' }; evaluate(r); r.hinweise = ['Werte aus Visum übernommen']; close(); render(); };
      if ($('#ma', el)) $('#ma', el).onclick = () => { const g = txt(prompt('Begründung (wird in der Excel-Datei vermerkt):') || '', 200); if (!g) return; r.manuell = { v: null, grund: g }; evaluate(r); r.hinweise = ['manuell: ' + g]; close(); render(); };
      if ($('#qa', el)) $('#qa', el).onclick = () => { const c = unpackEntry(e.code); r.manuell = { v: { ...c, visiertVon: (e.quittung.name || '?') + ' (laut Quittung)', visiertAm: '', pinTyp: '', tag: e.quittung.tag }, grund: 'Quittung echt, Leitungs-Datei fehlt' }; evalAll(); r.hinweise = ['anerkannt anhand der Quittung (Werte aus dem Code)']; close(); render(); };
      if ($('#pk', el)) $('#pk', el).onclick = () => { r.manuell = { v, grund: 'geprüft: ' + r.hinweise.filter(h => !/nachträglich visiert|ohne Quittung|^Ferien-PIN$|vor Einsatzende/.test(h)).join(', ') }; evalAll(); r.hinweise = ['geprüft und anerkannt']; close(); render(); };
      if ($('#rv', el)) $('#rv', el).onclick = () => { r.manuell = null; evalAll(); close(); render(); };
    });
}
function csv(name, rows, alle) {
  const head = ['Personalnummer', 'Name', 'Datum', 'Standort', 'Funktion', 'Von', 'Bis', 'Stunden', 'Mittagessen', 'Visiert von', 'Visiert am', 'Visum-Art', 'Nachweis', 'Status', 'Hinweise'];
  const q = s => '"' + String(s ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"'; // keine Excel-Formeln einschleusen
  const lines = rows.map(r => { const f = final(r), v = f.v; const [y, m, d] = r.e.datum.split('-');
    return [r.persNr, r.name, `${d}.${m}.${y}`, standortName(r.e.standortNr), f.funktion, f.von, f.bis, hours(hhmmToMin(f.von), hhmmToMin(f.bis)), f.mittag ? 'ja' : 'nein', v ? v.visiertVon : '', v ? fmtStamp(v.visiertAm) : '', v ? (v.pinTyp === 'ferien' ? 'Ferien-PIN' : v.pinTyp === 'stamm' ? 'Stamm-PIN' : 'Quittung') : '', v && (v.sig || v.nachweis) ? NACHWEIS[v.nachweis || 'leitung'] : '', STAT[r.status][1].replace(/^\S+ /, ''), (r.manuell ? r.manuell.grund + ' · ' : '') + r.hinweise.join(' · ')].map(q).join(';'); });
  const blob = new Blob(['﻿' + [head.map(q).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 500);
}

/* ---------- Stammdaten ---------- */
function cleanStamm(s) {
  const out = { personen: {}, datei: '', am: '' };
  if (!s || typeof s !== 'object') return out;
  for (const [nr, p] of Object.entries(s.personen || {})) if (RX.pnr.test(nr) && p && txt(p.name)) out.personen[nr] = { name: txt(p.name), funktionen: (Array.isArray(p.funktionen) ? p.funktionen : []).filter(f => CONFIG.funktionen.includes(f)) };
  out.datei = txt(s.datei, 120) || ''; out.am = RX.stamp.test(s.am) ? s.am : '';
  return out;
}
/** Liest eine Excel-CSV-Liste: Spalten Personalnummer, Name (oder Vorname + Nachname), Funktionen */
function parseStamm(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) throw new Error('Die Datei ist leer.');
  const sep = [';', '\t', ','].sort((x, y) => lines[0].split(y).length - lines[0].split(x).length)[0];
  const cells = l => l.split(sep).map(c => c.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
  const head = cells(lines[0]).map(h => h.toLowerCase().replace(/[^a-zäöü]/g, ''));
  const col = (...n) => head.findIndex(h => n.some(x => h.startsWith(x)));
  const iNr = col('personalnummer', 'persnr', 'personalnr', 'pnr'), iName = col('name'), iVor = col('vorname'), iNach = col('nachname'), iFun = col('funktion');
  if (iNr < 0 || (iName < 0 && iNach < 0)) throw new Error('Spalten «Personalnummer» und «Name» (oder «Vorname» und «Nachname») nicht gefunden.');
  const personen = {}, fehler = [], fremd = new Set();
  lines.slice(1).forEach((l, i) => {
    const c = cells(l), nr = (c[iNr] || '').replace(/\D/g, '').padStart(6, '0');
    const name = txt(iNach >= 0 ? [c[iVor] || '', c[iNach] || ''].join(' ') : c[iName]);
    if (!RX.pnr.test(nr) || !name) return fehler.push(i + 2);
    const fun = iFun >= 0 ? (c[iFun] || '').toUpperCase().split(/[,/+ ]+/).filter(Boolean).map(f => f === 'FAB' ? 'FABE' : f === 'ASSISTENZ' ? 'Assistenz' : f) : [];
    fun.filter(f => !CONFIG.funktionen.includes(f)).forEach(f => fremd.add(f));
    personen[nr] = { name, funktionen: fun.filter(f => CONFIG.funktionen.includes(f)) };
  });
  return { personen, fehler, fremd: [...fremd] };
}
function tabStamm(el) {
  const n = Object.keys(D.stamm.personen).length;
  el.innerHTML = `<div class="card"><h2>Stammdaten</h2>
  <p class="sub" style="margin-bottom:12px">Liste aus der Personaladministration. Sie wird nicht angezeigt, sondern nur im Hintergrund für die Prüfung verwendet: Passen Name und Funktion zur Personalnummer?</p>
  ${n ? `<div class="ok-box">Stammdaten aktiv: ${n} Personen · Datei ${esc(D.stamm.datei)} · eingelesen ${fmtStamp(D.stamm.am)}</div>` : '<div class="info">Noch keine Stammdaten. Ohne Stammdaten werden Name und Funktion nicht geprüft.</div>'}
  <div class="btngroup"><label class="btn small pri">${n ? 'Neue Liste einlesen' : 'Liste einlesen'} (Excel als CSV)<input type="file" id="sf" accept=".csv,.txt,text/csv" hidden></label>
  <button class="small" id="sv">Vorlage herunterladen</button>${n ? '<button class="small danger" id="sd">Stammdaten löschen</button>' : ''}</div>
  <p class="note">Spalten: <b>Personalnummer</b>; <b>Name</b> (oder <b>Vorname</b> und <b>Nachname</b>); <b>Funktionen</b> (z. B. «GL, FABE»). Eine neue Liste ersetzt die bisherige.</p>
  <div id="sm"></div></div>`;
  $('#sv', el).onclick = () => { const b = new Blob(['﻿Personalnummer;Name;Funktionen\r\n123456;Sara Keller;GL, FABE\r\n234567;Luca Meier;Assistenz\r\n'], { type: 'text/csv;charset=utf-8' }); const x = document.createElement('a'); x.href = URL.createObjectURL(b); x.download = 'stammdaten_vorlage.csv'; document.body.appendChild(x); x.click(); setTimeout(() => x.remove(), 500); };
  $('#sf', el).onchange = async ev => {
    const f = ev.target.files[0]; if (!f) return;
    try {
      if (f.size > 2e6) throw new Error('Die Datei ist zu gross.');
      const r = parseStamm(await f.text()), k = Object.keys(r.personen).length;
      if (!k) throw new Error('Keine gültige Zeile gefunden.');
      if (!confirm(k + ' Personen einlesen? Die bisherigen Stammdaten werden ersetzt.')) return;
      D.stamm = { personen: r.personen, datei: txt(f.name, 120) || '', am: nowLocalISO() }; persist(); evalAll(); render();
      const m = [k + ' Personen eingelesen.']; if (r.fehler.length) m.push('Übersprungen (Zeile ' + r.fehler.slice(0, 10).join(', ') + (r.fehler.length > 10 ? ' …' : '') + '): Personalnummer oder Name fehlt.'); if (r.fremd.length) m.push('Unbekannte Funktionen ignoriert: ' + r.fremd.join(', ') + '.');
      $('#sm').innerHTML = m.map((x, i) => `<div style="margin-top:8px"><span class="bd wrap ${i ? 'b-warn' : 'b-ok'}">${esc(x)}</span></div>`).join('');
    } catch (e) { alert(e.message); }
  };
  if ($('#sd', el)) $('#sd', el).onclick = () => { if (confirm('Stammdaten löschen?')) { D.stamm = { personen: {}, datei: '', am: '' }; persist(); evalAll(); render(); } };
}

/* ---------- Visa-Archiv ---------- */
function tabArchiv(el) {
  const all = Object.values(D.visa).sort((a, b) => b.visiertAm.localeCompare(a.visiertAm));
  const offen = all.filter(v => v.gueltig && !v.storniert && !D.abgerechnet[v.code]);
  const ung = all.filter(v => !v.gueltig);
  el.innerHTML = `<div class="card"><h2>Visa-Archiv</h2><div class="sub">${all.length} Visa gespeichert · ${Object.keys(D.abgerechnet).length} Einsätze abgerechnet · ${offen.length} Visa noch ohne Abrechnung · ${ung.length} ungültig</div>
  <label class="l">Suche (Personalnummer, Name der Leitung, Standort)</label><input id="q">
  <div class="scrollx" style="margin-top:10px"><table id="t"></table></div></div>
  <div class="card"><h2>Eingelesene Dateien</h2>${D.dateien.length ? `<div class="scrollx"><table><tr><th>Datei</th><th>Art</th><th>Einträge</th><th>Eingelesen</th></tr>${D.dateien.slice(-30).reverse().map(f => `<tr><td>${esc(f.name)}</td><td>${f.typ === 'stv' ? 'Stellvertretung' : 'Leitung'}</td><td>${f.n}</td><td>${fmtStamp(f.am)}</td></tr>`).join('')}</table></div>` : '<p class="sub">Noch keine.</p>'}</div>`;
  const draw = () => {
    const q = $('#q', el).value.trim().toLowerCase();
    const list = all.filter(v => !q || (v.persNr + ' ' + v.visiertVon + ' ' + standortName(v.standortNr)).toLowerCase().includes(q)).slice(0, 300);
    $('#t', el).innerHTML = `<tr><th>Datum</th><th>Pers.-Nr.</th><th>Standort</th><th>Funktion</th><th>Zeit</th><th>Visiert von</th><th>Status</th></tr>` + list.map(v => `<tr><td>${esc(fmtDateShort(v.datum) + v.datum.slice(0, 4))}</td><td>${esc(v.persNr)}</td><td>${esc(standortName(v.standortNr))}</td><td>${esc(v.funktion)}</td><td>${minToHHMM(v.von)}–${minToHHMM(v.bis)}</td><td>${esc(v.visiertVon)}${v.pinTyp === 'ferien' ? ' <span class="bd b-acc">Ferien-PIN</span>' : ''}<div class="sub">${NACHWEIS[v.nachweis || 'leitung']}</div></td>
      <td>${!v.gueltig ? `<span class="bd b-err">ungültig</span> <span class="sub">${esc(v.grund)}</span>` : v.storniert ? '<span class="bd b-err">storniert</span>' + (v.stornoCode ? ' <span class="sub">per Storno-Code</span>' : '') : D.abgerechnet[v.code] ? '<span class="bd b-gray">abgerechnet</span>' : '<span class="bd b-warn">noch nicht abgerechnet</span>'}${v.zeit && v.zeit.length ? ' <span class="sub">' + esc(v.zeit.join(' · ')) + '</span>' : ''}</td></tr>`).join('');
  };
  $('#q', el).oninput = draw; draw();
}

/* ---------- Sicherung ---------- */
function cleanBackup(d) {
  const keys = {};
  for (const [nr, list] of Object.entries(d.keys || {})) if (Array.isArray(list)) keys[nr] = list.filter(k => Number.isInteger(k.keyId) && /^[0-9A-Z]{26}$/.test(k.secret)).map(k => ({ keyId: k.keyId, secret: k.secret, erstellt: RX.stamp.test(k.erstellt) ? k.erstellt : '', gesperrtAb: RX.stamp.test(k.gesperrtAb) ? k.gesperrtAb : null }));
  const visa = {};
  for (const [id, v] of Object.entries(d.visa || {})) { const c = cleanVisa(v); if (c) visa[txt(id, 80)] = { ...c, gueltig: v.gueltig === true, grund: txt(v.grund, 100) || '', zeit: Array.isArray(v.zeit) ? v.zeit.map(x => txt(x, 120)).filter(Boolean) : [], quelle: txt(v.quelle, 120) || '', importiertAm: RX.stamp.test(v.importiertAm) ? v.importiertAm : '', gesperrt: v.gesperrt === true, stornoCode: v.stornoCode === true, nachweis: NACHWEIS[v.nachweis] ? v.nachweis : 'leitung' }; }
  const abgerechnet = {};
  for (const [c, x] of Object.entries(d.abgerechnet || {})) if (/^[0-9A-Z]{16}$/.test(c) && x) abgerechnet[c] = { am: RX.stamp.test(x.am) ? x.am : '', persNr: RX.pnr.test(x.persNr) ? x.persNr : '', datum: RX.date.test(x.datum) ? x.datum : '', stunden: typeof x.stunden === 'number' ? x.stunden : 0 };
  const dateien = (Array.isArray(d.dateien) ? d.dateien : []).map(f => ({ name: txt(f.name, 120) || '', typ: f.typ === 'stv' ? 'stv' : 'leitung', am: RX.stamp.test(f.am) ? f.am : '', n: Number.isInteger(f.n) ? f.n : 0 }));
  const stvKeys = (Array.isArray(d.stvKeys) ? d.stvKeys : []).filter(k => k && /^[0-9a-f]{8}$/.test(k.kid) && k.jwk && typeof k.jwk.d === 'string' && !k.demo).map(k => ({ kid: k.kid, jwk: k.jwk, erstellt: RX.stamp.test(k.erstellt) ? k.erstellt : '' }));
  const stornos = {};
  for (const s of Object.values(d.stornos || {})) if (s && (s.code === '' || (RX.b32.test(s.code) && s.code.length === 16)) && /^[0-9A-Z]{6}$/.test(s.sig)) stornos[s.sig] = { code: s.code, sig: s.sig, am: RX.stamp.test(s.am) ? s.am : '', erledigt: s.erledigt === true };
  return { modus: d.modus === 'beide' ? 'beide' : 'stv', keys, visa, abgerechnet, dateien, stamm: cleanStamm(d.stamm), stvKeys, stornos };
}
/* ---------- Zugänge: Links für die Geräte ---------- */
function tabZugaenge(el) {
  const url = f => new URL(f, location.href).href.split('#')[0].split('?')[0];
  const L = [
    ['stv', 'Stellvertretung', 'stv.html', 'Für das eigene Handy der Stellvertretung. Link per Mail oder Messenger schicken oder den QR-Code scannen lassen.'],
    ['leitung', 'Leitung (Betreuungshandy)', 'leitung.html', 'Auf dem Betreuungshandy öffnen, zum Home-Bildschirm hinzufügen und danach den Einrichtungs-QR-Code der Betreuung scannen (Tab «Standorte und Schlüssel»).'],
    ['admin', 'Administration', 'admin.html', 'Nur für den Büro-PC. Geschützt mit dem Zugangscode.']];
  el.innerHTML = `<div class="card"><h2>Links für die Geräte</h2>
  <p class="sub" style="margin-bottom:12px">Ein Gerät merkt sich den ersten Zugang, der darauf geöffnet wird, und öffnet danach nur noch diesen. Die Startseite leitet direkt dorthin weiter.</p>
  ${L.map(([k, t, f, d]) => `<div class="srow"><div style="min-width:0"><b>${t}</b><div class="sub">${esc(d)}</div><div class="mono" style="font-size:13px;word-break:break-all;margin-top:4px">${esc(url(f))}</div></div>
    <div class="btngroup" style="margin-top:0"><button class="small" data-cp="${k}">Link kopieren</button>${k !== 'admin' ? `<button class="small" data-qrl="${k}">QR-Code</button>` : ''}</div></div>`).join('')}
  <p class="note">Tipp: Nach dem Öffnen im Browser «Zum Home-Bildschirm» wählen. Dann startet das Symbol direkt im richtigen Zugang.</p>
  <p class="note">Testphase: Ein falsch eingerichtetes Gerät lässt sich mit dem Wechselcode umstellen, ohne dass Daten verloren gehen.</p></div>`;
  const by = k => L.find(x => x[0] === k);
  $$('[data-cp]', el).forEach(b => b.onclick = () => copyText(url(by(b.dataset.cp)[2])));
  $$('[data-qrl]', el).forEach(b => b.onclick = () => { const [, t, f] = by(b.dataset.qrl), u = url(f);
    sheet(`<h2>Zugang ${esc(t)}</h2><div class="card center"><div class="sub">Mit der Kamera des Handys scannen</div><div class="qrbox">${qrSVG(u)}</div><div class="mono" style="font-size:13px;word-break:break-all">${esc(u)}</div></div><button class="cl">Schliessen</button>`,
      (s, close) => { $('.cl', s).onclick = close; }); });
}

function tabSicherung(el) {
  el.innerHTML = `<div class="card"><h2>Sicherung</h2>
  <p>Die Prüfdatei speichert Schlüssel, Visa-Archiv und Abrechnungen nur in diesem Browser. Speichere regelmässig eine Sicherung, zum Beispiel nach jeder Abrechnung, und lege sie auf einem geschützten Laufwerk ab.</p>
  <div class="info" style="margin-top:12px">Die Sicherung enthält die Standort-Schlüssel und den Schlüssel zum Öffnen der StV-Dateien. Bitte wie ein Passwort behandeln.</div>
  <button class="pri" id="sv">Sicherung speichern</button>
  <label class="btn">Sicherung laden<input type="file" id="ld" accept=".json" hidden></label>
  <button class="danger" id="rs">Alles löschen (nur für Tests)</button></div>
  <div class="card"><h2>Zugangscode</h2><p class="sub">Die Administration sperrt sich nach 15 Minuten ohne Eingabe. Der Code lässt sich hier ändern.</p>
  <div class="btngroup"><button class="small" id="cc">Zugangscode ändern</button><button class="small" id="lk2">Jetzt sperren</button></div></div>`;
  $('#cc', el).onclick = () => window.admCodeAendern && window.admCodeAendern();
  $('#lk2', el).onclick = () => window.admSperren && window.admSperren();
  $('#sv', el).onclick = () => shareOrDownload('admin_sicherung_' + todayISO() + '.json', { typ: 'admin-sicherung', version: 1, gespeichertAm: nowLocalISO(), ...D });
  $('#ld', el).onchange = async ev => { try { const d = await readJSONFile(ev.target.files[0]); if (d.typ !== 'admin-sicherung') throw new Error('Das ist keine Admin-Sicherung.'); if (!confirm('Sicherung laden? Der aktuelle Stand in diesem Browser wird ersetzt.')) return; D = cleanBackup(d); persist(); evalAll(); toast('Sicherung geladen'); render(); } catch (e) { alert(e.message); } };
  $('#rs', el).onclick = () => { if (confirm('Wirklich alles löschen? Schlüssel, Archiv und Abrechnungen gehen verloren.') && confirm('Ganz sicher?')) { D = { keys: {}, visa: {}, abgerechnet: {}, dateien: [], stamm: { personen: {}, datei: '', am: '' }, stvKeys: [], stornos: {} }; ROWS = []; LOADMSG = []; persist(); render(); } };
}

render();
enableBottomBack();
