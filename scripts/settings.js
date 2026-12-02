import { MODULE_ID, switchMessages } from "./config.js";
import { S } from "./state.js";
import { reactorLog } from "./logger.js";
import { fillReactorPool, fillCloudPool } from "./entropy-pools.js";
import { overrideDice, enforceDiceConfiguration } from "./dice-engine.js";
import { updatePoolStatusHUD } from "./hud.js";
import { refreshProductionBoard } from "./production-board.js";

Hooks.once('init', () => {
	const dataModel = foundry.documents.BaseChatMessage.metadata.flags;
	if (dataModel) {
		dataModel[MODULE_ID] = { source: "string" };
	}

	game.settings.register(MODULE_ID, "enableModule", {
		name: "Chernobyl D.I.C.E Funktion aktivieren",
		hint: "Deaktiviert das komplette Würfelsystem-Override.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: value => {
			reactorLog(switchMessages.master[value]);
			if (!value) {
				S.reactorPool = [];
				S.cloudPool = [];
			} else {
				if (game.settings.get(MODULE_ID, "enableReactor")) fillReactorPool(true);
				if (game.settings.get(MODULE_ID, "enableCloud")) fillCloudPool(true);
			}
			updatePoolStatusHUD();
		}
	});

	game.settings.register(MODULE_ID, "enableReactor", {
		name: "D.I.C.E aktivieren",
		hint: "Nutzt D.I.C.E als primäre Quelle.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: value => {
			reactorLog(switchMessages.reactor[value]);
			if (!value) {
				S.reactorPool = [];
			} else {
				fillReactorPool(true);
			}
			updatePoolStatusHUD();
		}
	});
	game.settings.register(MODULE_ID, "reactorKey", {
		name: "Reactor Key",
		scope: "world",
		config: true,
		type: String,
		default: "",
		onChange: () => {
			S.reactorPool = [];
			S.poolFillTime.reactor = 0;
			if (game.settings.get(MODULE_ID, "enableModule") && game.settings.get(MODULE_ID, "enableReactor")) fillReactorPool(true);
		}
	});
	game.settings.register(MODULE_ID, "reactorBufferSize", {
		name: "D.I.C.E Pool",
		scope: "world",
		config: true,
		type: Number,
		range: { min: 5, max: 500, step: 5 },
		default: 50
	});
	game.settings.register(MODULE_ID, "reactorBatchSize", {
		name: "D.I.C.E Batchgröße",
		scope: "world",
		config: true,
		type: Number,
		range: { min: 1, max: 100, step: 1 },
		default: 25
	});
	game.settings.register(MODULE_ID, "reactorReloadPercentage", {
		name: "D.I.C.E Nachlade-Schwellenwert (%)",
		hint: "Bei wie viel Prozent Rest-Entropie soll aus dem D.I.C.E nachgeladen werden?",
		scope: "world",
		config: true,
		range: { min: 10, max: 100, step: 1 },
		default: 15,
		type: Number
	});
	game.settings.register(MODULE_ID, "aggressiveReload", {
		name: "Aggressives Nachladen",
		hint: "Sofort nachladen wenn Pool unter Schwellenwert fällt (bei jedem Wurf + 2s-Check). Deaktivieren = nur noch bei expliziter Anforderung nachladen.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});
	game.settings.register(MODULE_ID, "auditConsole", {
		name: "Audit-Modus (Würfel-Nachweis)",
		hint: "Diagnose-Werkzeug für die Browser-Konsole (F12), nur für dich (Client-Einstellung). Im Normalbetrieb aus lassen. Wenn aktiv:<br>" +
			"<b>Würfel-Nachweis:</b> Jeder Wurf wird mit Quelle (Reaktor/Cloud/Software), Roh-Zufallswert und daraus berechneter Augenzahl protokolliert, damit sich jedes Ergebnis nachrechnen lässt. Alle 100 Züge folgt eine Verteilungstabelle (d4-d20) mit Chi²-Test, ob die Würfel gleichmäßig fallen.<br>" +
			"Aus = es wird nichts aufgezeichnet oder ausgegeben.",
		scope: "client",
		config: true,
		type: Boolean,
		default: false
	});
	game.settings.register(MODULE_ID, "biasThreshold", {
		name: "Bias Detection Schwellenwert (Chi²)",
		hint: "Chi-Square Schwellenwert für Bias-Erkennung (Standard: 13.28 für 99% Konfidenz bei df=4). Der Pool wird erst nach zwei auffälligen Checks in Folge ausgetauscht.",
		scope: "world",
		config: true,
		type: Number,
		range: { min: 6, max: 30, step: 0.01 },
		default: 13.28
	});
	game.settings.register(MODULE_ID, "autoPoolSizing", {
		name: "Automatische Pool-Größen-Anpassung",
		hint: "Pool-Größe basierend auf Nutzung automatisch anpassen",
		scope: "world",
		config: true,
		type: Boolean,
		default: false
	});
	game.settings.register(MODULE_ID, "entropyMaxAge", {
		name: "Entropie-Maximalalter (Minuten)",
		hint: "Entropie-Pools werden nach dieser Zeit automatisch erneuert (0 = deaktiviert). Empfohlen: 60–240 Minuten.",
		scope: "world",
		config: true,
		type: Number,
		default: 0,
		range: { min: 0, max: 240, step: 1 }
	});
	game.settings.register(MODULE_ID, "maintenanceCheckInterval", {
		name: "Wartungsmodus Wiederholungsintervall (Minuten)",
		hint: "Wie lange nach einem Verbindungsfehler gewartet wird, bevor erneut versucht wird den Server zu erreichen.",
		scope: "world",
		config: true,
		type: Number,
		default: 5,
		range: { min: 1, max: 60, step: 1 }
	});

	game.settings.register(MODULE_ID, "enableCloud", {
		name: "Random.org Fallback aktivieren",
		hint: "Nutzt atmosphärisches Rauschen als Backup.",
		scope: "world",
		config: true,
		type: Boolean,
		default: false,
		onChange: value => {
			reactorLog(switchMessages.cloud[value]);
			if (!value) {
				S.cloudPool = [];
			} else {
				fillCloudPool(true);
			}
			updatePoolStatusHUD();
		}
	});

	game.settings.register(MODULE_ID, "randomOrgKey", {
		name: "Random.org API Key",
		scope: "world",
		config: true,
		type: String,
		default: "",
		onChange: () => {
			S.cloudPool = [];
			S.poolFillTime.cloud = 0;
			if (game.settings.get(MODULE_ID, "enableModule") && game.settings.get(MODULE_ID, "enableCloud")) fillCloudPool(true);
		}
	});

	game.settings.register(MODULE_ID, "cloudBufferSize", {
		name: "Random.org Pool",
		scope: "world",
		config: true,
		type: Number,
		range: { min: 5, max: 300, step: 5 },
		default: 30
	});
	game.settings.register(MODULE_ID, "cloudBatchSize", {
		name: "Random.org Batchgröße",
		scope: "world",
		config: true,
		type: Number,
		range: { min: 1, max: 100, step: 1 },
		default: 15
	});
	game.settings.register(MODULE_ID, "cloudReloadPercentage", {
		name: "Random.org Nachlade-Schwellenwert (%)",
		hint: "Bei wie viel Prozent Rest-Entropie soll aus Random.org nachgeladen werden?",
		scope: "world",
		config: true,
		range: { min: 10, max: 100, step: 1 },
		default: 15,
		type: Number
	});

	game.settings.register(MODULE_ID, "countedDice", {
		name: "Gewertete Würfel für Krit/Patzer",
		hint: "Kommagetrennte Seitenzahlen (z.B. \"20\" oder \"20,100\"), deren Maximalwurf/1er als Krit/Patzer in die Produktionstafel eingehen. Leer = alle Würfelgrößen zählen (dann zählt auch jede 6 auf einem d6-Schadenswurf als Krit). Gilt nur für Systeme ohne eigene Krit-Regel: Shadowrun 5e (6 = Krit, 1 = Patzer) und Imperium Maledictum (Doppelwurf-Regel) bringen ihre eigenen Regeln mit und ignorieren diesen Filter. Nach einer Änderung ggf. \"/tafel neuberechnen\" ausführen.",
		scope: "world",
		config: true,
		type: String,
		default: ""
	});

	game.settings.register(MODULE_ID, "inactiveDays", {
		name: "Inaktiv-Schwelle (Tage)",
		hint: "Ab wie vielen Tagen ohne Wurf ein Genosse als inaktiv gilt. Über den Schalter in der Produktionstafel lassen sich solche Genossen ausblenden.",
		scope: "world",
		config: true,
		type: Number,
		default: 30,
		range: { min: 1, max: 3650, step: 1 },
		onChange: () => refreshProductionBoard()
	});

	game.settings.register(MODULE_ID, "hideInactiveBoard", {
		name: "Inaktive Genossen ausblenden",
		hint: "Blendet in der Produktionstafel Genossen aus, deren letzter Wurf länger als die Inaktiv-Schwelle zurückliegt. Die Daten bleiben erhalten und zählen weiter mit.",
		scope: "world",
		config: true,
		type: Boolean,
		default: false,
		onChange: () => refreshProductionBoard()
	});

	game.settings.register(MODULE_ID, "boardSortMode", {
		name: "Sortierung der Produktionstafel",
		hint: "Reihenfolge der Genossen in der Produktionstafel. Trefferquoten-Kriterien wirken nur bei Systemen mit Erfolgsgraden.",
		scope: "world",
		config: true,
		type: String,
		choices: {
			rank: "Nach Rang (Rang → Krit-Score)",
			hitRate: "Nach Trefferquote",
			rankCritsHit: "Rang → Krits → Trefferquote",
			rankCrits: "Rang → Krits"
		},
		default: "rank",
		onChange: () => refreshProductionBoard()
	});

	game.settings.register(MODULE_ID, "productionStats", {
		scope: "world",
		config: false,
		type: Object,
		default: {},
		onChange: () => {
			ui.players?.render();
			refreshProductionBoard();
		}
	});

	game.settings.register(MODULE_ID, "autoShiftReport", {
		name: "Schichtbericht automatisch posten",
		hint: "Beim ersten Wurf oder Laden an einem neuen Kalendertag wird der Prawda-Bericht über die vergangene Schicht automatisch in den Chat gepostet und die Session zurückgesetzt.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});

	game.settings.register(MODULE_ID, "forceDiceMethod", {
		name: "Würfel-Konfiguration erzwingen",
		hint: "Setzt die Würfel-Konfiguration jedes Spielers auf Chernobyl D.I.C.E zurück, beim Start und nach jeder Änderung im Menü. Schließt auch \"Manuelle Eingabe\" (echte Würfel) und Würfelmethoden anderer Module aus. Ausschalten, wenn Spieler eigene Würfel eintragen sollen.",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: () => enforceDiceConfiguration()
	});

	reactorLog("📚 Bürokratie erledigt: Zufall nun offiziell staatlich überwacht.");

	if (!CONFIG.Dice._chernobylOriginalRandom) {
		CONFIG.Dice._chernobylOriginalRandom = CONFIG.Dice.randomUniform;
	}
	overrideDice();
});
