# Medizinische Dokumentationskataloge – technischer Vertrag

## Status und Einsatzgrenze

Dieses Dokument beschreibt das maschinenlesbare JSON-Format für zentral
bereitgestellte medizinische Kataloge. Das Format ist deklarativ: Kataloge
enthalten Daten und begrenzte Textvorlagen, aber keinen ausführbaren Code,
keine JSX-Fragmente, Skripte oder URLs zu externen Ausführungsdiensten.

Der aktuelle Pilotkatalog ist ausschließlich synthetisch und **nicht klinisch
validiert**. Er darf nicht für reale Patientendokumentation verwendet werden.
Die Anwendung speichert die Eingaben dieses Piloten nicht in der Datenbank.
Eine spätere produktive Freigabe erfordert fachliche Validierung und eine
separate Entscheidung über Datenlebenszyklus und Berechtigungen.

Zentrale Kataloge enthalten zusätzlich `clinicalReviewStatus` und `sources`.
`not_reviewed` ist der Standard für Entwürfe; `reviewed` bedeutet, dass eine
fachliche Prüfung dokumentiert wurde, aber keine Freigabe; nur `approved`
kennzeichnet eine nach abgeschlossenem Freigabeprozess freigegebene Fassung.
Nicht-synthetische Kataloge müssen einen Prüfstatus und mindestens eine
Quellenangabe enthalten. Die aktuelle Pilotroute lädt ausschließlich den
separaten synthetischen Testkatalog und bindet Entwürfe nicht ein.

Die normative maschinenlesbare Basis ist
[medical-documentation-catalog.schema.json](./medical-documentation-catalog.schema.json).
Das Schema deckt die JSON-Struktur ab. Die Anwendung prüft zusätzlich
stabile IDs, Referenzen, Bedingungsscope und Abhängigkeitszyklen.

## Ablage und Hinzufügen eines Moduls

Zentrale JSON-Dateien liegen unter
[`lib/medicalDocumentation/catalogs/`](../lib/medicalDocumentation/catalogs/).
Jede Datei repräsentiert eine unveränderliche Katalogversion. Der Pilot liegt
unter
[`synthetic-pilot-v1.json`](../lib/medicalDocumentation/catalogs/synthetic-pilot-v1.json).
Er wird nicht in eine Praxisbibliothek importiert.

Für einen späteren fachlich freigegebenen Katalog:

1. Eine neue JSON-Datei mit neuer Katalog-ID oder neuer `version` anlegen;
   bereits veröffentlichte Versionen nicht rückwirkend editieren.
2. Neue Felder, Kategorien und Optionen mit dauerhaft stabilen IDs ergänzen.
   Anzeigetexte dürfen fachlich angepasst werden; IDs nicht.
3. Bedingungen und Textregeln nur mit den nachfolgend beschriebenen
   deklarativen Operatoren ausdrücken.
4. Die Datei in die serverseitige Katalogregistrierung aufnehmen. Der
   synthetische Pilot darf nicht als Produktivkatalog registriert werden.
5. Den automatisierten Katalogtest ausführen:

   ```sh
   npm test -- --runInBand tests/medicalDocumentationCatalog.test.ts
   ```

6. Zusätzlich Ausgabe-, Sichtbarkeits-, XML-v2- und Regressionstests ausführen,
   bevor ein App-Release freigegeben wird.

Es gibt bewusst keinen DB-Import und keine praxisindividuelle Kopie.
Katalogaktualisierungen werden zunächst gemeinsam mit einem App-Release
ausgeliefert.

## Wurzelobjekt

| Eigenschaft | Bedeutung |
|---|---|
| `id` | Stabile Katalog-ID im Format `lowercase-kebab-case`. |
| `version` | Kataloginhalt im Format `MAJOR.MINOR.PATCH`; inhaltliche Änderungen erhalten eine neue Version. |
| `schemaVersion` | Version des Formats. Für dieses Dokument `1`; eine inkompatible Strukturänderung erhöht sie. |
| `title`, `description` | Menschlich lesbare Bezeichnungen, kein Ausführungscode. |
| `isSynthetic` | `true` kennzeichnet ausschließlich Testdaten. |
| `clinicalReviewStatus` | Optional für synthetische Alt-Kataloge; bei nicht-synthetischen Katalogen verpflichtend: `not_reviewed`, `reviewed` oder `approved`. |
| `sources` | Quellen mit stabiler ID, Titel, Institution, Versions-/Standangabe, HTTPS-URL und Abrufdatum. Nicht-synthetische Kataloge benötigen mindestens eine Quelle. |
| `outputVariants` | Beschriftungen der unterstützten Varianten `krankenblatt`, `facharztbrief` und `patientenbrief`. |
| `categories` | Flache Liste mit `parentId`; Wurzelkategorien verwenden `null`. Eltern müssen existieren, Kreise sind unzulässig. |
| `modules` | Unabhängig auswählbare Dokumentationsmodule. Ein Vorgang darf mehrere Module kombinieren. |

