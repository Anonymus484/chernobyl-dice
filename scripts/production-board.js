import { MODULE_ID, RANKS, RANK_CRITERIA, RANK_ORDER, getRank, EMPTY_STAT_ENTRY, WEEKDAYS, POOL_KEYS } from "./config.js";
import {
	migrateStats, normalizeTotalEntry, emptyTotalEntry, emptySessionEntry, applyDieOutcome,
	extractDieOutcomes, extractRawResults, applyRawResults, extractHitMiss, applyHitMiss, systemSupportsHitMiss, medianFromDist, modeFromDist,
	parseCountedFaces, getTodayString, resolveRollUser, queueStatsUpdate, hasRolls
} from "./stats-utils.js";
import { getSystemParser } from "./systemParsers/factory.js";
import { archiveActive, loadArchive } from "./archive-link.js";
import { isActiveGM } from "./primary.js";
import { S } from "./state.js";
import { assessPlayer, QUALITY_LEVELS, QUALITY_RED, QUALITY_YELLOW, QUALITY_MIN_LUCK } from "./quality.js";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

const POOL_LABELS = { reactor: "☢️ Reactor", cloud: "☁️ Cloud", software: "⚠️ Software" };
const POOL_ICONS = { reactor: "☢️", cloud: "☁️", software: "⚠️", unknown: "❔" };

function getHitSummary(entry) {
	const h = entry.hitStats;
	if (!h) return null;
	const critHit = h.critHit ?? 0, hit = h.hit ?? 0, miss = h.miss ?? 0, critMiss = h.critMiss ?? 0;
	const total = critHit + hit + miss + critMiss;
	if (total === 0) return null;
	const hits = critHit + hit;
	return { total, hits, misses: total - hits, critHit, critMiss, rate: Math.round((hits / total) * 100) };
}

function buildHitBadge(entry) {
	if (!systemSupportsHitMiss()) return "";
	const hit = getHitSummary(entry);
	if (!hit || hit.total < 10) return "";
	const color = hit.rate >= 60 ? "#66ff88" : hit.rate <= 35 ? "#ff6666" : "#ffcc66";
	const title = `Trefferquote ${hit.rate}% (${hit.hits}/${hit.total}) · kritische Treffer: ${hit.critHit}, kritische Fehlschläge: ${hit.critMiss}`;
	return ` <span class="cd-hit-badge" style="--cd-hit:${color}" title="${title}">🎯 ${hit.rate}%</span>`;
}

function getFunFacts(entry) {
	const critStreak = entry.critStreak.best > 0 ? `${entry.critStreak.best}` : "–";
	const fumbleStreak = entry.fumbleStreak.best > 0 ? `${entry.fumbleStreak.best}` : "–";
	const dryStreak = entry.dryStreak.best > 0 ? `${entry.dryStreak.current} Würfen (Rekord: ${entry.dryStreak.best})` : "–";
	const hitSummary = getHitSummary(entry);
	const hit = !systemSupportsHitMiss()
		? null
		: (hitSummary
			? `${hitSummary.rate}% (${hitSummary.hits}/${hitSummary.total}, ⭐${hitSummary.critHit} / 💥${hitSummary.critMiss})`
			: "–");

	const favoritePool = ["reactor", "cloud", "software"]
		.map(key => ({ key, ...entry.byPool[key] }))
		.filter(p => p.rolls > 0)
		.sort((a, b) => b.rolls - a.rolls)[0];
	const pool = favoritePool
		? `${POOL_LABELS[favoritePool.key]} (${Math.round((favoritePool.crits / favoritePool.rolls) * 100)}% Kritquote)`
		: "–";

	const busiestCount = Math.max(...entry.byWeekday);
	const busiestDay = busiestCount > 0 ? WEEKDAYS[entry.byWeekday.indexOf(busiestCount)] : "–";

	const lastRoll = entry.lastRoll ? new Date(entry.lastRoll).toLocaleDateString("de-DE") : "–";

	return { critStreak, fumbleStreak, dryStreak, hit, pool, busiestDay, lastRoll };
}

