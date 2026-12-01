# Medizinische Katalogbibliothek: Entwicklungs- und Prüfstand

## Status

Die zentrale Bibliothek ist ein **Entwicklungsentwurf**. Alle Kataloginhalte
haben `clinicalReviewStatus: not_reviewed`; technische Validierung ist keine
medizinisch-fachliche Validierung. Die Inhalte sind nicht für echte
Patientendokumentation freigegeben und werden nicht in die Produktivroute
geladen.

Der Katalog
[`central-medical-documentation-v0.2.0.json`](../lib/medicalDocumentation/catalogs/central-medical-documentation-v0.2.0.json)
enthält derzeit:

- 24 Kategorien und 89 Module
- 811 Felder einschließlich wiederholbarer Unterfelder
- 1.583 Antwortoptionen und Statuswerte
- 20 wiederholbare Gruppen
- 14 anatomisch verknüpfte Lokalisationsfelder mit Seitenfeld-Synchronisierung

Alle Werte sind standardmäßig leer. „Nicht erhoben“, „nicht untersucht“,
„nicht beurteilbar“, „unauffällig“ und ausdrücklich verneinte Angaben bleiben
unterschieden. Nicht ausgewählte Befunde werden nicht als Normalbefunde
ausgegeben.

## Phase 5: technischer Fortschritt und offene Arbeit

Der aktuelle Arbeitsumfang wurde auf technische Stabilität, Bedienbarkeit,
kompakte Ausgabe, Kopierfunktion und XML-v2 begrenzt. Es werden keine weiteren
Module, Katalogfunktionen, anatomischen Schemata oder Quellenrecherchen
hinzugefügt. Die 89 vorhandenen Module, die Schemata und die Schnellbefunde
bleiben bestehen.

Der Katalog wurde unter der neuen Version 0.2.0 abgelegt. Wiederholbare anatomische
Eingaben sind in Schmerz-, Kopf/Hals-, Thorax/Lungen-, Wirbelsäulen-,
Gelenk-, Puls- und neurologischen Modulen mit eigenständigen SVG-Schemata
verknüpft. Klicks im Schema und die konventionelle Auswahl bearbeiten
dieselben Feldwerte einschließlich der Seite. Das Beispiel prüft
Patientenseitenzuordnung anhand der Anzeige „Schema links/rechts“.

Ärztliche Schnellbefunde sind in der Entwicklungsvorschau nur nach bewusster
Auswahl verfügbar. Die UI zeigt vorab alle gesetzten Einzelwerte an, erhält
bereits ausgefüllte Antworten und lässt ergänzte Werte anschließend ändern.
Sie erzeugt keine Vorbelegung beim Öffnen eines Moduls.

Die Textkomposition ist weiterhin nur punktuell ausgebaut: 6 von 89 Modulen
haben modulweite Satzkompositionen, 15 eine gebundene Wiederholungsgruppe;
insgesamt verwenden 18 Module mindestens eine dieser Kompositionsformen.
71 Module haben keine modul- oder gruppenweite Komposition. Die vollständige
medizinisch-sprachliche Überarbeitung aller Module und aktuelle Einzelprüfung
ihrer Feldlisten bleiben offen. Die
aktualisierte technische Zählung und diese Abgrenzung stehen im
[Katalog-Audit](./medical-documentation-catalog-audit.md).

### Technische Prüfung dieses Stands

Der vollständige Prüfstand und die beiden bekannten, fachfremden Fehler sind
im [Katalog-Audit](./medical-documentation-catalog-audit.md) dokumentiert.
Zusätzlich hält die
[Phase-5-Fortschrittsliste](./medical-documentation-phase5-progress.md)
die einzelnen Checks und deren Status fest. Der produktive Next.js-Build
kompiliert die geschützte Entwicklungsvorschau. Seit Release-Commit
`f4d5f90` ist sie in der bestehenden Vercel-Production-Umgebung erreichbar,
aber weiterhin nur nach der vorhandenen internen Zugriffsprüfung. Die
reguläre Assistenzroute bleibt auf den synthetischen Pilotkatalog beschränkt;
es gab keine Datenbankmigration oder Infrastrukturänderung.

## Systematische Qualitätsinventur

Die Phase-4-Bestandsaufnahme aller 89 Module ist in
[medical-documentation-catalog-audit.md](./medical-documentation-catalog-audit.md)
dokumentiert. Sie enthält pro Modul Feldtypen, Antwortoptionen, Bedingungen,
Wiederholbarkeit, Textausgabe, technische Widerspruchsgrenzen und erkennbare
Prüfpunkte. Strukturmerkmale und technische Tests sind ausdrücklich keine
medizinische Qualitätsbewertung; alle Module bleiben ungeprüft.

Die Entwicklungsvorschau bietet nun eine durchsuchbare Bibliothek,
Hauptbereich-Schnellnavigation, einklappbare Untersuchungsmodule, eine
permanente bearbeitbare Textvorschau sowie ein eigenständiges, interaktives
Abdomenschema, das denselben Regionswert wie die Formularauswahl bearbeitet.
Beim Abwählen eines Moduls bleiben dessen Antworten bis zum Sitzungsende im
Arbeitsspeicher erhalten. Es wurden keine Kataloginhalte freigeschaltet.

