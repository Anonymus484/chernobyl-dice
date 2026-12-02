# Chernobyl D.I.C.E

Foundry-VTT-Modul (`chernobyl-dice`), das Würfelwürfe über externe Entropiequellen („D.I.C.E“, optional Random.org) statt über den Browser-Zufall auslöst. Dazu kommt eine Produktionstafel, die Krit-/Patzer-Statistik je Spieler führt, im Sowjet-Stil mit Rängen.

- Foundry-Kompatibilität: Mindestversion 13, verifiziert mit 14
- Sprache der Oberfläche: Deutsch

## Funktionen

- **Entropie-Pools:** Würfelergebnisse stammen aus vorab geladenen Zufallswerten. Quellen:
  - **D.I.C.E** (Reactor, primär): benötigt einen Reactor Key.
  - **Random.org** (Cloud, optional): benötigt einen eigenen API-Key.
  - Ist keine Quelle verfügbar, fällt das Modul auf Foundrys Software-Zufall zurück. Die Tafel weist solche Würfe getrennt aus.
- **Bias-Erkennung:** Chi²-Test über die verbrauchten Werte je Quelle. Erst zwei auffällige Fenster in Folge tauschen den Pool aus.
- **Wartungsmodus:** Bei Verbindungsfehlern wird die Quelle pausiert und in einstellbarem Intervall neu geprüft.
- **Pool-HUD:** Füllstand der Pools über dem Chat-Eingabefeld.
- **Produktionstafel:** Krit-/Patzer-Statistik je Spieler (Session und gesamt), Ränge vom „Genossen“ bis zum „Helden der Sowjetunion“ bzw. „Volksfeind“, Trefferquote bei Systemen mit Erfolgsgraden, Schichtbericht („Prawda“) und Beförderungsmeldungen im Chat.
- **Würfel-Qualität:** Statistische Bewertung der Rohverteilung je Spieler (z-Test auf Glück, Chi²-Test auf Gleichverteilung, Bonferroni-korrigiert). Ein rotes Ergebnis ist ein Hinweis, kein Beweis.
- **Würfel-Konfiguration erzwingen:** Setzt die Würfelmethode jedes Spielers auf Chernobyl D.I.C.E zurück (abschaltbar).

## Unterstützte Spielsysteme

Jedes System wird über einen eigenen Parser ausgewertet (`scripts/systemParsers/`). Unbekannte Systeme laufen mit der Standardregel (natürliche Maximal- bzw. 1-Würfe als Krit/Patzer).

| System | ID | Besonderheit |
| --- | --- | --- |
| Pathfinder 2e | `pf2e` | Erfolgsgrad direkt vom System |
| D&D 5e | `dnd5e` | Nur der d20 zählt (natürliche 20/1, erweiterte Krit-Spannen bleiben außen vor). Trefferquote aus Angriffswürfen gegen genau ein Ziel mit bekannter RK |
| Shadowrun 5e | `shadowrun5e` | 6 = Krit, 1 = Patzer. Erfolgsgrad aus Erfolgen gegen Schwelle, Patzer und kritischem Patzer (ab 4 Nettoerfolgen kritischer Erfolg, Hausregel) |
| Imperium Maledictum | `impmal` | Auswertung aus dem System-Datenmodell, Ausgleich der systemeigenen Patzer-Schieflage |
| alle anderen | | Standardregel |

Ein neues System ergänzen: Parser von `GenericSystemParser` ableiten und in `scripts/systemParsers/factory.js` eintragen.

## Installation

Manifest-URL in Foundry unter *Module installieren* eintragen:

```
https://github.com/Anonymus484/chernobyl-dice/releases/latest/download/module.json
```

Danach das Modul in der Welt aktivieren.

## Einrichtung

Unter *Moduleinstellungen*:

1. **Chernobyl D.I.C.E Funktion aktivieren** einschalten (Hauptschalter).
2. **Reactor Key** eintragen und **D.I.C.E aktivieren**.
3. Optional **Random.org Fallback aktivieren** und den **Random.org API Key** eintragen.

Weitere Einstellungen: Poolgrößen, Batchgrößen, Nachlade-Schwellen, Bias-Schwelle, Entropie-Maximalalter, Wartungsintervall, gewertete Würfelgrößen, Inaktiv-Schwelle, Sortierung der Tafel, automatischer Schichtbericht und ein Audit-Modus für die Browser-Konsole.

## Bedienung

Die Produktionstafel öffnet sich über die Szenensteuerung (Radioaktiv-Symbol) oder per Chat-Befehl:

| Befehl | Wirkung |
| --- | --- |
| `/tafel` oder `/produktionstafel` | Tafel anzeigen |
| `/tafel reset` | Session-Statistik zurücksetzen (GM) |
| `/tafel reset alles` | Session- und Gesamtstatistik zurücksetzen (GM) |
| `/tafel neuberechnen` | Statistik aus dem Chat-Verlauf neu berechnen (GM) |

## Optionale Anbindung

Ist das Modul `auto-archive` aktiv, liest die Tafel dessen Archive als Historie mit, und die Szenensteuerung zeigt zusätzlich Knöpfe zum Archivieren und Lesen des Chat-Archivs.

## Datenschutz und Netzwerk

Das Modul ruft Zufallswerte von `https://dice.olschina.de/entropy` (Reactor Key im Header) und, falls aktiviert, von `https://api.random.org` ab. Es werden keine Spieldaten übertragen.

## Mitwirkende

Mitentwickelt mit [Claude](https://claude.com/claude-code) (Anthropic).