function buildDieTable(entry) {
	const dieTypes = Object.entries(entry.byDie)
		.map(([faces, d]) => ({ faces: Number(faces), ...d }))
		.filter(d => d.rolls > 0)
		.sort((a, b) => a.faces - b.faces);
	if (dieTypes.length === 0) return "";

	const counted = parseCountedFaces();

	const rows = dieTypes.map(d => {
		const avg = d.sum / d.rolls;
		const avgPct = Math.round((avg / d.faces) * 100);
		const eligible = !counted || counted.has(d.faces);
		const hasDist = Array.isArray(d.dist);
		const maxCount = hasDist ? (d.dist[d.faces - 1] ?? 0) : d.crits;
		const oneCount = hasDist ? (d.dist[0] ?? 0) : d.fumbles;
		const critRate = Math.round((maxCount / d.rolls) * 100);
		const fumbleRate = Math.round((oneCount / d.rolls) * 100);
		const infoTitle = eligible ? "" : ` title="Nicht gewertet – zählt nicht für Krit/Patzer/Rang, nur zur Information"`;
		const bySource = POOL_KEYS
			.map(key => ({ key, ...d.bySource[key] }))
			.filter(s => s.rolls > 0)
			.map(s => `${POOL_ICONS[s.key]} ${s.rolls}`)
			.join("&nbsp;&nbsp;");
		return `<tr>
			<td class="cd-l">d${d.faces}</td>
			<td class="cd-c">${d.rolls}</td>
			<td class="cd-c">${avg.toFixed(1)} (${avgPct}%)</td>
			<td class="cd-c" style="color:${eligible ? "#ff8844" : "#666"}"${infoTitle}>${critRate}%</td>
			<td class="cd-c" style="color:${eligible ? "#ff6666" : "#666"}"${infoTitle}>${fumbleRate}%</td>
			<td class="cd-l" style="white-space:nowrap">${bySource || "–"}</td>
		</tr>`;
	}).join("");

	return `
		<table class="cd-die-table">
			<colgroup>
				<col style="width:14%"><col style="width:12%"><col style="width:18%">
				<col style="width:10%"><col style="width:10%"><col style="width:36%">
			</colgroup>
			<thead>
				<tr>
					<th class="cd-l">WÜRFEL</th>
					<th class="cd-c">WÜRFE</th>
					<th class="cd-c">Ø (%)</th>
					<th class="cd-c">🔥</th>
					<th class="cd-c">💀</th>
					<th class="cd-l">QUELLE</th>
				</tr>
			</thead>
			<tbody>${rows}</tbody>
		</table>`;
}

const HIST_MAX_BARS = 100;

function distToBars(dist, faces) {
	if (faces <= HIST_MAX_BARS) {
		return dist.map((count, i) => ({
			count,
			title: `${i + 1}: ${count}×`,
			crit: i + 1 === faces,
			fumble: i === 0
		}));
	}
	const binSize = Math.ceil(faces / HIST_MAX_BARS);
	const bars = [];
	for (let lo = 0; lo < faces; lo += binSize) {
		const hi = Math.min(lo + binSize, faces);
		let count = 0;
		for (let i = lo; i < hi; i++) count += dist[i] ?? 0;
		bars.push({
			count,
			title: `${lo + 1}–${hi}: ${count}×`,
			crit: hi === faces,
			fumble: lo === 0
		});
	}
	return bars;
}

function buildDistributions(entry) {
	const dice = Object.entries(entry.byDie)
		.map(([faces, d]) => ({ faces: Number(faces), ...d }))
		.filter(d => Array.isArray(d.dist) && d.rolls > 0)
		.sort((a, b) => a.faces - b.faces);
	if (dice.length === 0) return "";

	const blocks = dice.map(d => {
		const median = medianFromDist(d.dist);
		const mode = modeFromDist(d.dist);
		const avg = d.sum / d.rolls;
		const head = `<span class="cd-hist-die">d${d.faces}</span> n=${d.rolls} · Ø ${avg.toFixed(1)} · Median ${median ?? "–"} · Modus ${mode ?? "–"}`;

		const barData = distToBars(d.dist, d.faces);
		const max = Math.max(...barData.map(b => b.count));
		const bars = barData.map(b => {
			const pct = b.count === 0 ? 0 : Math.max(8, Math.round((b.count / max) * 100));
			const mod = b.crit ? " cd-hist-crit" : b.fumble ? " cd-hist-fumble" : "";
			return `<span class="cd-hist-bar${mod}" style="height:${pct}%" title="${b.title}"></span>`;
		}).join("");

		return `<div class="cd-hist">
			<div class="cd-hist-head">${head}</div>
			<div class="cd-hist-bars">${bars}</div>
		</div>`;
	}).join("");

	return `<div class="cd-hist-wrap">${blocks}</div>`;
}

