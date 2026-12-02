import { GenericSystemParser } from "./generic.js";

const EXCEPTIONAL_NET_HITS = 4;

function valueOf(field, fallback = 0) {
	const v = field?.value ?? field?.base;
	return Number.isFinite(Number(v)) ? Number(v) : fallback;
}

export class Shadowrun5eSystemParser extends GenericSystemParser {
	get label() {
		return "Shadowrun 5e";
	}

	get rulesNote() {
		return "Würfelpool aus d6 (\"cs>=5\" = Erfolg, \"cf=1\" = Patzerwürfel): eine 6 zählt als Krit, eine 1 als Patzer. "
			+ "Der Probenausgang (Erfolg gegen Schwelle, Patzer, kritischer Patzer) fließt zusätzlich über die Trefferquote ein.";
	}

	get baselineRate() {
		return 0;
	}

	_testData(message) {
		return message.flags?.shadowrun5e?.TestData ?? null;
	}

	getRolls(message) {
		return [...(message.rolls ?? []), ...(this._testData(message)?.rolls ?? [])];
	}

	classifyDie({ faces, result }) {
		if (faces !== 6) return { isCrit: false, isFumble: false };
		return { isCrit: result === 6, isFumble: result === 1 };
	}

	supportsHitMiss() {
		return true;
	}

	extractHitMiss(message) {
		const test = this._testData(message);
		const data = test?.data;
		if (!data?.values) return null;

		if (!this.hasRolls(message)) return null;

		const hits = valueOf(data.values.hits);
		const glitches = valueOf(data.values.glitches);
		const netHits = valueOf(data.values.netHits, hits);
		const pool = Math.max(valueOf(data.pool), 1);
		const threshold = Math.max(valueOf(data.threshold), 0);

		const glitched = glitches > Math.floor(pool / 2);
		if (hits === 0 && glitched) return "critMiss";

		const success = threshold > 0 ? hits >= threshold : hits > 0;
		if (!success) return "miss";
		return netHits >= EXCEPTIONAL_NET_HITS ? "critHit" : "hit";
	}
}
