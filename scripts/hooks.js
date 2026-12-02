import { MODULE_ID, getRank } from "./config.js";
import { S } from "./state.js";
import { reactorLog } from "./logger.js";
import { migrateStats, normalizeTotalEntry, emptySessionEntry, applyDieOutcome, extractDieOutcomes, extractRawResults, applyRawResults, extractHitMiss, applyHitMiss, getFlatDieFaces, getTermSources, getTodayString, queueStatsUpdate, resolveRollUser, hasRolls, parseCountedFaces } from "./stats-utils.js";
import { getSystemParser } from "./systemParsers/factory.js";
import { adjustPoolSizes, reportDiceConfiguration, relabelDiceMethods, enforceDiceConfiguration } from "./dice-engine.js";
import { fillReactorPool, fillCloudPool } from "./entropy-pools.js";
import { createPoolStatusHUD, updatePoolStatusHUD } from "./hud.js";
import { claimPrimaryTab, isActiveGM } from "./primary.js";
import { ARCHIVE_ID, archiveActive, loadArchive, loadArchiveViewer } from "./archive-link.js";
import {
	showProductionBoard, resetProductionStats, rebuildProductionStatsFromHistory,
	catchUpProductionStats, postSessionReport, announceRankChanges, showRankNotification
} from "./production-board.js";

Hooks.once("i18nInit", relabelDiceMethods);

Hooks.on("clientSettingChanged", (key) => {
	if (key === `core.${Roll.DICE_CONFIGURATION_SETTING}`) enforceDiceConfiguration({ notify: true });
});

Hooks.on("preCreateChatMessage", (document, data, options, userId) => {
	const termSources = getTermSources(document);
	if (termSources.length === 0) return;
	const gaps = termSources.filter(s => s === null).length;

	const pending = S.rollsSourcesArray;
	const fill = pending.length >= gaps ? pending.slice(pending.length - gaps) : [];
	let k = 0;
	const sources = termSources.map(s => s ?? fill[k++] ?? null);

	document.updateSource({ [`flags.${MODULE_ID}.source`]: sources.findLast(Boolean) ?? S.lastDiceSource });
	document.updateSource({ [`flags.${MODULE_ID}.sources`]: sources });
	S.rollsSourcesArray = [];
});

Hooks.on("createChatMessage", (message, options, userId) => {
	if (!isActiveGM()) return;
	if (!hasRolls(message)) return;

	const author = resolveRollUser(message);
	if (!author) return;
	const authorId = author.id;

	const outcomes = extractDieOutcomes(message);
	if (outcomes.length === 0) return;
	const raw = extractRawResults(message);

	queueStatsUpdate((stats) => {
		if (S.countedMessages.has(message.id)) return false;
		S.countedMessages.add(message.id);

		const today = getTodayString();
		if (stats.sessionDate !== today) {
			if (game.settings.get(MODULE_ID, "autoShiftReport")) postSessionReport(stats.session, stats.sessionDate);
			stats.session = {};
			stats.sessionDate = today;
		}

		const oldRankKey = getRank(stats.total[authorId] ?? {}).key;

		const totalEntry = normalizeTotalEntry(stats.total[authorId]);
		const sessionEntry = stats.session[authorId] ?? emptySessionEntry();

		for (const { isCrit, isFumble, source, faces, result } of outcomes) {
			applyDieOutcome(totalEntry, isCrit, isFumble, source, faces, result);
			sessionEntry.rolls++;
			if (isCrit) sessionEntry.crits++;
			else if (isFumble) sessionEntry.fumbles++;
		}
		applyRawResults(totalEntry, raw);
		const hitMiss = extractHitMiss(message);
		applyHitMiss(totalEntry.hitStats, hitMiss);
		applyHitMiss((sessionEntry.hitStats ??= { critHit: 0, hit: 0, miss: 0, critMiss: 0 }), hitMiss);
		totalEntry.lastRoll = message.timestamp;
		sessionEntry.lastRoll = message.timestamp;
		totalEntry.byWeekday[new Date(message.timestamp).getDay()]++;

		stats.total[authorId] = totalEntry;
		stats.session[authorId] = sessionEntry;
		stats.lastProcessedTimestamp = Math.max(stats.lastProcessedTimestamp ?? 0, message.timestamp);

		const newRankKey = getRank(totalEntry).key;
		if (newRankKey !== oldRankKey) {
			announceRankChanges([{ name: author.name, fromKey: oldRankKey, toKey: newRankKey }]);
		}
	});
});

