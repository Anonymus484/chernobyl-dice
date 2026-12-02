import { GenericSystemParser } from "./generic.js";

const OUTCOME_SUCCESS = "success";
const OUTCOME_FAILURE = "failure";
const ASTOUNDING_SL = 5;

export class ImpMalSystemParser extends GenericSystemParser {
	get label() {
		return "Warhammer 40k: Imperium Maledictum";
	}

	get rulesNote() {
		return "d100-Unterwürfeln: ein Doppel (11, 22 … 99) ist bei gelungener Probe ein Krit, bei misslungener ein Patzer; "
			+ "die 00 ist immer ein Patzer. Erfolgsgrade kommen direkt vom System; ab 5 Erfolgsgraden "
			+ "(\"Astounding\") zählt die Probe als kritischer Treffer bzw. kritischer Fehlschlag.";
	}

	get baselineRate() {
		return -1;
	}

	_result(message) {
		const result = message.system?.result;
		return Number.isFinite(Number(result?.roll)) && Number(result.roll) > 0 ? result : null;
	}

	_doubles(result) {
		const roll = Number(result.roll);
		const success = result.outcome === OUTCOME_SUCCESS;
		const isDouble = roll % 11 === 0 && roll < 100;

		return {
			isCrit: result.critical === true || (isDouble && success),
			isFumble: result.fumble === true || roll === 100 || (isDouble && !success)
		};
	}

	classifyDie({ faces, result, message, counted }) {
		const testResult = this._result(message);

		if (!testResult) return super.classifyDie({ faces, result, message, counted });

		if (faces !== 100) return { isCrit: false, isFumble: false };

		return this._doubles(testResult);
	}

	supportsHitMiss() {
		return true;
	}

	extractHitMiss(message) {
		const result = this._result(message);
		if (!result) return null;

		const { isCrit, isFumble } = this._doubles(result);
		if (isCrit) return "critHit";
		if (isFumble) return "critMiss";

		const sl = Number(result.SL);
		const astounding = Number.isFinite(sl) && Math.abs(sl) >= ASTOUNDING_SL;
		if (result.outcome === OUTCOME_SUCCESS) return astounding ? "critHit" : "hit";
		if (result.outcome === OUTCOME_FAILURE) return astounding ? "critMiss" : "miss";
		return null;
	}
}
