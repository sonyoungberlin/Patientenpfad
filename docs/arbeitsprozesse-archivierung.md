# Arbeitsprozesse: Archivierung und endgültiges Löschen

Separater Umsetzungsschritt nach der Navigationsumstellung. Die freigegebene Migration wurde am 30.12.2026 auf Production angewendet und geprüft. Die Anwendung mit den Archivaktionen wurde noch nicht deployt; bestehende Produktionsinhalte blieben unverändert.

## Archivierung

- Ein eigener, reversibler Archivzustand für `LibraryCaseProfile`, Arbeitsprozessentwürfe in `WorkflowSession` und veröffentlichte `PracticeCatalogEntry`-Fassungen. Die bestehenden Zustände für Veröffentlichung, aktuelle Fassung und Deaktivierung nicht umdeuten. Medizinische und andere Workflow-Sitzungen bleiben unverändert.
- Zentrale Vorlagen können aus dem statischen Katalog stammen. Ein Archivvermerk muss auch den statischen Rückfall unterdrücken. Bei endgültig entfernten statischen Vorlagen bleibt eine interne Sperrkennung erhalten, damit sie nach dem Löschen des Datenbankeintrags nicht wieder erscheinen. Archivierte Vorlagen für bestehende Arbeiten weiterhin gezielt lesbar halten.
- Standardlisten und Neuzuordnungen filtern das Archiv aus. Direkte Lesewege für bestehende Fassungsreferenzen in Prozessketten und historischen Plänen bleiben erhalten. Archivierte Entwürfe dürfen weder weiterbearbeitet noch veröffentlicht werden. Archivieren darf keine andere Fassung aktivieren oder neu nummerieren.
- Zentrale Redaktion darf zentrale Vorlagen verwalten; Praxisinhaber dürfen den Archivzustand nur für Arbeitsprozesse ihrer eigenen Praxis ändern. Die übrigen bestehenden Lese- und Bearbeitungsrechte bleiben unverändert.

## Löschsperren

Nur archivierte Inhalte nach ausdrücklicher Bestätigung endgültig löschen. Vorhandenes Muster: [Organisationsgrundlagen](../app/api/practice/organization/%5Bkind%5D/%5Bid%5D/route.ts). Abhängigkeiten über sämtliche Status und Fassungen hinweg prüfen, nicht über die ggf. gefilterte oder paginierte UI-Liste.

| Ziel | Zu prüfende Verwendung |
| --- | --- |
| Zentrale Vorlage | Praxisentwürfe und veröffentlichte Fassungen mit fachlicher Quellenkennung, Altverweise aus der Organisationsplanung. Namensgleiche Titel sind keine Verknüpfungen. Die redaktionelle Vorschau darf bei archivierten Bestandsquellen nicht automatisch auf eine andere Vorlage wechseln. |
| Praxisentwurf | Nur echte Arbeitsprozessentwürfe der eigenen Praxis; unmittelbare Sitzungs- und Publikationsverweise berücksichtigen. Generischen Sitzungs-DELETE für diesen Datentyp auf dieselben Regeln umstellen; sonst würde er die Archivpflicht umgehen. |
| Veröffentlichte Fassung | Überarbeitungsentwürfe, Versionsreihe, Kettenschritte einschließlich archivierter/deaktivierter Ketten und ihrer historischen Fassungen, Aufgabenpakete, Profile, Regeln/Vorlagen sowie gespeicherte Pläne, Varianten und Ersatzhandlungen. |

Bei Abhängigkeiten liefert der Server `409` mit Verwendungsarten und, innerhalb der eigenen Praxis, den verfügbaren Titeln. Die zentrale Redaktion sieht keine Praxistitel. Eine mehrteilige Versionsreihe sperrt endgültiges Löschen ihrer einzelnen Fassungen; archivieren bleibt möglich. Die Archivaktion ändert weder Fassungsnummern noch die Aktivierung anderer Fassungen.

## Migration zur separaten Freigabe

[20261230020000_archive_work_processes](../prisma/migrations/20261230020000_archive_work_processes/migration.sql) ist der einzige neue Migrationsschritt. Er fügt drei optionale Archivzeitpunkte, die Tabelle für dauerhafte Vorlagensperren, eine versionierte Sperrzeile in einer eigenen Tabelle, eine Referenzsicht und PostgreSQL-Funktionen und -Trigger hinzu. Es gibt keine Datenbereinigung, kein Backfill, keine Umnummerierung und keine Änderung bestehender Löschregeln.

Die Löschprüfung liest auch deaktivierte, archivierte und historische Referenzen, einschließlich eingefrorener Kettenschritte in Plan-Snapshots und gespeicherter Zuordnungsbaselines. Lesesicht und Plan-Schreibtrigger verwenden denselben Extraktor inklusive abgeleiteter Schlüssel. Der Trigger prüft nur neu hinzukommende Referenzen; unveränderte Bestandsreferenzen bleiben erhalten. Referenzanlage, Veröffentlichung und Archivaktionen sperren dieselbe Zeile bis zum Transaktionsende. Nur tatsächlich ausgeführte Archivierungen, Wiederherstellungen und Löschungen ändern deren Revision.

