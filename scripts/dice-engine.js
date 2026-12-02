import { MODULE_ID } from "./config.js";
import { S, BIAS_WINDOW, AUDIT_LOG_SIZE, AUDIT_DICE, AUDIT_REPORT_INTERVAL } from "./state.js";
import { reactorLog } from "./logger.js";
import { fillReactorPool, fillCloudPool } from "./entropy-pools.js";
import { isActiveGM } from "./primary.js";

function detectBias(source) {
	const samples = S.biasWindow[source];
	const sampleCount = samples.length;
	if (sampleCount < BIAS_WINDOW) return false;
	S.biasWindow[source] = [];

	const intervals = new Array(5).fill(0);
	const expected = sampleCount / 5;

	for (const val of samples) {
		const idx = Math.min(Math.floor(val * 5), 4);
		intervals[idx]++;
	}

	let chiSquare = 0;
	for (let i = 0; i < 5; i++) {
		chiSquare += Math.pow(intervals[i] - expected, 2) / expected;
	}

	const threshold = game.settings.get(MODULE_ID, "biasThreshold") || 13.28;

	if (chiSquare > threshold) {
		S.biasStrikes[source]++;
		reactorLog(`⚠️ ${source.toUpperCase()} BIAS VERDACHT (${S.biasStrikes[source]}/2): Chi²=${chiSquare.toFixed(2)} (n=${sampleCount})`, "warn");
	} else {
		S.biasStrikes[source] = 0;
	}

	if (S.biasStrikes[source] >= 2) {
		S.biasStrikes[source] = 0;
		return true;
	}
	return false;
}

function pickPreferredSource() {
	if (!game.settings.get(MODULE_ID, "enableModule")) return "software";
	if (game.settings.get(MODULE_ID, "enableReactor") && S.reactorPool.length > 0) return "reactor";
	if (game.settings.get(MODULE_ID, "enableCloud") && S.cloudPool.length > 0) return "cloud";
	return "software";
}

function getNextRawInt(source) {
	let f, src;
	if (source === "reactor" && S.reactorPool.length > 0) { f = S.reactorPool.shift(); src = "reactor"; }
	else if ((source === "reactor" || source === "cloud") && S.cloudPool.length > 0
		&& (source === "cloud" || game.settings.get(MODULE_ID, "enableCloud"))) { f = S.cloudPool.shift(); src = "cloud"; }
	else { f = CONFIG.Dice._chernobylOriginalRandom(); src = "software"; }
	if (src !== "software") S.biasWindow[src].push(f);
	return { f, r: Math.floor(f * 0x100000000), src };
}

function drawUniform() {
	const { f, r, src } = getNextRawInt(pickPreferredSource());
	return { val: r / 0x100000000, raw: f, src };
}

const REFILL_WAIT_MS = 3000;
const REFILL_POLL_MS = 50;
let refillWaitExhausted = false;

function reachableSources() {
	if (!game.settings.get(MODULE_ID, "enableModule")) return [];
	const out = [];
	if (game.settings.get(MODULE_ID, "enableReactor") && !S.maintenanceMode.reactor) out.push("reactor");
	if (game.settings.get(MODULE_ID, "enableCloud") && !S.maintenanceMode.cloud) out.push("cloud");
	return out;
}

async function awaitEntropy() {
	if (pickPreferredSource() !== "software") {
		refillWaitExhausted = false;
		return;
	}
	if (refillWaitExhausted) return;
	const deadline = Date.now() + REFILL_WAIT_MS;
	while (Date.now() < deadline) {
		const reachable = reachableSources();
		if (reachable.length === 0) return;
		if (reachable.includes("reactor")) fillReactorPool(false);
		if (reachable.includes("cloud")) fillCloudPool(false);
		await new Promise(resolve => setTimeout(resolve, REFILL_POLL_MS));
		if (pickPreferredSource() !== "software") return;
	}
	refillWaitExhausted = true;
}

function checkAggressiveReload() {
	if (!game.settings.get(MODULE_ID, "aggressiveReload")) return;
	if (game.settings.get(MODULE_ID, "enableReactor")) {
		const max = game.settings.get(MODULE_ID, "reactorBufferSize");
		const threshold = max * (game.settings.get(MODULE_ID, "reactorReloadPercentage") / 100);
		if (S.reactorPool.length < threshold) fillReactorPool(false);
	}
	if (game.settings.get(MODULE_ID, "enableCloud")) {
		const max = game.settings.get(MODULE_ID, "cloudBufferSize");
		const threshold = max * (game.settings.get(MODULE_ID, "cloudReloadPercentage") / 100);
		if (S.cloudPool.length < threshold) fillCloudPool(false);
	}
}

