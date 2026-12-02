import { MODULE_ID, POOL_KEYS } from "./config.js";
import { getSystemParser } from "./systemParsers/factory.js";
import { getDiceLikeTerms } from "./dice-terms.js";

export function emptyPoolCounters() {
	return Object.fromEntries(POOL_KEYS.map(k => [k, { crits: 0, fumbles: 0, rolls: 0 }]));
}

export function emptyHitStats() {
	return { critHit: 0, hit: 0, miss: 0, critMiss: 0 };
}

export function emptySessionEntry() {
	return { crits: 0, fumbles: 0, rolls: 0, hitStats: emptyHitStats(), lastRoll: null };
}

export function emptyTotalEntry() {
	return {
		crits: 0, fumbles: 0, rolls: 0,
		critStreak: { current: 0, best: 0 },
		fumbleStreak: { current: 0, best: 0 },
		dryStreak: { current: 0, best: 0 },
		byPool: emptyPoolCounters(),
		byDie: {},
		byWeekday: [0, 0, 0, 0, 0, 0, 0],
		hitStats: emptyHitStats(),
		lastRoll: null
	};
}

export function normalizeTotalEntry(entry) {
	const base = emptyTotalEntry();
	if (!entry) return base;
	return {
		...base,
		...entry,
		critStreak: { ...base.critStreak, ...(entry.critStreak ?? {}) },
		fumbleStreak: { ...base.fumbleStreak, ...(entry.fumbleStreak ?? {}) },
		dryStreak: { ...base.dryStreak, ...(entry.dryStreak ?? {}) },
		byPool: Object.fromEntries(POOL_KEYS.map(k => [k, { ...base.byPool[k], ...(entry.byPool?.[k] ?? {}) }])),
		byDie: entry.byDie ?? base.byDie,
		byWeekday: entry.byWeekday ?? base.byWeekday,
		hitStats: { ...base.hitStats, ...(entry.hitStats ?? {}) }
	};
}

function emptyDieEntry(faces) {
	return { crits: 0, fumbles: 0, rolls: 0, sum: 0, dist: new Array(faces).fill(0), rawDist: new Array(faces).fill(0), bySource: emptyPoolCounters() };
}

export function applyDieOutcome(entry, isCrit, isFumble, source, faces, result) {
	entry.rolls++;
	const poolKey = POOL_KEYS.includes(source) ? source : "unknown";
	const pool = entry.byPool[poolKey];
	pool.rolls++;

	let die = null, dieSource = null;
	if (faces) {
		const dieKey = String(faces);
		die = entry.byDie[dieKey] ?? emptyDieEntry(faces);
		if (!Array.isArray(die.dist) || die.dist.length < faces) {
			const grown = new Array(faces).fill(0);
			if (Array.isArray(die.dist)) die.dist.forEach((v, i) => { grown[i] = v; });
			die.dist = grown;
		}
		die.rolls++;
		die.sum += result;
		if (result >= 1 && result <= faces) die.dist[result - 1]++;
		dieSource = die.bySource[poolKey];
		dieSource.rolls++;
		entry.byDie[dieKey] = die;
	}

	if (isCrit) {
		entry.crits++;
		pool.crits++;
		if (die) { die.crits++; dieSource.crits++; }
		entry.critStreak.current++;
		entry.critStreak.best = Math.max(entry.critStreak.best, entry.critStreak.current);
		entry.fumbleStreak.current = 0;
		entry.dryStreak.current = 0;
	} else if (isFumble) {
		entry.fumbles++;
		pool.fumbles++;
		if (die) { die.fumbles++; dieSource.fumbles++; }
		entry.fumbleStreak.current++;
		entry.fumbleStreak.best = Math.max(entry.fumbleStreak.best, entry.fumbleStreak.current);
		entry.critStreak.current = 0;
		entry.dryStreak.current++;
		entry.dryStreak.best = Math.max(entry.dryStreak.best, entry.dryStreak.current);
	} else {
		entry.critStreak.current = 0;
		entry.fumbleStreak.current = 0;
		entry.dryStreak.current++;
		entry.dryStreak.best = Math.max(entry.dryStreak.best, entry.dryStreak.current);
	}
}

export function resolveRollUser(message) {
	let author = message.author;
	if (typeof author === "string") author = game.users.get(author);
	if (author && !author.isGM) return author;

	const actor = ChatMessage.getSpeakerActor?.(message.speaker) ?? game.actors?.get(message.speaker?.actor);
	if (!actor) return null;
	const owners = game.users.players.filter(u => actor.testUserPermission(u, "OWNER"));
	return owners.length === 1 ? owners[0] : null;
}

