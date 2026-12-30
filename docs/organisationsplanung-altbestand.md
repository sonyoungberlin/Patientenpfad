# Organisationsplanung: Altbestand

Der Wechsel auf Aufgabenpakete und veröffentlichte Arbeitsprozesse benötigt keine Datenbankmigration. Aufgabenpakete verwenden die vorhandenen Organisationsgruppen; bereits gespeicherte Pläne bleiben über ihre eingefrorenen Snapshots lesbar. Eine gespeicherte Prozessfassung wird nicht automatisch auf eine neuere Fassung umgestellt.

## Vorschlag zur separaten Freigabe

1. Nach den Vorgaben des [Datenbank-Runbooks](deployment-and-database.md) zunächst nur lesend inventarisieren: alte `PracticeOrganizationBlock`-Einträge, `organizationally_delegable` an Checkpoints und Altverweise in aktiven und archivierten Paketen, Schichtvorlagen, Personalprofilen, Regeln und Plänen. Bestandszahlen und betroffene Referenzarten je Praxis festhalten.
2. Aktive Altzuordnungen fachlich prüfen und bei Bedarf ausdrücklich durch passende veröffentlichte Fassungen aus der jeweiligen Praxisbibliothek ersetzen. Keine Zuordnung anhand des Titels und keine automatische Veröffentlichung. Historische Snapshots nicht umschreiben. Einen etwaigen Pilot-Reset getrennt mit exakter Praxis, Datensatzliste, Sicherung und Wiederherstellung freigeben lassen.
3. Erst danach die konkret entbehrlichen Tabellen, Felder, Relationen und Schreibpfade benennen und die SQL-Änderungen für das verifizierte Ziel separat zur Freigabe vorlegen. Ein Entfernen der Altbausteintabelle setzt voraus, dass keine benötigten Lese- oder Schreibpfade mehr von ihr abhängen. Die JSON-Lesekompatibilität für historische Pläne bleibt bestehen.

Nicht Teil der Bereinigung sind Dokumentationsbausteine, Praxisbibliothek, veröffentlichte Prozessfassungen, Praxisfallketten, Konten, Mitgliedschaften, TimeMonkey-Zuordnungen und andere Praxisdaten. Für diesen Vorschlag wurde keine Bestandsabfrage und keine Migration ausgeführt.