const fmtP = p => p === null ? "–" : p < 0.0001 ? "< 0,01 %" : `${(p * 100).toFixed(2).replace(".", ",")} %`;

function buildQualityBadge(entry) {
	const q = assessPlayer(entry);
	const lv = QUALITY_LEVELS[q.level];
	const detail = q.level === "none"
		? `noch keine Würfelgröße mit mind. ${QUALITY_MIN_LUCK} Würfen`
		: `${q.tests} Tests, kleinster korrigierter p-Wert ${fmtP(q.pAdj)} (d${q.worst.faces})`;
	return ` <span class="cd-quality" title="Würfel-Qualität: ${lv.label} – ${detail}">${lv.icon}</span>`;
}

function buildQualityTable(entry) {
	const q = assessPlayer(entry);
	if (q.dice.length === 0) return "";
	const rows = q.dice.map(d => {
		const lv = QUALITY_LEVELS[d.level];
		const luck = d.z === null ? "–" : `z ${d.z.toFixed(2)} · p ${fmtP(d.pLuck)}`;
		const chi = d.chi2 === null ? "–" : `χ² ${d.chi2.toFixed(1)} · p ${fmtP(d.pChi2)}`;
		return `<tr>
			<td class="cd-l">d${d.faces}</td>
			<td class="cd-c">${d.n}</td>
			<td class="cd-c">${d.mean.toFixed(2)} (${((d.faces + 1) / 2).toFixed(1)})</td>
			<td class="cd-c">${luck}</td>
			<td class="cd-c">${chi}</td>
			<td class="cd-l" style="color:${lv.color}">${lv.icon} ${lv.label}</td>
		</tr>`;
	}).join("");
	return `
		<table class="cd-die-table">
			<colgroup>
				<col style="width:10%"><col style="width:10%"><col style="width:14%">
				<col style="width:22%"><col style="width:22%"><col style="width:22%">
			</colgroup>
			<thead>
				<tr>
					<th class="cd-l">QUALITÄT</th>
					<th class="cd-c">ALLE</th>
					<th class="cd-c">Ø (ERW.)</th>
					<th class="cd-c">GLÜCK</th>
					<th class="cd-c">VERTEILUNG</th>
					<th class="cd-l">URTEIL</th>
				</tr>
			</thead>
			<tbody>${rows}</tbody>
		</table>
		<div class="cd-board-note">Bewertet alle gewürfelten Ergebnisse inkl. verworfener (Vorteil, Neuwurf).
			p = Wahrscheinlichkeit für so ein Ergebnis mit fairen Würfeln. Ampel nach Bonferroni-Korrektur über
			${q.tests} Test${q.tests === 1 ? "" : "s"}: 🔴 unter ${fmtP(QUALITY_RED)}, 🟡 unter ${fmtP(QUALITY_YELLOW)}.
			Statistischer Hinweis, kein Beweis.</div>`;
}

function buildDetailsRow(entry) {
	if (entry.rolls === 0) return "";
	const facts = getFunFacts(entry);
	const dieTable = buildDieTable(entry);
	const distributions = buildDistributions(entry);
	const quality = buildQualityTable(entry);

	return `<tr><td colspan="5" class="cd-details-cell">
		<details>
			<summary class="cd-summary">🔍 Details &amp; Würfeltypen</summary>
			<div class="cd-funfacts">
				<span>🔥 Beste Krit-Serie: ${facts.critStreak}</span> ·
				<span>💀 Schlimmste Patzer-Serie: ${facts.fumbleStreak}</span> ·
				<span>☢️ Unfallfrei seit ${facts.dryStreak}</span> ·
				${facts.hit !== null ? `<span>🎯 Trefferquote: ${facts.hit}</span> ·` : ""}
				<span>⚙️ Lieblingspool: ${facts.pool}</span> ·
				<span>📅 Aktivster Tag: ${facts.busiestDay}</span> ·
				<span>🕐 Letzter Wurf: ${facts.lastRoll}</span>
			</div>
			${dieTable}
			${quality}
			${distributions}
		</details>
	</td></tr>`;
}