## Implementierungsstatus

Alle folgenden Bereiche sind technisch als Module angelegt. **Jeder Eintrag
bleibt fachlich ungeprüft** und benötigt eine ärztliche Prüfung von
Terminologie, Auswahllogik, Negativbefunden, Bedingungen und Textausgabe.

| Bereich | Enthaltene Module / Themen | Fachlicher Status |
|---|---|---|
| Anamnese | Aktuelle Anamnese, Schmerz- und Kopfschmerzanamnese, vegetative Anamnese, Eigenanamnese, Vorerkrankungen, Operationen, Medikamente, Allergien, Impfungen, Reisen, Familie, Soziales, Beruf, Genussmittel, gynäkologische und sexuelle Anamnese | Nicht geprüft |
| Symptombezogene Anamnese | Schwindel, Synkope, Thoraxschmerz, Herzklopfen, Atemnot, Husten, Bauchschmerz, Übelkeit/Erbrechen, Durchfall, Obstipation, Schluckbeschwerden, Rücken-, Gelenk- und Muskelschmerz, Fieber, Erschöpfung, Gewichtsveränderung, Schlafstörung, Ödeme, Haut-, Miktions-, Sensibilitäts-, Seh-, Hör- und psychische Beschwerden | Nicht geprüft |
| Allgemeine / organspezifische Untersuchung | Allgemeiner Befund, Vitalwerte/Körpermaße, Abdomen, Herz/Kreislauf, Thorax/Lunge, Leber/Milz, Nierenlager, Leiste, Gefäßstatus/periphere Pulse, Ödeme, rektale und urogenitale Untersuchung | Nicht geprüft |
| Kopf, Hals und Sinnesorgane | Haut/Schleimhäute, Kopf/Hals, Augen, Ohren, Nase, Mund/Rachen, Lymphknoten und Schilddrüse | Nicht geprüft |
| Bewegungsapparat | HWS, BWS, LWS, Schulter, Ellenbogen, Handgelenk/Hand, Hüfte, Knie, Sprunggelenk/Fuß, Muskulatur, Beweglichkeit, Gelenkstabilität und spezifische klinische Tests | Nicht geprüft |
| Neurologie | Bewusstsein, Orientierung, Sprache, Hirnnerven, Pupillen/Augenmotorik/Gesichtsfeld, Motorik/Kraft/Tonus, Sensibilität/Reflexe/Pyramidenbahnzeichen sowie Koordination/Tremor/Gang/Meningismus | Nicht geprüft |
| Weitere Dokumentation | Psychischer Befund, ärztliche Beurteilung, manuell eingegebene Verdachts- und Differenzialdiagnosen, Diagnostik, Therapie/Beratung und Verlauf/Prozedere | Nicht geprüft |

Die Bezeichnungen „Verdachtsdiagnose“ und „Therapie“ sind ausschließlich
manuelle Dokumentationsfelder. Es gibt keine automatische Diagnosefindung,
Risikoeinstufung oder Therapieentscheidung.

## Textgenerierung und technische Änderungen

Zusammengehörige wiederholbare Felder können über deklarative Bindings in
einen deterministischen Textsatz überführt werden. Die Kopfschmerzausgabe
verwendet beispielsweise:

> Rechtsfrontale, pulsierende Kopfschmerzen, NRS 6/10.

Weitere mit synthetischen Testangaben erzeugte Ausgaben:

- „Herztöne rein und rhythmisch, kein Herzgeräusch auskultiert.“
- „Vesikuläres Atemgeräusch beidseits, keine Zusatzgeräusche auskultiert.“
- „Druckschmerz im rechten Unterbauch, umschrieben; keine Abwehrspannung.“
- „Allgemeinzustand: leicht reduziert; Ernährungszustand: kachektisch; Bewusstsein: somnolent.“

Diese Formulierungen erscheinen nur bei den jeweiligen expliziten Eingaben;
sie sind keine vorausgewählten Normalbefunde. Sie belegen technische
Textausgabe für die getesteten Beispiele, nicht die Qualität aller 89 Module.

Weitere ausdrücklich ausgewählte Merkmale werden nur ausgegeben, wenn die
entsprechenden Felder sichtbar und beantwortet sind. Optionalbereiche können
keine leeren Satzbestandteile erzeugen. Das Rendering erfolgt lokal ohne
externe KI. Bearbeitbarer Krankenblatttext, Kopierfunktion und XML-v2-Ausgabe
mit `APP_TITLE` und `APP_TEXT_1..3` bleiben erhalten.

Das Schema ergänzt:

- Textbindungen aus Feld- und Options-IDs für deklarative Satzvorlagen
- begrenzte optionale Vorlagenabschnitte
- exklusive Optionen für widersprüchliche Mehrfachauswahlen

