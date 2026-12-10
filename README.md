# StV-Erfassung · Testphase

Testversion für die Testphase im Büro (Schulergänzende Betreuung). Nur fiktive Testdaten verwenden. Alle Daten bleiben im Browser des jeweiligen Geräts, es gibt keinen Datenserver.

Start: https://sashimi82.github.io/stv-test/

## Zugänge (ab Testversion 6)

- Jeder Zugang hat einen eigenen Link: `stv.html`, `leitung.html`, `admin.html` (in der Administration unter «Zugänge», mit QR-Code).
- Ein Gerät merkt sich den ersten Zugang, der darauf geöffnet wird, und öffnet danach nur noch diesen. Die Startseite leitet direkt dorthin weiter.
- Testphase: Mit dem Wechselcode lässt sich ein Gerät umstellen oder als Testgerät für alle Rollen freischalten, ohne dass Daten verloren gehen.
- Die Administration ist mit einem Zugangscode geschützt (mind. 8 Zeichen). Ihre Daten liegen nur verschlüsselt im Browser (PBKDF2 + AES-GCM). Automatische Sperre nach 15 Minuten ohne Eingabe.
- Die Testversion speichert unter eigenen Namen (`stvT_…`), damit sie sich nicht mit der Demo-Version mischt.