Hooks.on("chatMessage", (chatLog, message) => {
	const trimmed = message.trim().toLowerCase();
	if (trimmed === "/produktionstafel" || trimmed === "/tafel") {
		showProductionBoard();
		return false;
	}
	if (trimmed === "/tafel reset" || trimmed === "/produktionstafel reset") {
		resetProductionStats("session");
		return false;
	}
	if (trimmed === "/tafel reset alles" || trimmed === "/produktionstafel reset alles") {
		resetProductionStats("all");
		return false;
	}
	if (trimmed === "/tafel neuberechnen" || trimmed === "/produktionstafel neuberechnen") {
		rebuildProductionStatsFromHistory();
		return false;
	}
});

Hooks.on("getSceneControlButtons", (controls) => {
	controls.chernobylDice = {
		name: "chernobylDice",
		title: "Chernobyl D.I.C.E",
		icon: "fas fa-radiation",
		layer: null,
		order: 99,
		visible: true,
		tools: {
			board: {
				name: "board",
				order: 1,
				title: "Produktionstafel anzeigen",
				icon: "fas fa-list-ol",
				button: true,
				onChange: () => showProductionBoard()
			},
			resetSession: {
				name: "resetSession",
				order: 2,
				title: "Session-Statistik zurücksetzen (nur GM)",
				icon: "fas fa-rotate-left",
				button: true,
				visible: game.user.isGM,
				onChange: () => resetProductionStats("session")
			},
			resetAll: {
				name: "resetAll",
				order: 3,
				title: "Session + Gesamt-Statistik zurücksetzen (nur GM)",
				icon: "fas fa-trash",
				button: true,
				visible: game.user.isGM,
				onChange: () => resetProductionStats("all")
			},
			rebuildFromHistory: {
				name: "rebuildFromHistory",
				order: 4,
				title: "Aus Chat-Verlauf neu berechnen (nur GM)",
				icon: "fas fa-book",
				button: true,
				visible: game.user.isGM,
				onChange: () => rebuildProductionStatsFromHistory()
			},
			archiveNow: {
				name: "archiveNow",
				order: 5,
				title: "Ältere Spieltage jetzt archivieren (nur GM)",
				icon: "fas fa-box-archive",
				button: true,
				visible: game.user.isGM && archiveActive(),
				onChange: async () => (await loadArchive()).autoArchiveChat({ manual: true })
			},
			archiveView: {
				name: "archiveView",
				order: 6,
				title: "Chat-Archiv lesen und durchsuchen",
				icon: "fas fa-book-open",
				button: true,
				visible: archiveActive(),
				onChange: async () => (await loadArchiveViewer()).showArchiveViewer()
			}
		}
	};
});

Hooks.on("renderChatLog", () => createPoolStatusHUD());
Hooks.on("collapseSidebar", () => setTimeout(() => createPoolStatusHUD(), 50));
Hooks.on("activateChatLog", () => createPoolStatusHUD());

Hooks.on("renderPlayers", (app, element) => {
	const root = element instanceof HTMLElement ? element : element[0];
	if (!root) return;

	const stats = migrateStats(game.settings.get(MODULE_ID, "productionStats"));

	root.querySelectorAll("[data-user-id]").forEach(row => {
		row.querySelector(".chernobyl-rank-icon")?.remove();

		const rowUser = game.users.get(row.dataset.userId);
		if (!rowUser) return;

		if (rowUser.isGM) {
			if (rowUser === game.users.activeGM) {
				const crown = document.createElement("span");
				crown.className = "chernobyl-rank-icon";
				crown.textContent = "👑";
				crown.title = "☭ Aktiver GM: berechnet & speichert die Produktionsstatistik";
				if (!row.style.position) row.style.position = "relative";
				row.appendChild(crown);
			}
			return;
		}

		const userTotal = stats.total[row.dataset.userId];
		if (!userTotal) return;

		const rank = getRank(userTotal);
		const icon = document.createElement("span");
		icon.className = "chernobyl-rank-icon";
		icon.textContent = rank.label.split(" ")[0];
		icon.title = `${rank.label} — ${rank.reason}`;
		if (!row.style.position) row.style.position = "relative";
		row.appendChild(icon);
	});
});

