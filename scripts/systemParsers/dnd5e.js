import { GenericSystemParser } from "./generic.js";

export class Dnd5eSystemParser extends GenericSystemParser {
	get rulesNote() {
		return "Nur der d20 zählt: natürliche 20 = Krit, natürliche 1 = Patzer (erweiterte Krit-Spannen bleiben unberücksichtigt). Trefferquote aus Angriffswürfen gegen genau ein Ziel mit bekannter RK.";
	}

	classifyDie({ faces, result }) {
		if (faces !== 20) return { isCrit: false, isFumble: false };
		return { isCrit: result === 20, isFumble: result === 1 };
	}

	supportsHitMiss() {
		return true;
	}

	extractHitMiss(message) {
		if (message.type !== "attack") return null;
		const targets = message.system?.evaluatedTargets ?? [];
		if (targets.length !== 1 || !Number.isFinite(targets[0].ac)) return null;
		const natural = message.rolls?.[0]?.d20?.total;
		if (targets[0].isMiss) return natural === 1 ? "critMiss" : "miss";
		return natural === 20 ? "critHit" : "hit";
	}
}
