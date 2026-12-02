import { MODULE_ID } from "./config.js";
import { S } from "./state.js";

export function createPoolStatusHUD() {
	document.getElementById("chernobyl-pool-hud")?.remove();

	const chatMsg = document.getElementById("chat-message");
	if (!chatMsg) return;

	const hud = document.createElement("div");
	hud.id = "chernobyl-pool-hud";

	chatMsg.insertAdjacentElement("beforebegin", hud);
	S.lastHudHTML = "";
	updatePoolStatusHUD();
}

export function updatePoolStatusHUD() {
	const hud = document.getElementById("chernobyl-pool-hud");
	if (!hud) return;

	const moduleOn = game.settings.get(MODULE_ID, "enableModule");
	const reactorOn = moduleOn && game.settings.get(MODULE_ID, "enableReactor");
	const cloudOn = moduleOn && game.settings.get(MODULE_ID, "enableCloud");

	if (!reactorOn && !cloudOn) {
		hud.style.display = "none";
		return;
	}
	hud.style.display = "flex";

	const makeBar = (current, max, primaryColor) => {
		const pct = max > 0 ? Math.min(100, Math.round((current / max) * 100)) : 0;
		const filled = Math.round(pct / 10);
		const bar = "█".repeat(filled) + "░".repeat(10 - filled);
		const color = pct > 50 ? primaryColor : pct > 20 ? "#ffcc00" : "#ff4444";
		return { pct, bar, color };
	};

	const sourceLinks = {
		reactor: { url: "https://dice.olschina.de/", title: "☢️ D.I.C.E – Daten-Integrator Communistischer Entscheidungsfindungen" },
		cloud: { url: "https://www.random.org/", title: "☁️ Random.org – Atmosphärisches Rauschen aus dem Westen" }
	};

	const linkSpan = (source, icon, color) => {
		const { url, title } = sourceLinks[source];
		return `<span class="cd-hud-link" style="color:${color}" title="${title}"
			onclick="window.open('${url}','_blank','noopener,noreferrer')">${icon}</span>`;
	};

	const makeMaintenanceChip = (source, icon, sinceTs, checkIntervalMin, healthCheckTs) => {
		const sinceMin = sinceTs > 0 ? Math.round((Date.now() - sinceTs) / 60000) : 0;
		const retryInSec = Math.max(0, Math.round((healthCheckTs + checkIntervalMin * 60000 - Date.now()) / 1000));
		const retryLabel = retryInSec > 60 ? `${Math.round(retryInSec / 60)}m` : `${retryInSec}s`;
		return `<span style="color:#ff6600;white-space:nowrap">${linkSpan(source, icon, "#ff6600")} <b>[WARTUNG]</b> ${sinceMin}m · R: ${retryLabel}</span>`;
	};

	const maxAge = game.settings.get(MODULE_ID, "entropyMaxAge");
	let parts = [];

	if (reactorOn) {
		if (S.maintenanceMode.reactor) {
			const interval = game.settings.get(MODULE_ID, "maintenanceCheckInterval");
			parts.push(makeMaintenanceChip("reactor", "☢️", S.maintenanceSince.reactor, interval, S.lastHealthCheck.reactor));
		} else {
			const max = game.settings.get(MODULE_ID, "reactorBufferSize");
			const current = S.reactorPool.length;
			const { pct, bar, color } = makeBar(current, max, "#33ff33");
			const fetch = S.isFetching.reactor ? " ⏳" : "";
			let ageHint = "";
			if (maxAge > 0 && S.poolFillTime.reactor > 0) {
				const ageMin = Math.round((Date.now() - S.poolFillTime.reactor) / 60000);
				const remaining = Math.max(0, maxAge - ageMin);
				const ageColor = ageMin > maxAge * 0.8 ? "#ff4444" : ageMin > maxAge * 0.5 ? "#ffcc00" : "#444";
				ageHint = ` <span style="color:${ageColor}">${remaining}m</span>`;
			}
			parts.push(`<span style="white-space:nowrap">${linkSpan("reactor", "☢️", "#88ff88")} <span style="color:${color};letter-spacing:-1px">[${bar}]</span> <span style="color:${color}">${pct}%${fetch}</span>${ageHint}</span>`);
		}
	}

	if (cloudOn) {
		if (S.maintenanceMode.cloud) {
			const interval = game.settings.get(MODULE_ID, "maintenanceCheckInterval");
			parts.push(makeMaintenanceChip("cloud", "☁️", S.maintenanceSince.cloud, interval, S.lastHealthCheck.cloud));
		} else {
			const max = game.settings.get(MODULE_ID, "cloudBufferSize");
			const current = S.cloudPool.length;
			const { pct, bar, color } = makeBar(current, max, "#99e6ff");
			const fetch = S.isFetching.cloud ? " ⏳" : "";
			let ageHint = "";
			if (maxAge > 0 && S.poolFillTime.cloud > 0) {
				const ageMin = Math.round((Date.now() - S.poolFillTime.cloud) / 60000);
				const remaining = Math.max(0, maxAge - ageMin);
				const ageColor = ageMin > maxAge * 0.8 ? "#ff4444" : ageMin > maxAge * 0.5 ? "#ffcc00" : "#444";
				ageHint = ` <span style="color:${ageColor}">${remaining}m</span>`;
			}
			parts.push(`<span style="white-space:nowrap">${linkSpan("cloud", "☁️", "#99e6ff")} <span style="color:${color};letter-spacing:-1px">[${bar}]</span> <span style="color:${color}">${pct}%${fetch}</span>${ageHint}</span>`);
		}
	}

	const html = parts.join('<span style="color:#333">│</span>');
	if (html === S.lastHudHTML) return;
	S.lastHudHTML = html;
	hud.innerHTML = html;
}
