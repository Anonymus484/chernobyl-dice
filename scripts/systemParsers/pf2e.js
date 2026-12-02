import { GenericSystemParser } from "./generic.js";

const PF2E_OUTCOMES = {
	criticalSuccess: "critHit",
	success: "hit",
	failure: "miss",
	criticalFailure: "critMiss"
};

export class Pf2eSystemParser extends GenericSystemParser {
	get rulesNote() {
		return "Natürliche 20 = Krit, natürliche 1 = Patzer. Erfolgsgrad kommt direkt vom System (kritischer Erfolg / Erfolg / Fehlschlag / kritischer Fehlschlag).";
	}

	supportsHitMiss() {
		return true;
	}

	extractHitMiss(message) {
		return PF2E_OUTCOMES[message.flags?.pf2e?.context?.outcome] ?? null;
	}
}
