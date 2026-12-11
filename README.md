# Postdienst

Internes Post- und Logistiksystem mit zwei getrennten Oberflächen auf Basis von React, Vite und Firebase.

| Portal | Adresse | Zweck |
|---|---|---|
| Verwaltungsportal (Desktop) | `/admin/` | Sendungen anlegen, suchen, Status ändern, Dokumente laden, Logo hochladen |
| Zustellportal (Diensthandy) | `/zustellung/` | Sendung per Nummer oder QR laden, Empfang mit Unterschrift bestätigen |

Firebase-Dienste: Authentication (E-Mail/Passwort), Firestore, Storage, Hosting.

## Wichtige Hinweise vorab

- **VDA-994:** Die Packliste enthält alle geforderten Angaben (Artikel, Menge, Beschreibung, Gewicht, Maße, Absender, Empfänger). Ob das Layout dem tatsächlichen VDA-Standard entspricht, wurde **nicht geprüft**; die Vorlage wurde nicht vorgelegt und es wird keine Konformität behauptet. Das Layout steht in `src/shared/pdf.js` (`packlistPdf`) und lässt sich dort an die Original-Vorlage anpassen.
- Der Code wurde nur syntaktisch geprüft, aber noch **nicht** mit `npm run build` und echtem Firebase-Projekt getestet. Bitte nach der Einrichtung einmal alle Abläufe durchspielen.

> Die Firebase-Konfiguration für das Projekt `postdienst-f38a4` liegt bereits in `.env.production` und `.firebaserc`. Der Web-API-Key ist öffentlich vorgesehen; geschützt wird über Anmeldung und die Security Rules. Schritt 1.5 entfällt damit.

## 1. Firebase-Projekt einrichten

1. [console.firebase.google.com](https://console.firebase.google.com) → **Projekt hinzufügen**.
2. **Build → Authentication → Anmeldemethode:** „E-Mail/Passwort“ aktivieren.
3. **Build → Firestore Database → Datenbank erstellen** (Produktionsmodus, Region z. B. `eur3`).
4. **Build → Storage → Los geht’s** (Produktionsmodus, gleiche Region). Dafür ist der Blaze-Tarif nötig; bei geringer Nutzung bleibt er im kostenlosen Kontingent.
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

## 3. Regeln und Hosting veröffentlichen

```bash
npm install -g firebase-tools
firebase login
npm run build
firebase deploy
```

`firebase deploy` veröffentlicht `firestore.rules`, `storage.rules` und das Hosting (`dist/`). Beim ersten Deployment der Storage-Regeln fragt die Firebase CLI, ob Storage die Firestore-Rollen lesen darf (Cross-Service-Regeln); das mit **Ja** bestätigen, sonst scheitert jeder Storage-Zugriff.

Danach erreichbar unter `https://<projekt-id>.web.app/admin/` und `/zustellung/`.

## 4. Erste Schritte nach dem Start

1. Das Logo „AVDIJA IT & Digitalservice“ ist als Standard hinterlegt (`public/logo.png`) und wird im Zustellportal (ca. 8 % Deckkraft) und in allen PDFs verwendet. Optional: Verwaltungsportal → **Einstellungen** → eigenes Logo hochladen (überschreibt das Standard-Logo).
2. **Neue Sendung** anlegen. Pakete verlangen zuerst Inhalt, Gewicht und Maße; danach werden Etikett und Packliste als getrennte PDFs erzeugt und in Storage abgelegt.
3. Status auf **Versandbereit** setzen. Erst dann kann der Zusteller die Sendung bearbeiten.
4. Auf dem Diensthandy `/zustellung/` öffnen → Nummer eingeben oder QR scannen → Name erfassen → unterschreiben → **Zustellung abschließen**.

## Funktionsumfang

- Sendungsnummer `PD-JJJJ-NNNNNN`, fortlaufend und transaktionssicher
- QR-Code und Code-128-Barcode auf Etiketten, Packliste und Zustellnachweis
- Etiketten: Brief 100×60 mm, Paket 100×150 mm; Packliste A4 (separater Download)
- Status: Erstellt, In Bearbeitung, Versandbereit, Unterwegs, Zugestellt, Zustellung fehlgeschlagen, Storniert; jede Änderung mit Zeitstempel und Benutzer im Verlauf
- Unterschrift als transparentes PNG in `proofs/<id>/unterschrift.png`, Zustellnachweis als PDF in `proofs/<id>/zustellnachweis.pdf`; beide Pfade stehen in der Sendung
- Offline: Firestore nutzt einen lokalen Cache; PDFs, Unterschrift und Sendungsnummer-Vergabe benötigen Verbindung und melden das klar

## Sicherheit

- Alle Lese- und Schreibzugriffe erfordern Anmeldung und eine Rolle in `users/<uid>`.
- Zusteller dürfen Sendungen nur lesen und ausschließlich Status, Verlauf, Zustelldaten und Nachweis-Pfade ändern, und nur von `Versandbereit`/`Unterwegs`/`Zustellung fehlgeschlagen` aus.
- Unterschriften und Zustellnachweise sind nach dem Anlegen unveränderbar (kein Update/Delete in Storage).
- Es gibt keinen öffentlichen Zugriff auf Sendungsdaten. Die Web-Config in `.env` ist kein Geheimnis; geschützt wird über Regeln und Anmeldung.
- Hinweis: Die Rollenprüfung für den Statuswechsel erfolgt serverseitig in den Regeln, Feldinhalte (z. B. Zustellernamen) stammen aber vom Client.

## Projektstruktur

```
admin/index.html, zustellung/index.html   Einstiegsseiten
src/shared/    Firebase, Login, Sendungslogik, QR/Barcode, PDF-Erzeugung, Basis-CSS
src/admin/     Verwaltungsportal
src/zustell/   Zustellportal
firestore.rules, storage.rules, firebase.json
```

## Bewusst nicht enthalten

Keine Lager-, Touren- oder Inventarverwaltung und keine Statistiken.