Ein Modul gehört genau einer Kategorie und erhält einen `outputSlot` von `1`,
`2` oder `3`. Diese Slots sind die vorhandenen XML-v2-/Word-Makrobereiche
`APP_TEXT_1`, `APP_TEXT_2` und `APP_TEXT_3`; sie sind keine neuen XML-Felder.
Die vorhandene XML-Ausgabe ergänzt weiterhin `documentTitle` für `APP_TITLE`.

## Feldtypen

| `type` | Eingabe und Speicherung |
|---|---|
| `text` | Einzeiliger Freitext, als String. |
| `textarea` | Mehrzeiliger Freitext; `maxLength` kann die Eingabe begrenzen. |
| `number` | Numerischer String im Formular; `min`, `max`, `step` und `unit` sind Metadaten. Wert und Einheit bleiben getrennt. `"0"` ist eine vorhandene Antwort. |
| `date` | ISO-Datum `YYYY-MM-DD`. |
| `time` | Uhrzeit `HH:mm`. |
| `select` | Genau eine Option. |
| `multi_select` | Eine oder mehrere Optionen; intern über den vorhandenen Questionnaire-Mehrfachauswahlvertrag serialisiert. |
| `laterality` | Auswahl stabiler Seiten-IDs, zum Beispiel `left`, `right`, `bilateral`, `midline`. Technisch ein `select`. |
| `anatomical_location` | Auswahl stabiler anatomischer Lokalisationen; technisch ein `select`. |
| `finding_state` | Expliziter Befundzustand aus der festen Zustandsmenge unten. Ohne Auswahl keine Aussage. |
| `repeatable_group` | Liste unabhängiger Einträge mit stabilen Unterfeld-IDs. Gruppen dürfen nicht ineinander verschachtelt werden. `maxEntries` begrenzt die Eintragszahl. |

Ein auswählbares `select`-Feld kann optional `anatomyDiagram` mit einem der
Schemawerte `body`, `head`, `thorax`, `spine`, `upper-limb`, `lower-limb`,
`pulses` oder `neuro` erhalten. Innerhalb einer `repeatable_group` kann
`anatomySideFieldId` auf ein zusätzliches Seiten-Auswahlfeld derselben Gruppe
verweisen. Die SVG-Auswahl setzt Lokalisation und Seite gemeinsam; die
konventionellen Formularfelder bleiben synchron und editierbar. Fehlende
Lokalisationen und Seiten werden nicht ergänzt.

Jedes Feld hat `id`, `label` und mindestens eine Ausgabe für `krankenblatt`.
`required` ist standardmäßig nicht aktiv. `requiredWhen` kann ein Feld nur
unter einer Bedingung verpflichtend machen. Kein Feld und kein
Befundzustand wird automatisch vorausgewählt.
Ein `finding_state` kann mit `states` die für dieses konkrete Feld passenden
Zustände einschränken. Ohne diese Angabe bleiben alle sechs Zustände verfügbar.
Die Einschränkung verhindert beispielsweise, dass ein unspezifischer
Organbefund als konkrete Negativfeststellung erfasst wird.

## Befundzustände und fehlende Antworten

Eine leere oder nicht ausgewählte Antwort ist **kein gespeicherter Zustand**
und erzeugt keinen Text. Sie bedeutet ausschließlich: Aus diesem Feld liegt
keine dokumentierbare Aussage vor.

`finding_state` kann ausdrücklich einen der folgenden Werte speichern:

