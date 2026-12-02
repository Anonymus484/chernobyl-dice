import { MODULE_ID } from "./config.js";
import { S, MAX_RETRIES, MIN_FETCH_INTERVAL } from "./state.js";
import { reactorLog } from "./logger.js";

function acceptFloats(values, em) {
	const valid = values.filter(f => Number.isFinite(f) && f >= 0 && f < 1);
	if (valid.length < values.length) {
		reactorLog(`${em} ${values.length - valid.length} von ${values.length} Werten außerhalb [0, 1) verworfen!`, "warn");
	}
	return valid;
}

export async function fillReactorPool(isInitial = false) {
	if (!game.settings.get(MODULE_ID, "enableReactor")) return;
	const max = game.settings.get(MODULE_ID, "reactorBufferSize");
	const batch = Math.max(1, game.settings.get(MODULE_ID, "reactorBatchSize"));

	if (S.isFetching.reactor || S.reactorPool.length >= max) return;

	const now = Date.now();
	if (S.maintenanceMode.reactor) {
		const checkIntervalMs = game.settings.get(MODULE_ID, "maintenanceCheckInterval") * 60000;
		if (now - S.lastHealthCheck.reactor < checkIntervalMs) {
			return;
		}
		S.lastHealthCheck.reactor = now;
		reactorLog("🔧 [WARTUNG] Health-Check: Prüfe ob Server wieder online...", "warn");
	}

	if (now - S.lastFetchTime.reactor < MIN_FETCH_INTERVAL) return;
	S.lastFetchTime.reactor = now;

	S.isFetching.reactor = true;

	if (isInitial) {
		reactorLog("reactorInitialFill");
	} else {
		reactorLog("reactorRefill");
	}

	let attempt = 0;
	const maxRetries = MAX_RETRIES;

	try {
		const url = "https://dice.olschina.de/entropy";
		let fetchCount = isInitial ? Math.ceil((max - S.reactorPool.length) / batch) : 1;
		let success = false;

		for (let i = 0; i < fetchCount; i++) {
			success = false;
			while (!success && attempt < maxRetries) {
				try {
					const response = await fetch(`${url}?n=${batch}&size=4`, {
						headers: { 'X-Reactor-Key': game.settings.get(MODULE_ID, "reactorKey") }
					});

					if (response.ok) {
						const json = await response.json();
						const valid = Array.isArray(json.spaltprodukte) ? acceptFloats(json.spaltprodukte, "☢️") : null;
						if (valid?.length) {
							S.reactorPool.push(...valid);
							reactorLog(`☢️ Zufallspartikel extrahiert: ${S.reactorPool.length}/${max}`);
							success = true;
							S.retryCount.reactor = 0;
						} else if (valid) {
							attempt++;
							if (attempt < maxRetries) {
								reactorLog(`☢️ Lieferung nur Ausschuss (Versuch ${attempt}/${maxRetries}) - Qualitätskontrolle schlägt Alarm!`, "warn");
								await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
							}
						} else {
							break;
						}
					} else {
						attempt++;
						if (attempt < maxRetries) {
							reactorLog(`☢️ Brennstab-Lieferung abgelehnt (Versuch ${attempt}/${maxRetries}) - Bürokratische Hürden!`, "warn");
							await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
						}
					}
				} catch (e) {
					attempt++;
					if (attempt < maxRetries) {
						reactorLog(`☢️ Telegrafenleitung unterbrochen! (Versuch ${attempt}/${maxRetries}) - Genosse, repariere die Leitung!`, "warn");
						await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
					}
				}
			}
			if (!success) break;
		}

		if (!success) {
			S.retryCount.reactor++;
			if (S.retryCount.reactor >= MAX_RETRIES && !S.maintenanceMode.reactor) {
				S.maintenanceMode.reactor = true;
				S.maintenanceSince.reactor = Date.now();
				S.lastHealthCheck.reactor = Date.now();
				const interval = game.settings.get(MODULE_ID, "maintenanceCheckInterval");
				reactorLog(`🔧 [WARTUNG] ${MAX_RETRIES} Verbindungsfehler. Wechsle in Wartungsmodus (Retry alle ${interval} min).`, "warn");
			}
		}

		if (success) {
			reactorLog("reactorSuccess");
			S.poolFillTime.reactor = Date.now();
			if (S.maintenanceMode.reactor) {
				S.maintenanceMode.reactor = false;
				S.maintenanceSince.reactor = 0;
				S.retryCount.reactor = 0;
				reactorLog("🟢 [WARTUNG] Server wieder erreichbar! Normalbetrieb wird fortgesetzt.");
			}
		}
	} catch (e) {
		if (!S.maintenanceMode.reactor) {
			reactorLog("☢️ Funkstille zum Reaktor!", "error");
		}
		S.retryCount.reactor++;
		if (S.retryCount.reactor >= MAX_RETRIES && !S.maintenanceMode.reactor) {
			S.maintenanceMode.reactor = true;
			S.maintenanceSince.reactor = Date.now();
			S.lastHealthCheck.reactor = Date.now();
			const interval = game.settings.get(MODULE_ID, "maintenanceCheckInterval");
			reactorLog(`🔧 [WARTUNG] ${MAX_RETRIES} Verbindungsfehler. Wechsle in Wartungsmodus (Retry alle ${interval} min).`, "warn");
		}
	} finally {
		S.isFetching.reactor = false;
	}
}

