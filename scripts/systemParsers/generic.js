import { getDiceLikeTerms } from "../dice-terms.js";

export class GenericSystemParser {
	get label() {
		return game.system?.title ?? game.system?.id ?? "Unbekanntes System";
	}

	get rulesNote() {
		return "Höchster Wurf eines Würfels = Krit, eine 1 = Patzer (Foundry-Standard).";
	}

	get baselineRate() {
		return 0;
	}

	getRolls(message) {
		return message.rolls ?? [];
	}

	hasRolls(message) {
		return this.getRolls(message)
			.some(roll => getDiceLikeTerms(roll).some(die => die.results?.length > 0));
	}

	classifyDie({ faces, result, counted }) {
		if (counted && !counted.has(faces)) return { isCrit: false, isFumble: false };
		if (!(faces > 1)) return { isCrit: false, isFumble: false };
		return { isCrit: result === faces, isFumble: result === 1 };
	}

	supportsHitMiss() {
		return false;
	}

	extractHitMiss(message) {
		return null;
	}
}