Hooks.on("userConnected", () => {
	ui.players?.render();
	catchUpProductionStats();
});

let catchUpQueued;
const catchUpReady = new Promise(resolve => { catchUpQueued = resolve; });
Hooks.on(`${ARCHIVE_ID}.gate`, gates => gates.push((async () => {
	await catchUpReady;
	await queueStatsUpdate(() => false);
	return migrateStats(game.settings.get(MODULE_ID, "productionStats")).lastProcessedTimestamp ?? 0;
})()));

Hooks.once("ready", async () => {
	await claimPrimaryTab(catchUpProductionStats);
	catchUpProductionStats();
	catchUpQueued();
});

const animateOnExpand = (rollEl) => {
	const play = () => {
		const expanded = rollEl.classList.contains("expanded");
		for (const dieEl of rollEl.querySelectorAll(".die[data-chernobyl-anim]")) {
			dieEl.toggleAttribute("data-chernobyl-play", expanded);
		}
	};
	new MutationObserver(play).observe(rollEl, { attributes: true, attributeFilter: ["class"] });
	play();
};

Hooks.on("renderChatMessageHTML", (message, element) => {
	if (!message.isRoll) return;

	const source = message.getFlag(MODULE_ID, "source") || "unknown";
	const configs = {
		reactor: { em: "☢️", bg: "#1a4d1a", color: "#00ff04", label: "☢️ D.I.C.E", title: "☢️ (D)aten- (I)ntegrator (C)ommunistischer (E)ntscheidungsfindungen", link: "https://dice.olschina.de/" },
		cloud: { em: "🌩️", bg: "#003d5b", color: "#0fc3bdff", label: "☁️ CLOUD", title: "🛂 IMPORT-WARE: Entropie-Zukauf aus dem nicht-sozialistischen Ausland", link: "https://www.random.org/" },
		software: { em: "❗", bg: "#663300", color: "#FF0000", label: "⚠️ FOUNDRY", title: "🧮 BÜROKRATIE-MODUS: Mathematischer Zufall mangels physikalischer Spaltprodukte", link: "https://foundryvtt.com/api/v8/MersenneTwister.html" },
		unknown: { em: "", bg: "#333333", color: "#bbbbbb", label: "❔ UNBEKANNT", title: "🕵️ KGB-ALARM: Herkunft der Daten verschleiert – Untersuchung eingeleitet!" }
	};
	const c = configs[source] || configs.unknown;
	const diceTotal = element.querySelector(".dice-total");
	if (diceTotal) {
		const badge = document.createElement("div");
		badge.className = "chernobyl-badge";
		badge.style.setProperty("--cd-color", c.color);
		badge.style.setProperty("--cd-bg", c.bg);
		badge.innerHTML = c.link
			? `<span>${c.label}</span> <i class="fas fa-external-link-alt" style="font-size: 0.5rem;"></i>`
			: `<span>${c.label}</span>`;
		badge.title = c.title;

		if (c.link) badge.addEventListener("click", (event) => {
			event.preventDefault();
			window.open(c.link, '_blank', 'noopener,noreferrer');
		});
		diceTotal.insertAdjacentElement("afterend", badge);

		const sources = message.getFlag(MODULE_ID, "sources");
		const diceEls = element.querySelectorAll(".dice-roll .dice .die");
		const flatFaces = getFlatDieFaces(message);

		diceEls.forEach((dieEl, i) => {
			const dieSourceKey = sources ? (sources[i] || source) : source;
			const dc = configs[dieSourceKey] || configs.unknown;

			if (dieEl.dataset.chernobylMarked) return;
			dieEl.dataset.chernobylMarked = "true";

			dieEl.style.position = "relative";

			if (dieSourceKey !== "unknown") {
				dieEl.style.filter = `drop-shadow(0 0 1px ${dc.color})`;
			}

			const emojiNode = document.createElement("span");
			emojiNode.className = "chernobyl-die-emoji";
			emojiNode.textContent = dc.em;
			dieEl.appendChild(emojiNode);

			const dieValue = parseInt(dieEl.textContent.trim());
			const dieSides = flatFaces[i];
			const { isCrit, isFumble } = getSystemParser().classifyDie({
				faces: dieSides, result: dieValue, message, counted: parseCountedFaces()
			});

			if (isCrit) {
				dieEl.dataset.chernobylAnim = "crit";
				dieEl.style.filter = `drop-shadow(0 0 2px rgba(255, 204, 0, 0.8)) drop-shadow(0 0 1px ${dc.color})`;
			}
			else if (isFumble) {
				dieEl.dataset.chernobylAnim = "fumble";
				dieEl.style.filter = `drop-shadow(0 0 2px rgba(255, 0, 0, 0.6)) drop-shadow(0 0 1px ${dc.color})`;
			}
		});

		for (const rollEl of element.querySelectorAll(".dice-roll")) {
			if (rollEl.querySelector(".die[data-chernobyl-anim]")) animateOnExpand(rollEl);
		}
	}
});