function buildRankLegend() {
	const rows = RANK_CRITERIA.map(({ key, condition }) => {
		const rank = RANKS[key];
		return `<tr>
			<td style="color:${rank.color};white-space:nowrap">${rank.label}</td>
			<td style="color:#999">${condition}</td>
		</tr>`;
	}).join("");

	return `
		<details class="cd-legend">
			<summary class="cd-summary">❓ Wie werden Ränge vergeben?</summary>
			<table>
				<tbody>${rows}</tbody>
			</table>
			<div class="cd-legend-hint">
				Sortiert von bestem zu schlechtestem Rang. Score = Krit − Patzer. Erfüllt jemand mehrere
				Kriterien gleichzeitig, gewinnt automatisch der speziellere/bessere Rang (z.B. "Held" schlägt "Stachanow-Arbeiter").
				Basiert auf der Gesamt-Statistik (Karriere), nicht der Session.
				${systemSupportsHitMiss() ? `Die Trefferquote verschiebt die effektive Quote symmetrisch um bis zu ±5%:
				über 50% als Bonus (bessere Titel), unter 50% als Malus.` : ""}
				Der eigene Rang-Tooltip (Mauszeiger über dem Rang) zeigt die konkrete Begründung mit den echten Zahlen.
			</div>
			${buildSystemNote()}
		</details>`;
}

function buildSystemNote() {
	const parser = getSystemParser();
	const baseline = parser.baselineRate ?? 0;
	const baselineNote = baseline !== 0
		? ` Das Regelwerk ist nicht symmetrisch (Erwartungswert ${baseline.toFixed(1)}%); diese eingebaute
		   Schieflage wird herausgerechnet, damit die Rangschwellen systemübergreifend gelten.`
		: "";

	return `
		<div class="cd-legend-hint">
			<strong>☭ Werksnorm für ${parser.label}:</strong> ${parser.rulesNote}${baselineNote}
		</div>`;
}

let openBoardApp = null;

function buildBoardContent() {
	const stats = migrateStats(game.settings.get(MODULE_ID, "productionStats"));
	const userIds = new Set([...Object.keys(stats.total), ...Object.keys(stats.session)]);

	const entries = [...userIds]
		.map(userId => {
			const total = normalizeTotalEntry(stats.total[userId]);
			return {
				user: game.users.get(userId),
				total,
				session: stats.session[userId] ?? EMPTY_STAT_ENTRY,
				rank: getRank(total)
			};
		})
		.filter(e => e.user && !e.user.isGM);

	const cmpRankTier = (a, b) => RANK_ORDER[a.rank.key] - RANK_ORDER[b.rank.key];
	const cmpScore = (a, b) => (b.total.crits - b.total.fumbles) - (a.total.crits - a.total.fumbles);
	const cmpCrits = (a, b) => (b.total.crits || 0) - (a.total.crits || 0);
	const cmpHit = (a, b) => {
		if (!systemSupportsHitMiss()) return 0;
		const sa = getHitSummary(a.total), sb = getHitSummary(b.total);
		if (!!sa !== !!sb) return sa ? -1 : 1;
		if (!sa) return 0;
		if (sb.rate !== sa.rate) return sb.rate - sa.rate;
		return sb.total - sa.total;
	};
	const chain = (...cmps) => (a, b) => {
		for (const c of cmps) { const d = c(a, b); if (d !== 0) return d; }
		return 0;
	};

	const comparators = {
		rank: chain(cmpRankTier, cmpScore),
		hitRate: chain(cmpHit, cmpRankTier, cmpScore),
		rankCritsHit: chain(cmpRankTier, cmpCrits, cmpHit, cmpScore),
		rankCrits: chain(cmpRankTier, cmpCrits, cmpScore)
	};
	const sortMode = game.settings.get(MODULE_ID, "boardSortMode");
	entries.sort(comparators[sortMode] ?? comparators.rank);

	const hideInactive = game.settings.get(MODULE_ID, "hideInactiveBoard");
	const inactiveDays = game.settings.get(MODULE_ID, "inactiveDays") || 30;
	const cutoff = Date.now() - inactiveDays * 86400000;
	const isActive = e => e.total.lastRoll && e.total.lastRoll >= cutoff;
	const inactiveCount = entries.filter(e => !isActive(e)).length;
	const shownEntries = hideInactive ? entries.filter(isActive) : entries;

	const inactiveNote = (hideInactive && inactiveCount > 0)
		? `<div class="cd-board-note">🚷 ${inactiveCount} inaktive${inactiveCount === 1 ? "r Genosse" : " Genossen"} ausgeblendet (kein Wurf seit ${inactiveDays} Tagen)</div>`
		: "";

	const rows = shownEntries.length === 0
		? `<tr><td colspan="5" class="cd-empty">${entries.length === 0
			? "Noch keine Produktionsdaten erfasst. Die Genossen müssen erst würfeln!"
			: "Alle erfassten Genossen gelten als inaktiv und sind ausgeblendet."}</td></tr>`
		: shownEntries.map(e => {
			const rank = e.rank;
			return `<tr>
				<td class="cd-l" style="color:${rank.color}" title="${rank.reason}">${rank.label}${buildHitBadge(e.total)}</td>
				<td class="cd-l">${esc(e.user.name)}${buildQualityBadge(e.total)}</td>
				<td class="cd-c cd-crit">${e.session.crits} / ${e.total.crits}</td>
				<td class="cd-c cd-fumble">${e.session.fumbles} / ${e.total.fumbles}</td>
				<td class="cd-c cd-muted">${e.session.rolls} / ${e.total.rolls}</td>
			</tr>${buildDetailsRow(e.total)}`;
		}).join("");

	return `
		<div id="chernobyl-board-content" class="cd-board">
			<div class="cd-board-note">Werte: Session / Gesamt</div>
			${inactiveNote}
			${buildRankLegend()}
			<table class="cd-table">
				<thead>
					<tr>
						<th class="cd-l">RANG</th>
						<th class="cd-l">GENOSSE</th>
						<th>KRIT</th>
						<th>PATZER</th>
						<th>WÜRFE</th>
					</tr>
				</thead>
				<tbody>${rows}</tbody>
			</table>
		</div>`;
}