Das Schemaformat bleibt Version 1; bestehende Kataloge ohne diese optionalen
Eigenschaften bleiben kompatibel. Messbedingungen für Blutdruck und
Sauerstoffgabe, Gewichtsänderungsbedingungen und die bedingte
Druckschmerzqualität sind in den vorhandenen Feldern abgebildet. Medikamente,
Allergien, Familienangaben, Schmerzorte, Kopfschmerzepisoden, Vitalmessungen
und Abdominalregionen können wiederholt erfasst werden.

## Entwicklungszugang und Datennutzung

Die Vorschau ist unter
`/cases/internal-documentation/medical-assistant-preview` auch in der
bestehenden Production-Umgebung erreichbar, sofern die vorhandene interne
Dokumentationsberechtigung und Praxiszuordnung vorliegen. Sie zeigt weiterhin
ausschließlich den zentralen Entwurf mit Prüfstatus `not_reviewed`; die
reguläre Assistenzroute bleibt auf den synthetischen Pilotkatalog beschränkt.
Eingaben werden im Browserzustand gehalten; es gibt keine Speicherung oder
automatische Übermittlung. In der Vorschau keine echten Patientendaten
eingeben.

## Quellenstand

Quellen werden nur dort als abgerufen geführt, wo der Inhalt bzw. die
offizielle Quellseite tatsächlich zugänglich war. Sie stützen
Dokumentationsdimensionen, nicht die fachliche Freigabe der Kataloge.

1. **ICHD-3**, International Headache Society, 3. Auflage (2018), deutsche
   Onlineausgabe: <https://ichd-3.org/de/>. Verwendet als Referenz für
   Kopfschmerz-Dokumentationsdimensionen; keine automatische Anwendung von
   Diagnosekriterien.
2. **NICE CG150**, *Headaches in over 12s: diagnosis and management*,
   veröffentlicht 2012-09-19, aktualisiert 2025-06-03:
   <https://www.nice.org.uk/guidance/cg150/chapter/1-recommendations>.
3. **IASP**, *Pain Assessment and Measurements*, Webressource aktualisiert
   2024-06-06:
   <https://www.iasp-pain.org/resources/topics/pain-assessment-and-measurements/>.
4. **WHO**, *Primary Care Checklist*, veröffentlicht 2025-06-27:
   <https://www.who.int/publications/m/item/primary-care-checklist>.
5. **WHO STEPS Surveillance Manual**, Part 3, Section 5, *Physical
   measurements*. Das Veröffentlichungsdatum war in der abgerufenen Quelle
   nicht ausgewiesen:
   <https://www.who.int/docs/default-source/ncds/ncd-surveillance/steps/part3-section5.pdf?sfvrsn=a46653c7_2>.
6. **NICE NG136**, *Hypertension in adults: diagnosis and management*,
   veröffentlicht 2019-08-28, zuletzt aktualisiert 2026-02-26:
   <https://www.nice.org.uk/guidance/ng136/chapter/recommendations>.
   Verwendet für die Dokumentation von Messbedingungen, nicht für
   Grenzwerte oder automatische Bewertung.
7. **WHO**, *International travel and health: module 4: vaccine-preventable
   diseases and vaccines* (2025), WHO IRIS handle 10665/382550:
   <https://iris.who.int/handle/10665/382550>. Als Rahmen für Reise- und
   Impfanamnese, nicht als patientenindividueller Impfentscheid.

Ein erneuter Abrufversuch der zuvor aufgeführten MSD-Manual-Seite zur
Abdomenuntersuchung lieferte HTTP 503. Sie ist daher in dieser Version nicht
als erfolgreich verifizierte Quelle aufgeführt. Eine AWMF-PDF-Quelle wurde
abgerufen, aber nicht ausreichend inhaltlich ausgewertet und deshalb nicht
zur Begründung der Module verwendet. Für die meisten neu hinzugefügten
organspezifischen Module fehlt weiterhin eine einschlägige, tatsächlich
ausgewertete Fachquelle.

Im Katalog sind Quellen derzeit nur fünf Modulen zugeordnet: aktuelle
Anamnese (WHO Primary Care Checklist), allgemeine Schmerzanamnese (IASP),
Kopfschmerz (ICHD-3 und NICE CG150), Vitalmessungen (WHO STEPS und NICE
NG136) sowie Reiseanamnese (WHO International Travel and Health 2025).
Eine DEGAM-PDF lieferte nur abrufbare PDF-Metadaten und wurde nicht inhaltlich
geprüft; der RKI-Abruf endete mit HTTP 403. Diese Quellen gelten deshalb nicht
als fachlich ausgewertet oder als Basis einer Freigabe. Die erfolglosen
Abrufe wurden nicht in einer Schleife wiederholt.

## Verbleibende fachliche Einschränkungen

Alle Module stehen weiterhin auf `not_reviewed`. Quellen sind derzeit nur
fünf passenden Modulen zugeordnet; die Abdeckung reicht nicht zur medizinischen
Freigabe der restlichen Inhalte. Umfangreiche Quellenrecherche und weitere
medizinische Entwicklung sind außerhalb des aktuellen Auftrags. Eine spätere
ärztliche Prüfung bleibt erforderlich; dieser technische Abschluss ändert
weder Prüfstatus noch Produktivverfügbarkeit.