Hooks.on('ready', () => {
	game.socket.on(`module.${MODULE_ID}`, (data) => {
		if (data?.action === "rankChanges" && Array.isArray(data.changes)) {
			data.changes.forEach(showRankNotification);
		}
	});

	createPoolStatusHUD();
	enforceDiceConfiguration().then(reportDiceConfiguration);

	let initialFillDone = false;
	const runInitialFill = () => {
		if (initialFillDone) return;
		initialFillDone = true;
		if (!game.settings.get(MODULE_ID, "enableModule")) return;
		Promise.allSettled([
			game.settings.get(MODULE_ID, "enableReactor") && fillReactorPool(true),
			game.settings.get(MODULE_ID, "enableCloud") && fillCloudPool(true)
		]).then(() => { S.fallbackWarnArmed = true; });
	};

	if (game.settings.get(MODULE_ID, "enableModule")) {
		reactorLog(game.settings.get(MODULE_ID, "enableReactor") ? "reactorStart" : "reactorStop");
		reactorLog(game.settings.get(MODULE_ID, "enableCloud") ? "cloudStart" : "cloudStop");
	}
	if (canvas?.ready) runInitialFill();
	else {
		Hooks.once("canvasReady", runInitialFill);
		setTimeout(runInitialFill, 15000);
	}

	setInterval(() => {
		if (!document.getElementById("chernobyl-pool-hud")) createPoolStatusHUD();

		const moduleOn = game.settings.get(MODULE_ID, "enableModule");
		if (moduleOn && initialFillDone) {
			adjustPoolSizes();

			const maxAge = game.settings.get(MODULE_ID, "entropyMaxAge");
			if (maxAge > 0) {
				const maxAgeMs = maxAge * 60 * 1000;
				if (game.settings.get(MODULE_ID, "enableReactor") &&
					S.poolFillTime.reactor > 0 && Date.now() - S.poolFillTime.reactor > maxAgeMs) {
					reactorLog("☢️ Entropie-Alterslimit erreicht – Frische Spaltprodukte werden geordert!");
					S.reactorPool = [];
					S.poolFillTime.reactor = 0;
					fillReactorPool(true);
				}
				if (game.settings.get(MODULE_ID, "enableCloud") &&
					S.poolFillTime.cloud > 0 && Date.now() - S.poolFillTime.cloud > maxAgeMs) {
					reactorLog("☁️ Cloud-Entropie veraltet – Atmosphärisches Rauschen wird erneuert!");
					S.cloudPool = [];
					S.poolFillTime.cloud = 0;
					fillCloudPool(true);
				}
			}

			if (game.settings.get(MODULE_ID, "aggressiveReload")) {
				if (game.settings.get(MODULE_ID, "enableReactor")) {
					const max = game.settings.get(MODULE_ID, "reactorBufferSize");
					const threshold = max * (game.settings.get(MODULE_ID, "reactorReloadPercentage") / 100);
					if (S.reactorPool.length < threshold) fillReactorPool(true);
				}
				if (game.settings.get(MODULE_ID, "enableCloud")) {
					const max = game.settings.get(MODULE_ID, "cloudBufferSize");
					const threshold = max * (game.settings.get(MODULE_ID, "cloudReloadPercentage") / 100);
					if (S.cloudPool.length < threshold) fillCloudPool(true);
				}
			}
		}

		updatePoolStatusHUD();

	}, 2000);
});