export async function fillCloudPool(isInitial = false) {
	if (!game.settings.get(MODULE_ID, "enableCloud")) return;
	const max = game.settings.get(MODULE_ID, "cloudBufferSize");
	const batch = Math.max(1, game.settings.get(MODULE_ID, "cloudBatchSize"));

	if (S.isFetching.cloud || S.cloudPool.length >= max) return;

	const now = Date.now();
	if (S.maintenanceMode.cloud) {
		const checkIntervalMs = game.settings.get(MODULE_ID, "maintenanceCheckInterval") * 60000;
		if (now - S.lastHealthCheck.cloud < checkIntervalMs) {
			return;
		}
		S.lastHealthCheck.cloud = now;
		reactorLog("🔧 [WARTUNG-CLOUD] Health-Check: Prüfe Random.org...", "warn");
	}

	if (now - S.lastFetchTime.cloud < MIN_FETCH_INTERVAL) return;
	S.lastFetchTime.cloud = now;

	S.isFetching.cloud = true;

	if (isInitial) reactorLog("cloudInitialFill");
	else reactorLog("cloudRefill");

	let attempt = 0;
	const maxRetries = MAX_RETRIES;

	try {
		let needed = max - S.cloudPool.length;
		let fetchCount = isInitial ? Math.ceil(needed / batch) : 1;
		let success = false;

		for (let i = 0; i < fetchCount; i++) {
			const n = Math.min(batch, max - S.cloudPool.length);

			success = false;
			while (!success && attempt < maxRetries) {
				try {
					const response = await fetch("https://api.random.org/json-rpc/4/invoke", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							jsonrpc: "2.0",
							method: "generateDecimalFractions",
							params: {
								apiKey: game.settings.get(MODULE_ID, "randomOrgKey"),
								n: n,
								decimalPlaces: 10
							},
							id: 42
						})
					});

					if (response.ok) {
						const res = await response.json();
						const valid = res.result?.random?.data?.length ? acceptFloats(res.result.random.data, "☁️") : null;
						if (valid?.length) {
							S.cloudPool.push(...valid);
							reactorLog(`☁️ Cloud-Pool Stand: ${S.cloudPool.length}/${max}`);
							success = true;
							S.retryCount.cloud = 0;
						} else if (valid) {
							attempt++;
							if (attempt < maxRetries) {
								reactorLog(`☁️ Import nur Ausschuss (Versuch ${attempt}/${maxRetries}) - Zollkontrolle schlägt Alarm!`, "warn");
								await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
							}
						} else {
							reactorLog("☁️ Atmosphärenmessung ergab kein Ergebnis!", "error");
							break;
						}
					} else {
						attempt++;
						if (attempt < maxRetries) {
							reactorLog(`☁️ Kapitalistische Lieferung abgelehnt (Versuch ${attempt}/${maxRetries}) - Sanktionen!`, "warn");
							await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
						}
					}
				} catch (err) {
					attempt++;
					if (attempt < maxRetries) {
						reactorLog(`☁️ Satellitenverbindung gestört! (Versuch ${attempt}/${maxRetries}) - CIA-Sabotage?`, "warn");
						await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
					}
				}
			}
			if (!success) break;

			if (S.cloudPool.length >= max) break;
		}

		if (!success) {
			S.retryCount.cloud++;
			if (S.retryCount.cloud >= MAX_RETRIES && !S.maintenanceMode.cloud) {
				S.maintenanceMode.cloud = true;
				S.maintenanceSince.cloud = Date.now();
				S.lastHealthCheck.cloud = Date.now();
				const interval = game.settings.get(MODULE_ID, "maintenanceCheckInterval");
				reactorLog(`🔧 [WARTUNG-CLOUD] ${MAX_RETRIES} Verbindungsfehler. Wechsle in Wartungsmodus (Retry alle ${interval} min).`, "warn");
			}
		}

		if (success) {
			reactorLog("cloudSuccess");
			S.poolFillTime.cloud = Date.now();
			if (S.maintenanceMode.cloud) {
				S.maintenanceMode.cloud = false;
				S.maintenanceSince.cloud = 0;
				S.retryCount.cloud = 0;
				reactorLog("🟢 [WARTUNG-CLOUD] Random.org wieder erreichbar! Normalbetrieb fortgesetzt.");
			}
		}
	} catch (err) {
		if (!S.maintenanceMode.cloud) {
			reactorLog("☁️ Wolken verweigern jede Kooperation!", "error");
		}
		S.retryCount.cloud++;
		if (S.retryCount.cloud >= MAX_RETRIES && !S.maintenanceMode.cloud) {
			S.maintenanceMode.cloud = true;
			S.maintenanceSince.cloud = Date.now();
			S.lastHealthCheck.cloud = Date.now();
			const interval = game.settings.get(MODULE_ID, "maintenanceCheckInterval");
			reactorLog(`🔧 [WARTUNG-CLOUD] ${MAX_RETRIES} Verbindungsfehler. Wechsle in Wartungsmodus (Retry alle ${interval} min).`, "warn");
		}
	} finally {
		S.isFetching.cloud = false;
	}
}