| ID | Bedeutung |
|---|---|
| `not_collected` | Nicht erhoben. |
| `not_examined` | Nicht untersucht. |
| `not_assessable` | Nicht beurteilbar. |
| `normal` | Unauffällig; nur nach bewusster Auswahl. |
| `abnormal` | Auffällig. |
| `negative` | Ein konkret benannter Befund wurde verneint; kein pauschales „unauffällig“. |

Die Ausgabetexte für alle sechs Werte müssen je aktivierter Variante explizit
festgelegt sein. Ein `finding_state` ohne Wert wird immer ausgelassen.

## Bedingungen und Abhängigkeiten

Bedingungen sind rekursive JSON-Ausdrücke:

```json
{ "fieldId": "pain-location", "operator": "equals", "value": "abdomen" }
```

```json
{
  "all": [
    { "fieldId": "pain-location", "operator": "equals", "value": "abdomen" },
    { "fieldId": "pain-intensity", "operator": "greaterThan", "value": 0 }
  ]
}
```

Erlaubte Operatoren: `equals`, `notEquals`, `contains`, `isAnswered`,
`isEmpty`, `greaterThan`, `greaterThanOrEqual`, `lessThan` und
`lessThanOrEqual`. Gruppen verwenden `all`, `any` oder `not`. `isAnswered`
und `isEmpty` haben keinen `value`; die anderen Operatoren benötigen ihn.
Numerische Operatoren vergleichen nur endliche Zahlenfelder.
`contains` prüft eine stabile Options-ID einer Mehrfachauswahl.

`visibleWhen` steuert die Sichtbarkeit, `requiredWhen` die bedingte Pflicht.
Eine Referenz auf ein ausgeblendetes Feld ist für die Bedingungsauswertung
unbekannt und lässt die Bedingung insgesamt nicht zutreffen. Damit kann eine
versteckte alte Antwort weder ein Unterfeld öffnen noch in den Ausgabetext
gelangen. Bedingungen innerhalb
einer wiederholbaren Gruppe beziehen sich ausschließlich auf Unterfelder
desselben Eintrags. Globale Felder dürfen nicht von Unterfeldern einer
wiederholbaren Gruppe abhängen.

Die Validierung weist unbekannte Feld- und Optionsreferenzen,
scope-übergreifende Verweise, Selbstabhängigkeiten und Zyklen zurück.
Ein Katalog darf keine ausführbare Bedingungsfunktion enthalten.

## Textregeln und Ausgabevarianten

Jedes Feld kann für `krankenblatt`, `facharztbrief` und `patientenbrief`
unterschiedliche Regeln definieren. Eine nicht konfigurierte optionale
Variante wird nicht automatisch freigeschaltet. Die Pilotoberfläche zeigt
ausschließlich den Krankenblatttext und die manuelle Kopierfunktion.

| `kind` | Verwendung |
|---|---|
| `value` | `template` ersetzt ausschließlich `{{value}}`, `{{label}}` und `{{unit}}`. `{{value}}` ist erforderlich. Keine Bedingungen, Funktionsaufrufe oder sonstige Template-Sprache. |
| `options` | Eine Ausgaberegel kann `optionTexts` für alle Optionen enthalten oder die Optionslabels als Ausgabetext verwenden. `template` darf `{{label}}` und `{{value}}` verwenden, um daraus einen vollständigen Satz oder eine kompakte Befundzeile zu bilden. Bei Mehrfachauswahl verbindet `separator` die ausgewählten Texte. |
| `findingState` | `stateTexts` ordnet jedem der sechs Befundzustände einen ausdrücklichen Text zu. `{{label}}` wird durch die Feldbeschriftung ersetzt; die Regel für `negative` muss diesen Platzhalter enthalten, damit die konkrete Verneinung benannt bleibt. |
| `repeatable` | Verbindet sichtbare Ausgaben jedes Eintrags. Unterfeldregeln erzeugen den jeweiligen Text; `itemPrefix` kann eine rein organisatorische Eintragskennzeichnung liefern. |

Bei `options` muss mindestens `optionTexts` oder `template` gesetzt sein.
Wenn `optionTexts` fehlt, werden die menschenlesbaren Optionslabels als Werte
verwendet; technische Options-IDs gelangen nicht in den Text. Die
Optionsvorlage ist begrenzt und unterstützt keine Bedingungen oder
ausführbaren Ausdrücke.