export function showProductionBoard() {
	openBoardApp = new foundry.applications.api.DialogV2({
		window: { title: "☭ Produktionstafel des Zentralkomitees", icon: "fas fa-radiation", resizable: true },
		content: buildBoardContent(),
		buttons: [{ action: "close", label: "Schließen", default: true }],
		position: { width: 820 }
	});
	openBoardApp.addEventListener("close", () => { openBoardApp = null; }, { once: true });
	openBoardApp.render(true);
}

export function refreshProductionBoard() {
	if (!openBoardApp?.rendered) return;
	const contentEl = openBoardApp.element?.querySelector("#chernobyl-board-content");
	if (!contentEl) return;
	contentEl.outerHTML = buildBoardContent();
}

export function postSessionReport(session, dateLabel) {
	const entries = Object.entries(session ?? {})
		.map(([id, s]) => {
			const h = s.hitStats ?? {};
			const hitTotal = (h.critHit ?? 0) + (h.hit ?? 0) + (h.miss ?? 0) + (h.critMiss ?? 0);
			const hits = (h.critHit ?? 0) + (h.hit ?? 0);
			return {
				user: game.users.get(id),
				crits: s.crits ?? 0, fumbles: s.fumbles ?? 0, rolls: s.rolls ?? 0,
				hitTotal, hits, hitRate: hitTotal > 0 ? Math.round((hits / hitTotal) * 100) : null,
				lastRoll: s.lastRoll ?? 0
			};
		})
		.filter(e => e.user && e.rolls > 0);
	if (entries.length === 0) return;

	const lastRollTs = Math.max(...entries.map(e => e.lastRoll));
	const lastRollStr = lastRollTs > 0
		? new Date(lastRollTs).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })
		: null;

	const totalRolls = entries.reduce((sum, e) => sum + e.rolls, 0);
	const totalCrits = entries.reduce((sum, e) => sum + e.crits, 0);
	const totalFumbles = entries.reduce((sum, e) => sum + e.fumbles, 0);
	const totalHitAttempts = entries.reduce((sum, e) => sum + e.hitTotal, 0);
	const totalHits = entries.reduce((sum, e) => sum + e.hits, 0);

	const best = [...entries].sort((a, b) => b.crits - a.crits)[0];
	const worst = [...entries].sort((a, b) => b.fumbles - a.fumbles)[0];
	const busiest = [...entries].sort((a, b) => b.rolls - a.rolls)[0];
	const sharpest = entries.filter(e => e.hitTotal >= 5).sort((a, b) => b.hitRate - a.hitRate)[0];

	const shiftHitStr = totalHitAttempts > 0
		? `, Trefferquote <b>${Math.round((totalHits / totalHitAttempts) * 100)}%</b> (${totalHits}/${totalHitAttempts})`
		: "";

	const lines = [
		`<li>🏭 Gesamtproduktion: <b>${totalRolls}</b> Würfe, <b>${totalCrits}</b> kritische Erfolge, <b>${totalFumbles}</b> Produktionsunfälle${shiftHitStr}</li>`,
		`<li>🔨 Fleißigster Arbeiter: <b>${esc(busiest.user.name)}</b> (${busiest.rolls} Würfe)</li>`
	];
	if (best.crits > 0) lines.push(`<li>🏅 Held der Schicht: <b>${esc(best.user.name)}</b> (${best.crits} Krits) – Vorbild für das ganze Kollektiv!</li>`);
	if (sharpest) lines.push(`<li>🎯 Schärfster Schütze der Schicht: <b>${esc(sharpest.user.name)}</b> (${sharpest.hitRate}% Treffer, ${sharpest.hits}/${sharpest.hitTotal})</li>`);
	if (worst.fumbles > 0) lines.push(`<li>☠️ Saboteur der Schicht: <b>${esc(worst.user.name)}</b> (${worst.fumbles} Patzer) – das Komitee ist enttäuscht.</li>`);

	ChatMessage.create({
		content: `<div class="cd-report">
			<div class="cd-report-title">☭ PRAWDA – Offizieller Schichtbericht</div>
			<div class="cd-report-date">Produktionsperiode: ${dateLabel ?? "unbekanntes Datum"}${lastRollStr ? ` · Letzter Wurf: ${lastRollStr}` : ""}</div>
			<ul class="cd-report-list">${lines.join("")}</ul>
			<div class="cd-report-footer">Der Fünfjahresplan wird trotzdem erfüllt. Ruhm der Arbeit!</div>
		</div>`
	});
}