export function adjustPoolSizes() {
	if (!isActiveGM()) return;
	if (!game.settings.get(MODULE_ID, "autoPoolSizing")) return;

	const now = Date.now();
	const ADJUSTMENT_INTERVAL = 120000;

	if (now - S.lastUsageAdjustment < ADJUSTMENT_INTERVAL) return;
	S.lastUsageAdjustment = now;

	const totalUsage = S.usageStats.reactor + S.usageStats.cloud + S.usageStats.software;
	if (totalUsage < 100) return;

	const reactorFreq = S.usageStats.reactor / totalUsage;
	const cloudFreq = S.usageStats.cloud / totalUsage;

	const baseReactorSize = 50;
	const baseCloudSize = 30;

	const targetReactorSize = Math.floor(baseReactorSize * (1 + reactorFreq * 2));
	const targetCloudSize = Math.floor(baseCloudSize * (1 + cloudFreq * 2));

	const newReactorSize = Math.min(Math.max(targetReactorSize, 20), 200);
	const newCloudSize = Math.min(Math.max(targetCloudSize, 10), 100);

	if (newReactorSize !== game.settings.get(MODULE_ID, "reactorBufferSize")) {
		reactorLog(`☢️ Fünfjahrplan angepasst: Produktionskapazität ${game.settings.get(MODULE_ID, "reactorBufferSize")} → ${newReactorSize} (Auslastung: ${(reactorFreq * 100).toFixed(1)}%)`);
		game.settings.set(MODULE_ID, "reactorBufferSize", newReactorSize);
	}

	if (newCloudSize !== game.settings.get(MODULE_ID, "cloudBufferSize")) {
		reactorLog(`☁️ Importquote angepasst: ${game.settings.get(MODULE_ID, "cloudBufferSize")} → ${newCloudSize} (Auslastung: ${(cloudFreq * 100).toFixed(1)}%)`);
		game.settings.set(MODULE_ID, "cloudBufferSize", newCloudSize);
	}

	S.usageStats = { reactor: 0, cloud: 0, software: 0 };
}

function recordAudit(raw, val, src) {
	if (!game.settings.get(MODULE_ID, "auditConsole")) return;
	S.auditLog.push({ seq: ++S.auditSeq, t: Date.now(), raw, val, src });
	if (S.auditLog.length > AUDIT_LOG_SIZE) S.auditLog.shift();

	if (!(val >= 0 && val < 1)) {
		S.auditInvalid++;
		console.error(`☢️ [Audit #${S.auditSeq}] UNGÜLTIG ${src} raw=${raw} val=${val} - außerhalb [0, 1), nicht in der Verteilung`);
		return;
	}

	S.auditDistTotal++;
	for (const faces of Object.keys(AUDIT_DICE)) {
		const counts = (S.auditDist[faces] ??= new Array(Number(faces)).fill(0));
		counts[Math.ceil((1 - val) * faces) - 1]++;
	}

	console.log(`☢️ [Audit #${S.auditSeq}] ${src} raw=${raw} val=${val} (d6=${Math.ceil((1 - val) * 6)}, d20=${Math.ceil((1 - val) * 20)})`);
	if (S.auditDistTotal % AUDIT_REPORT_INTERVAL === 0) auditReport();
}

export function auditReport() {
	const n = S.auditDistTotal;
	const rows = {};
	for (const [faces, limit] of Object.entries(AUDIT_DICE)) {
		const counts = S.auditDist[faces];
		if (!counts) continue;
		const exp = n / faces;
		const chi2 = counts.reduce((sum, c) => sum + (c - exp) ** 2 / exp, 0);
		rows[`d${faces}`] = { ...Object.fromEntries(counts.map((c, i) => [i + 1, c])), "Chi²": +chi2.toFixed(2), "Grenze 99%": limit, "Urteil": exp < 5 ? "zu wenig Daten" : chi2 > limit ? "AUFFÄLLIG" : "ok" };
	}
	console.log(`☢️ [Audit] Verteilung über ${n} Züge (Erwartung je Augenzahl = Züge/Größe), ungültig verworfen: ${S.auditInvalid}, Rejection-Verwürfe: ${S.rejectedDraws}`);
	console.table(rows);
	return rows;
}

export function auditReset() {
	S.auditDist = {};
	S.auditDistTotal = 0;
	S.auditInvalid = 0;
	S.rejectedDraws = 0;
}

function trackFallback(src) {
	if (src !== "software") {
		const max = game.settings.get(MODULE_ID, `${src}BufferSize`);
		const threshold = max * (game.settings.get(MODULE_ID, `${src}ReloadPercentage`) / 100);
		if (S[`${src}Pool`].length >= threshold) S.fallbackWarnArmed = true;
		return;
	}
	if (!S.fallbackWarnArmed || !game.settings.get(MODULE_ID, "enableModule")) return;
	if (!game.settings.get(MODULE_ID, "enableReactor") && !game.settings.get(MODULE_ID, "enableCloud")) return;
	S.fallbackWarnArmed = false;
	reactorLog("⚠️ Entropie-Pools leer - Würfe kommen aus Foundrys Software-Zufall!", "warn");
	ui.notifications.warn("Chernobyl D.I.C.E: Entropie-Pools leer - Würfe kommen bis auf Weiteres aus Foundrys Software-Zufall (Mersenne Twister).");
}

