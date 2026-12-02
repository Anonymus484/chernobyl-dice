import { getSystemParser } from "./systemParsers/factory.js";

export const MODULE_ID = "chernobyl-dice";

export const switchMessages = {
	master: {
		true: "☢️ MASTER SWITCH AKTIV: Das Zentralkomitee überwacht nun die Zufallsproduktion.",
		false: "☢️ MASTER SWITCH DEAKTIVIERT: Zufall läuft auf freiem Fuß – Vorsicht!"
	},
	reactor: {
		true: "☢️ REAKTOR AKTIVIERT: Glorreiche Partikelproduktion startet sofort.",
		false: "☢️ REAKTOR DEAKTIVIERT: Spaltprodukte nehmen Urlaub."
	},
	cloud: {
		true: "☁️ CLOUD AKTIVIERT: Atmosphärische Entropie wird angezapft.",
		false: "☁️ CLOUD DEAKTIVIERT: Wolken verweigern jede Kooperation."
	}
};

export const RANKS = {
	gulag: { label: "❄️ Sibirien-Kandidat", color: "#99ccff", bg: "#1a2a3d" },
	enemy: { label: "☠️ Volksfeind", color: "#ff6666", bg: "#4d0000" },
	soviethero: { label: "☭ Held der Sowjetunion", color: "#ffee55", bg: "#4d4400" },
	hero: { label: "🎖️ Träger des Leninordens", color: "#ffd700", bg: "#4d3d00" },
	stakhanovite: { label: "⭐ Stachanow-Arbeiter", color: "#66ddff", bg: "#003d4d" },
	watched: { label: "🕵️ Unter Beobachtung", color: "#ffaa33", bg: "#4d2600" },
	aktivist: { label: "🔨 Aktivist", color: "#aaffcc", bg: "#0d3d26" },
	comrade: { label: "☢️ Genosse", color: "#88ff88", bg: "#1a4d1a" }
};

const HIT_BONUS_MIN_SAMPLES = 10;
const HIT_BONUS_WEIGHT = 10;
const HIT_BONUS_MAX = 5;

function fmtPct(n, forceSign = false) {
	const sign = n < 0 ? "−" : (forceSign ? "+" : "");
	return `${sign}${Math.abs(n).toFixed(1)}%`;
}

export function getRank(stats = {}) {
	const crits = stats.crits || 0;
	const fumbles = stats.fumbles || 0;
	const rolls = stats.rolls || 0;
	const score = crits - fumbles;
	const rawRate = rolls > 0 ? (score / rolls) * 100 : 0;

	const baseline = getSystemParser().baselineRate ?? 0;
	const baseRate = rawRate - baseline;

	const h = stats.hitStats;
	const hitTotal = h ? (h.critHit || 0) + (h.hit || 0) + (h.miss || 0) + (h.critMiss || 0) : 0;
	let rate = baseRate;
	let hitNote = "";
	if (hitTotal >= HIT_BONUS_MIN_SAMPLES) {
		const hitRate = ((h.critHit || 0) + (h.hit || 0)) / hitTotal;
		const delta = Math.max(-HIT_BONUS_MAX, Math.min((hitRate - 0.5) * HIT_BONUS_WEIGHT, HIT_BONUS_MAX));
		if (Math.abs(delta) >= 0.05) {
			rate += delta;
			const label = delta > 0 ? "Treffer-Bonus" : "Treffer-Malus";
			hitNote = `${fmtPct(delta, true)} ${label} (${Math.round(hitRate * 100)}% Treffer)`;
		}
	}

	const steps = [`${crits}-${fumbles}/${rolls} = ${fmtPct(rawRate)}`];
	if (baseline !== 0) steps.push(`Regelwerk-Erwartungswert ${fmtPct(baseline)} bereinigt`);
	if (hitNote) steps.push(hitNote);
	const calcStr = steps.length > 1 ? `${steps.join(", ")} → ${fmtPct(rate)}` : steps[0];

	if (rolls >= 50 && rate <= -4) {
		return { ...RANKS.gulag, key: "gulag", reason: `Würfe (${rolls}) ≥ 50 und Netto-Quote (${calcStr}) ≤ −4%` };
	}
	if (rolls >= 20 && rate <= -2) {
		return { ...RANKS.enemy, key: "enemy", reason: `Würfe (${rolls}) ≥ 20 und Netto-Quote (${calcStr}) ≤ −2%` };
	}
	if (rolls >= 100 && rate >= 5) {
		return { ...RANKS.soviethero, key: "soviethero", reason: `Würfe (${rolls}) ≥ 100 und Netto-Quote (${calcStr}) ≥ +5%` };
	}
	if (rolls >= 50 && rate >= 3) {
		return { ...RANKS.hero, key: "hero", reason: `Würfe (${rolls}) ≥ 50 und Netto-Quote (${calcStr}) ≥ +3%` };
	}
	if (rolls >= 20 && rate >= 2) {
		return { ...RANKS.stakhanovite, key: "stakhanovite", reason: `Würfe (${rolls}) ≥ 20 und Netto-Quote (${calcStr}) ≥ +2%` };
	}
	if (rolls >= 10 && rate <= -1) {
		return { ...RANKS.watched, key: "watched", reason: `Würfe (${rolls}) ≥ 10 und Netto-Quote (${calcStr}) ≤ −1%` };
	}
	if (rolls >= 10 && rate >= 1) {
		return { ...RANKS.aktivist, key: "aktivist", reason: `Würfe (${rolls}) ≥ 10 und Netto-Quote (${calcStr}) ≥ +1%` };
	}
	return { ...RANKS.comrade, key: "comrade", reason: `Erfüllt kein anderes Kriterium (Würfe ${rolls}, Netto-Quote: ${calcStr}) - Standardrang` };
}

export const RANK_CRITERIA = [
	{ key: "soviethero", condition: "Würfe ≥ 100 UND Quote ≥ +5%" },
	{ key: "hero", condition: "Würfe ≥ 50 UND Quote ≥ +3%" },
	{ key: "stakhanovite", condition: "Würfe ≥ 20 UND Quote ≥ +2%" },
	{ key: "aktivist", condition: "Würfe ≥ 10 UND Quote ≥ +1%" },
	{ key: "comrade", condition: "sonst (Standardrang)" },
	{ key: "watched", condition: "Würfe ≥ 10 UND Quote ≤ −1%" },
	{ key: "enemy", condition: "Würfe ≥ 20 UND Quote ≤ −2%" },
	{ key: "gulag", condition: "Würfe ≥ 50 UND Quote ≤ −4%" }
];

export const RANK_ORDER = Object.fromEntries(RANK_CRITERIA.map((c, i) => [c.key, i]));

export const EMPTY_STAT_ENTRY = { crits: 0, fumbles: 0, rolls: 0 };
export const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
export const POOL_KEYS = ["reactor", "cloud", "software", "unknown"];