export function showRankNotification({ name, fromKey, toKey }) {
	const from = RANKS[fromKey] ?? RANKS.comrade;
	const to = RANKS[toKey] ?? RANKS.comrade;
	const promoted = (RANK_ORDER[toKey] ?? 99) < (RANK_ORDER[fromKey] ?? 99);
	if (promoted) {
		ui.notifications.info(`☭ BEFÖRDERUNG: ${name} steigt auf – "${from.label}" → "${to.label}"!`);
	} else {
		ui.notifications.warn(`☭ DEGRADIERUNG: ${name} wird zurückgestuft – "${from.label}" → "${to.label}"!`);
	}
}

export function announceRankChanges(changes) {
	const valid = (changes ?? []).filter(c => c && c.fromKey !== c.toKey);
	if (valid.length === 0) return;
	valid.forEach(showRankNotification);
	game.socket.emit(`module.${MODULE_ID}`, { action: "rankChanges", changes: valid });
}

export function resetProductionStats(scope) {
	if (!game.user.isGM) {
		ui.notifications.warn("☢️ Nur das Zentralkomitee (GM) darf die Produktionstafel zurücksetzen.");
		return;
	}

	queueStatsUpdate((stats) => {
		if (scope === "all") {
			stats.total = {};
			stats.session = {};
			stats.sessionDate = getTodayString();
			ui.notifications.info("☢️ SÄUBERUNG ANGEORDNET: Sämtliche Produktionsdaten (Session + Gesamt) wurden gelöscht. Die Geschichte beginnt neu.");
		} else {
			postSessionReport(stats.session, stats.sessionDate);
			stats.session = {};
			stats.sessionDate = getTodayString();
			ui.notifications.info("☢️ Neue Schicht eingeläutet! Session-Statistik wurde zurückgesetzt (Gesamt-Statistik bleibt erhalten).");
		}
	});
}