export function parseCountedFaces() {
	const raw = String(game.settings.get(MODULE_ID, "countedDice") ?? "").trim();
	if (!raw) return null;
	const faces = raw.split(",")
		.map(s => parseInt(s.trim(), 10))
		.filter(n => Number.isInteger(n) && n > 1);
	return faces.length > 0 ? new Set(faces) : null;
}

export function hasRolls(message) {
	return getSystemParser().hasRolls(message);
}

export function extractDieOutcomes(message) {
	const sources = message.getFlag(MODULE_ID, "sources") ?? [];
	const counted = parseCountedFaces();
	const parser = getSystemParser();
	let sourceIndex = 0;
	const outcomes = [];

	for (const roll of parser.getRolls(message)) {
		for (const die of getDiceLikeTerms(roll)) {
			for (const r of die.results) {
				const source = sources[sourceIndex] ?? "unknown";
				sourceIndex++;
				if (!r.active) continue;
				const { isCrit, isFumble } = parser.classifyDie({
					faces: die.faces, result: r.result, dieResult: r, message, counted
				});
				outcomes.push({ isCrit, isFumble: isFumble && !isCrit, source, faces: die.faces, result: r.result });
			}
		}
	}
	return outcomes;
}

export function extractRawResults(message) {
	const raw = [];
	for (const roll of getSystemParser().getRolls(message)) {
		for (const die of getDiceLikeTerms(roll)) {
			const kind = die.class ?? die.constructor?.name;
			if (kind === "Coin" || kind === "FateDie") continue;
			for (const r of die.results) {
				if (Number.isInteger(r.result) && r.result >= 1 && r.result <= die.faces) raw.push({ faces: die.faces, result: r.result });
			}
		}
	}
	return raw;
}

export function applyRawResults(entry, raw) {
	for (const { faces, result } of raw) {
		const die = (entry.byDie[String(faces)] ??= emptyDieEntry(faces));
		if (!Array.isArray(die.rawDist) || die.rawDist.length < faces) {
			const grown = new Array(faces).fill(0);
			if (Array.isArray(die.rawDist)) die.rawDist.forEach((v, i) => { grown[i] = v; });
			die.rawDist = grown;
		}
		die.rawDist[result - 1]++;
	}
}

export function systemSupportsHitMiss() {
	return getSystemParser().supportsHitMiss();
}

export function extractHitMiss(message) {
	return getSystemParser().extractHitMiss(message);
}

export function applyHitMiss(hitStats, key) {
	if (!key) return;
	hitStats[key] = (hitStats[key] ?? 0) + 1;
}

export function medianFromDist(dist) {
	if (!Array.isArray(dist)) return null;
	const total = dist.reduce((a, b) => a + b, 0);
	if (total === 0) return null;
	const target = total % 2 === 0 ? Math.floor(total / 2) : Math.floor(total / 2) + 1;
	let cum = 0;
	for (let i = 0; i < dist.length; i++) {
		cum += dist[i];
		if (cum >= target) return i + 1;
	}
	return null;
}

export function modeFromDist(dist) {
	if (!Array.isArray(dist)) return null;
	let best = 0, idx = -1;
	for (let i = 0; i < dist.length; i++) {
		if (dist[i] > best) { best = dist[i]; idx = i; }
	}
	return idx >= 0 ? idx + 1 : null;
}

export function getFlatDieFaces(message) {
	const faces = [];
	for (const roll of getSystemParser().getRolls(message)) {
		for (const die of getDiceLikeTerms(roll)) {
			for (const r of die.results) {
				faces.push(die.faces);
			}
		}
	}
	return faces;
}

export function getTermSources(message) {
	const sources = [];
	for (const roll of getSystemParser().getRolls(message)) {
		for (const die of getDiceLikeTerms(roll)) {
			const own = die.options?.chernobylSources;
			die.results.forEach((r, i) => sources.push(own?.[i] ?? null));
		}
	}
	return sources;
}

export function migrateStats(raw) {
	if (raw && (raw.total || raw.session)) {
		return {
			total: raw.total ?? {},
			session: raw.session ?? {},
			sessionDate: raw.sessionDate ?? null,
			lastProcessedTimestamp: raw.lastProcessedTimestamp ?? Date.now()
		};
	}
	return { total: raw ?? {}, session: {}, sessionDate: null, lastProcessedTimestamp: Date.now() };
}

export function getTodayString() {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

let statsQueue = Promise.resolve();
export function queueStatsUpdate(task) {
	statsQueue = statsQueue
		.then(async () => {
			const stats = migrateStats(foundry.utils.deepClone(game.settings.get(MODULE_ID, "productionStats")));
			const result = await task(stats);
			if (result === false) return;
			await game.settings.set(MODULE_ID, "productionStats", stats);
		})
		.catch(err => console.error("☢️ [Chernobyl D.I.C.E] | Statistik-Update fehlgeschlagen:", err));
	return statsQueue;
}
