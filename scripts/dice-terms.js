export function getDiceLikeTerms(roll) {
	if (typeof roll === "string") {
		try {
			roll = JSON.parse(roll);
		} catch (e) {
			return [];
		}
	}
	const dice = [];
	const seen = new Set();
	const visitTerms = (terms) => { for (const t of terms ?? []) visit(t); };
	const visit = (term) => {
		if (!term || typeof term !== "object" || seen.has(term)) return;
		seen.add(term);
		
		const faces = Number(term.faces);
		if (Array.isArray(term.results) && !Number.isNaN(faces) && faces > 0) {
			term.faces = faces;
			dice.push(term);
			return;
		}
		
		if (Array.isArray(term.rolls)) for (const sub of term.rolls) visitTerms(sub?.terms);
		if (Array.isArray(term.operands)) for (const op of term.operands) visit(op);
		if (term.term) visit(term.term);
		if (term.die) visit(term.die);
		if (term.roll?.terms) visitTerms(term.roll.terms);
		if (Array.isArray(term.terms)) visitTerms(term.terms);
		if (Array.isArray(term.instances)) for (const inst of term.instances) visit(inst);
	};
	visit(roll);
	return dice;
}