Vor einer Freigabe die Schritte im [Datenbank-Runbook](deployment-and-database.md#safe-production-migration-sequence) einhalten: tatsächliches Zielschema und Migrationshistorie lesen, die genaue SQL-Datei freigeben lassen und Änderungen erst nach geprüfter Migration veröffentlichen. Die DDL benötigt kurzzeitig Schreibsperren auf den betroffenen Tabellen. Die alten App-Versionen berücksichtigen den neuen Archivstatus nicht in ihren Listen; nach Aktivierung der Archivschreibwege darf deshalb nicht ohne gesonderte Prüfung auf eine ältere App zurückgerollt werden.

## Abnahme vor Freigabe

205 gezielte Jest-Tests in 11 Suiten, Typecheck, Prisma-Schemavalidierung und `git diff --check` sind bestanden. Die Tests sichern insbesondere die Reihenfolge Sperre, Verwendungsprüfung, Fortschreiben der Sperrrevision und Löschen ab. Blockierte Löschungen schreiben die Revision nicht fort. Die PostgreSQL-Nebenläufigkeitsprüfung ist im Ausführungsprotokoll unten dokumentiert.

## Produktionsvorprüfung vom 30.12.2026

**Freigegebene und ausgeführte Fassung:** [vollständige Migration](../prisma/migrations/20261230020000_archive_work_processes/migration.sql), SHA-256 `183ae7833dcd81caadb13947e24a6308ce9686008c42e69fcdf5a0d0b79b1fc7`. Sie ersetzt die nicht ausgeführte Fassung mit Prüfsumme `5f67cb19bed393ef5d58bf13d2e89c475c453f0b9871a1194ebd82a97aa78d14`. Die folgende Tabelle beschreibt den Stand vor der Migration.

Die erneute Leseprüfung lief im bestehenden Vercel-Projekt `patientenpfad` über einen kurzlebigen Vercel-Sandbox-Runner mit `pg@8.16.3` und frisch geladener Production-Konfiguration. Der Runner war beim Zugriff auf den Neon-Pooler beschränkt. Datenbank und Benutzer entsprachen der Production-URL; das aktive Schema war `public`, PostgreSQL meldete 17.12. `SERIALIZABLE READ ONLY` und gleichbleibendes Backend über die Transaktion wurden bestätigt. Der Benutzer hat die nötigen Tabelleninhaberrechte, `CREATE` auf dem Schema und `INSERT` auf der Migrationstabelle. Der Runner wurde gestoppt und temporäre Zugangsdaten wurden entfernt.

| Prüfung | Ergebnis |
| --- | --- |
| Migrationshistorie | 117 Einträge: 113 abgeschlossen, 4 als zurückgerollt markiert, kein offener Fehlversuch. Einzige lokal offene Migration: `20261230020000_archive_work_processes`. |
| Historische Abweichungen | Genau die im Runbook dokumentierten drei fehlenden lokalen Quellen und drei abweichenden Checksummen. Keine davon wurde geändert. |
| Zielobjekte | Die benötigten Bestandstabellen und Referenzfelder sind vorhanden. Die drei neuen Archivspalten, beide neuen Tabellen, die Referenzsicht und die neuen Funktionen und Trigger sind noch nicht vorhanden. |
| Bestand | 148 zentrale Datenbankvorlagen, 23 Workflow-Sitzungen (davon 8 Arbeitsprozessentwürfe und 0 mit Revisionsverweis), 64 veröffentlichte Fassungen (58 aktiv und aktuell, 4 Versionsreihen mit mehreren Fassungen) und 3 Prozessketten. Aufgabenpakete, Organisationsvorlagen, Regeln, Planungspersonen und gespeicherte Organisationspläne: jeweils 0 Zeilen. |

Die DDL ändert keine Bestandsdaten. Der einzige anfängliche Dateneintrag ist die technische Sperrzeile in der neuen Tabelle. Die drei neuen Spalten wären bei allen bestehenden Zeilen `NULL`; bestehende Snapshots und Fassungsnummern würden nicht umgeschrieben. `ALTER TABLE` benötigt trotzdem `ACCESS EXCLUSIVE`; die Triggeranlage blockiert ebenfalls vorübergehend Schreibzugriffe. Bei Ausführung in einer Transaktion bleiben die Sperren bis zum Abschluss bestehen. Der bestehende Fremdschlüssel vom Revisionsentwurf zur veröffentlichten Fassung hat `ON DELETE SET NULL`; ihn sichert der Archivservice durch die explizite Verwendungsprüfung ab.

### Korrekturen und Nebenläufigkeit

1. **Die produktive Erstveröffentlichung wird nicht mehr wegen ihrer Isolation abgewiesen.** Die produktive Version `f9c91b0b3adefea8a0aa63c335fc3d724100a88f` bleibt `Ready`. Ihr `SERIALIZABLE`-Publikationspfad nimmt `SELECT … FOR UPDATE` auf die Sperrzeile, ohne deren Version zu erhöhen. Der Trigger ändert weder die Isolation noch die fachlichen Prüfungen. Bei konkurrierender Archivänderung ist ein Serialisierungsfehler zulässig, nicht das Fortschreiben einer veralteten Referenz.
2. **Dieselbe Schreibsperre gilt für neue abgeleitete Planreferenzen.** Wird zuerst zugeordnet, wartet der Archivservice und sieht die inzwischen festgeschriebene Referenz in seiner nachfolgenden `READ COMMITTED`-Prüfung. Wird zuerst gelöscht oder archiviert, sieht ein nachlaufender `READ COMMITTED`-Schreibvorgang beim erneuten Ziellookup den neuen Zustand. Ein bereits etablierter `SERIALIZABLE`- oder `REPEATABLE READ`-Snapshot kann die inzwischen aktualisierte Sperrzeile nicht mit `FOR UPDATE` übernehmen; PostgreSQL bricht mit `40001` ab. Dasselbe gilt für abgeleitete `taskKey`-Verweise, da der Plantrigger dieselbe Extraktion wie die Löschsicht verwendet. Ein `EXCEPT ALL` zwischen alter und neuer Referenzmenge belässt unveränderte Verweise.

Auf Produktions-PostgreSQL wurde der exakte Referenz-`SELECT` aus dem SQL mit synthetischen Eingaben ausgeführt, ohne die Funktion anzulegen. Er lieferte genau die neu hinzugekommenen abgeleiteten Verweise auf Vorlage und veröffentlichte Fassung sowie einen eingefrorenen Kettenschritt. Der Test ließ die unveränderte Bestandsreferenz und einen nicht einschlägigen Aufgabenschlüssel aus. Die Leseprüfung ersetzt weder einen echten DDL-Lauf noch einen schreibenden Zwei-Transaktionen-Test. Es wurde keine separate Testumgebung aufgebaut.

Nach ausdrücklicher Freigabe des oben bezeichneten SQL-Hashes nach Runbook vorgehen: Ziel und Wiederherstellungspunkt nochmals bestätigen, ausschließlich diese Migration und ihren Historieneintrag atomar ausführen. Vorgeschlagene lokale Transaktionslimits: `lock_timeout = '3s'`, `statement_timeout = '30s'`; keine Wiederholung ohne neuen Befund. Danach die drei Spalten, beide Tabellen mit genau einer Sperrzeile auf Revision 0, Sicht, Funktionen, Trigger und abgeschlossenen Historieneintrag samt Prüfsumme lesend prüfen. Erst dann das Anwendungscode-Deployment separat freigeben. Keine historischen Abweichungen mit ausführen oder korrigieren.

## Produktionsausführung vom 30.12.2026

- Der manuelle Neon-Snapshot `main at 2026-12-30 15:10:55 UTC` ohne Ablaufdatum wurde vom Praxisinhaber bestätigt. Vercel Sandbox und Neon-Pooler wurden wie im Runbook verwendet. Der Runner verifizierte Ziel, Rechte, Historie und SQL-Hash, nahm den Prisma-Advisory-Lock und führte genau die freigegebene SQL-Datei mit den genannten Zeitlimits aus. DDL und Historieneintrag wurden gemeinsam festgeschrieben. Ein frischer Lesevorgang bestätigte den abgeschlossenen Eintrag mit exakter Prüfsumme: 118 statt 117 Historieneinträge, die vorherigen Einträge unverändert.
- Verifiziert: drei Archivspalten, zwei neue Tabellen, eine Referenzsicht, vier Funktionen, elf aktive Trigger. Die Referenzsicht lieferte 215 Referenzzeilen; es gab keine Archivmarkierungen oder Vorlagensperren. Anzahl und Fingerabdruck der Bestandszeilen waren vor und nach der Migration identisch. Die Sperrzeile stand auf Revision 0.
- Die installierten Funktionen wurden mit temporären synthetischen Tabellen geprüft. Der Katalog-Insert mit dem installierten Trigger gelang unter `SERIALIZABLE`. Zwei aktive PostgreSQL-Sitzungen belegten per `pg_blocking_pids`, dass eine abgeleitete Planreferenz den Archivvorgang an derselben Sperre warten lässt und in umgekehrter Reihenfolge ein veralteter `SERIALIZABLE`-Schreibvorgang mit `40001` abbricht. Für letzteren Nachweis wurde nur die technische Sperrzeile neu geschrieben; ihr logischer Wert blieb 0. Unter `READ COMMITTED` ließ der installierte Trigger eine unveränderte Referenz bestehen und wies neue abgeleitete Referenzen auf archivierte oder fehlende Ziele ab. Die Testtabellen wurden automatisch verworfen; keine produktiven Inhalte wurden archiviert, publiziert oder gelöscht. Die Sperr- und Triggerpfade wurden geprüft, nicht ein End-to-End-Löschaufruf auf einem realen Inhalt.
- Vercel Production blieb `Ready` auf `f9c91b0b3adefea8a0aa63c335fc3d724100a88f`; die öffentliche Startseite antwortete mit HTTP 200. Die temporären Skripte und Zugangsdaten wurden entfernt und der Runner gestoppt. Kein Commit, Push oder Deployment wurde ausgelöst.