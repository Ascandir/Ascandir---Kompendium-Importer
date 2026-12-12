# Ascandir - Kompendium Importer

Importiert Inhalte von **5e.tools** (alle Quellen + Partnered) in eigene Foundry-Kompendien: sortiert, mit einheitlichen Icons und mit funktionierender Automatisierung.

Foundry v14 · dnd5e 6.x · unabhängig von Plutonium (verträgt sich aber damit)

## Installation

Manifest-URL in Foundry unter „Modul installieren“:

```
https://github.com/Ascandir/Ascandir---Kompendium-Importer/releases/latest/download/module.json
```

## Bedienung

Kompendium-Seitenleiste → **„5e.tools Import“** (oder Ascandir Manager / Spieleinstellungen).

1. Reiter wählen: Zauber, Gegenstände, Bestiarium, Talente, Klassenoptionen, Spezies, Hintergründe, Klassen.
2. **Filter** wie auf 5e.tools: einmal klicken = einschließen (blau), zweimal = ausschließen (rot), dreimal = aus. Rechtsklick geht rückwärts. Quellen sind nach Gruppen sortiert (Offiziell, Abenteuer, Partnered, Universes Beyond, Sonstige, Prerelease).
3. Einzelne Einträge anhaken, „Gefilterte auswählen“ oder Kopf-Häkchen für alle. Die Auswahl bleibt pro Reiter erhalten, du kannst also Zauber und Monster in einem Rutsch importieren.
4. **Importieren.** Vorhandenes wird übersprungen (eigene Kennung, auf Wunsch zusätzlich gleicher Name). Ein Abbruch ist jederzeit möglich, der nächste Lauf macht dort weiter.

**Partnered:** Knopf „Partnered“ → Dateien aus dem 5e.tools-Homebrew-Repository anhaken.

## Ordner in den Kompendien

| Kompendium | Ordner |
|---|---|
| Zauber | Grad → Schule (z. B. *Grad 3 / Hervorrufung*) |
| Gegenstände | Art → Seltenheit (z. B. *Waffen / Selten*) |
| Monster & NSC | Kreaturtyp → Herausforderungsgrad |
| Talente | Kategorie (Herkunft, Allgemein, Kampfstil, Epische Gabe …) |
| Klassenoptionen | Art (Invocations, Maneuvers, Metamagic …) |
| Spezies | Spezies → Spezies-Merkmale |
| Hintergründe | Hintergründe / Hintergrund-Merkmale |
| Klassen | Klasse → Klassenmerkmale / Unterklassen → Unterklasse |

Ordnernamen deutsch oder englisch (Einstellung). Die Einträge selbst bleiben englisch wie auf 5e.tools.

## Automatisierung (Hybrid)

1. **SRD-Vorlage:** Gibt es den Eintrag im dnd5e-SRD (5.1/5.2), werden dessen fertige Aktivitäten und Effekte übernommen. Guidance bekommt z. B. einen Effekt pro Fertigkeit, angewendet über die Chat-Karte auf das Ziel-Token. Weitere Kompendien lassen sich als Vorlage freigeben.
2. **Regeln:** Aus den 5e.tools-Daten entstehen Angriffe, Rettungswürfe (mit Schaden, „halber Schaden“), Heilung, Hochstufen, Flächen, Zielanzahl, Zustände als Effekte, Boni (RK, Bless/Bane, Vorteil, Resistenzen, Bewegung, Sinne), magische Boni, Ladungen, gebundene Zauber (Zauberstab → wirkt Zauber aus deinem Kompendium). Monster bekommen feste Treffer- und SG-Werte, Aufladung, Legendäre Aktionen, Hortaktionen und ihre Zauber. Klassen bekommen Trefferpunkte, Übungen, Merkmale je Stufe, Attributsverbesserungen, Unterklassen-Stufe und Skalenwerte (z. B. Hinterhältiger Angriff).
3. **KI (optional):** Was die Regeln nicht sicher abbilden, geht an die KI. Sie liefert einen einfachen Bauplan, das Modul prüft ihn (nur erlaubte Felder) und baut daraus die Aktivitäten. Ohne KI werden solche Einträge markiert und lassen sich später per **„KI-Nachbearbeitung“** fertigstellen. Gegenstands-Varianten (z. B. alle Flame Tongue-Waffen) teilen sich eine KI-Antwort.

### KI-Anbieter

Einstellungen → „Importer & KI einrichten“. Schlüssel und Einstellungen liegen **nur in deinem Browser**, nicht in der Welt.

| Anbieter | Kosten | Hinweis |
|---|---|---|
| Lokale KI (LM Studio, Ollama, KoboldCpp) | kostenlos | LM Studio: Server starten + CORS aktivieren. Ollama: `http://localhost:11434/v1`, `OLLAMA_ORIGINS=*` |
| Google Gemini | kostenloser Tarif | Schlüssel in Google AI Studio; im Gratis-Tarif nutzt Google die Anfragen zur Verbesserung |
| OpenRouter | kostenlose `:free`-Modelle | 50 Anfragen/Tag (1000 nach einmalig 10 $). Mit 5 Einträgen pro Anfrage = 250 Einträge/Tag |
| Groq | kostenloser Tarif | schnell, Limits pro Minute/Tag |
| OpenAI / Anthropic Claude | bezahlt | Haiku bzw. kleine Modelle reichen meist |

„Modelle laden“ holt die verfügbaren Modelle des Anbieters, „Verbindung testen“ prüft alles. Ist das Tageslimit erreicht, pausiert die KI, der Import läuft weiter und markiert den Rest für später.

## Icons & Bilder

Alle Icons stammen von **[game-icons.net](https://game-icons.net)** (über 4000 Motive, CC BY 3.0) und werden beim Import im gleichen Stil gerendert: Farbverlauf je Zauberschule bzw. Seltenheit (Monster rot, Talente bronze, Klassen petrol …), Bronzerahmen, helles Motiv. Gespeichert werden sie als WebP im Foundry-Datenordner unter `ascandir-kompendium/icons/…` (ein Kompendium kann selbst keine Bilder enthalten, es verweist darauf). Gleiches Motiv + gleiche Farbe = eine Datei, das spart Platz.

Monster-Token und -Porträts kommen von 5e.tools und werden ebenfalls lokal gespeichert (`ascandir-kompendium/bestiary/…`, abschaltbar).

Optional wählt die KI das passende Motiv aus den besten Kandidaten (bessere Treffer, mehr Anfragen).

## Lizenzen

- Icons: game-icons.net, CC BY 3.0. Autoren: Lorc, Delapouite, John Colburn, Felbrigg, John Redman, Carl Olsen, Sbed, PriorBlue, Willdabeast, Viscious Speed, Lord Berandas, Irongamer, HeavenlyDog, Lucas, Faithtoken, Skoll, Andy Meneely, Cathelineau, Darkzaitzev, Delapouite, Guard13007, Kier Heyl, Lucasms, Pepijn Poolman, Pierre Leducq, Quoting, Rihlsul, Sparker, SpencerDub, Starseeker, Zajkonur, Zeromancer u. a.
- Inhalte: werden zur Laufzeit von 5e.tools geladen, nicht mit dem Modul verteilt.
