export const QUALITY_MIN_LUCK = 30;
export const QUALITY_MIN_CHI_PER_FACE = 5;
export const QUALITY_RED = 0.001;
export const QUALITY_YELLOW = 0.01;

export const QUALITY_LEVELS = {
	green: { icon: "🟢", label: "Würfel unauffällig", color: "#33ff33" },
	yellow: { icon: "🟡", label: "Unter Beobachtung", color: "#ffe733" },
	red: { icon: "🔴", label: "KGB ermittelt", color: "#ff3333" },
	none: { icon: "⚪", label: "Zu wenig Daten", color: "#888888" }
};

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
	-176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lnGamma(x) {
	if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
	x -= 1;
	let a = LANCZOS[0];
	const t = x + 7.5;
	for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
	return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function gammaQ(a, x) {
	if (x <= 0) return 1;
	const lnPre = a * Math.log(x) - x - lnGamma(a);
	if (x < a + 1) {
		let sum = 1 / a, term = sum;
		for (let n = 1; n < 1000; n++) {
			term *= x / (a + n);
			sum += term;
			if (Math.abs(term) < Math.abs(sum) * 1e-15) break;
		}
		return Math.max(0, 1 - sum * Math.exp(lnPre));
	}
	const tiny = 1e-300;
	let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
	for (let i = 1; i < 1000; i++) {
		const an = -i * (i - a);
		b += 2;
		d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
		c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
		d = 1 / d;
		const del = d * c;
		h *= del;
		if (Math.abs(del - 1) < 1e-15) break;
	}
	return Math.min(1, Math.exp(lnPre) * h);
}

function normalSf(z) {
	const tail = 0.5 * gammaQ(0.5, (z * z) / 2);
	return z >= 0 ? tail : 1 - tail;
}

export function assessDie(faces, rawDist) {
	const n = rawDist.reduce((s, c) => s + c, 0);
	const out = { faces, n, mean: null, z: null, pLuck: null, chi2: null, pChi2: null };
	if (faces < 2 || n === 0) return out;
	out.mean = rawDist.reduce((s, c, i) => s + c * (i + 1), 0) / n;
	if (n >= QUALITY_MIN_LUCK) {
		const sd = Math.sqrt((faces * faces - 1) / 12 / n);
		out.z = (out.mean - (faces + 1) / 2) / sd;
		out.pLuck = normalSf(out.z);
	}
	if (n >= QUALITY_MIN_CHI_PER_FACE * faces) {
		const exp = n / faces;
		out.chi2 = rawDist.reduce((s, c) => s + (c - exp) ** 2 / exp, 0);
		out.pChi2 = gammaQ((faces - 1) / 2, out.chi2 / 2);
	}
	return out;
}

function levelFor(p) {
	if (p === null) return "none";
	return p < QUALITY_RED ? "red" : p < QUALITY_YELLOW ? "yellow" : "green";
}

export function assessPlayer(entry) {
	const dice = Object.entries(entry?.byDie ?? {})
		.filter(([, d]) => Array.isArray(d.rawDist))
		.map(([faces, d]) => assessDie(Number(faces), d.rawDist))
		.filter(d => d.n > 0)
		.sort((a, b) => a.faces - b.faces);
	const k = dice.reduce((s, d) => s + (d.pLuck !== null) + (d.pChi2 !== null), 0);
	let worst = null;
	for (const d of dice) {
		const ps = [d.pLuck, d.pChi2].filter(p => p !== null);
		d.pAdj = ps.length ? Math.min(1, Math.min(...ps) * k) : null;
		d.level = levelFor(d.pAdj);
		if (d.pAdj !== null && (worst === null || d.pAdj < worst.pAdj)) worst = d;
	}
	return { level: levelFor(worst?.pAdj ?? null), pAdj: worst?.pAdj ?? null, worst, tests: k, dice };
}