async function loadArchivedMessages(knownIds) {
	const result = { messages: [], archives: 0, duplicates: 0, invalid: 0, failed: [], active: archiveActive() };
	if (!result.active) return result;
	const { getArchiveList, fetchArchive } = await loadArchive();
	for (const archive of getArchiveList()) {
		try {
			const { messages } = await fetchArchive(archive);
			result.archives++;
			for (const data of messages) {
				if (!data?._id || knownIds.has(data._id)) { result.duplicates++; continue; }
				knownIds.add(data._id);
				try {
					result.messages.push(new ChatMessage.implementation(data));
				} catch (err) {
					result.invalid++;
				}
			}
		} catch (err) {
			result.failed.push(archive.title ?? archive.location);
			console.warn(`☢️ [Chernobyl D.I.C.E] Archiv "${archive.title}" nicht lesbar:`, err);
		}
	}
	return result;
}

function computeStatsFromMessages(messages, today) {
	const total = {};
	const session = {};

	const sorted = [...messages].sort((a, b) => a.timestamp - b.timestamp);

	for (const message of sorted) {
		if (!hasRolls(message)) continue;
		const author = resolveRollUser(message);
		if (!author) continue;

		const outcomes = extractDieOutcomes(message);
		if (outcomes.length === 0) continue;

		const totalEntry = total[author.id] ?? emptyTotalEntry();
		for (const { isCrit, isFumble, source, faces, result } of outcomes) {
			applyDieOutcome(totalEntry, isCrit, isFumble, source, faces, result);
		}
		applyRawResults(totalEntry, extractRawResults(message));
		applyHitMiss(totalEntry.hitStats, extractHitMiss(message));
		totalEntry.lastRoll = message.timestamp;
		const d = new Date(message.timestamp);
		totalEntry.byWeekday[d.getDay()]++;
		total[author.id] = totalEntry;

		const messageDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
		if (messageDay === today) {
			const sessionEntry = session[author.id] ?? emptySessionEntry();
			for (const { isCrit, isFumble } of outcomes) {
				sessionEntry.rolls++;
				if (isCrit) sessionEntry.crits++;
				else if (isFumble) sessionEntry.fumbles++;
			}
			applyHitMiss(sessionEntry.hitStats, extractHitMiss(message));
			sessionEntry.lastRoll = message.timestamp;
			session[author.id] = sessionEntry;
		}
	}
	return { total, session };
}

export async function rebuildProductionStatsFromHistory() {
	if (!game.user.isGM) {
		ui.notifications.warn("☢️ Nur das Zentralkomitee (GM) darf die Archive durchsuchen.");
		return;
	}

	if (archiveActive()) ui.notifications.info("☢️ Archive werden durchsucht ...");
	const live = [...game.messages];
	const archived = await loadArchivedMessages(new Set(live.map(m => m.id)));
	const today = getTodayString();
	const { total } = computeStatsFromMessages([...live, ...archived.messages], today);

	const current = migrateStats(game.settings.get(MODULE_ID, "productionStats"));
	const userIds = [...new Set([...Object.keys(current.total), ...Object.keys(total)])];
	const rows = userIds
		.map(id => ({ name: game.users.get(id)?.name ?? id, before: current.total[id]?.rolls ?? 0, after: total[id]?.rolls ?? 0 }))
		.sort((a, b) => b.after - a.after)
		.map(r => `<tr><td>${esc(r.name)}</td><td class="cd-c">${r.before}</td><td class="cd-c" style="color:${r.after < r.before ? "#ff6666" : "inherit"}">${r.after}</td></tr>`)
		.join("");
	const failed = archived.failed.length ? `<p style="color:#ff6666">Nicht lesbar: ${archived.failed.join(", ")}</p>` : "";

	const confirmed = await foundry.applications.api.DialogV2.wait({
		window: { title: "☭ Archiv-Neuberechnung", icon: "fas fa-book" },
		content: `<p>Quellen: ${live.length} Nachrichten im Chat, ${archived.active
				? `${archived.messages.length} aus ${archived.archives} Archiv(en)
				(${archived.duplicates} Dubletten übersprungen${archived.invalid ? `, ${archived.invalid} unlesbare Nachrichten` : ""}).`
				: "keine Archive (Modul Auto Chat Archiv nicht aktiv)."}</p>
			${failed}
			<table><thead><tr><th>Genosse</th><th>Würfe bisher</th><th>Würfe neu</th></tr></thead><tbody>${rows}</tbody></table>
			<p>Die Produktionstafel wird mit den neuen Werten <strong>überschrieben</strong>. Rot = weniger Würfe als bisher
			(Nachrichten gelöscht und nicht archiviert).</p>`,
		buttons: [
			{ action: "cancel", label: "Abbrechen" },
			{ action: "confirm", label: "Übernehmen", default: true }
		]
	});
	if (confirmed !== "confirm") return;

	queueStatsUpdate((stats) => {
		const liveNow = [...game.messages];
		const archivedNow = archived.messages.filter(m => !game.messages.has(m.id));
		const fresh = computeStatsFromMessages([...liveNow, ...archivedNow], getTodayString());
		stats.total = fresh.total;
		stats.session = fresh.session;
		stats.sessionDate = getTodayString();
		stats.lastProcessedTimestamp = Date.now();
		S.countedMessages = new Set(liveNow.map(m => m.id));
		ui.notifications.info(`☢️ ARCHIV DURCHSUCHT: Produktionstafel aus ${liveNow.length + archivedNow.length} Akten neu berechnet.`);
	});
}

