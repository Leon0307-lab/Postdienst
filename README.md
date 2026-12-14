# Postdienst

Internes Post- und Logistiksystem mit zwei getrennten Oberflächen auf Basis von React, Vite und Firebase.

| Portal | Adresse | Zweck |
|---|---|---|
| Verwaltungsportal (Desktop) | `/admin/` | Sendungen anlegen, suchen, Status ändern, Dokumente laden, Logo hochladen |
| Zustellportal (Diensthandy) | `/zustellung/` | Schicht, Pausen, Fahrzeug/km, Zustellen mit Unterschrift, Tagesliste, Vorfälle, Statistik |

Firebase-Dienste: Authentication (E-Mail/Passwort), Firestore, Hosting. **Storage wird nicht benötigt**, der kostenlose Spark-Tarif reicht.

## Wichtige Hinweise vorab

- **VDA-Etikett (VDA 4994):** Zusätzlich zu Etikett und Packliste wird für jedes Paket ein VDA-Etikett (A5 quer) nach dem vorgelegten Muster erzeugt (Download in den Sendungsdetails). Aufbau, Felder und Packstück-ID (`UN` + Lieferantennummer + 9-stellige Nummer, Barcode Code 128 mit Kennung `1J`) sind dem Muster nachempfunden; die 2D-Codes sind QR-Codes mit Klartext-Inhalt und **nicht** der DataMatrix-Code nach Norm. Eine Konformität wird nicht behauptet; gegen die offizielle VDA-4994-Vorgabe oder eine Kundenfreigabe prüfen.
- **Packliste (früherer Hinweis zu VDA-994):** Die Packliste enthält alle geforderten Angaben (Artikel, Menge, Beschreibung, Gewicht, Maße, Absender, Empfänger). Ob das Layout dem tatsächlichen VDA-Standard entspricht, wurde **nicht geprüft**; die Vorlage wurde nicht vorgelegt und es wird keine Konformität behauptet. Das Layout steht in `src/shared/pdf.js` (`packlistPdf`) und lässt sich dort an die Original-Vorlage anpassen.
- Der Code wurde nur syntaktisch geprüft, aber noch **nicht** mit `npm run build` und echtem Firebase-Projekt getestet. Bitte nach der Einrichtung einmal alle Abläufe durchspielen.

> Die Firebase-Konfiguration für das Projekt `postdienst-f38a4` liegt bereits in `.env.production` und `.firebaserc`. Der Web-API-Key ist öffentlich vorgesehen; geschützt wird über Anmeldung und die Security Rules. Schritt 1.5 entfällt damit.

## 1. Firebase-Projekt einrichten

