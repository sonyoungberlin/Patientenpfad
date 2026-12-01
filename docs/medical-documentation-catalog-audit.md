# Qualitätsinventar der zentralen medizinischen Katalogbibliothek

## Zweck und Prüfgrenze

Dieses Inventar dokumentiert den technischen Aufbau und die derzeitige Textprojektion jedes Moduls aus [`central-medical-documentation-v0.2.0.json`](../lib/medicalDocumentation/catalogs/central-medical-documentation-v0.2.0.json). Es bewertet keine medizinische Richtigkeit oder Vollständigkeit. Der Katalog und alle Module bleiben `not_reviewed`; die Übersicht ersetzt keine ärztliche Prüfung und bewirkt keine Produktivfreigabe.

Katalogversion **0.2.0** · **24 Kategorien** · **89 Module** · **811 Felder** einschließlich Wiederholungs-Unterfeldern · **1.583 explizite Antwortoptionen und Statuswerte** · **20 wiederholbare Gruppen** · **301 Felder mit Sichtbarkeits-/Pflichtbedingungen** · **14 anatomisch verknüpfte Lokalisationsfelder**.

Die Textausgabe nutzt in **6 Modulen** deklarative Satzkompositionen und in **15 Modulen** gebundene Wiederholungsgruppen; **18 Module** haben mindestens eine dieser Kompositionsarten. Die übrigen **71 Module** geben ihre ausgefüllten Felder über die vorhandenen, kompakten Feld-/Antwortregeln aus. Das ist innerhalb des begrenzten Projektziels ein bewusst akzeptierter technischer Stand, keine ärztliche Sprach- oder Inhaltsfreigabe. Anatomische SVG-Eingaben bearbeiten wiederholbare Felder für Körper-/Schmerzloci, Kopf/Hals, Thorax/Lunge, Wirbelsäule, große Gelenke, Pulse und neurologische Seitenbefunde; die Angaben zu Seite und Lokalisation werden gemeinsam gespeichert.

Feldtypen: Einfachauswahl: 297; Freitext (mehrzeilig): 280; Datum: 1; Uhrzeit: 2; Messwert/Zahl: 18; Mehrfachauswahl: 63; wiederholbare Gruppe: 20; Befundstatus: 42; Freitext: 88.

**Technische Strukturklassifikation** (Auswahlbreite und Feldtypen) ist heuristisch und sagt nichts über fachliche Angemessenheit aus. **Textausgabe** unterscheidet gebundene deklarative Komposition von generischen Feldlabel-/Antwortregeln. Die Katalogdatei bleibt die Quelle der Wahrheit.

## Schnellübersicht aller Module

| # | Modul | Hierarchie | Felder | Optionen/Zustände | Bedingungen | Wiederholbar | Ausgabe / Struktur |
|---:|---|---|---:|---:|---:|---|---|
| 1 | Allgemeine aktuelle Anamnese | Anamnese / Aktuelle Anamnese | 17 | 18 | 16 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 2 | Allgemeine Schmerzanamnese | Anamnese / Schmerzanamnese | 19 | 89 | 1 | pain-sites (max. 8) | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 3 | Kopfschmerzanamnese | Anamnese / Kopfschmerzanamnese | 27 | 65 | 1 | headache-episodes (max. 6) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 4 | Vegetative Anamnese | Anamnese / Vegetative Anamnese | 22 | 40 | 2 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 5 | Allgemeiner Untersuchungsbefund | Körperliche Untersuchung / Allgemeiner Untersuchungsbefund | 26 | 142 | 0 | nein | deklarative Satzkomposition; differenzierte Auswahlfelder |
| 6 | Vitalparameter und Körpermaße | Körperliche Untersuchung / Vitalparameter und Körpermaße | 24 | 23 | 1 | vital-readings (max. 12) | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 7 | Abdomenuntersuchung | Körperliche Untersuchung / Abdomenuntersuchung | 22 | 55 | 1 | abdomen-regions (max. 9) | Satzkomposition + gebundene Wiederholungsgruppe; differenzierte Auswahlfelder |
| 8 | Eigenanamnese und Vorerkrankungen | Anamnese / Weitere Anamnesen | 5 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 9 | Operationen und Krankenhausaufenthalte | Anamnese / Weitere Anamnesen | 4 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 10 | Medikamentenanamnese | Anamnese / Weitere Anamnesen | 10 | 3 | 1 | medication-history-items (max. 20) | generische Feld-/Antwortregeln; überwiegend Freitext |
| 11 | Allergien und Unverträglichkeiten | Anamnese / Weitere Anamnesen | 7 | 8 | 1 | allergy-history-items (max. 12) | generische Feld-/Antwortregeln; überwiegend Freitext |
| 12 | Impfstatus | Anamnese / Weitere Anamnesen | 4 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 13 | Reise- und Expositionsanamnese | Anamnese / Weitere Anamnesen | 6 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 14 | Familienanamnese | Anamnese / Weitere Anamnesen | 6 | 8 | 1 | family-history-items (max. 12) | generische Feld-/Antwortregeln; überwiegend Freitext |
| 15 | Sozialanamnese | Anamnese / Weitere Anamnesen | 5 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 16 | Berufsanamnese | Anamnese / Weitere Anamnesen | 5 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 17 | Genuss- und Suchtmittel | Anamnese / Weitere Anamnesen | 5 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 18 | Gynäkologische Anamnese | Anamnese / Weitere Anamnesen | 6 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 19 | Sexualanamnese | Anamnese / Weitere Anamnesen | 5 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 20 | Schwindel | Symptombezogene Anamnese / Neurologische Beschwerden | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 21 | Synkope | Symptombezogene Anamnese / Neurologische Beschwerden | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 22 | Thoraxschmerzen | Symptombezogene Anamnese / Herz und Atmung | 12 | 23 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 23 | Herzklopfen | Symptombezogene Anamnese / Herz und Atmung | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 24 | Atemnot | Symptombezogene Anamnese / Herz und Atmung | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 25 | Husten | Symptombezogene Anamnese / Herz und Atmung | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 26 | Bauchschmerzen | Symptombezogene Anamnese / Verdauung | 12 | 23 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 27 | Übelkeit und Erbrechen | Symptombezogene Anamnese / Verdauung | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 28 | Durchfall | Symptombezogene Anamnese / Verdauung | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 29 | Obstipation | Symptombezogene Anamnese / Verdauung | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 30 | Schluckbeschwerden | Symptombezogene Anamnese / Verdauung | 12 | 19 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 31 | Rückenschmerzen | Symptombezogene Anamnese / Bewegungsapparat | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 32 | Gelenkschmerzen | Symptombezogene Anamnese / Bewegungsapparat | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 33 | Muskelschmerzen | Symptombezogene Anamnese / Bewegungsapparat | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 34 | Fieber | Symptombezogene Anamnese / Allgemeine Beschwerden | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 35 | Müdigkeit und Erschöpfung | Symptombezogene Anamnese / Allgemeine Beschwerden | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 36 | Gewichtsveränderungen | Symptombezogene Anamnese / Allgemeine Beschwerden | 12 | 18 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 37 | Schlafstörungen | Symptombezogene Anamnese / Allgemeine Beschwerden | 12 | 20 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 38 | Ödeme / Schwellungen | Symptombezogene Anamnese / Allgemeine Beschwerden | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 39 | Hautveränderungen | Symptombezogene Anamnese / Haut, Urogenitales und Psyche | 12 | 22 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 40 | Miktionsbeschwerden | Symptombezogene Anamnese / Haut, Urogenitales und Psyche | 12 | 22 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 41 | Sensibilitätsstörungen | Symptombezogene Anamnese / Neurologische Beschwerden | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 42 | Sehstörungen | Symptombezogene Anamnese / Neurologische Beschwerden | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 43 | Hörstörungen | Symptombezogene Anamnese / Neurologische Beschwerden | 12 | 19 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 44 | Psychische Beschwerden | Symptombezogene Anamnese / Haut, Urogenitales und Psyche | 12 | 21 | 11 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 45 | Herz und Kreislauf | Körperliche Untersuchung / Herz und Atmung | 6 | 15 | 0 | nein | deklarative Satzkomposition; differenzierte Auswahlfelder |
| 46 | Thorax und Lunge | Körperliche Untersuchung / Herz und Atmung | 12 | 37 | 1 | thorax-lung-regional-findings (max. 20) | Satzkomposition + gebundene Wiederholungsgruppe; differenzierte Auswahlfelder |
| 47 | Leber und Milz | Körperliche Untersuchung / Organspezifische Untersuchung | 4 | 9 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 48 | Nierenlager | Körperliche Untersuchung / Organspezifische Untersuchung | 4 | 7 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 49 | Leistenregion | Körperliche Untersuchung / Organspezifische Untersuchung | 5 | 10 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 50 | Gefäßstatus und periphere Pulse | Körperliche Untersuchung / Gefäße und Durchblutung | 11 | 25 | 0 | vascular-pulse-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 51 | Ödemstatus | Körperliche Untersuchung / Gefäße und Durchblutung | 5 | 11 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 52 | Rektale Untersuchung | Körperliche Untersuchung / Organspezifische Untersuchung | 5 | 8 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 53 | Urogenitale Untersuchung | Körperliche Untersuchung / Organspezifische Untersuchung | 5 | 8 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 54 | Haut und Schleimhäute | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 6 | 14 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 55 | Kopf und Hals | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 10 | 28 | 0 | head-neck-anatomical-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 56 | Augen | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 7 | 14 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 57 | Ohren | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 5 | 7 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 58 | Nase | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 4 | 9 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 59 | Mund und Rachen | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 5 | 11 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 60 | Lymphknoten | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 4 | 10 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 61 | Schilddrüse | Körperliche Untersuchung / Kopf, Hals und Sinnesorgane | 4 | 9 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 62 | Halswirbelsäule | Körperliche Untersuchung / Bewegungsapparat | 11 | 27 | 0 | cervical-spine-exam-regional-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 63 | Brustwirbelsäule | Körperliche Untersuchung / Bewegungsapparat | 11 | 27 | 0 | thoracic-spine-exam-regional-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 64 | Lendenwirbelsäule | Körperliche Untersuchung / Bewegungsapparat | 11 | 27 | 0 | lumbar-spine-exam-regional-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 65 | Schulter | Körperliche Untersuchung / Bewegungsapparat | 13 | 36 | 0 | shoulder-exam-anatomical-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 66 | Ellenbogen | Körperliche Untersuchung / Bewegungsapparat | 13 | 35 | 0 | elbow-exam-anatomical-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 67 | Handgelenk und Hand | Körperliche Untersuchung / Bewegungsapparat | 13 | 36 | 0 | hand-wrist-exam-anatomical-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 68 | Hüfte | Körperliche Untersuchung / Bewegungsapparat | 13 | 36 | 0 | hip-exam-anatomical-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 69 | Knie | Körperliche Untersuchung / Bewegungsapparat | 13 | 36 | 0 | knee-exam-anatomical-findings (max. 20) | Satzkomposition + gebundene Wiederholungsgruppe; differenzierte Auswahlfelder |
| 70 | Sprunggelenk und Fuß | Körperliche Untersuchung / Bewegungsapparat | 13 | 37 | 0 | ankle-foot-exam-anatomical-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; differenzierte Auswahlfelder |
| 71 | Muskulatur | Körperliche Untersuchung / Bewegungsapparat | 3 | 7 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 72 | Beweglichkeit | Körperliche Untersuchung / Bewegungsapparat | 3 | 6 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 73 | Gelenkstabilität | Körperliche Untersuchung / Bewegungsapparat | 3 | 3 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 74 | Spezifische klinische Untersuchungstests | Körperliche Untersuchung / Bewegungsapparat | 4 | 4 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 75 | Bewusstsein | Körperliche Untersuchung / Neurologische Untersuchung | 2 | 5 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 76 | Orientierung | Körperliche Untersuchung / Neurologische Untersuchung | 2 | 4 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 77 | Sprache | Körperliche Untersuchung / Neurologische Untersuchung | 2 | 4 | 0 | nein | generische Feld-/Antwortregeln; gemischte Auswahl / Freitext |
| 78 | Hirnnerven | Körperliche Untersuchung / Neurologische Untersuchung | 3 | 4 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 79 | Pupillen, Augenmotorik und Gesichtsfeld | Körperliche Untersuchung / Neurologische Untersuchung | 4 | 8 | 0 | nein | deklarative Satzkomposition; differenzierte Auswahlfelder |
| 80 | Motorik, Muskelkraft und Muskeltonus | Körperliche Untersuchung / Neurologische Untersuchung | 5 | 6 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 81 | Sensibilität, Reflexe und Pyramidenbahnzeichen | Körperliche Untersuchung / Neurologische Untersuchung | 10 | 24 | 0 | neuro-lateral-findings (max. 20) | gebundene Wiederholungsgruppe + Feldregeln; gemischte Auswahl / Freitext |
| 82 | Koordination, Tremor, Gangbild und Meningismus | Körperliche Untersuchung / Neurologische Untersuchung | 5 | 12 | 0 | nein | generische Feld-/Antwortregeln; differenzierte Auswahlfelder |
| 83 | Psychischer Befund | Körperliche Untersuchung / Beurteilung und weiteres Vorgehen | 6 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 84 | Ärztliche Beurteilung | Körperliche Untersuchung / Beurteilung und weiteres Vorgehen | 3 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 85 | Ärztlich dokumentierte Verdachtsdiagnosen | Körperliche Untersuchung / Beurteilung und weiteres Vorgehen | 3 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 86 | Ärztliche Differenzialdiagnosen | Körperliche Untersuchung / Beurteilung und weiteres Vorgehen | 3 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 87 | Diagnostisches Vorgehen | Körperliche Untersuchung / Beurteilung und weiteres Vorgehen | 4 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 88 | Therapie und Beratung | Körperliche Untersuchung / Beurteilung und weiteres Vorgehen | 4 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |
| 89 | Verlaufskontrolle und weiteres Prozedere | Körperliche Untersuchung / Beurteilung und weiteres Vorgehen | 4 | 0 | 0 | nein | generische Feld-/Antwortregeln; überwiegend Freitext |

**Aktueller Textgenerierungsstand:** 6 Module besitzen eine modulweite Satzkomposition, 15 Module eine gebundene Wiederholungsgruppe; 18 Module nutzen mindestens eine dieser Kompositionsformen. Die verbleibenden 71 Module verfügen über keine modul- oder gruppenweite Komposition und verwenden Feld-Ausgaberegeln. Das ist eine technische Einordnung, keine medizinische Qualitätsfreigabe.

Die folgende ausführliche Feld-für-Feld-Liste stammt aus der Phase-4-Erhebung. Die aktuelle Tabelle oben ist aus Katalogversion 0.2.0 neu berechnet; die ausführlichen Feldlisten und qualitativen Einzelbewertungen darunter wurden noch nicht vollständig auf die neu hinzugefügten Wiederholungsgruppen und anatomischen Felder aktualisiert. Sie sind deshalb als Prüfhinweise, nicht als vollständiger aktueller Feldbestand zu lesen.

## Modul-für-Modul-Prüfung

Antwortoptionen und Statuswerte sind vollständig aus dem Katalog wiedergegeben. Bedingungen sind technische Deklarationen, keine validierten medizinischen Abhängigkeiten. Widerspruchshinweise beschreiben Grenzen der aktuellen technischen Validierung.

### Modul 1: Allgemeine aktuelle Anamnese (`current-history`)

