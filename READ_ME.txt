WHITE DRAGON - STATISTIK NUR WAEHREND DER WD-MITGLIEDSCHAFT

INSTALLATION
Alle Dateien und Ordner zusammen hochladen/ersetzen, einschliesslich membership-starts.js. Danach Strg+F5. Grundlage sind die am 29.11.2026 veroeffentlichten Website-Dateien, damit aktuelle Anpassungen erhalten bleiben.

KORREKTUR
Bei externen Clan-Matches werden Mitglieder nur auf der WD-Seite der eingetragenen Sets gewertet. Der Match-Builder erfasst WD zuerst. Ein Gegner aus dem alten Clan wird nicht durch seinen heutigen Mitgliedsnamen nachtraeglich zu einem WD-Teilnehmer. Interne WD-Star-League-Matches koennen weiterhin beide Seiten werten.

Alle WD-Ergebnisse (1v1/2v2, Winrate, Match Records, Achievements und Punkte) beginnen mit dem Beitrittsdatum joinedDate. Der Beitrittstag selbst zaehlt. Matches vor dem Datum oder ohne eindeutig auswertbares Datum werden fuer Mitglieder mit Beitrittsdatum nicht gezählt. Bestehende Mitglieder ohne bekanntes Datum behalten ihre bisherigen WD-Ergebnisse; ein Datum wird nicht aus einem unsicheren Importzeitpunkt geraten.

JD
Der anhand eurer Vorgabe bekannte Mitgliedsdatensatz JDWD hat den Start 2026-11-29. Diese Vorgabe steht in membership-starts.js und wird sofort fuer die Darstellung verwendet, ohne Firestore automatisch zu beschreiben. Ein vom Admin gespeichertes joinedDate im Profil hat Vorrang. Der alte Shadow-Gegnereintrag vom 25.10.2026 ist weiterhin im Matcharchiv vorhanden, aber kein WD-Ergebnis und kein WD-Punkt fuer JD.

NEUE MITGLIEDER
Beim Anlegen gibt es WD member since (blank = today). Ohne Auswahl wird das heutige Berliner Datum im selben Mitgliedsdatensatz als joinedDate gespeichert. Es sind keine zusaetzlichen Hintergrund-Schreibvorgaenge noetig.

ADMIN-BEARBEITUNG
Spielerprofil oeffnen > Bearbeiten > Admin-/Webmaster-Bereich > WD member since. Korrektes Beitrittsdatum waehlen und wie bisher speichern. Die vorhandenen bereitgestellten Firestore-Regeln erlauben das Admins/Webmastern; normale Profilinhaber duerfen dieses Feld nicht aendern. Keine neue Firestore-Regel erforderlich.

PRUEFUNG
37 aktuelle Mitglieder und 11 aktuelle Matchdatensaetze gelesen. JDs alter Gegnereintrag faellt heraus, die Historien der anderen 36 Mitglieder bleiben unveraendert. Profil und Ranking zeigen fuer JD keine alten Ergebnisse und 0 Punkte. Zusaetzlich getestet: WD-Sieg am Eintrittstag zaehlt, aeltere WD-Sets nicht, Gegnerseite nicht, interne Spiele beide Seiten, gespeichertes Datum hat Vorrang, ungueltiges Datum wertet konservativ nicht. JavaScript-Syntax und Dateiverweise geprueft. Keine Live-Firestore-Daten geaendert. Visuelle Browserpruefung nicht verfuegbar.