1. [console.firebase.google.com](https://console.firebase.google.com) → **Projekt hinzufügen**.
2. **Build → Authentication → Anmeldemethode:** „E-Mail/Passwort“ aktivieren.
3. **Build → Firestore Database → Datenbank erstellen** (Produktionsmodus, Region z. B. `eur3`).
4. Storage wird nicht eingerichtet.
5. **Projekteinstellungen → Allgemein → Deine Apps → Web-App (`</>`)** hinzufügen und die Konfigurationswerte kopieren.
6. **Benutzer anlegen:** Authentication → Nutzer → „Nutzer hinzufügen“ (ein Verwalter, ein oder mehrere Zusteller). Jeweils die **UID** kopieren.
7. **Rollen vergeben:** Firestore → Sammlung `users` → Dokument mit der UID als Dokument-ID:

   | Feld | Typ | Wert |
   |---|---|---|
   | `role` | string | `admin` (Verwaltung) oder `zusteller` |
   | `name` | string | Anzeigename, erscheint im Verlauf und im Zustellnachweis |

   Rollen lassen sich absichtlich nicht aus der App heraus ändern (Regeln verbieten Schreiben auf `users`).

## 2. Lokal starten

```bash
git clone https://github.com/Leon0307-lab/Postdienst.git
cd Postdienst
cp .env.production .env     # gleiche Werte für `npm run dev` (Projekt postdienst-f38a4)
npm install
npm run dev
```

Verwaltung: http://localhost:5173/admin/ · Zustellung: http://localhost:5173/zustellung/

## 3a. Veröffentlichen über GitHub Pages (ohne Terminal)

1. GitHub → Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Ein Push auf `main` startet den Build automatisch (Reiter **Actions**). Danach erreichbar unter `https://leon0307-lab.github.io/Postdienst/admin/` und `…/zustellung/`.
3. Firebase Console → **Authentication → Einstellungen → Autorisierte Domains → Domain hinzufügen:** `leon0307-lab.github.io`.
4. Firebase Console → **Firestore → Regeln:** Inhalt von `firestore.rules` einfügen und **Veröffentlichen**.

## 3b. Alternativ: Hosting über Firebase CLI

```bash
npm install -g firebase-tools
firebase login
npm run build
firebase deploy
```

`firebase deploy` veröffentlicht `firestore.rules` und das Hosting (`dist/`).

Danach erreichbar unter `https://<projekt-id>.web.app/admin/` und `/zustellung/`.

## 4. Erste Schritte nach dem Start

1. Das Logo „AVDIJA IT & Digitalservice“ ist fest hinterlegt (`public/logo.png`) und wird im Zustellportal (ca. 8 % Deckkraft) und in allen PDFs verwendet. Zum Austauschen die Datei `public/logo.png` ersetzen und neu veröffentlichen.
2. **Neue Sendung** anlegen. Pakete verlangen zuerst Inhalt, Gewicht und Maße; Etikett und Packliste lassen sich danach in den Sendungsdetails als getrennte PDFs herunterladen.
3. Status auf **Versandbereit** setzen. Erst dann kann der Zusteller die Sendung bearbeiten.
4. Auf dem Diensthandy `/zustellung/` öffnen → Nummer eingeben oder QR scannen → Name erfassen → unterschreiben → **Zustellung abschließen**.

## Funktionsumfang

- Sendungsnummer `PD-JJJJ-NNNNNN`, fortlaufend und transaktionssicher
- QR-Code und Code-128-Barcode auf Etiketten, Packliste und Zustellnachweis
- Etiketten: Brief 100×60 mm, Paket 100×150 mm; Packliste A4 (separater Download)
- Status: Erstellt, In Bearbeitung, Versandbereit, Unterwegs, Zugestellt, Zustellung fehlgeschlagen, Storniert; jede Änderung mit Zeitstempel und Benutzer im Verlauf
- Unterschrift als transparentes PNG, direkt in der Sendung in Firestore gespeichert (Feld `signaturePng`); der Zustellnachweis wird daraus bei jedem Download frisch als PDF erzeugt. Es gibt keine archivierte PDF-Datei
- Offline: Firestore nutzt einen lokalen Cache; Sendungsnummer-Vergabe und Zustellungsabschluss benötigen Verbindung und melden das klar

## Sicherheit

- Alle Lese- und Schreibzugriffe erfordern Anmeldung und eine Rolle in `users/<uid>`.
- Zusteller dürfen Sendungen nur lesen und ausschließlich Status, Verlauf, Zustelldaten und Unterschrift ändern, und nur von `Versandbereit`/`Unterwegs`/`Zustellung fehlgeschlagen` aus.
- Es gibt keinen öffentlichen Zugriff auf Sendungsdaten. Die Web-Config in `.env` ist kein Geheimnis; geschützt wird über Regeln und Anmeldung.
- Hinweis: Die Rollenprüfung für den Statuswechsel erfolgt serverseitig in den Regeln, Feldinhalte (z. B. Zustellernamen) stammen aber vom Client.

## Projektstruktur

```
admin/index.html, zustellung/index.html   Einstiegsseiten
src/shared/    Firebase, Login, Sendungslogik, QR/Barcode, PDF-Erzeugung, Basis-CSS
src/admin/     Verwaltungsportal
src/zustell/   Zustellportal
firestore.rules, firebase.json
```

## Bewusst nicht enthalten

Keine Lager-, Touren- oder Inventarverwaltung und keine Statistiken.

## Zustellportal (Diensthandy)

Dunkles Design mit Navigation unten: **Schicht**, **Zustellen**, **Liste**, **Meldung**, **Statistik**.

- **Schicht:** Start mit Auswahl „Mit Fahrzeug“ (Fahrzeug/Kennzeichen und Kilometerstand) oder „Zu Fuß“. Laufende Arbeitszeit, Pause starten/beenden, Schicht beenden (Kilometerstand Ende, Notiz). Zustellen ist nur bei laufender Schicht ohne Pause möglich.
- **Schichtbericht (PDF):** Arbeitszeit, Pausen, Fahrzeug/km, alle Ereignisse; auf dem Handy bei beendeten Schichten und in der Verwaltung abrufbar.
- **Liste:** offene Sendungen (Status Versandbereit, Unterwegs, Fehlversuch) mit Suche; Antippen öffnet die Sendung. Darunter die heute erledigten.
- **Meldung:** Schaden, Empfänger nicht angetroffen, Adresse falsch, Zugang nicht möglich, Fahrzeugproblem, Sonstiges. Fotos sind ohne Storage nicht möglich.
- **Statistik:** zugestellt/fehlgeschlagen, Quote, Arbeitszeit, Pausen, Ø Zeit je Zustellung, Kilometer, Zustellungen pro Stunde.
- **Verwaltung → „Zusteller“:** wer ist im Dienst oder in Pause (live), Vorfälle (offen/erledigt) und die letzten 60 Schichten mit Bericht.

Alle Sendungen sind für alle Zusteller sichtbar; eine Zuweisung pro Zusteller gibt es nicht.

**Wichtig nach dem Update:** `firestore.rules` enthält neue Sammlungen (`shifts`, `incidents`). Den Inhalt der Datei in der Firebase Console unter Firestore → Regeln einfügen und **Veröffentlichen**, sonst funktionieren Schichten und Meldungen nicht.