**ID:** `current-history` · **Kategorie:** Anamnese / Aktuelle Anamnese · **Ausgabeslot:** 1 · **Felder:** 17 (Einfachauswahl: 3, Freitext (mehrzeilig): 10, Datum: 1, Uhrzeit: 1, Messwert/Zahl: 1, Mehrfachauswahl: 1) · **Optionen/Zustände:** 18 · **Bedingte Felder:** 16 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `current-symptom-status` — Aktuelle Beschwerden (**Einfachauswahl**); Optionen: Beschwerden angegeben (present); Beschwerden ausdrücklich verneint (absent)
- `current-chief-complaint` — Leitsymptom / Beratungsanlass (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-patient-account` — Beschwerden in den Worten des Patienten (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-onset-type` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); vom Patienten nicht sicher erinnerlich (unclear); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-onset-date` — Beginn am (**Datum**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-onset-time` — Beginn um (**Uhrzeit**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-duration` — Bisherige Dauer (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: kontinuierlich (continuous); intermittierend (intermittent); episodenweise (episodic); zunehmend (increasing); rückläufig (decreasing); unverändert (unchanged); schwankend (fluctuating); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-severity` — Subjektive Intensität (NRS) (**Messwert/Zahl**); Einheit: /10; Wertebereich: 0–10; sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-impact` — Auswirkung auf Alltag und Funktion (**Mehrfachauswahl**); Optionen: berufliche Tätigkeit (work); Alltagsaktivitäten (daily); Schlaf (sleep); Mobilität (mobility); Nahrungsaufnahme (eating); Selbstversorgung (selfcare); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-triggers` — Mögliche Auslöser (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-associated` — Begleitsymptome (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-relevant-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-previous-episodes` — Frühere vergleichbare Episoden (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-self-treatment` — Bisherige Selbstbehandlung / Maßnahmen (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-treatment-response` — Bisheriger Effekt der Maßnahmen (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"
- `current-patient-concern` — Anliegen / Erwartungen des Patienten (**Freitext (mehrzeilig)**); sichtbar wenn: Aktuelle Beschwerden equals "present"

**Bedingte Unterfragen:**
- `current-chief-complaint` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-patient-account` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-onset-type` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-onset-date` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-onset-time` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-duration` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-course` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-severity` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-impact` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-triggers` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-associated` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-relevant-negatives` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-previous-episodes` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-self-treatment` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-treatment-response` sichtbar, wenn: Aktuelle Beschwerden equals "present".
- `current-patient-concern` sichtbar, wenn: Aktuelle Beschwerden equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 2: Allgemeine Schmerzanamnese (`general-pain-history`)

**ID:** `general-pain-history` · **Kategorie:** Anamnese / Schmerzanamnese · **Ausgabeslot:** 1 · **Felder:** 19 (wiederholbare Gruppe: 1, Einfachauswahl: 5, Freitext (mehrzeilig): 6, Mehrfachauswahl: 6, Messwert/Zahl: 1) · **Optionen/Zustände:** 89 · **Bedingte Felder:** 1 · **Wiederholungsgruppen:** 1.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln repeatable, options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `pain-sites` — Schmerzlokalisation (**wiederholbare Gruppe**)
  - Bis 8 Einträge; Add-Label „Eintrag hinzufügen“; Ausgabeart: Feldliste.
  - `pain-location` — Lokalisation (**Einfachauswahl**); Optionen: Kopf (head); Gesicht (face); Hals / Nacken (neck); Schulter (shoulder); Thorax (chest); Rücken (back); Abdomen (abdomen); Flanke (flank); Becken (pelvis); Arm (arm); Ellenbogen (elbow); Handgelenk / Hand (wrist-hand); Hüfte (hip); Oberschenkel (thigh); Knie (knee); Unterschenkel (lower-leg); Sprunggelenk / Fuß (ankle-foot); mehrere Lokalisationen (multiple); andere Lokalisation (other)
  - `pain-side` — Seite (**Einfachauswahl**); Optionen: links (left); rechts (right); beidseits (bilateral); mittig (midline); nicht näher seitenspezifiziert (unspecified)
  - `pain-location-detail` — Anatomische Präzisierung (**Freitext (mehrzeilig)**)
  - `pain-quality` — Schmerzqualität (**Mehrfachauswahl**); Optionen: stechend (sharp); dumpf (dull); brennend (burning); drückend (pressing); einschießend (stabbing); pulsierend (throbbing); kolikartig (colicky); krampfartig (cramping); reißend (tearing); ziehend (drawing); kribbelnd (tingling); andersartig (other)
  - `pain-intensity` — Schmerzintensität (NRS) (**Messwert/Zahl**); Einheit: /10; Wertebereich: 0–10
  - `pain-frequency` — Auftreten (**Einfachauswahl**); Optionen: kontinuierlich (continuous); intermittierend (intermittent); anfallsartig / episodisch (episodic); einmalig (single); rezidivierend (recurrent)
  - `pain-onset` — Beginn / zeitlicher Bezug (**Freitext (mehrzeilig)**)
  - `pain-duration` — Dauer einer Episode / Gesamtdauer (**Freitext (mehrzeilig)**)
  - `pain-course` — Verlauf seit Beginn (**Einfachauswahl**); Optionen: zunehmend (increasing); rückläufig (decreasing); unverändert (unchanged); schwankend (fluctuating); wiederkehrend (recurrent); nicht sicher beurteilbar (unclear)
  - `pain-radiation` — Ausstrahlung und Richtung (**Freitext (mehrzeilig)**)
  - `pain-triggers` — Mögliche Auslöser (**Mehrfachauswahl**); Optionen: Bewegung (movement); Belastung (load); Ruhe (rest); Atmung (breathing); Husten (cough); Nahrungsaufnahme (food); Körperlage (posture); Berührung (touch); Stress (stress); andere Auslöser (other)
  - `pain-worse` — Verstärkende Faktoren (**Mehrfachauswahl**); Optionen: Bewegung (movement); Belastung (load); Atmung (breathing); Husten / Pressen (cough); Nahrungsaufnahme (food); bestimmte Körperlage (posture); Berührung (touch); nachts (night); andere Faktoren (other)
  - `pain-relief-status` — Lindernde Faktoren erhoben (**Einfachauswahl**); Optionen: Lindernde Faktoren angegeben (reported); Keine lindernden Faktoren angegeben (none)
  - `pain-relief` — Lindernde Faktoren (**Mehrfachauswahl**); Optionen: Ruhe (rest); Lagerungswechsel (position); Bewegung (movement); Kühlung (cooling); Wärme (warmth); Medikamente (medication); Nahrungsaufnahme (food); andere Maßnahmen (other); sichtbar wenn: Lindernde Faktoren erhoben equals "reported"
  - `pain-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Übelkeit (nausea); Erbrechen (vomiting); Schwitzen (sweating); Schwindel (dizziness); Schwäche (weakness); Sensibilitätsveränderung (sensory); Fieber (fever); andere Begleitsymptome (other)
  - `pain-impact` — Funktionelle Auswirkung (**Mehrfachauswahl**); Optionen: Schlaf (sleep); Arbeit (work); Mobilität (mobility); Alltag (daily); Selbstversorgung (selfcare)
  - `pain-treatment` — Bisherige Maßnahmen und Wirkung (**Freitext (mehrzeilig)**)
  - `pain-note` — Individuelle Ergänzung (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- `pain-relief` sichtbar, wenn: Lindernde Faktoren erhoben equals "reported".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Wiederholbare Gruppe(n) vorhanden. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 3: Kopfschmerzanamnese (`headache-history`)

**ID:** `headache-history` · **Kategorie:** Anamnese / Kopfschmerzanamnese · **Ausgabeslot:** 1 · **Felder:** 27 (wiederholbare Gruppe: 1, Einfachauswahl: 6, Mehrfachauswahl: 4, Messwert/Zahl: 1, Freitext (mehrzeilig): 7, Befundstatus: 8) · **Optionen/Zustände:** 113 · **Bedingte Felder:** 1 · **Wiederholungsgruppen:** 1.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** gebundene deklarative Satzvorlage(n): `headache-episodes` „{{locationphrase}}[[?qualityphrase]], {{qualityphrase}}[[/qualityphrase]] Kopfschmerzen[[?intensity]], NRS {{intensity}}/10[[/intensity]][[?duration]], Dauer {{duration}}[[/duration]][[?frequency]], Häufigkeit {{frequency}}[[/frequency]][[?onset]], Beginn {{onset}}[[/onset]][[?course]], Verlauf {{course}}[[/course]][[?triggers]], Auslöser/Verstärker: {{triggers}}[[/triggers]][[?relief]], Linderung durch {{relief}}[[/relief]][[?associated]], begleitet von {{associated}}[[/associated]][[?aura]], Aura {{aura}}[[/aura]][[?auradetail]] ({{auradetail}})[[/auradetail]][[?activity]], Aktivität: {{activity}}[[/activity]][[?medication]], Akutmedikation/Wirkung: {{medication}}[[/medication]][[?medicationdays]], Einnahmetage: {{medicationdays}}[[/medicationdays]][[?fever]], Fieber {{fever}}[[/fever]][[?neurologic]], neurologische Symptome {{neurologic}}[[/neurologic]][[?consciousness]], Bewusstseinsveränderung {{consciousness}}[[/consciousness]][[?trauma]], Kopftrauma {{trauma}}[[/trauma]][[?exertion]], Belastungsbezug {{exertion}}[[/exertion]][[?postural]], Lageabhängigkeit {{postural}}[[/postural]][[?eye]], okuläre Beschwerden {{eye}}[[/eye]][[?patternchange]], Musteränderung {{patternchange}}[[/patternchange]][[?other]], {{other}}[[/other]].“; übrige Regeln: repeatable, options, value, findingState.

**Felder und Antwortoptionen:**
- `headache-episodes` — Kopfschmerzepisode (**wiederholbare Gruppe**)
  - Bis 6 Einträge; Add-Label „Eintrag hinzufügen“; Ausgabeart: komponiert.
  - `headache-location` — Lokalisation (**Einfachauswahl**); Optionen: frontal (frontal); temporal (temporal); okzipital (occipital); parietal (parietal); periorbital (orbital); fazial (facial); diffus (diffuse); zervikal / okzipital (neck); andere Lokalisation (other)
  - `headache-side` — Seite (**Einfachauswahl**); Optionen: links (left); rechts (right); beidseits (bilateral); seitenwechselnd (alternating); mittig (midline); nicht näher seitenspezifiziert (unspecified)
  - `headache-quality` — Schmerzcharakter (**Mehrfachauswahl**); Optionen: pulsierend (pulsating); pochend (throbbing); drückend (pressing); beengend (tightening); stechend (stabbing); bohrend (boring); brennend (burning); dumpf (dull); andersartig (other)
  - `headache-intensity` — Schmerzintensität (NRS) (**Messwert/Zahl**); Einheit: /10; Wertebereich: 0–10
  - `headache-duration` — Dauer einer Episode (**Freitext (mehrzeilig)**)
  - `headache-frequency` — Häufigkeit / Kopfschmerztage (**Freitext (mehrzeilig)**)
  - `headache-onset` — Beginn / erster Auftretenszeitpunkt (**Freitext (mehrzeilig)**)
  - `headache-onset-speed` — Geschwindigkeit des Beginns (**Einfachauswahl**); Optionen: plötzlich (sudden); allmählich (gradual); nicht sicher erinnerlich (unclear)
  - `headache-course` — Verlauf (**Einfachauswahl**); Optionen: episodisch (episodic); kontinuierlich (continuous); intermittierend (intermittent); zunehmend (increasing); rückläufig (decreasing); unverändert (unchanged); Veränderung des bisherigen Musters (pattern-change)
  - `headache-triggers` — Mögliche Auslöser / Verstärker (**Mehrfachauswahl**); Optionen: körperliche Aktivität (activity); Husten / Pressen (cough); Körperlage (posture); Schlafmangel / Schlafänderung (sleep); Stress (stress); zeitlicher Bezug zur Menstruation (menstruation); Nahrungsaufnahme / Auslassen einer Mahlzeit (food); Licht (light); andere Auslöser (other)
  - `headache-relief` — Lindernde Faktoren (**Mehrfachauswahl**); Optionen: Ruhe (rest); Rückzug in einen dunklen Raum (darkness); Schlaf (sleep); Medikamente (medication); Kühlung (cooling); andere Maßnahmen (other)
  - `headache-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Übelkeit (nausea); Erbrechen (vomiting); Lichtempfindlichkeit (photophobia); Lärmempfindlichkeit (phonophobia); Geruchsempfindlichkeit (osmophobia); Tränenfluss (lacrimation); nasale Symptome (nasal); Unruhe (restlessness); andere Begleitsymptome (other); keine Begleitsymptome angegeben (none); exklusiv: none
  - `headache-aura` — Aura / fokale Vorbotensymptome (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
  - `headache-aura-detail` — Art, Beginn und Dauer der Vorbotensymptome (**Freitext (mehrzeilig)**); sichtbar wenn: Aura / fokale Vorbotensymptome equals "present"
  - `headache-activity-effect` — Auswirkung auf Aktivität (**Einfachauswahl**); Optionen: durch Alltagsaktivität verstärkt (worse); führt zu Vermeidung von Alltagsaktivität (avoidance); Unruhe während der Attacke (restlessness); keine Verstärkung durch Alltagsaktivität angegeben (no-effect)
  - `headache-medication` — Eingenommene Akutmedikation und Wirkung (**Freitext (mehrzeilig)**)
  - `headache-medication-days` — Einnahmetage / Häufigkeit der Akutmedikation (**Freitext (mehrzeilig)**)
  - `headache-fever` — Begleitendes Fieber (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-neurologic` — Neu aufgetretene neurologische Symptome (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-consciousness` — Bewusstseins- oder kognitive Veränderung (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-trauma` — Kürzliches Kopftrauma (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-exertion` — Auslösung durch körperliche Belastung, Husten oder Pressen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-postural` — Lageabhängigkeit (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-eye` — Akute okuläre Beschwerden (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-pattern-change` — Deutliche Änderung des bisherigen Kopfschmerzmusters (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `headache-other` — Weitere Angaben / individuelle Ergänzung (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- `headache-aura-detail` sichtbar, wenn: Aura / fokale Vorbotensymptome equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Gruppen: `headache-associated` (none). Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Wiederholbare Gruppe(n) vorhanden. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 4: Vegetative Anamnese (`vegetative-history`)

**ID:** `vegetative-history` · **Kategorie:** Anamnese / Vegetative Anamnese · **Ausgabeslot:** 1 · **Felder:** 22 (Einfachauswahl: 7, Messwert/Zahl: 1, Freitext (mehrzeilig): 4, Befundstatus: 9, Mehrfachauswahl: 1) · **Optionen/Zustände:** 94 · **Bedingte Felder:** 2 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value, findingState. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `veg-appetite` — Appetit (**Einfachauswahl**); Optionen: unverändert (unchanged); vermindert (reduced); gesteigert (increased); fehlend (absent); wechselnd (variable)
- `veg-thirst` — Durstgefühl (**Einfachauswahl**); Optionen: unverändert (unchanged); gesteigert (increased); vermindert (reduced); fehlend (absent)
- `veg-weight-direction` — Gewichtsveränderung (**Einfachauswahl**); Optionen: keine Veränderung angegeben (stable); Abnahme (loss); Zunahme (gain); nicht sicher beurteilbar (unclear)
- `veg-weight-amount` — Gewichtsveränderung (**Messwert/Zahl**); Einheit: kg; Wertebereich: 0.1–300; sichtbar wenn: Gewichtsveränderung notEquals "stable"
- `veg-weight-period` — Zeitraum der Gewichtsveränderung (**Freitext (mehrzeilig)**); sichtbar wenn: Gewichtsveränderung notEquals "stable"
- `veg-fever` — Fieber (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-chills` — Schüttelfrost (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-sweats` — Vermehrtes Schwitzen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-night-sweats` — Nächtliches Schwitzen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-sleep` — Schlaf (**Einfachauswahl**); Optionen: keine Beschwerden angegeben (unremarkable); Einschlafstörung (difficulty-falling); Durchschlafstörung (difficulty-staying); frühmorgendliches Erwachen (early-waking); nicht erholsamer Schlaf (nonrestorative); erhöhtes Schlafbedürfnis (increased); andere Schlafbeschwerden (other)
- `veg-sleep-detail` — Schlafdauer / zeitliche Einordnung (**Freitext (mehrzeilig)**)
- `veg-energy` — Energie / Leistungsfähigkeit (**Einfachauswahl**); Optionen: unverändert (unchanged); vermindert (reduced); schwankend (fluctuating); gesteigert (increased)
- `veg-nausea` — Übelkeit (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-vomiting` — Erbrechen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-bowel-pain` — Bauchschmerzen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-bowel-frequency` — Stuhlgang / Frequenz (**Einfachauswahl**); Optionen: gewohnte Frequenz (usual); häufiger als üblich (increased); seltener als üblich (reduced); wechselnd (variable); nicht näher erhoben (not-assessed)
- `veg-stool-features` — Stuhlveränderungen (**Mehrfachauswahl**); Optionen: weich / dünnflüssig (loose); hart (hard); Blutbeimengung angegeben (blood); Schleimbeimengung angegeben (mucus); Farbveränderung angegeben (color); andere Veränderung (other)
- `veg-urination` — Miktion (**Einfachauswahl**); Optionen: unverändert (unchanged); häufiger (frequency-increased); seltener (frequency-reduced); nächtliches Wasserlassen (nocturia); andere Veränderung (other)
- `veg-urinary-pain` — Schmerzen beim Wasserlassen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-urinary-blood` — Sichtbare Blutbeimengung im Urin (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `veg-fluid-intake` — Trinkmenge / Besonderheiten (**Freitext (mehrzeilig)**)
- `veg-other` — Weitere vegetative Angaben (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- `veg-weight-amount` sichtbar, wenn: Gewichtsveränderung notEquals "stable".
- `veg-weight-period` sichtbar, wenn: Gewichtsveränderung notEquals "stable".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 5: Allgemeiner Untersuchungsbefund (`general-examination`)

**ID:** `general-examination` · **Kategorie:** Körperliche Untersuchung / Allgemeiner Untersuchungsbefund · **Ausgabeslot:** 2 · **Felder:** 26 (Einfachauswahl: 12, Befundstatus: 13, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 142 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, findingState, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `exam-general-condition` — Allgemeinzustand (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); unauffällig (normal); gut (good); leicht reduziert (slightly-reduced); reduziert (reduced); deutlich reduziert (markedly-reduced)
- `exam-nutrition` — Ernährungszustand (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); regelrecht (normal); untergewichtig (underweight); übergewichtig (overweight); adipös (obesity); kachektisch (cachectic)
- `exam-care` — Pflegezustand (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-consciousness` — Bewusstsein (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); wach (awake); somnolent (somnolent); soporös (soporose); komatös (comatose)
- `exam-orientation` — Orientierung (Gesamtbeurteilung) (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); zu allen Qualitäten orientiert (oriented); teilweise desorientiert (partly-disoriented); desorientiert (disoriented)
- `exam-cooperation` — Kontakt / Kooperation (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-hydration` — Hydratationszustand (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-skin` — Haut (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-mucosa` — Schleimhäute (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-head` — Kopf (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-neck` — Hals / Nacken (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-eyes` — Augen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-ears` — Ohren (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-nose` — Nase (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-mouth` — Mund und Rachen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-lymph` — Lymphknoten (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-thyroid` — Schilddrüse (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `exam-findings` — Freitextbefund / Konkretisierung auffälliger Befunde (**Freitext (mehrzeilig)**)
- `exam-orientation-time` — Orientierung zeitlich (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); orientiert (oriented); nicht orientiert (not-oriented)
- `exam-orientation-place` — Orientierung örtlich (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); orientiert (oriented); nicht orientiert (not-oriented)
- `exam-orientation-situation` — Orientierung situativ (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); orientiert (oriented); nicht orientiert (not-oriented)
- `exam-orientation-person` — Orientierung zur Person (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); orientiert (oriented); nicht orientiert (not-oriented)
- `exam-skin-color` — Hautkolorit (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); alters-/konstitutionsentsprechend (usual); blass (pale); zyanotisch (cyanotic); ikterisch (jaundiced); gerötet (flushed)
- `exam-skin-turgor` — Hautturgor (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); regelrecht (normal); vermindert (reduced); gespannt (tense)
- `exam-skin-lesions` — Hautveränderungen (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); keine sichtbaren Veränderungen (none-seen); Exanthem (rash); Wunde (wound); Hämatom (bruise); sonstige Veränderung (other)
- `exam-mucosa-moisture` — Schleimhautfeuchtigkeit (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); feucht (moist); trocken (dry); blass (pale)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 6: Vitalparameter und Körpermaße (`vital-measurements`)

**ID:** `vital-measurements` · **Kategorie:** Körperliche Untersuchung / Vitalparameter und Körpermaße · **Ausgabeslot:** 2 · **Felder:** 24 (wiederholbare Gruppe: 1, Uhrzeit: 1, Messwert/Zahl: 14, Einfachauswahl: 6, Freitext: 1, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 23 · **Bedingte Felder:** 1 · **Wiederholungsgruppen:** 1.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln repeatable, value, options. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `vital-readings` — Vitalmessung (**wiederholbare Gruppe**)
  - Bis 12 Einträge; Add-Label „Eintrag hinzufügen“; Ausgabeart: Feldliste.
  - `vital-time` — Messzeit (**Uhrzeit**)
  - `vital-systolic` — Systolischer Blutdruck (**Messwert/Zahl**); Einheit: mmHg; Wertebereich: 40–300
  - `vital-diastolic` — Diastolischer Blutdruck (**Messwert/Zahl**); Einheit: mmHg; Wertebereich: 20–200
  - `vital-pulse` — Pulsfrequenz (**Messwert/Zahl**); Einheit: /min; Wertebereich: 20–250
  - `vital-rhythm` — Pulsrhythmus (**Einfachauswahl**); Optionen: regelmäßig (regular); unregelmäßig (irregular)
  - `vital-respiratory` — Atemfrequenz (**Messwert/Zahl**); Einheit: /min; Wertebereich: 1–100
  - `vital-temperature` — Körpertemperatur (**Messwert/Zahl**); Einheit: °C; Wertebereich: 25–45
  - `vital-temp-site` — Messort Körpertemperatur (**Einfachauswahl**); Optionen: oral (oral); axillär (axillary); tympanal (tympanic); rektal (rectal); Stirn (forehead); anderer Messort (other)
  - `vital-spo2` — Sauerstoffsättigung (**Messwert/Zahl**); Einheit: %; Wertebereich: 0–100
  - `vital-oxygen` — Sauerstoffgabe (**Messwert/Zahl**); Einheit: L/min; Wertebereich: 0–100
  - `vital-bp-position` — Körperposition (**Einfachauswahl**); Optionen: sitzend (sitting); liegend (lying); stehend (standing); andere Position (other)
  - `vital-bp-arm` — Arm (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (both)
  - `vital-cuff-size` — Manschettengröße (**Einfachauswahl**); Optionen: klein (small); Standard (standard); groß (large); andere Größe (other); nicht dokumentiert (not-recorded)
  - `vital-oxygen-status` — Sauerstoffbedingungen (**Einfachauswahl**); Optionen: Raumluft (room-air); unter zusätzlicher Sauerstoffgabe (supplemental); nicht dokumentiert (not-recorded)
  - `vital-oxygen-device` — Sauerstoffsystem / Applikation (**Freitext**); sichtbar wenn: Sauerstoffbedingungen equals "supplemental"
- `body-height` — Körpergröße (**Messwert/Zahl**); Einheit: cm; Wertebereich: 30–250
- `body-weight` — Körpergewicht (**Messwert/Zahl**); Einheit: kg; Wertebereich: 1–500
- `body-bmi` — Body-Mass-Index (BMI) (**Messwert/Zahl**); Einheit: kg/m²; Wertebereich: 1–100
- `body-waist` — Taillenumfang (**Messwert/Zahl**); Einheit: cm; Wertebereich: 10–250
- `body-hip` — Hüftumfang (**Messwert/Zahl**); Einheit: cm; Wertebereich: 10–250
- `body-head` — Kopfumfang (**Messwert/Zahl**); Einheit: cm; Wertebereich: 10–100
- `body-pain` — Schmerzintensität (NRS) (**Messwert/Zahl**); Einheit: /10; Wertebereich: 0–10
- `vitals-note` — Messbedingungen / individuelle Ergänzung (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- `vital-oxygen-device` sichtbar, wenn: Sauerstoffbedingungen equals "supplemental".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Wiederholbare Gruppe(n) vorhanden. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 7: Abdomenuntersuchung (`abdomen-examination`)

**ID:** `abdomen-examination` · **Kategorie:** Körperliche Untersuchung / Abdomenuntersuchung · **Ausgabeslot:** 3 · **Felder:** 22 (Einfachauswahl: 6, Befundstatus: 12, wiederholbare Gruppe: 1, Freitext (mehrzeilig): 3) · **Optionen/Zustände:** 109 · **Bedingte Felder:** 1 · **Wiederholungsgruppen:** 1.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, findingState, repeatable, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `abdomen-shape` — Inspektion: Abdomenform (**Einfachauswahl**); Optionen: flach (flat); gerundet (rounded); gebläht (distended); eingezogen (scaphoid); asymmetrisch (asymmetric); anders (other)
- `abdomen-skin` — Haut / sichtbare Veränderungen der Bauchdecke (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `abdomen-scars` — Operationsnarben / Hautläsionen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `abdomen-bowel-sounds` — Darmgeräusche (Auskultation) (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); regelrecht (regular); vermindert (reduced); gesteigert (increased); fehlend (absent)
- `abdomen-bruits` — Strömungsgeräusche (Auskultation) (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); keine auskultiert (none-heard); Strömungsgeräusch auskultiert (bruit-heard)
- `abdomen-percussion` — Perkussionsbefund (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable); sonor / tympanitisch (resonant); gedämpft (dull); hypersonor (hyperresonant); regional unterschiedlich (mixed)
- `abdomen-regions` — Abdominalregion (**wiederholbare Gruppe**)
  - Bis 9 Einträge; Add-Label „Eintrag hinzufügen“; Ausgabeart: Feldliste.
  - `abd-region` — Region (**Einfachauswahl**); Optionen: rechter Oberbauch (ruq); Epigastrium (epigastrium); linker Oberbauch (luq); rechte Flanke (right-flank); periumbilikal (umbilical); linke Flanke (left-flank); rechter Unterbauch (rlq); suprapubisch (suprapubic); linker Unterbauch (llq); diffus (diffuse); andere Region (other)
  - `abd-tenderness` — Druckschmerz (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `abd-tenderness-quality` — Qualität des Druckschmerzes (**Einfachauswahl**); Optionen: oberflächlich (superficial); tief (deep); umschrieben (localized); diffus (diffuse); sichtbar wenn: Druckschmerz equals "abnormal"
  - `abd-guarding` — Abwehrspannung (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `abd-rebound` — Loslassschmerz (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
  - `abd-palpation-note` — Weitere Palpationsangaben (**Freitext (mehrzeilig)**)
- `abd-mass` — Palpable Raumforderung (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `abd-liver` — Leberpalpation (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `abd-spleen` — Milzpalpation (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `abd-ascites` — Asziteszeichen (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `abd-hernia` — Hernien / Bruchpforten (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `abd-kidney` — Nierenlagerklopfschmerz (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal); nicht nachweisbar (negative)
- `abd-bladder` — Suprapubischer Befund (**Befundstatus**); Optionen: nicht erhoben (not_collected); nicht untersucht (not_examined); nicht beurteilbar (not_assessable); unauffällig (normal); auffällig (abnormal)
- `abd-exam-tolerance` — Untersuchbarkeit / Untersuchungstoleranz (**Freitext (mehrzeilig)**)
- `abd-additional` — Weitere Befunde / gezielte Negativbefunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- `abd-tenderness-quality` sichtbar, wenn: Druckschmerz equals "abnormal".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Wiederholbare Gruppe(n) vorhanden. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 8: Eigenanamnese und Vorerkrankungen (`past-medical-history`)

**ID:** `past-medical-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 5 (Freitext (mehrzeilig): 5) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `past-medical-history-1` — Bekannte Erkrankungen / Diagnosen (**Freitext (mehrzeilig)**)
- `past-medical-history-2` — Chronische Erkrankungen und Verlauf (**Freitext (mehrzeilig)**)
- `past-medical-history-3` — Frühere Krankenhausaufenthalte (**Freitext (mehrzeilig)**)
- `past-medical-history-4` — Quelle der Angaben (**Freitext (mehrzeilig)**)
- `past-medical-history-5` — Weitere relevante Angaben (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 9: Operationen und Krankenhausaufenthalte (`surgical-history`)

**ID:** `surgical-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 4 (Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `surgical-history-1` — Eingriffe (Art, Ort, Zeitraum) (**Freitext (mehrzeilig)**)
- `surgical-history-2` — Verlauf / Komplikationen laut Angabe (**Freitext (mehrzeilig)**)
- `surgical-history-3` — Aufenthalte und Behandlungsort (**Freitext (mehrzeilig)**)
- `surgical-history-4` — Nachbehandlung / Folgen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 10: Medikamentenanamnese (`medication-history`)

**ID:** `medication-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 10 (Einfachauswahl: 1, wiederholbare Gruppe: 1, Freitext: 7, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 3 · **Bedingte Felder:** 1 · **Wiederholungsgruppen:** 1.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, repeatable, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `medication-history-status` — Medikamentenanamnese (**Einfachauswahl**); Optionen: Medikamente angegeben (known); keine regelmäßigen Medikamente angegeben (none); nicht erhoben / unklar (unknown)
- `medication-history-items` — Angegebene Medikamente (**wiederholbare Gruppe**); sichtbar wenn: Medikamentenanamnese equals "known"
  - Bis 20 Einträge; Add-Label „Medikament hinzufügen“; Ausgabeart: Feldliste.
  - `medication-item-name` — Arzneimittelname (**Freitext**)
  - `medication-item-strength` — Stärke / Darreichungsform (**Freitext**)
  - `medication-item-dose` — Dosis (**Freitext**)
  - `medication-item-frequency` — Einnahmehäufigkeit (**Freitext**)
  - `medication-item-route` — Einnahmeweg (**Freitext**)
  - `medication-item-purpose` — Angegebener Einnahmegrund (**Freitext**)
  - `medication-item-adherence` — Einnahme laut Patient / Adhärenz (**Freitext**)
- `medication-history-changes` — Änderungen / letzte Einnahme (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- `medication-history-items` sichtbar, wenn: Medikamentenanamnese equals "known".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Wiederholbare Gruppe(n) vorhanden. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 11: Allergien und Unverträglichkeiten (`allergy-history`)

**ID:** `allergy-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 7 (Einfachauswahl: 2, wiederholbare Gruppe: 1, Freitext: 2, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 8 · **Bedingte Felder:** 1 · **Wiederholungsgruppen:** 1.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, repeatable, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `allergy-history-status` — Allergiestatus (**Einfachauswahl**); Optionen: angegeben (reported); keine bekannt angegeben (none); nicht erhoben (not-asked); unklar (uncertain)
- `allergy-history-items` — Angegebene Allergien / Unverträglichkeiten (**wiederholbare Gruppe**); sichtbar wenn: Allergiestatus equals "reported"
  - Bis 12 Einträge; Add-Label „Angabe hinzufügen“; Ausgabeart: Feldliste.
  - `allergy-item-trigger` — Auslöser / Substanz (**Freitext**)
  - `allergy-item-reaction` — Reaktion laut Angabe (**Freitext (mehrzeilig)**)
  - `allergy-item-timing` — Zeitpunkt / Latenz (**Freitext**)
  - `allergy-item-severity` — Beschriebene Ausprägung (**Einfachauswahl**); Optionen: leicht (mild); mittel (moderate); schwer (severe); nicht bekannt (unknown)
- `allergy-history-source` — Quelle / Testung laut Vorbefund (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- `allergy-history-items` sichtbar, wenn: Allergiestatus equals "reported".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Wiederholbare Gruppe(n) vorhanden. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 12: Impfstatus (`immunization-history`)

**ID:** `immunization-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 4 (Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `immunization-history-1` — Erhobener Impfstatus (**Freitext (mehrzeilig)**)
- `immunization-history-2` — Impfungen / Impfstoffe und Zeiträume (**Freitext (mehrzeilig)**)
- `immunization-history-3` — Verträglichkeit / Reaktion laut Angabe (**Freitext (mehrzeilig)**)
- `immunization-history-4` — Informationsquelle (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 13: Reise- und Expositionsanamnese (`travel-history`)

**ID:** `travel-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 6 (Freitext (mehrzeilig): 6) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `travel-history-1` — Reiseziel / durchreiste Regionen (**Freitext (mehrzeilig)**)
- `travel-history-2` — Reisezeitraum (**Freitext (mehrzeilig)**)
- `travel-history-3` — Reisezweck / Aufenthaltsart (**Freitext (mehrzeilig)**)
- `travel-history-4` — Besondere Expositionen / Aktivitäten (**Freitext (mehrzeilig)**)
- `travel-history-5` — Impfungen / Prophylaxe laut Angabe (**Freitext (mehrzeilig)**)
- `travel-history-6` — Beschwerden während oder nach der Reise (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 14: Familienanamnese (`family-history`)

**ID:** `family-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 6 (Einfachauswahl: 2, wiederholbare Gruppe: 1, Freitext: 3) · **Optionen/Zustände:** 8 · **Bedingte Felder:** 1 · **Wiederholungsgruppen:** 1.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, repeatable, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `family-history-status` — Familienanamnese (**Einfachauswahl**); Optionen: relevante Angaben erhoben (reported); keine relevanten Angaben berichtet (none); nicht erhoben (not-asked)
- `family-history-items` — Familienanamnestische Angaben (**wiederholbare Gruppe**); sichtbar wenn: Familienanamnese equals "reported"
  - Bis 12 Einträge; Add-Label „Angabe hinzufügen“; Ausgabeart: Feldliste.
  - `family-relative` — Verwandtschaftsgrad (**Einfachauswahl**); Optionen: Elternteil (parent); Geschwister (sibling); Kind (child); Großelternteil (grandparent); andere Verwandtschaft (other)
  - `family-condition` — Erkrankung / Befund (**Freitext**)
  - `family-age` — Alter bei Erkrankungsbeginn (**Freitext**)
  - `family-course` — Verlauf / Status (**Freitext**)

**Bedingte Unterfragen:**
- `family-history-items` sichtbar, wenn: Familienanamnese equals "reported".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Wiederholbare Gruppe(n) vorhanden. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 15: Sozialanamnese (`social-history`)

**ID:** `social-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 5 (Freitext (mehrzeilig): 5) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `social-history-1` — Wohn- und Lebenssituation (**Freitext (mehrzeilig)**)
- `social-history-2` — Unterstützung / Betreuung (**Freitext (mehrzeilig)**)
- `social-history-3` — Selbstständigkeit im Alltag (**Freitext (mehrzeilig)**)
- `social-history-4` — Mobilität / Hilfsmittel (**Freitext (mehrzeilig)**)
- `social-history-5` — Soziale Belastungen / Ressourcen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 16: Berufsanamnese (`occupational-history`)

**ID:** `occupational-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 5 (Freitext (mehrzeilig): 5) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `occupational-history-1` — Beruf / Tätigkeit (**Freitext (mehrzeilig)**)
- `occupational-history-2` — Aktuelle berufliche Situation (**Freitext (mehrzeilig)**)
- `occupational-history-3` — Berufliche Expositionen / Belastungen (**Freitext (mehrzeilig)**)
- `occupational-history-4` — Arbeitszeit / Schichtarbeit (**Freitext (mehrzeilig)**)
- `occupational-history-5` — Auswirkung der Beschwerden auf Arbeit (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 17: Genuss- und Suchtmittel (`substance-history`)

**ID:** `substance-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 5 (Freitext (mehrzeilig): 5) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `substance-history-1` — Tabak / Nikotin (Art, Menge, Dauer, aktueller Status) (**Freitext (mehrzeilig)**)
- `substance-history-2` — Alkohol (Art, Menge, Häufigkeit, Zeitraum) (**Freitext (mehrzeilig)**)
- `substance-history-3` — Cannabis (Muster / Zeitraum laut Angabe) (**Freitext (mehrzeilig)**)
- `substance-history-4` — Weitere Substanzen / nicht verordnete Mittel (**Freitext (mehrzeilig)**)
- `substance-history-5` — Frühere Nutzung / Beendigungsversuche (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 18: Gynäkologische Anamnese (`gynecological-history`)

**ID:** `gynecological-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 6 (Freitext (mehrzeilig): 6) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `gynecological-history-1` — Menstruationszyklus / Blutungsmuster (**Freitext (mehrzeilig)**)
- `gynecological-history-2` — Letzte Menstruation / Zeitraum (**Freitext (mehrzeilig)**)
- `gynecological-history-3` — Schwangerschaftsstatus laut Angabe (**Freitext (mehrzeilig)**)
- `gynecological-history-4` — Schwangerschaften / Geburten laut Anamnese (**Freitext (mehrzeilig)**)
- `gynecological-history-5` — Kontrazeption / hormonelle Medikation (**Freitext (mehrzeilig)**)
- `gynecological-history-6` — Gynäkologische Beschwerden / Eingriffe (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 19: Sexualanamnese (`sexual-history`)

**ID:** `sexual-history` · **Kategorie:** Anamnese / Weitere Anamnesen · **Ausgabeslot:** 1 · **Felder:** 5 (Freitext (mehrzeilig): 5) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `sexual-history-1` — Erhebung / keine Angabe gewünscht (**Freitext (mehrzeilig)**)
- `sexual-history-2` — Vom Patienten benannte Beschwerden / Anliegen (**Freitext (mehrzeilig)**)
- `sexual-history-3` — Relevante Exposition / Schutzmaßnahmen laut Angabe (**Freitext (mehrzeilig)**)
- `sexual-history-4` — Für die Behandlung relevante Partnerangaben (**Freitext (mehrzeilig)**)
- `sexual-history-5` — Vertraulichkeit / Gesprächsrahmen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 20: Schwindel (`dizziness`)

**ID:** `dizziness` · **Kategorie:** Symptombezogene Anamnese / Neurologische Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `dizziness-status` — Schwindel (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `dizziness-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Schwindel equals "present"
- `dizziness-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Schwindel equals "present"
- `dizziness-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Schwindel equals "present"
- `dizziness-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Schwindel equals "present"
- `dizziness-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Drehgefühl (q1); Schwankschwindel (q2); Benommenheit (q3); Lageabhängigkeit (q4); sichtbar wenn: Schwindel equals "present"
- `dizziness-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Schwindel equals "present"
- `dizziness-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Schwindel equals "present"
- `dizziness-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Übelkeit (a1); Gangunsicherheit (a2); Hörsymptom (a3); Kopfschmerz (a4); sichtbar wenn: Schwindel equals "present"
- `dizziness-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Schwindel equals "present"
- `dizziness-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Schwindel equals "present"
- `dizziness-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Schwindel equals "present"

**Bedingte Unterfragen:**
- `dizziness-onset` sichtbar, wenn: Schwindel equals "present".
- `dizziness-time` sichtbar, wenn: Schwindel equals "present".
- `dizziness-duration` sichtbar, wenn: Schwindel equals "present".
- `dizziness-course` sichtbar, wenn: Schwindel equals "present".
- `dizziness-quality` sichtbar, wenn: Schwindel equals "present".
- `dizziness-intensity` sichtbar, wenn: Schwindel equals "present".
- `dizziness-factors` sichtbar, wenn: Schwindel equals "present".
- `dizziness-associated` sichtbar, wenn: Schwindel equals "present".
- `dizziness-negatives` sichtbar, wenn: Schwindel equals "present".
- `dizziness-impact` sichtbar, wenn: Schwindel equals "present".
- `dizziness-notes` sichtbar, wenn: Schwindel equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 21: Synkope (`syncope`)

**ID:** `syncope` · **Kategorie:** Symptombezogene Anamnese / Neurologische Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `syncope-status` — Synkope (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `syncope-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Synkope equals "present"
- `syncope-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Synkope equals "present"
- `syncope-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Synkope equals "present"
- `syncope-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Synkope equals "present"
- `syncope-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: kurze Bewusstlosigkeit (q1); Beinahe-Synkope (q2); Lagewechselbezug (q3); Belastungsbezug (q4); sichtbar wenn: Synkope equals "present"
- `syncope-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Synkope equals "present"
- `syncope-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Synkope equals "present"
- `syncope-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Herzklopfen (a1); Brustschmerz (a2); Verletzung (a3); Verwirrtheit danach (a4); sichtbar wenn: Synkope equals "present"
- `syncope-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Synkope equals "present"
- `syncope-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Synkope equals "present"
- `syncope-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Synkope equals "present"

**Bedingte Unterfragen:**
- `syncope-onset` sichtbar, wenn: Synkope equals "present".
- `syncope-time` sichtbar, wenn: Synkope equals "present".
- `syncope-duration` sichtbar, wenn: Synkope equals "present".
- `syncope-course` sichtbar, wenn: Synkope equals "present".
- `syncope-quality` sichtbar, wenn: Synkope equals "present".
- `syncope-intensity` sichtbar, wenn: Synkope equals "present".
- `syncope-factors` sichtbar, wenn: Synkope equals "present".
- `syncope-associated` sichtbar, wenn: Synkope equals "present".
- `syncope-negatives` sichtbar, wenn: Synkope equals "present".
- `syncope-impact` sichtbar, wenn: Synkope equals "present".
- `syncope-notes` sichtbar, wenn: Synkope equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 22: Thoraxschmerzen (`chest-pain`)

**ID:** `chest-pain` · **Kategorie:** Symptombezogene Anamnese / Herz und Atmung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 23 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `chest-pain-status` — Thoraxschmerzen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `chest-pain-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Druck (q1); Engegefühl (q2); stechend (q3); brennend (q4); atemabhängig (q5); belastungsabhängig (q6); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Ausstrahlung (a1); Atemnot (a2); Übelkeit (a3); Schweiß (a4); Herzklopfen (a5); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Thoraxschmerzen equals "present"
- `chest-pain-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Thoraxschmerzen equals "present"

**Bedingte Unterfragen:**
- `chest-pain-onset` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-time` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-duration` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-course` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-quality` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-intensity` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-factors` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-associated` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-negatives` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-impact` sichtbar, wenn: Thoraxschmerzen equals "present".
- `chest-pain-notes` sichtbar, wenn: Thoraxschmerzen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 23: Herzklopfen (`palpitations`)

**ID:** `palpitations` · **Kategorie:** Symptombezogene Anamnese / Herz und Atmung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `palpitations-status` — Herzklopfen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `palpitations-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: schneller Puls (q1); unregelmäßiger Puls (q2); starkes Herzklopfen (q3); Herzstolpern (q4); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Atemnot (a1); Schwindel (a2); Brustbeschwerden (a3); Schwäche (a4); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Herzklopfen equals "present"
- `palpitations-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Herzklopfen equals "present"

**Bedingte Unterfragen:**
- `palpitations-onset` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-time` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-duration` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-course` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-quality` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-intensity` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-factors` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-associated` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-negatives` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-impact` sichtbar, wenn: Herzklopfen equals "present".
- `palpitations-notes` sichtbar, wenn: Herzklopfen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 24: Atemnot (`breathlessness`)

**ID:** `breathlessness` · **Kategorie:** Symptombezogene Anamnese / Herz und Atmung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `breathlessness-status` — Atemnot (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `breathlessness-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Atemnot equals "present"
- `breathlessness-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Atemnot equals "present"
- `breathlessness-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Atemnot equals "present"
- `breathlessness-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Atemnot equals "present"
- `breathlessness-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: bei Belastung (q1); in Ruhe (q2); lageabhängig (q3); anfallsartig (q4); nächtlich (q5); sichtbar wenn: Atemnot equals "present"
- `breathlessness-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Atemnot equals "present"
- `breathlessness-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Atemnot equals "present"
- `breathlessness-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Husten (a1); Brustschmerz (a2); Herzklopfen (a3); Schwellung (a4); sichtbar wenn: Atemnot equals "present"
- `breathlessness-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Atemnot equals "present"
- `breathlessness-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Atemnot equals "present"
- `breathlessness-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Atemnot equals "present"

**Bedingte Unterfragen:**
- `breathlessness-onset` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-time` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-duration` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-course` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-quality` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-intensity` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-factors` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-associated` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-negatives` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-impact` sichtbar, wenn: Atemnot equals "present".
- `breathlessness-notes` sichtbar, wenn: Atemnot equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 25: Husten (`cough`)

**ID:** `cough` · **Kategorie:** Symptombezogene Anamnese / Herz und Atmung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `cough-status` — Husten (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `cough-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Husten equals "present"
- `cough-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Husten equals "present"
- `cough-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Husten equals "present"
- `cough-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Husten equals "present"
- `cough-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: trocken (q1); mit Auswurf (q2); anfallsartig (q3); nächtlich (q4); belastungsabhängig (q5); sichtbar wenn: Husten equals "present"
- `cough-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Husten equals "present"
- `cough-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Husten equals "present"
- `cough-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Atemnot (a1); Brustschmerz (a2); Fieber (a3); Heiserkeit (a4); sichtbar wenn: Husten equals "present"
- `cough-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Husten equals "present"
- `cough-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Husten equals "present"
- `cough-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Husten equals "present"

**Bedingte Unterfragen:**
- `cough-onset` sichtbar, wenn: Husten equals "present".
- `cough-time` sichtbar, wenn: Husten equals "present".
- `cough-duration` sichtbar, wenn: Husten equals "present".
- `cough-course` sichtbar, wenn: Husten equals "present".
- `cough-quality` sichtbar, wenn: Husten equals "present".
- `cough-intensity` sichtbar, wenn: Husten equals "present".
- `cough-factors` sichtbar, wenn: Husten equals "present".
- `cough-associated` sichtbar, wenn: Husten equals "present".
- `cough-negatives` sichtbar, wenn: Husten equals "present".
- `cough-impact` sichtbar, wenn: Husten equals "present".
- `cough-notes` sichtbar, wenn: Husten equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 26: Bauchschmerzen (`abdominal-pain`)

**ID:** `abdominal-pain` · **Kategorie:** Symptombezogene Anamnese / Verdauung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 23 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `abdominal-pain-status` — Bauchschmerzen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `abdominal-pain-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: krampfartig (q1); kolikartig (q2); brennend (q3); stechend (q4); dumpf (q5); Druckgefühl (q6); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Übelkeit (a1); Erbrechen (a2); Stuhlveränderung (a3); Fieber (a4); Appetitveränderung (a5); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Bauchschmerzen equals "present"
- `abdominal-pain-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Bauchschmerzen equals "present"

**Bedingte Unterfragen:**
- `abdominal-pain-onset` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-time` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-duration` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-course` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-quality` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-intensity` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-factors` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-associated` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-negatives` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-impact` sichtbar, wenn: Bauchschmerzen equals "present".
- `abdominal-pain-notes` sichtbar, wenn: Bauchschmerzen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 27: Übelkeit und Erbrechen (`nausea-vomiting`)

**ID:** `nausea-vomiting` · **Kategorie:** Symptombezogene Anamnese / Verdauung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `nausea-vomiting-status` — Übelkeit und Erbrechen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `nausea-vomiting-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Übelkeit (q1); Erbrechen (q2); Würgen (q3); nüchtern (q4); nach Nahrungsaufnahme (q5); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Bauchschmerz (a1); Durchfall (a2); Fieber (a3); Flüssigkeitsaufnahme (a4); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Übelkeit und Erbrechen equals "present"
- `nausea-vomiting-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Übelkeit und Erbrechen equals "present"

**Bedingte Unterfragen:**
- `nausea-vomiting-onset` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-time` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-duration` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-course` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-quality` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-intensity` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-factors` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-associated` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-negatives` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-impact` sichtbar, wenn: Übelkeit und Erbrechen equals "present".
- `nausea-vomiting-notes` sichtbar, wenn: Übelkeit und Erbrechen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 28: Durchfall (`diarrhea`)

**ID:** `diarrhea` · **Kategorie:** Symptombezogene Anamnese / Verdauung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `diarrhea-status` — Durchfall (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `diarrhea-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Durchfall equals "present"
- `diarrhea-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Durchfall equals "present"
- `diarrhea-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Durchfall equals "present"
- `diarrhea-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Durchfall equals "present"
- `diarrhea-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: wässrig (q1); breiig (q2); häufig (q3); nächtlich (q4); Blutbeimengung laut Angabe (q5); sichtbar wenn: Durchfall equals "present"
- `diarrhea-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Durchfall equals "present"
- `diarrhea-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Durchfall equals "present"
- `diarrhea-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Bauchschmerz (a1); Fieber (a2); Übelkeit (a3); Gewichtsveränderung (a4); sichtbar wenn: Durchfall equals "present"
- `diarrhea-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Durchfall equals "present"
- `diarrhea-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Durchfall equals "present"
- `diarrhea-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Durchfall equals "present"

**Bedingte Unterfragen:**
- `diarrhea-onset` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-time` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-duration` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-course` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-quality` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-intensity` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-factors` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-associated` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-negatives` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-impact` sichtbar, wenn: Durchfall equals "present".
- `diarrhea-notes` sichtbar, wenn: Durchfall equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 29: Obstipation (`constipation`)

**ID:** `constipation` · **Kategorie:** Symptombezogene Anamnese / Verdauung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `constipation-status` — Obstipation (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `constipation-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Obstipation equals "present"
- `constipation-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Obstipation equals "present"
- `constipation-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Obstipation equals "present"
- `constipation-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Obstipation equals "present"
- `constipation-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: seltener Stuhlgang (q1); harter Stuhl (q2); Pressen (q3); unvollständige Entleerung (q4); sichtbar wenn: Obstipation equals "present"
- `constipation-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Obstipation equals "present"
- `constipation-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Obstipation equals "present"
- `constipation-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Bauchschmerz (a1); Blähungen (a2); Übelkeit (a3); Blutbeimengung laut Angabe (a4); sichtbar wenn: Obstipation equals "present"
- `constipation-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Obstipation equals "present"
- `constipation-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Obstipation equals "present"
- `constipation-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Obstipation equals "present"

**Bedingte Unterfragen:**
- `constipation-onset` sichtbar, wenn: Obstipation equals "present".
- `constipation-time` sichtbar, wenn: Obstipation equals "present".
- `constipation-duration` sichtbar, wenn: Obstipation equals "present".
- `constipation-course` sichtbar, wenn: Obstipation equals "present".
- `constipation-quality` sichtbar, wenn: Obstipation equals "present".
- `constipation-intensity` sichtbar, wenn: Obstipation equals "present".
- `constipation-factors` sichtbar, wenn: Obstipation equals "present".
- `constipation-associated` sichtbar, wenn: Obstipation equals "present".
- `constipation-negatives` sichtbar, wenn: Obstipation equals "present".
- `constipation-impact` sichtbar, wenn: Obstipation equals "present".
- `constipation-notes` sichtbar, wenn: Obstipation equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 30: Schluckbeschwerden (`dysphagia`)

**ID:** `dysphagia` · **Kategorie:** Symptombezogene Anamnese / Verdauung · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 19 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `dysphagia-status` — Schluckbeschwerden (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `dysphagia-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: bei festen Speisen (q1); bei Flüssigkeiten (q2); Schmerzen beim Schlucken (q3); Steckenbleibgefühl (q4); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Husten beim Schlucken (a1); Gewichtsveränderung (a2); Stimmveränderung (a3); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Schluckbeschwerden equals "present"
- `dysphagia-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Schluckbeschwerden equals "present"

**Bedingte Unterfragen:**
- `dysphagia-onset` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-time` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-duration` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-course` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-quality` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-intensity` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-factors` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-associated` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-negatives` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-impact` sichtbar, wenn: Schluckbeschwerden equals "present".
- `dysphagia-notes` sichtbar, wenn: Schluckbeschwerden equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 31: Rückenschmerzen (`back-pain`)

**ID:** `back-pain` · **Kategorie:** Symptombezogene Anamnese / Bewegungsapparat · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `back-pain-status` — Rückenschmerzen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `back-pain-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: dumpf (q1); stechend (q2); bewegungsabhängig (q3); belastungsabhängig (q4); Morgensteifigkeit (q5); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Ausstrahlung (a1); Taubheit (a2); Kraftminderung (a3); Blasen-/Darmbeschwerden laut Angabe (a4); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Rückenschmerzen equals "present"
- `back-pain-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Rückenschmerzen equals "present"

**Bedingte Unterfragen:**
- `back-pain-onset` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-time` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-duration` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-course` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-quality` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-intensity` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-factors` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-associated` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-negatives` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-impact` sichtbar, wenn: Rückenschmerzen equals "present".
- `back-pain-notes` sichtbar, wenn: Rückenschmerzen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 32: Gelenkschmerzen (`joint-pain`)

**ID:** `joint-pain` · **Kategorie:** Symptombezogene Anamnese / Bewegungsapparat · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `joint-pain-status` — Gelenkschmerzen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `joint-pain-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: belastungsabhängig (q1); bewegungsabhängig (q2); Ruhebeschwerden (q3); Morgensteifigkeit (q4); Schwellung laut Angabe (q5); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Rötung (a1); Überwärmung (a2); Bewegungseinschränkung (a3); Fieber (a4); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Gelenkschmerzen equals "present"
- `joint-pain-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Gelenkschmerzen equals "present"

**Bedingte Unterfragen:**
- `joint-pain-onset` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-time` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-duration` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-course` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-quality` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-intensity` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-factors` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-associated` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-negatives` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-impact` sichtbar, wenn: Gelenkschmerzen equals "present".
- `joint-pain-notes` sichtbar, wenn: Gelenkschmerzen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 33: Muskelschmerzen (`muscle-pain`)

**ID:** `muscle-pain` · **Kategorie:** Symptombezogene Anamnese / Bewegungsapparat · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `muscle-pain-status` — Muskelschmerzen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `muscle-pain-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: diffus (q1); lokalisiert (q2); belastungsabhängig (q3); krampfartig (q4); Druckschmerz (q5); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Kraftminderung (a1); Krämpfe (a2); Fieber (a3); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Muskelschmerzen equals "present"
- `muscle-pain-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Muskelschmerzen equals "present"

**Bedingte Unterfragen:**
- `muscle-pain-onset` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-time` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-duration` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-course` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-quality` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-intensity` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-factors` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-associated` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-negatives` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-impact` sichtbar, wenn: Muskelschmerzen equals "present".
- `muscle-pain-notes` sichtbar, wenn: Muskelschmerzen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 34: Fieber (`fever`)

**ID:** `fever` · **Kategorie:** Symptombezogene Anamnese / Allgemeine Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `fever-status` — Fieber (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `fever-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Fieber equals "present"
- `fever-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Fieber equals "present"
- `fever-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Fieber equals "present"
- `fever-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Fieber equals "present"
- `fever-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: gemessene Temperatur (q1); Fiebergefühl (q2); wiederkehrend (q3); Frösteln (q4); sichtbar wenn: Fieber equals "present"
- `fever-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Fieber equals "present"
- `fever-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Fieber equals "present"
- `fever-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Schüttelfrost (a1); Husten (a2); Hautveränderung (a3); Schmerzen (a4); sichtbar wenn: Fieber equals "present"
- `fever-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Fieber equals "present"
- `fever-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Fieber equals "present"
- `fever-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Fieber equals "present"

**Bedingte Unterfragen:**
- `fever-onset` sichtbar, wenn: Fieber equals "present".
- `fever-time` sichtbar, wenn: Fieber equals "present".
- `fever-duration` sichtbar, wenn: Fieber equals "present".
- `fever-course` sichtbar, wenn: Fieber equals "present".
- `fever-quality` sichtbar, wenn: Fieber equals "present".
- `fever-intensity` sichtbar, wenn: Fieber equals "present".
- `fever-factors` sichtbar, wenn: Fieber equals "present".
- `fever-associated` sichtbar, wenn: Fieber equals "present".
- `fever-negatives` sichtbar, wenn: Fieber equals "present".
- `fever-impact` sichtbar, wenn: Fieber equals "present".
- `fever-notes` sichtbar, wenn: Fieber equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 35: Müdigkeit und Erschöpfung (`fatigue`)

**ID:** `fatigue` · **Kategorie:** Symptombezogene Anamnese / Allgemeine Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `fatigue-status` — Müdigkeit und Erschöpfung (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `fatigue-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Tagesmüdigkeit (q1); verminderte Belastbarkeit (q2); Schwächegefühl (q3); Antriebsminderung (q4); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Schlafstörung (a1); Atemnot (a2); Schwindel (a3); Stimmungssymptom (a4); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"
- `fatigue-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Müdigkeit und Erschöpfung equals "present"

**Bedingte Unterfragen:**
- `fatigue-onset` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-time` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-duration` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-course` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-quality` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-intensity` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-factors` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-associated` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-negatives` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-impact` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".
- `fatigue-notes` sichtbar, wenn: Müdigkeit und Erschöpfung equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 36: Gewichtsveränderungen (`weight-change`)

**ID:** `weight-change` · **Kategorie:** Symptombezogene Anamnese / Allgemeine Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 18 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `weight-change-status` — Gewichtsveränderungen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `weight-change-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: ungewollte Zunahme (q1); ungewollte Abnahme (q2); gewollte Veränderung (q3); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Appetitveränderung (a1); Ödeme (a2); Begleitbeschwerden (a3); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Gewichtsveränderungen equals "present"
- `weight-change-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Gewichtsveränderungen equals "present"

**Bedingte Unterfragen:**
- `weight-change-onset` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-time` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-duration` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-course` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-quality` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-intensity` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-factors` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-associated` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-negatives` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-impact` sichtbar, wenn: Gewichtsveränderungen equals "present".
- `weight-change-notes` sichtbar, wenn: Gewichtsveränderungen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 37: Schlafstörungen (`sleep-disorder`)

**ID:** `sleep-disorder` · **Kategorie:** Symptombezogene Anamnese / Allgemeine Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 20 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `sleep-disorder-status` — Schlafstörungen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `sleep-disorder-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Einschlafstörung (q1); Durchschlafstörung (q2); frühes Erwachen (q3); nicht erholsam (q4); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Tagesmüdigkeit (a1); Schmerzen (a2); Atembeschwerden (a3); Belastung (a4); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Schlafstörungen equals "present"
- `sleep-disorder-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Schlafstörungen equals "present"

**Bedingte Unterfragen:**
- `sleep-disorder-onset` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-time` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-duration` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-course` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-quality` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-intensity` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-factors` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-associated` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-negatives` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-impact` sichtbar, wenn: Schlafstörungen equals "present".
- `sleep-disorder-notes` sichtbar, wenn: Schlafstörungen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 38: Ödeme / Schwellungen (`edema-symptoms`)

**ID:** `edema-symptoms` · **Kategorie:** Symptombezogene Anamnese / Allgemeine Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `edema-symptoms-status` — Ödeme / Schwellungen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `edema-symptoms-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: einseitig (q1); beidseitig (q2); tagesabhängig (q3); zunehmend (q4); plötzlich bemerkt (q5); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Atemnot (a1); Schmerz (a2); Rötung (a3); Gewichtsveränderung (a4); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Ödeme / Schwellungen equals "present"
- `edema-symptoms-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Ödeme / Schwellungen equals "present"

**Bedingte Unterfragen:**
- `edema-symptoms-onset` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-time` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-duration` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-course` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-quality` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-intensity` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-factors` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-associated` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-negatives` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-impact` sichtbar, wenn: Ödeme / Schwellungen equals "present".
- `edema-symptoms-notes` sichtbar, wenn: Ödeme / Schwellungen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 39: Hautveränderungen (`skin-changes`)

**ID:** `skin-changes` · **Kategorie:** Symptombezogene Anamnese / Haut, Urogenitales und Psyche · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `skin-changes-status` — Hautveränderungen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `skin-changes-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Ausschlag (q1); Juckreiz (q2); Rötung (q3); Bläschen (q4); Schuppung (q5); Farbveränderung (q6); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Schmerz (a1); Fieber (a2); neue Medikamente (a3); Kontakt / Exposition (a4); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Hautveränderungen equals "present"
- `skin-changes-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Hautveränderungen equals "present"

**Bedingte Unterfragen:**
- `skin-changes-onset` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-time` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-duration` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-course` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-quality` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-intensity` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-factors` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-associated` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-negatives` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-impact` sichtbar, wenn: Hautveränderungen equals "present".
- `skin-changes-notes` sichtbar, wenn: Hautveränderungen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 40: Miktionsbeschwerden (`urinary-symptoms`)

**ID:** `urinary-symptoms` · **Kategorie:** Symptombezogene Anamnese / Haut, Urogenitales und Psyche · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `urinary-symptoms-status` — Miktionsbeschwerden (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `urinary-symptoms-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: häufiges Wasserlassen (q1); nächtliches Wasserlassen (q2); Schmerzen (q3); erschwerter Beginn (q4); Restharngefühl (q5); Blutbeimengung laut Angabe (q6); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Fieber (a1); Flankenschmerz (a2); Drang (a3); Inkontinenz (a4); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Miktionsbeschwerden equals "present"
- `urinary-symptoms-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Miktionsbeschwerden equals "present"

**Bedingte Unterfragen:**
- `urinary-symptoms-onset` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-time` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-duration` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-course` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-quality` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-intensity` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-factors` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-associated` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-negatives` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-impact` sichtbar, wenn: Miktionsbeschwerden equals "present".
- `urinary-symptoms-notes` sichtbar, wenn: Miktionsbeschwerden equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 41: Sensibilitätsstörungen (`sensory-changes`)

**ID:** `sensory-changes` · **Kategorie:** Symptombezogene Anamnese / Neurologische Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `sensory-changes-status` — Sensibilitätsstörungen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `sensory-changes-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Kribbeln (q1); Taubheitsgefühl (q2); Brennen (q3); vermindertes Gefühl (q4); Überempfindlichkeit (q5); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Kraftminderung (a1); Schmerz (a2); Gangunsicherheit (a3); Sehstörung (a4); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Sensibilitätsstörungen equals "present"
- `sensory-changes-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Sensibilitätsstörungen equals "present"

**Bedingte Unterfragen:**
- `sensory-changes-onset` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-time` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-duration` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-course` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-quality` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-intensity` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-factors` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-associated` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-negatives` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-impact` sichtbar, wenn: Sensibilitätsstörungen equals "present".
- `sensory-changes-notes` sichtbar, wenn: Sensibilitätsstörungen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 42: Sehstörungen (`visual-changes`)

**ID:** `visual-changes` · **Kategorie:** Symptombezogene Anamnese / Neurologische Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `visual-changes-status` — Sehstörungen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `visual-changes-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: verschwommenes Sehen (q1); Doppelbilder (q2); Lichtblitze (q3); Gesichtsfeldausfall laut Angabe (q4); Lichtempfindlichkeit (q5); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Kopfschmerz (a1); Augenschmerz (a2); Schwindel (a3); Übelkeit (a4); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Sehstörungen equals "present"
- `visual-changes-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Sehstörungen equals "present"

**Bedingte Unterfragen:**
- `visual-changes-onset` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-time` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-duration` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-course` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-quality` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-intensity` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-factors` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-associated` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-negatives` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-impact` sichtbar, wenn: Sehstörungen equals "present".
- `visual-changes-notes` sichtbar, wenn: Sehstörungen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 43: Hörstörungen (`hearing-changes`)

**ID:** `hearing-changes` · **Kategorie:** Symptombezogene Anamnese / Neurologische Beschwerden · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 19 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `hearing-changes-status` — Hörstörungen (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `hearing-changes-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: Hörminderung (q1); Ohrgeräusch (q2); Druckgefühl (q3); Ohrenschmerz (q4); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Schwindel (a1); Ohrsekretion (a2); Kopfschmerz (a3); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Hörstörungen equals "present"
- `hearing-changes-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Hörstörungen equals "present"

**Bedingte Unterfragen:**
- `hearing-changes-onset` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-time` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-duration` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-course` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-quality` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-intensity` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-factors` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-associated` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-negatives` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-impact` sichtbar, wenn: Hörstörungen equals "present".
- `hearing-changes-notes` sichtbar, wenn: Hörstörungen equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 44: Psychische Beschwerden (`psychological-symptoms`)

**ID:** `psychological-symptoms` · **Kategorie:** Symptombezogene Anamnese / Haut, Urogenitales und Psyche · **Ausgabeslot:** 1 · **Felder:** 12 (Einfachauswahl: 3, Freitext: 3, Mehrfachauswahl: 2, Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 21 · **Bedingte Felder:** 11 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `psychological-symptoms-status` — Psychische Beschwerden (**Einfachauswahl**); Optionen: angegeben (present); ausdrücklich verneint (absent)
- `psychological-symptoms-onset` — Beginn (**Einfachauswahl**); Optionen: plötzlich (sudden); schleichend (gradual); wiederkehrend (recurrent); unklar (unclear); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-time` — Beginn / zeitlicher Bezug (**Freitext**); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-duration` — Dauer / Häufigkeit (**Freitext**); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-course` — Zeitlicher Verlauf (**Einfachauswahl**); Optionen: erstmalig / neu (new); episodisch (episodic); intermittierend (intermittent); anhaltend (persistent); zunehmend (increasing); rückläufig (improving); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-quality` — Qualität / Ausprägung (**Mehrfachauswahl**); Optionen: gedrückte Stimmung (q1); Ängstlichkeit (q2); innere Unruhe (q3); Antriebsminderung (q4); Konzentrationsprobleme (q5); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-intensity` — Subjektive Intensität / Ausmaß (**Freitext**); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-factors` — Auslösende, verstärkende oder lindernde Faktoren (**Freitext (mehrzeilig)**); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-associated` — Begleitsymptome (**Mehrfachauswahl**); Optionen: Schlafveränderung (a1); Appetitveränderung (a2); Interessenverlust (a3); Belastungsfaktoren (a4); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-negatives` — Gezielt erhobene relevante Negativbefunde (**Freitext (mehrzeilig)**); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-impact` — Auswirkung auf Alltag / Funktion (**Freitext (mehrzeilig)**); sichtbar wenn: Psychische Beschwerden equals "present"
- `psychological-symptoms-notes` — Weitere Angaben (**Freitext (mehrzeilig)**); sichtbar wenn: Psychische Beschwerden equals "present"

**Bedingte Unterfragen:**
- `psychological-symptoms-onset` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-time` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-duration` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-course` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-quality` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-intensity` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-factors` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-associated` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-negatives` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-impact` sichtbar, wenn: Psychische Beschwerden equals "present".
- `psychological-symptoms-notes` sichtbar, wenn: Psychische Beschwerden equals "present".

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 45: Herz und Kreislauf (`cardiovascular-exam`)

**ID:** `cardiovascular-exam` · **Kategorie:** Körperliche Untersuchung / Herz und Atmung · **Ausgabeslot:** 2 · **Felder:** 6 (Einfachauswahl: 5, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 15 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `cardiovascular-exam-finding-1` — Rhythmus (**Einfachauswahl**); Optionen: regelmäßig (regular); unregelmäßig (irregular); wechselnd (variable)
- `cardiovascular-exam-finding-2` — Herztöne (**Einfachauswahl**); Optionen: rein (clear); zusätzliche Herztöne auskultiert (additional); abgeschwächt (muffled)
- `cardiovascular-exam-finding-3` — Herzgeräusch (**Einfachauswahl**); Optionen: kein Herzgeräusch auskultiert (none); systolisches Geräusch auskultiert (systolic); diastolisches Geräusch auskultiert (diastolic)
- `cardiovascular-exam-finding-4` — Perfusion (**Einfachauswahl**); Optionen: warm (warm); kühl (cool); Rekapillarisierung verzögert beobachtet (delayed)
- `cardiovascular-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `cardiovascular-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 46: Thorax und Lunge (`thorax-lung-exam`)

**ID:** `thorax-lung-exam` · **Kategorie:** Körperliche Untersuchung / Herz und Atmung · **Ausgabeslot:** 2 · **Felder:** 6 (Einfachauswahl: 5, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 18 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `thorax-lung-exam-finding-1` — Atemmuster (**Einfachauswahl**); Optionen: regelmäßig (regular); angestrengt (labored); oberflächlich (shallow); asymmetrische Thoraxbewegung (asymmetric)
- `thorax-lung-exam-finding-2` — Atemgeräusch (**Einfachauswahl**); Optionen: vesikulär (vesicular); abgeschwächt (reduced); fehlend im untersuchten Bereich (absent); bronchial (bronchial)
- `thorax-lung-exam-finding-3` — Zusatzgeräusche (**Einfachauswahl**); Optionen: keine auskultiert (none); Giemen (wheeze); Rasselgeräusche (crackles); Stridor (stridor)
- `thorax-lung-exam-finding-4` — Perkussion (**Einfachauswahl**); Optionen: sonor (resonant); gedämpft (dull); hypersonor (hyperresonant)
- `thorax-lung-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `thorax-lung-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 47: Leber und Milz (`liver-spleen-exam`)

**ID:** `liver-spleen-exam` · **Kategorie:** Körperliche Untersuchung / Organspezifische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 4 (Einfachauswahl: 3, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 9 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `liver-spleen-exam-finding-1` — Leberpalpation (**Einfachauswahl**); Optionen: nicht tastbar (not-palpable); tastbar (palpable); druckempfindlich (tender)
- `liver-spleen-exam-finding-2` — Milzpalpation (**Einfachauswahl**); Optionen: nicht tastbar (not-palpable); tastbar (palpable); druckempfindlich (tender)
- `liver-spleen-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `liver-spleen-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 48: Nierenlager (`renal-angle-exam`)

**ID:** `renal-angle-exam` · **Kategorie:** Körperliche Untersuchung / Organspezifische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 4 (Einfachauswahl: 3, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 7 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `renal-angle-exam-finding-1` — Rechtes Nierenlager (**Einfachauswahl**); Optionen: Klopfschmerz nicht auslösbar (absent); Klopfschmerz auslösbar (present)
- `renal-angle-exam-finding-2` — Linkes Nierenlager (**Einfachauswahl**); Optionen: Klopfschmerz nicht auslösbar (absent); Klopfschmerz auslösbar (present)
- `renal-angle-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `renal-angle-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 49: Leistenregion (`groin-exam`)

**ID:** `groin-exam` · **Kategorie:** Körperliche Untersuchung / Organspezifische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 4, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 10 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `groin-exam-finding-1` — Seite (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (bilateral)
- `groin-exam-finding-2` — Vorwölbung (**Einfachauswahl**); Optionen: keine festgestellt (none); festgestellt (present)
- `groin-exam-finding-3` — Druckempfindlichkeit (**Einfachauswahl**); Optionen: nicht festgestellt (absent); festgestellt (present)
- `groin-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `groin-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 50: Gefäßstatus und periphere Pulse (`vascular-status-exam`)

**ID:** `vascular-status-exam` · **Kategorie:** Körperliche Untersuchung / Gefäße und Durchblutung · **Ausgabeslot:** 2 · **Felder:** 6 (Einfachauswahl: 4, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 11 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `vascular-status-exam-finding-1` — Hautfarbe / Temperatur (**Einfachauswahl**); Optionen: alters-/konstitutionsentsprechend (usual); blass (pale); zyanotisch (cyanotic); kühl (cool)
- `vascular-status-exam-finding-2` — Kapilläre Wiederfüllung (**Einfachauswahl**); Optionen: prompt (prompt); verzögert (delayed)
- `vascular-status-exam-finding-3` — Pulse, Lokalisation / Seite / Tastbarkeit (**Freitext (mehrzeilig)**)
- `vascular-status-exam-finding-4` — Ödeme (**Einfachauswahl**); Optionen: keine festgestellt (none); vorhanden (present)
- `vascular-status-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `vascular-status-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 51: Ödemstatus (`edema-exam`)

**ID:** `edema-exam` · **Kategorie:** Körperliche Untersuchung / Gefäße und Durchblutung · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 3, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 11 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `edema-exam-finding-1` — Lokalisation (**Einfachauswahl**); Optionen: Gesicht (face); rechtes Bein (right-leg); linkes Bein (left-leg); beide Beine (both-legs); Arm (arm); andere Region (other)
- `edema-exam-finding-2` — Druckdelle (**Einfachauswahl**); Optionen: vorhanden (present); nicht vorhanden (absent)
- `edema-exam-finding-3` — Ausdehnung / Verlauf (**Freitext (mehrzeilig)**)
- `edema-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `edema-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 52: Rektale Untersuchung (`rectal-exam`)

**ID:** `rectal-exam` · **Kategorie:** Körperliche Untersuchung / Organspezifische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 3, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 8 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `rectal-exam-finding-1` — Untersuchung (**Einfachauswahl**); Optionen: durchgeführt (performed); abgelehnt (declined); nicht durchgeführt (not-performed)
- `rectal-exam-finding-2` — Inspektionsbefund (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); sichtbare Veränderung (present)
- `rectal-exam-finding-3` — Tastbefund (**Freitext (mehrzeilig)**)
- `rectal-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `rectal-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 53: Urogenitale Untersuchung (`urogenital-exam`)

**ID:** `urogenital-exam` · **Kategorie:** Körperliche Untersuchung / Organspezifische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 3, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 8 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `urogenital-exam-finding-1` — Untersuchung (**Einfachauswahl**); Optionen: durchgeführt (performed); abgelehnt (declined); nicht durchgeführt (not-performed)
- `urogenital-exam-finding-2` — Inspektionsbefund (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); sichtbare Veränderung (present)
- `urogenital-exam-finding-3` — Weitere Befunde (**Freitext (mehrzeilig)**)
- `urogenital-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `urogenital-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 54: Haut und Schleimhäute (`skin-mucosa-exam`)

**ID:** `skin-mucosa-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 6 (Einfachauswahl: 4, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 14 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `skin-mucosa-exam-finding-1` — Hautkolorit (**Einfachauswahl**); Optionen: alters-/konstitutionsentsprechend (usual); blass (pale); zyanotisch (cyanotic); ikterisch (jaundiced); gerötet (flushed)
- `skin-mucosa-exam-finding-2` — Hautturgor (**Einfachauswahl**); Optionen: regelrecht (normal); vermindert (reduced); gespannt (tense)
- `skin-mucosa-exam-finding-3` — Schleimhäute (**Einfachauswahl**); Optionen: feucht (moist); trocken (dry); blass (pale)
- `skin-mucosa-exam-finding-4` — Läsionen / Exanthem (**Freitext (mehrzeilig)**)
- `skin-mucosa-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `skin-mucosa-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 55: Kopf und Hals (`head-neck-exam`)

**ID:** `head-neck-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 4, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 10 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `head-neck-exam-finding-1` — Kopfinspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Veränderung festgestellt (present)
- `head-neck-exam-finding-2` — Halsbeweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `head-neck-exam-finding-3` — Tastbefund (**Einfachauswahl**); Optionen: kein Befund tastbar (none); Befund tastbar (present)
- `head-neck-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `head-neck-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 56: Augen (`eye-exam`)

**ID:** `eye-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 7 (Einfachauswahl: 5, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 14 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `eye-exam-finding-1` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Rötung (redness); Sekret (discharge)
- `eye-exam-finding-2` — Pupillen (**Einfachauswahl**); Optionen: isokor (equal); anisokor (unequal)
- `eye-exam-finding-3` — Pupillenreaktion (**Einfachauswahl**); Optionen: prompt (brisk); verlangsamt (sluggish); nicht auslösbar (absent)
- `eye-exam-finding-4` — Augenbeweglichkeit (**Einfachauswahl**); Optionen: frei (full); eingeschränkt (restricted); schmerzhaft (painful)
- `eye-exam-finding-5` — Sehprüfung / Gesichtsfeld (**Freitext (mehrzeilig)**)
- `eye-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `eye-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 57: Ohren (`ear-exam`)

**ID:** `ear-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 3, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 7 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `ear-exam-finding-1` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Veränderung festgestellt (present)
- `ear-exam-finding-2` — Gehörgang / Trommelfell (**Freitext (mehrzeilig)**)
- `ear-exam-finding-3` — Orientierende Hörprüfung (**Einfachauswahl**); Optionen: keine Seitendifferenz bemerkt (symmetric); Seitendifferenz bemerkt (asymmetric)
- `ear-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `ear-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 58: Nase (`nose-exam`)

**ID:** `nose-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 4 (Einfachauswahl: 3, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 9 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `nose-exam-finding-1` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Sekret (discharge); Blutung (bleeding)
- `nose-exam-finding-2` — Nasenatmung (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted)
- `nose-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `nose-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 59: Mund und Rachen (`mouth-throat-exam`)

**ID:** `mouth-throat-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 4, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 11 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `mouth-throat-exam-finding-1` — Mundschleimhaut (**Einfachauswahl**); Optionen: feucht (moist); trocken (dry); Läsion sichtbar (lesion)
- `mouth-throat-exam-finding-2` — Rachen (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); gerötet (redness); Beläge sichtbar (exudate)
- `mouth-throat-exam-finding-3` — Tonsillen (**Einfachauswahl**); Optionen: nicht vergrößert (not-enlarged); vergrößert (enlarged)
- `mouth-throat-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `mouth-throat-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 60: Lymphknoten (`lymph-node-exam`)

**ID:** `lymph-node-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 4 (Einfachauswahl: 3, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 10 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `lymph-node-exam-finding-1` — Untersuchte Region (**Einfachauswahl**); Optionen: zervikal (cervical); supraklavikulär (supraclavicular); axillär (axillary); inguinal (inguinal)
- `lymph-node-exam-finding-2` — Palpationsbefund (**Einfachauswahl**); Optionen: nicht vergrößert tastbar (not-palpable); vergrößert tastbar (palpable); druckempfindlich (tender)
- `lymph-node-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `lymph-node-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 61: Schilddrüse (`thyroid-exam`)

**ID:** `thyroid-exam` · **Kategorie:** Körperliche Untersuchung / Kopf, Hals und Sinnesorgane · **Ausgabeslot:** 2 · **Felder:** 4 (Einfachauswahl: 3, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 9 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `thyroid-exam-finding-1` — Palpation (**Einfachauswahl**); Optionen: nicht vergrößert tastbar (not-palpable); vergrößert tastbar (enlarged); Knoten tastbar (nodular); druckempfindlich (tender)
- `thyroid-exam-finding-2` — Mitbewegung beim Schlucken (**Einfachauswahl**); Optionen: beobachtet (observed); nicht beobachtet (not-observed)
- `thyroid-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)
- `thyroid-exam-additional` — Weitere gezielte Befunde / Einschränkungen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 62: Halswirbelsäule (`cervical-spine-exam`)

**ID:** `cervical-spine-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 6 (Einfachauswahl: 4, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 15 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `cervical-spine-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `cervical-spine-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `cervical-spine-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `cervical-spine-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `cervical-spine-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `cervical-spine-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 63: Brustwirbelsäule (`thoracic-spine-exam`)

**ID:** `thoracic-spine-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 6 (Einfachauswahl: 4, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 15 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `thoracic-spine-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `thoracic-spine-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `thoracic-spine-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `thoracic-spine-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `thoracic-spine-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `thoracic-spine-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 64: Lendenwirbelsäule (`lumbar-spine-exam`)

**ID:** `lumbar-spine-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 6 (Einfachauswahl: 4, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 15 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `lumbar-spine-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `lumbar-spine-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `lumbar-spine-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `lumbar-spine-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `lumbar-spine-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `lumbar-spine-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 65: Schulter (`shoulder-exam`)

**ID:** `shoulder-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 8 (Einfachauswahl: 6, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `shoulder-exam-side` — Seite (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (bilateral)
- `shoulder-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `shoulder-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `shoulder-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `shoulder-exam-stability` — Stabilitätsprüfung (**Einfachauswahl**); Optionen: stabil im durchgeführten Test (stable); Instabilität im durchgeführten Test (unstable); nicht geprüft (not-tested); nicht beurteilbar (not-assessable)
- `shoulder-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `shoulder-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `shoulder-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 66: Ellenbogen (`elbow-exam`)

**ID:** `elbow-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 8 (Einfachauswahl: 6, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `elbow-exam-side` — Seite (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (bilateral)
- `elbow-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `elbow-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `elbow-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `elbow-exam-stability` — Stabilitätsprüfung (**Einfachauswahl**); Optionen: stabil im durchgeführten Test (stable); Instabilität im durchgeführten Test (unstable); nicht geprüft (not-tested); nicht beurteilbar (not-assessable)
- `elbow-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `elbow-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `elbow-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 67: Handgelenk und Hand (`hand-wrist-exam`)

**ID:** `hand-wrist-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 8 (Einfachauswahl: 6, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `hand-wrist-exam-side` — Seite (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (bilateral)
- `hand-wrist-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `hand-wrist-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `hand-wrist-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `hand-wrist-exam-stability` — Stabilitätsprüfung (**Einfachauswahl**); Optionen: stabil im durchgeführten Test (stable); Instabilität im durchgeführten Test (unstable); nicht geprüft (not-tested); nicht beurteilbar (not-assessable)
- `hand-wrist-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `hand-wrist-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `hand-wrist-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 68: Hüfte (`hip-exam`)

**ID:** `hip-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 8 (Einfachauswahl: 6, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `hip-exam-side` — Seite (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (bilateral)
- `hip-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `hip-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `hip-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `hip-exam-stability` — Stabilitätsprüfung (**Einfachauswahl**); Optionen: stabil im durchgeführten Test (stable); Instabilität im durchgeführten Test (unstable); nicht geprüft (not-tested); nicht beurteilbar (not-assessable)
- `hip-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `hip-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `hip-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 69: Knie (`knee-exam`)

**ID:** `knee-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 8 (Einfachauswahl: 6, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `knee-exam-side` — Seite (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (bilateral)
- `knee-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `knee-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `knee-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `knee-exam-stability` — Stabilitätsprüfung (**Einfachauswahl**); Optionen: stabil im durchgeführten Test (stable); Instabilität im durchgeführten Test (unstable); nicht geprüft (not-tested); nicht beurteilbar (not-assessable)
- `knee-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `knee-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `knee-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 70: Sprunggelenk und Fuß (`ankle-foot-exam`)

**ID:** `ankle-foot-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 8 (Einfachauswahl: 6, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 22 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** viele strukturierte Auswahlfelder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `ankle-foot-exam-side` — Seite (**Einfachauswahl**); Optionen: rechts (right); links (left); beidseits (bilateral)
- `ankle-foot-exam-inspection` — Inspektion (**Einfachauswahl**); Optionen: keine sichtbare Veränderung (none); Schwellung (swelling); Rötung (redness); Fehlstellung (deformity); anderer Befund (other)
- `ankle-foot-exam-palpation` — Palpation / Druckschmerz (**Einfachauswahl**); Optionen: kein Druckschmerz (absent); druckempfindlich (present); Überwärmung (warm); Krepitation (crepitus)
- `ankle-foot-exam-mobility` — Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `ankle-foot-exam-stability` — Stabilitätsprüfung (**Einfachauswahl**); Optionen: stabil im durchgeführten Test (stable); Instabilität im durchgeführten Test (unstable); nicht geprüft (not-tested); nicht beurteilbar (not-assessable)
- `ankle-foot-exam-function` — Funktion / Kraft / Bewegungsumfang laut Untersuchung (**Freitext (mehrzeilig)**)
- `ankle-foot-exam-tests` — Durchgeführte spezifische Tests und Ergebnis (**Freitext (mehrzeilig)**)
- `ankle-foot-exam-status` — Untersuchungsstatus (**Einfachauswahl**); Optionen: nicht erhoben (not-collected); nicht untersucht (not-examined); nicht beurteilbar (not-assessable)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 71: Muskulatur (`muscle-exam`)

**ID:** `muscle-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 3 (Einfachauswahl: 3) · **Optionen/Zustände:** 7 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `muscle-exam-f1` — Muskeltonus (**Einfachauswahl**); Optionen: regelrecht (usual); erhöht (increased); vermindert (reduced)
- `muscle-exam-f2` — Muskelatrophie (**Einfachauswahl**); Optionen: nicht festgestellt (not-seen); festgestellt (seen)
- `muscle-exam-f3` — Druckschmerz (**Einfachauswahl**); Optionen: nicht festgestellt (absent); festgestellt (present)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 72: Beweglichkeit (`mobility-exam`)

**ID:** `mobility-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 3 (Einfachauswahl: 2, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 6 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `mobility-exam-f1` — Aktive Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `mobility-exam-f2` — Passive Beweglichkeit (**Einfachauswahl**); Optionen: frei (free); eingeschränkt (restricted); schmerzhaft (painful)
- `mobility-exam-f3` — Funktionelle Bewegung (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 73: Gelenkstabilität (`joint-stability-exam`)

**ID:** `joint-stability-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 3 (Freitext (mehrzeilig): 2, Einfachauswahl: 1) · **Optionen/Zustände:** 3 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value, options. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `joint-stability-exam-f1` — Gelenk / Seite (**Freitext (mehrzeilig)**)
- `joint-stability-exam-f2` — Durchgeführtes Manöver (**Freitext (mehrzeilig)**)
- `joint-stability-exam-f3` — Ergebnis (**Einfachauswahl**); Optionen: stabil im durchgeführten Test (stable); Instabilität im durchgeführten Test (unstable); nicht getestet (not-tested)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 74: Spezifische klinische Untersuchungstests (`clinical-tests-exam`)

**ID:** `clinical-tests-exam` · **Kategorie:** Körperliche Untersuchung / Bewegungsapparat · **Ausgabeslot:** 2 · **Felder:** 4 (Freitext (mehrzeilig): 3, Einfachauswahl: 1) · **Optionen/Zustände:** 4 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value, options. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `clinical-tests-exam-f1` — Testbezeichnung (**Freitext (mehrzeilig)**)
- `clinical-tests-exam-f2` — Region / Seite (**Freitext (mehrzeilig)**)
- `clinical-tests-exam-f3` — Ergebnis (**Einfachauswahl**); Optionen: positiv (positive); negativ (negative); unklar (equivocal); nicht durchgeführt (not-performed)
- `clinical-tests-exam-f4` — Durchführung / Ergänzung (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 75: Bewusstsein (`neuro-consciousness`)

**ID:** `neuro-consciousness` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 2 (Einfachauswahl: 1, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 5 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `neuro-consciousness-f1` — Bewusstsein (**Einfachauswahl**); Optionen: wach (awake); somnolent (somnolent); soporös (soporose); komatös (comatose); nicht beurteilt (not-assessed)
- `neuro-consciousness-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 76: Orientierung (`neuro-orientation`)

**ID:** `neuro-orientation` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 2 (Mehrfachauswahl: 1, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 4 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `neuro-orientation-f1` — Orientierung (**Mehrfachauswahl**); Optionen: zeitlich (time); örtlich (place); situativ (situation); zur Person (person)
- `neuro-orientation-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 77: Sprache (`neuro-language`)

**ID:** `neuro-language` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 2 (Einfachauswahl: 1, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 4 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `neuro-language-f1` — Sprachbefund (**Einfachauswahl**); Optionen: flüssig (fluent); verwaschen (dysarthric); Aphasiezeichen beobachtet (aphasic); eingeschränkt beurteilbar (limited)
- `neuro-language-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 78: Hirnnerven (`cranial-nerve-exam`)

**ID:** `cranial-nerve-exam` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 3 (Einfachauswahl: 1, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 4 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `cranial-nerve-exam-f1` — Hirnnervenstatus (**Einfachauswahl**); Optionen: orientierend untersucht (screening); gezielt untersucht (specific); Auffälligkeit erhoben (abnormal); nicht untersucht (not-examined)
- `cranial-nerve-exam-f2` — Befund / Seite (**Freitext (mehrzeilig)**)
- `cranial-nerve-exam-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 79: Pupillen, Augenmotorik und Gesichtsfeld (`pupil-eye-neuro-exam`)

**ID:** `pupil-eye-neuro-exam` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 4 (Einfachauswahl: 3, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 8 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `pupil-eye-neuro-exam-f1` — Pupillen (**Einfachauswahl**); Optionen: isokor (equal); anisokor (unequal)
- `pupil-eye-neuro-exam-f2` — Augenmotorik (**Einfachauswahl**); Optionen: frei (full); eingeschränkt (restricted); schmerzhaft (painful)
- `pupil-eye-neuro-exam-f3` — Gesichtsfeld (**Einfachauswahl**); Optionen: im orientierenden Test kein Ausfall (no-defect); Ausfall im Test erhoben (defect); nicht geprüft (not-tested)
- `pupil-eye-neuro-exam-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 80: Motorik, Muskelkraft und Muskeltonus (`motor-neuro-exam`)

**ID:** `motor-neuro-exam` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 5 (Freitext (mehrzeilig): 3, Einfachauswahl: 2) · **Optionen/Zustände:** 6 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln value, options. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `motor-neuro-exam-f1` — Kraftprüfung (**Freitext (mehrzeilig)**)
- `motor-neuro-exam-f2` — Muskeltonus (**Einfachauswahl**); Optionen: regelrecht (usual); erhöht (increased); vermindert (reduced)
- `motor-neuro-exam-f3` — Halteversuch (**Einfachauswahl**); Optionen: kein Absinken beobachtet (no-drift); Absinken beobachtet (drift); nicht geprüft (not-tested)
- `motor-neuro-exam-f4` — Seite / Verteilung (**Freitext (mehrzeilig)**)
- `motor-neuro-exam-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 81: Sensibilität, Reflexe und Pyramidenbahnzeichen (`sensory-reflex-neuro-exam`)

**ID:** `sensory-reflex-neuro-exam` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 3, Freitext (mehrzeilig): 2) · **Optionen/Zustände:** 10 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `sensory-reflex-neuro-exam-f1` — Sensibilität (**Einfachauswahl**); Optionen: im geprüften Gebiet intakt (intact); vermindert (reduced); überempfindlich (increased)
- `sensory-reflex-neuro-exam-f2` — Muskeleigenreflexe (**Einfachauswahl**); Optionen: seitengleich (symmetric); seitendifferent (asymmetric); abgeschwächt (reduced); gesteigert (brisk)
- `sensory-reflex-neuro-exam-f3` — Pyramidenbahnzeichen (**Einfachauswahl**); Optionen: nicht ausgelöst (absent); ausgelöst (present); nicht untersucht (not-examined)
- `sensory-reflex-neuro-exam-f4` — Segmente / Seite (**Freitext (mehrzeilig)**)
- `sensory-reflex-neuro-exam-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 82: Koordination, Tremor, Gangbild und Meningismus (`coordination-gait-neuro-exam`)

**ID:** `coordination-gait-neuro-exam` · **Kategorie:** Körperliche Untersuchung / Neurologische Untersuchung · **Ausgabeslot:** 2 · **Felder:** 5 (Einfachauswahl: 4, Freitext (mehrzeilig): 1) · **Optionen/Zustände:** 12 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** gemischte strukturierte Auswahl / Freitext. **Textausgabe:** keine gebundene Satzkomposition; Regeln options, value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `coordination-gait-neuro-exam-f1` — Koordination (**Einfachauswahl**); Optionen: zielgerichtet (accurate); dysmetrisch (dysmetric); nicht geprüft (not-tested)
- `coordination-gait-neuro-exam-f2` — Tremor (**Einfachauswahl**); Optionen: nicht beobachtet (not-observed); beobachtet (observed); nicht beurteilt (not-assessed)
- `coordination-gait-neuro-exam-f3` — Gangbild (**Einfachauswahl**); Optionen: sicher im geprüften Gang (stable); unsicher (unstable); nicht geprüft (not-tested)
- `coordination-gait-neuro-exam-f4` — Meningismus (**Einfachauswahl**); Optionen: nicht festgestellt (not-present); festgestellt (present); nicht untersucht (not-examined)
- `coordination-gait-neuro-exam-additional` — Weitere neurologische Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 83: Psychischer Befund (`psychological-exam`)

**ID:** `psychological-exam` · **Kategorie:** Körperliche Untersuchung / Beurteilung und weiteres Vorgehen · **Ausgabeslot:** 3 · **Felder:** 6 (Freitext (mehrzeilig): 6) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `psychological-exam-1` — Erscheinungsbild / Kontakt (**Freitext (mehrzeilig)**)
- `psychological-exam-2` — Stimmung / Affekt (**Freitext (mehrzeilig)**)
- `psychological-exam-3` — Denken / Wahrnehmung (**Freitext (mehrzeilig)**)
- `psychological-exam-4` — Antrieb / Psychomotorik (**Freitext (mehrzeilig)**)
- `psychological-exam-5` — Vom Arzt erhobene sicherheitsrelevante Angaben (**Freitext (mehrzeilig)**)
- `psychological-exam-6` — Weitere Befunde (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 84: Ärztliche Beurteilung (`clinical-assessment`)

**ID:** `clinical-assessment` · **Kategorie:** Körperliche Untersuchung / Beurteilung und weiteres Vorgehen · **Ausgabeslot:** 3 · **Felder:** 3 (Freitext (mehrzeilig): 3) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `clinical-assessment-1` — Ärztliche Zusammenfassung (**Freitext (mehrzeilig)**)
- `clinical-assessment-2` — Begründende erhobene Befunde (**Freitext (mehrzeilig)**)
- `clinical-assessment-3` — Unsicherheiten / offene Fragen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 85: Ärztlich dokumentierte Verdachtsdiagnosen (`working-diagnoses`)

**ID:** `working-diagnoses` · **Kategorie:** Körperliche Untersuchung / Beurteilung und weiteres Vorgehen · **Ausgabeslot:** 3 · **Felder:** 3 (Freitext (mehrzeilig): 3) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `working-diagnoses-1` — Manuell eingegebene Verdachtsdiagnose (**Freitext (mehrzeilig)**)
- `working-diagnoses-2` — Zugeordnete erhobene Befunde (**Freitext (mehrzeilig)**)
- `working-diagnoses-3` — Sicherheitsgrad laut ärztlicher Einschätzung (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 86: Ärztliche Differenzialdiagnosen (`differential-diagnoses`)

**ID:** `differential-diagnoses` · **Kategorie:** Körperliche Untersuchung / Beurteilung und weiteres Vorgehen · **Ausgabeslot:** 3 · **Felder:** 3 (Freitext (mehrzeilig): 3) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `differential-diagnoses-1` — Manuell eingegebene Differenzialdiagnose (**Freitext (mehrzeilig)**)
- `differential-diagnoses-2` — Erwogene Befunde / Begründung (**Freitext (mehrzeilig)**)
- `differential-diagnoses-3` — Offene Abklärung (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 87: Diagnostisches Vorgehen (`diagnostic-plan`)

**ID:** `diagnostic-plan` · **Kategorie:** Körperliche Untersuchung / Beurteilung und weiteres Vorgehen · **Ausgabeslot:** 3 · **Felder:** 4 (Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `diagnostic-plan-1` — Geplante Untersuchungen / Diagnostik (**Freitext (mehrzeilig)**)
- `diagnostic-plan-2` — Durchgeführte Untersuchungen (**Freitext (mehrzeilig)**)
- `diagnostic-plan-3` — Vorliegende Ergebnisse (**Freitext (mehrzeilig)**)
- `diagnostic-plan-4` — Offene diagnostische Fragen (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 88: Therapie und Beratung (`therapy-counseling`)

**ID:** `therapy-counseling` · **Kategorie:** Körperliche Untersuchung / Beurteilung und weiteres Vorgehen · **Ausgabeslot:** 3 · **Felder:** 4 (Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `therapy-counseling-1` — Ärztlich festgelegte Maßnahmen (**Freitext (mehrzeilig)**)
- `therapy-counseling-2` — Manuell dokumentierte Medikation / Änderung (**Freitext (mehrzeilig)**)
- `therapy-counseling-3` — Beratung / Aufklärung (**Freitext (mehrzeilig)**)
- `therapy-counseling-4` — Patientenentscheidung / Präferenz (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

### Modul 89: Verlaufskontrolle und weiteres Prozedere (`followup-plan`)

**ID:** `followup-plan` · **Kategorie:** Körperliche Untersuchung / Beurteilung und weiteres Vorgehen · **Ausgabeslot:** 3 · **Felder:** 4 (Freitext (mehrzeilig): 4) · **Optionen/Zustände:** 0 · **Bedingte Felder:** 0 · **Wiederholungsgruppen:** 0.

**Strukturklassifikation:** überwiegend Freitext oder generische Felder. **Textausgabe:** keine gebundene Satzkomposition; Regeln value. Auswahl-/Freitextfelder werden überwiegend nach Feldlabel und Antwort ausgegeben.

**Felder und Antwortoptionen:**
- `followup-plan-1` — Vereinbarter Kontrollzeitpunkt (**Freitext (mehrzeilig)**)
- `followup-plan-2` — Ärztlich festgelegte Wiedervorstellung / Verlaufskriterien (**Freitext (mehrzeilig)**)
- `followup-plan-3` — Überweisung / Weiterbehandlung (**Freitext (mehrzeilig)**)
- `followup-plan-4` — Weiteres manuell festgelegtes Prozedere (**Freitext (mehrzeilig)**)

**Bedingte Unterfragen:**
- Keine deklarierte Sichtbarkeits- oder Pflichtbedingung.

**Mögliche Widersprüche:** Einfachauswahl ist technisch exklusiv; deklarierte `exclusiveOptions` werden bei Mehrfachauswahl validiert. Keine expliziten Exklusivgruppen. Eine allgemeine modulübergreifende oder klinische Konsistenzprüfung zwischen verschiedenen Feldern ist nicht implementiert.

**Erkennbare technische Prüfpunkte:** Keine wiederholbare Gruppe; Mehrfachbefunde hängen von Mehrfachauswahl oder Freitext ab. Keine bedingten Folgefragen deklariert. Kein numerisches Messwertfeld. Keine modulbezogene Quellenzuordnung. Klinische Vollständigkeit ist aus Typen und Optionszahlen nicht ableitbar; ärztliche Prüfung bleibt erforderlich.

## Navigation und Bedienbarkeit

| Anforderung | Stand |
|---|---|
| Durchsuchbare Bibliothek | Implementiert: Modulname, Beschreibung und Kategoriepfad; Ergebniszahl und Kategoriepfad sichtbar. |
| Hierarchie / Schnellwechsel | Hierarchische Navigation bleibt erhalten; Schnellzugriff auf Hauptbereiche ergänzt. |
| Mehrere Module / Antworterhalt | Mehrfachauswahl vorhanden. Abwählen blendet Antworten aus, löscht sie aber nicht; erneute Auswahl stellt sie wieder her. Nur Komponentenstatus, keine Speicherung. |
| Untersuchungsabschnitte | Module unter „Körperliche Untersuchung“ sind einklappbar; Anamnese bleibt direkt sichtbar. |
| Permanenter Dokumentationstext | Sticky Live-Vorschau mit Kopierknopf; ausführliche Textfelder zum ärztlichen Bearbeiten bleiben vorhanden. |
| Häufige Auswahl | Keine Antworten/Normalbefunde vorausgewählt; keine Favoriten oder Schnellkombinationen. |
| Anatomisches Schema | Eigenständig gezeichnetes Abdomen-SVG mit neun Regionen plus „diffus/andere Region“. SVG und reguläre Auswahl schreiben denselben Wert `abd-region`; normales Formular bleibt verfügbar. Bestehendes Schema unverändert, keine Schemaerweiterung. Andere Organschemata fehlen. |
| Patientendaten | Antworten bleiben im React-Komponentenstatus; nichts wird persistiert oder automatisch übermittelt. Nur synthetische Testangaben verwenden. |

Vorschau: `/cases/internal-documentation/medical-assistant-preview`, als nicht fachlich geprüfter Entwicklungsstand gekennzeichnet und seit Commit `f4d5f90` in der bestehenden Production-Umgebung über den vorhandenen internen Zugriffsschutz erreichbar. Die reguläre Produktivroute bleibt unverändert beim synthetischen Pilotkatalog; der medizinische Prüfstatus bleibt `not_reviewed`.

## Textausgaben und technische Qualität

- Ein Regressionstest erzeugt aus synthetischen Testantworten eine Ausgabe für jedes der 89 Module und prüft Modulüberschrift sowie `undefined`/`NaN`-Artefakte. Das ist technische Abdeckung, keine medizinisch-sprachliche Validierung.
- Geprüfte komponierte Kopfschmerzausgabe: **„Rechtsfrontale, pulsierende Kopfschmerzen, NRS 6/10.“**
- Abdomen-Beispiel, aktuell generisch: **„Region: rechter Oberbauch.“** Technische Gruppennamen und Nummerierungen wurden aus den drei entsprechenden zentralen Wiederholungsregeln entfernt; die verbleibende Feldlistenform ist weiterhin eine Textqualitätslücke.
- Schmerzmodule und weitere Gruppen werden überwiegend als Feldlabel-/Antwortlisten gerendert. Mehrere Angaben bleiben unterscheidbar, aber der Text ist nicht durchgängig flüssige medizinische Prosa.
- Leere Antworten werden ausgelassen; Normalbefunde erscheinen nur nach ausdrücklicher Auswahl. `not_collected`, `not_examined`, `not_assessable`, `normal`, `abnormal` und `negative` sind technisch getrennt, je Feld können zulässige Zustände variieren.
- Tests umfassen Bedingungen, Wiederholungen, Messwert-Nullwerte, Negativ-/Normalstatus, Modul-Kombination, bearbeitete Texte, Kopiertext und XML-v2. Sie beweisen nicht die fachliche Korrektheit.

## Quellenlage

Quellenstatus aus dem vorhandenen Rechercheprotokoll und den Katalogmetadaten. Fehlgeschlagene Abrufe wurden in dieser Phase nicht unkontrolliert wiederholt. „Abgerufen“ bedeutet erreichbarer Inhalt bzw. offizielle Quellseite im protokollierten Recherchelauf, nicht fachliche Abnahme. Quellen sind katalogweit, nicht einzelnen Modulen zugeordnet.

### Erfolgreich abgerufen (protokolliert)

- [The International Classification of Headache Disorders, 3rd edition (ICHD-3)](https://ichd-3.org/de/) — International Headache Society; 3rd edition, 2018; current official German-language online edition accessed 2026-12-01; Zugriff protokolliert: 2026-12-01. Allgemeiner Dokumentationsrahmen, keine modulbezogene Freigabe.
- [Headaches in over 12s: diagnosis and management (CG150)](https://www.nice.org.uk/guidance/cg150/chapter/1-recommendations) — National Institute for Health and Care Excellence (NICE); Published 2012-09-19; updated 2025-06-03; Zugriff protokolliert: 2026-12-01. Allgemeiner Dokumentationsrahmen, keine modulbezogene Freigabe.
- [Pain Assessment and Measurements](https://www.iasp-pain.org/resources/topics/pain-assessment-and-measurements/) — International Association for the Study of Pain (IASP); Web resource updated 2024-06-06; Zugriff protokolliert: 2026-12-01. Allgemeiner Dokumentationsrahmen, keine modulbezogene Freigabe.
- [Primary Care Checklist](https://www.who.int/publications/m/item/primary-care-checklist) — World Health Organization; Technical document published 2025-06-27; Zugriff protokolliert: 2026-12-01. Allgemeiner Dokumentationsrahmen, keine modulbezogene Freigabe.
- [WHO STEPS Surveillance Manual, Part 3, Section 5: Physical measurements](https://www.who.int/docs/default-source/ncds/ncd-surveillance/steps/part3-section5.pdf?sfvrsn=a46653c7_2) — World Health Organization; Part 3, Section 5 PDF; publication/version date not stated on the accessed document; Zugriff protokolliert: 2026-12-01. Allgemeiner Dokumentationsrahmen, keine modulbezogene Freigabe.
- [Hypertension in adults: diagnosis and management (NG136)](https://www.nice.org.uk/guidance/ng136/chapter/recommendations) — National Institute for Health and Care Excellence (NICE); Published 2019-08-28; last updated 2026-02-26; Zugriff protokolliert: 2026-12-01. Allgemeiner Dokumentationsrahmen, keine modulbezogene Freigabe.
- [International travel and health: module 4: vaccine-preventable diseases and vaccines](https://iris.who.int/handle/10665/382550) — World Health Organization; 2025; WHO IRIS handle 10665/382550; Zugriff protokolliert: 2026-12-01. Allgemeiner Dokumentationsrahmen, keine modulbezogene Freigabe.

### Nur teilweise identifiziert / nicht fachlich ausgewertet

- Eine AWMF-PDF-Quelle wurde laut vorherigem Protokoll abgerufen, aber nicht ausreichend ausgewertet; im registrierten Quellenbestand fehlen belastbarer Titel-/Versions-/Modulbezug. Sie wird nicht als verwendete Fachquelle gezählt.
- Die MSD-Manual-Seite zur Abdomenuntersuchung war identifiziert, der dokumentierte Abruf lieferte HTTP 503. Nicht erfolgreich abgerufen, nicht als Grundlage verwendet; in dieser Phase nicht erneut versucht.

### Noch benötigte Quellen (priorisierte Recherche)

1. **Allgemeine, Eigen-, Familien-, Sozial-, Berufs-, Sexual- und Medikamentenanamnese:** aktuelle Primärversorgungs-/Fachstandards zu Erhebungsdimensionen und kontextabhängigen Angaben.
2. **Symptombezogene Anamnesen:** je Symptomgruppe aktuelle einschlägige Leitlinien/Standards aus Neurologie, Kardiologie/Pneumologie, Gastroenterologie, Orthopädie, Infektiologie, Dermatologie, Urologie und Psychiatrie; insbesondere Red-Flag-/Negativfragen prüfen.
3. **Allgemeine und organspezifische Untersuchung:** aktuelle Standards für Allgemeinstatus, Haut/Kopf/Hals/Sinnesorgane, Herz/Lunge, Abdomen, Gefäße, Urogenital- und rektale Untersuchung.
4. **Bewegungsapparat:** Standards für Wirbelsäulenabschnitte, Gelenke, Beweglichkeit, Stabilität und klinische Tests; Seitenbezug und Untersuchungsbedingungen prüfen.
5. **Neurologie und psychischer Befund:** Standards für Hirnnerven, Motorik, Sensibilität, Reflexe, Koordination, Gang, Meningismus, Bewusstsein und psychischen Befund.
6. **Beurteilung, Diagnostik, Therapie, Beratung und Prozedere:** Quellen zu Dokumentationsstruktur und sicheren Formulierungen; keine automatisierte Diagnose-/Therapieentscheidung.

Vor der Fachprüfung sind Quellenstatus (abgerufen / identifiziert-nicht-abgerufen / nicht erreichbar), Abrufdatum, Versionsstand und konkreter Modulbezug zu dokumentieren. Nicht erreichbare Quellen nicht als geprüfte Evidenz zählen.

## Fachlicher Prüfstatus und verbleibende Aufgaben

- Alle 89 Module bleiben `not_reviewed`; kein medizinischer Status wurde geändert. Tests prüfen technische Verträge, Bedingungen und Export, nicht medizinische Korrektheit.
- Die Oberfläche und Textausgabe unterstützen die einfache Erfassung; bei 71 Modulen beruhen Ausgaben auf den vorhandenen kompakten Feld-/Antwortregeln statt auf individuellen Satzkompositionen. Die detaillierten Modulbeschreibungen weiter oben stammen teilweise aus der früheren Inventur und sind nicht vollständig auf die zuletzt ergänzten Felder synchronisiert.
- Quellen sind fünf Modulen zugeordnet. Für die übrigen Module fehlt eine vollständig abgerufene und fachlich ausgewertete Modulquelle; die bestehende Quellenliste ist keine medizinische Freigabe.
- Die bestehenden anatomischen Schemata und Schnellbefunde bleiben im Entwicklungsstand verfügbar; sie ersetzen keine ärztliche Prüfung.
- Eine spätere ärztliche Prüfung bleibt erforderlich. Umfangreiche weitere Quellenrecherche, Katalogausbau oder neue Schemafunktionen sind nicht Teil des begrenzten Arbeitsumfangs.
- Keine Migration, allgemeine Freischaltung des medizinischen Katalogs, Speicherung echter Patientendaten oder Infrastrukturänderung. Der Vercel-Commitstatus für `f4d5f90` lautet `success` („Deployment has completed“); der lokale Build wurde mit `SIGTERM` beendet, siehe Testergebnisse.

## Testergebnisse

- Gezielte medizinische UI-, Bibliotheks- und Zugriffstests: **6 Suiten bestanden, 45 Tests bestanden**; enthalten sind Suche, Diagramm-/Formular-Synchronisierung, Antworterhalt, Zugriffsschutz und synthetische Renderer-Ausgaben für alle 89 Module.
- Vollständige Jest-Suite in drei deterministischen Jest-Shards (`--shard=1/3`, `2/3`, `3/3`, je `--maxWorkers=2`): **490 Suiten bestanden, 2 fehlgeschlagen (492 gesamt); 8.527 Tests bestanden, 2 fehlgeschlagen (8.529 gesamt)**.
- Die zwei Fehler sind die bekannten fachfremden Ausgangsfehler; an diesen Tests und den betroffenen Funktionen wurde nichts geändert: `tests/workflowDailyShortcuts.test.tsx` erwartet „Übersicht als PDF“, das im gerenderten Inhalt fehlt; `tests/officeCheckpointReferencesIntegrity.test.ts` erwartet 23 Topic-IDs, während die Registry 25 enthält (zwei zusätzliche IDs).
- `npm run typecheck`: einzeln erfolgreich (17,8 s). Die vorherigen Exit-143-Abbrüche traten nicht erneut auf; cgroup meldete keine OOM-Ereignisse. Ein eindeutiger früherer Abbruchauslöser konnte nicht festgestellt werden. Die 640-KB-JSON-Datei wird typisiert importiert, führte im erfolgreichen Typecheck aber nicht zu einem reproduzierbaren Problem.
- `npm run build`: Der frühere Prüfstand hatte einen erfolgreichen Build. Beim aktuellen Release-Check wurde der Next.js-Build-Worker zweimal mit `SIGTERM` beendet, auch bei einer nur lokal temporär auf einen Worker begrenzten Wiederholung. Es wurden keine cgroup-OOM-Ereignisse registriert; die Ursache ist ungeklärt. Der Vercel-Build des Release-Commits muss daher gesondert geprüft werden.
- Draft-2020-12-Schemavalidierung: Katalog und Schema bestanden. Dabei wurde ein bereits unterstütztes leeres Textfragment in deklarativen Textbindungen durch das Schema fälschlich abgelehnt; die unnötige `minLength: 1`-Beschränkung wurde entfernt. Keine neue Katalogfunktion oder SchemaVersion.
- `git diff --check`: nach Bereinigung von überflüssigen Leerzeilen bestanden. Die beiden bekannten Tests bleiben unverändert und fachfremd.