function recordDraw(val, raw, src) {
	recordAudit(raw, val, src);
	trackFallback(src);
	S.lastDiceSource = src;
	S.usageStats[src]++;
}

async function fulfillTerm(term) {
	await awaitEntropy();
	const faces = term.faces;
	if (!Number.isInteger(faces) || faces < 1) {
		const { val, raw, src } = drawUniform();
		recordDraw(val, raw, src);
		(term.options.chernobylSources ??= []).push(src);
		afterDraws(new Set([src]));
		return term.mapRandomFace(val);
	}
	const threshold = 0x100000000 % faces;
	let f, r, src, m;
	for (;;) {
		({ f, r, src } = getNextRawInt(pickPreferredSource()));
		m = r * faces;
		if (m % 0x100000000 >= threshold) break;
		S.rejectedDraws++;
	}
	recordDraw(r / 0x100000000, f, src);
	(term.options.chernobylSources ??= []).push(src);
	afterDraws(new Set([src]));
	return faces - Math.floor(m / 0x100000000);
}

const ROLL_SOURCES_MAX = 1000;

export function overrideDice() {
	const mod = game.modules.get(MODULE_ID);
	if (mod) mod.api = { ...(mod.api ?? {}), auditReport, auditReset };

	const { fulfillment } = CONFIG.Dice;
	fulfillment.methods.chernobyl = { label: "Chernobyl D.I.C.E", interactive: false, handler: fulfillTerm };
	fulfillment.defaultMethod = "chernobyl";
	if (fulfillment.methods.mersenne) fulfillment.methods.mersenne.handler = fulfillTerm;

	CONFIG.Dice.randomUniform = function (batchSize = 1) {
		const results = [];
		const usedSources = new Set();

		for (let i = 0; i < batchSize; i++) {
			const { val, raw, src } = drawUniform();
			results.push(val);
			recordDraw(val, raw, src);
			S.rollsSourcesArray.push(src);
			usedSources.add(src);
		}

		if (S.rollsSourcesArray.length > ROLL_SOURCES_MAX) S.rollsSourcesArray = S.rollsSourcesArray.slice(-ROLL_SOURCES_MAX);
		afterDraws(usedSources);
		return results.length === 1 ? results[0] : results;
	};
}

export function relabelDiceMethods() {
	const { setProperty } = foundry.utils;
	setProperty(game.i18n.translations, "DICE.FULFILLMENT.Default", "Chernobyl D.I.C.E (Standard)");
	setProperty(game.i18n.translations, "DICE.FULFILLMENT.Mersenne", "Chernobyl D.I.C.E (Twister nur als Rückfall)");
}

export async function enforceDiceConfiguration({ notify = false } = {}) {
	if (!game.settings.get(MODULE_ID, "forceDiceMethod")) return;
	const config = game.settings.get("core", Roll.DICE_CONFIGURATION_SETTING) ?? {};
	const forced = config.default === "chernobyl" && Object.values(config).every(m => !m || m === "chernobyl");
	if (forced) return;
	await game.settings.set("core", Roll.DICE_CONFIGURATION_SETTING, { default: "chernobyl" });
	reactorLog(`🎲 Würfel-Konfiguration auf Chernobyl D.I.C.E festgesetzt (vorher: ${JSON.stringify(config)}).`);
	if (notify) ui.notifications.info("Chernobyl D.I.C.E: Die Würfel-Konfiguration ist vom Spielleiter festgelegt und wurde zurückgesetzt.");
}

export function reportDiceConfiguration() {
	const { methods } = CONFIG.Dice.fulfillment;
	const config = game.settings.get("core", Roll.DICE_CONFIGURATION_SETTING) ?? {};
	for (const [denomination, method] of Object.entries(config)) {
		if (!method || method === "chernobyl" || !methods[method] || methods[method].interactive) continue;
		const label = denomination === "default" ? "Standard" : denomination;
		if (method === "mersenne") {
			const msg = `Würfel-Konfiguration (${label}): 'Mersenne Twister' läuft über D.I.C.E, der Twister nur noch als Rückfall.`;
			reactorLog(`🎲 ${msg}`);
			ui.notifications.info(msg);
		} else {
			const msg = `Würfel-Konfiguration (${label}): '${method}' umgeht D.I.C.E - diese Würfe stammen nicht aus dem Reaktor.`;
			reactorLog(`⚠️ ${msg}`, "warn");
			ui.notifications.warn(msg);
		}
	}
}

function afterDraws(usedSources) {
	if (!game.settings.get(MODULE_ID, "enableModule")) return;
	if (usedSources.has("reactor") && detectBias("reactor")) {
		reactorLog("☢️ Reaktor-Pool zeigt wiederholt Bias - Pool wird ausgetauscht!", "warn");
		S.reactorPool = [];
		fillReactorPool(false);
	}
	if (usedSources.has("cloud") && detectBias("cloud")) {
		reactorLog("☁️ Cloud-Pool zeigt wiederholt Bias - Pool wird ausgetauscht!", "warn");
		S.cloudPool = [];
		fillCloudPool(false);
	}
	checkAggressiveReload();
}