export function catchUpProductionStats() {
	if (!isActiveGM()) return;

	queueStatsUpdate((stats) => {
		const since = stats.lastProcessedTimestamp ?? 0;

		const today = getTodayString();
		let rolledOver = false;
		if (stats.sessionDate !== today) {
			if (game.settings.get(MODULE_ID, "autoShiftReport")) postSessionReport(stats.session, stats.sessionDate);
			stats.session = {};
			stats.sessionDate = today;
			rolledOver = true;
		}

		const messages = [...game.messages]
			.filter(m => m.timestamp > since)
			.sort((a, b) => a.timestamp - b.timestamp);

		let addedRolls = 0;
		const affectedUsers = new Set();
		const oldRanks = {};

		for (const message of messages) {
			if (S.countedMessages.has(message.id) || !hasRolls(message)) continue;
			const author = resolveRollUser(message);
			if (!author) continue;

			const outcomes = extractDieOutcomes(message);
			if (outcomes.length === 0) continue;

			if (!(author.id in oldRanks)) oldRanks[author.id] = getRank(stats.total[author.id] ?? {}).key;

			const totalEntry = normalizeTotalEntry(stats.total[author.id]);
			const sessionEntry = stats.session[author.id] ?? emptySessionEntry();

			for (const { isCrit, isFumble, source, faces, result } of outcomes) {
				applyDieOutcome(totalEntry, isCrit, isFumble, source, faces, result);
				sessionEntry.rolls++;
				if (isCrit) sessionEntry.crits++;
				else if (isFumble) sessionEntry.fumbles++;
			}
			applyRawResults(totalEntry, extractRawResults(message));
			const hitMiss = extractHitMiss(message);
			applyHitMiss(totalEntry.hitStats, hitMiss);
			applyHitMiss((sessionEntry.hitStats ??= { critHit: 0, hit: 0, miss: 0, critMiss: 0 }), hitMiss);
			totalEntry.lastRoll = message.timestamp;
			sessionEntry.lastRoll = message.timestamp;
			totalEntry.byWeekday[new Date(message.timestamp).getDay()]++;

			stats.total[author.id] = totalEntry;
			stats.session[author.id] = sessionEntry;
			S.countedMessages.add(message.id);

			addedRolls += outcomes.length;
			affectedUsers.add(author.id);
		}

		if (addedRolls === 0 && !rolledOver) return false;

		if (addedRolls > 0) {
			stats.lastProcessedTimestamp = Date.now();

			const changes = [...affectedUsers]
				.map(id => ({ name: game.users.get(id)?.name ?? "Unbekannter Genosse", fromKey: oldRanks[id], toKey: getRank(stats.total[id]).key }))
				.filter(c => c.fromKey !== c.toKey);
			announceRankChanges(changes);

			ui.notifications.info(`☢️ NACHTRAG DES ZENTRALKOMITEES: ${addedRolls} Würfe von ${affectedUsers.size} Genossen wurden aus der Abwesenheit des Kommandostands nachgetragen.`);
		}
	});
}
