# TimeMonkey als Dienstplanquelle

TimeMonkey verwendet die [API 1.0.0-beta.1](https://api.time.monkeymed.de/api/v1/openapi.json) mit den Lesescopes `employees:read`, `shifts:read` und `absences:read`. Es gibt keine Hintergrundsynchronisation und keine Rückschreibungen.

## Einrichtung und Umschaltung

1. Vor dem Release das tatsächliche Produktionsschema und die additive Migration `20261228020000_add_timemonkey_planning` nach dem [Deployment- und Datenbank-Runbook](deployment-and-database.md) prüfen und gesondert freigeben. Die Migration ändert keine bestehenden Pläne, Baselines oder Zuordnungen.
2. Separat im Secret-Management der Zielumgebung `TIMEMONKEY_ENCRYPTION_KEY` als kanonisches Standard-Base64 von 32 zufälligen Bytes konfigurieren. Das ist der Verschlüsselungsschlüssel der Anwendung, **nicht** der TimeMonkey-API-Key. Ein Ersatz dieses Schlüssels macht bisherige verschlüsselte API-Keys ohne geplante Rotation unlesbar. Den Google-Schlüssel nicht ändern.
3. Nach freigegebenem Release als Praxisinhaber unter **Dienstplananbindung → TimeMonkey** den API-Key hinterlegen, Mitarbeitende laden und vorhandene Planpersonen manuell zuordnen. TimeMonkey bleibt dabei inaktiv. Namen werden nur dort zur Zuordnung angezeigt, nicht in der Zuordnung gespeichert.
4. Einen veröffentlichten Tag und eine Woche in der bestehenden Praxis lesend prüfen. Standort, Personenzuordnung, Nachtschichten, Pausen und genehmigte Abwesenheiten mit TimeMonkey vergleichen. Erst danach ausdrücklich **TimeMonkey als führende Quelle aktivieren**. Für den Rückwechsel **Google wieder als führende Quelle aktivieren** wählen; dazu muss der Google-Zugang verbunden sein. Die inaktive Verbindung und ihre Zuordnungen bleiben gespeichert. Zum Ersetzen eines führenden TimeMonkey-Schlüssels zunächst Google wieder aktivieren.

## Grenzen der Auswertung

- Ein Abruf ohne Schichten oder für eine nicht veröffentlichte Woche ist kein Nachweis einer Abwesenheit. Selbst vollständiges Paging belegt nicht den Veröffentlichungsstand der gesamten Woche. TimeMonkey zeigt gelieferte Arbeitsintervalle; übrige Zeiten bleiben unklar. Es werden daher keine neuen vollständigen Baselines aus TimeMonkey erzeugt. Bestehende Google-Baselines bleiben erhalten und werden nicht quellenübergreifend verrechnet.
- Bei einem gespeicherten Plan zeigt **Aktueller Organisationsabgleich mit TimeMonkey** die Live-Auswertung getrennt vom historischen Vergleich. Belegte Zeiten zählen zur Besetzung; fehlende Schichten ohne Vollständigkeitsnachweis bleiben offen. Planungsvarianten verwenden bei führendem TimeMonkey dessen belegte Zeiten statt einer älteren Google-Baseline.
- Die Schichtsuche beginnt einen lokalen Kalendertag vor dem Fenster für übliche Schichten über Mitternacht. Für ältere Bestandsdaten ist keine maximale Dauer belegt. Ein längerer unbekannter Überhang begründet keine negative Aussage zur Besetzung.
- Ein genehmigter Halbtag ohne Zeitangabe wird nicht frei platziert. Betroffene Intervalle bleiben sichtbar, zählen aber nicht als belegte Arbeitszeit. Bei fehlgeschlagenem Abwesenheitsabruf bleibt die Verfügbarkeit für gelieferte Schichten unklar.
- Seiten- und Zeitbudgets sowie eine lokale Grenze von 60 Anfragen pro Minute und Key begrenzen die Abrufe. Das dienstweite Limit erzwingt TimeMonkey selbst; bei `429` erfolgt keine automatische Wiederholung.