`itemType` nutzt ausschließlich die vorhandenen SemanticDocument-Typen:
`bodyText`, `freeText`, `measurement`, `status` oder `listItem`.
Überschriften werden von der Adapterlogik erzeugt. Normale Textregeln
erzeugen nur dann Text, wenn das zugehörige Feld tatsächlich einen Wert hat.

## IDs, Versionierung und Veröffentlichung

- IDs entsprechen `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`.
- Katalog-, Kategorie-, Modul-, Feld- und Options-IDs sind stabile
  Referenzschlüssel; Beschriftungen sind keine IDs.
- Feld-IDs müssen katalogweit eindeutig sein, auch innerhalb wiederholbarer
  Gruppen. Options-IDs müssen innerhalb ihres Feldes eindeutig sein.
- Ein fachlicher Optionswechsel erhält eine neue Option-ID, wenn sich die
  Bedeutung ändert. Eine reine Korrektur des Labels behält die ID.
- Veröffentlichte Katalogversionen werden nicht überschrieben. Änderungen
  an Inhalten erzeugen eine neue Katalogversion; Änderungen am strukturellen
  Vertrag erhöhen `schemaVersion`.
- Ein nicht-synthetischer Entwurf muss `clinicalReviewStatus: "not_reviewed"`
  tragen, bis eine dokumentierte fachliche Prüfung erfolgt ist. Eine technische
  JSON-/Referenzvalidierung ändert diesen Status nicht.
- Für eine produktive Session muss die Katalog-ID und Katalogversion
  zusammen mit dem eingefrorenen Schema gespeichert werden. Im aktuellen
  synthetischen Pilot wird keine Session- oder Patientendokumentation
  gespeichert.

## Vollständiges synthetisches Beispiel

Die folgende Datei ist ein vollständiges JSON-Beispiel, das verschachtelte
Kategorien, Mehrfachauswahl, bedingte Unterfragen, wiederholbare Befunde,
Messwerte mit Einheiten, alle Befundzustände und drei abweichende Textvarianten
enthält:

[`lib/medicalDocumentation/catalogs/synthetic-pilot-v1.json`](../lib/medicalDocumentation/catalogs/synthetic-pilot-v1.json)

Der vollständige Inhalt ist zugleich der gültige Testkatalog. Er ist
ausdrücklich synthetisch und darf nicht als medizinischer Produktivinhalt
verstanden werden.

Ein minimales vollständiges Beispiel mit einem einzelnen Modul:

```json
{
  "id": "example-documentation",
  "version": "1.0.0",
  "schemaVersion": 1,
  "title": "Beispielkatalog",
  "isSynthetic": true,
  "outputVariants": {
    "krankenblatt": "Krankenblatt",
    "facharztbrief": "Facharztbrief",
    "patientenbrief": "Patientenbrief"
  },
  "categories": [
    { "id": "example-category", "label": "Beispiel", "parentId": null }
  ],
  "modules": [
    {
      "id": "example-module",
      "label": "Beispielmodul",
      "categoryId": "example-category",
      "outputSlot": 1,
      "fields": [
        {
          "id": "example-value",
          "label": "Beispielwert",
          "type": "text",
          "outputs": {
            "krankenblatt": {
              "kind": "value",
              "template": "Dokumentierter Beispielwert: {{value}}.",
              "itemType": "bodyText"
            }
          }
        }
      ]
    }
  ]
}
```

## Formular- und Ausgabeadapter

Primitive Felder werden auf vorhandene `QuestionDefinition`-Feldtypen und
`QuestionField`-Komponenten abgebildet. Wiederholbare Gruppen verwenden
dieselben Feldtypen für die Eingabe, aber eine medizinische, scope-bewusste
Regelauswertung für Zeilenbedingungen. Die Kataloglogik bildet ein
`SemanticDocument` mit den bestehenden drei Slots und unverändertem
`appExport` XML v2 ab. Word erhält weiter `APP_TITLE` und `APP_TEXT_1..3`;
es gibt keine neuen Makrovariablen oder XML-Elemente.

In einer produktiven Integration muss die bestehende Session den
Katalogversionsbezug sowie eingefrorene Definitionen und Antworten tragen.
Die gegenwärtige Pilotrouting-Seite hat absichtlich keine API zum Speichern,
keinen Session-Abschluss und keinen XML-/PDF-/GDT-Dateidownload. XML v2 wird
mit synthetischen Daten über den vorhandenen Serializer automatisiert geprüft.
