export const reactorLog = (statusOrMessage, type = "log") => {
	const prefix = "☢️ [Chernobyl D.I.C.E] | ";
	const style = "color: #33ff33; font-weight: bold; background: #050505; padding: 2px 5px; border: 1px solid #224422;";
	const warnStyle = "color: #ffe733; font-weight: bold; background: #1a0000; padding: 2px 5px;";
	const errorStyle = "color: #ff3333; font-weight: bold; background: #1a0000; padding: 2px 5px;";
	const messages = {
		reactorStart:
			"☢️ Reaktorstart eingeleitet. Kontrollsysteme übernehmen Zufallsproduktion.",
		reactorStop:
			"☢️ Reaktor abgeschaltet. Partikelproduktion pausiert – Spaltprodukte nehmen Urlaub.",
		reactorInitialFill:
			"☢️ Brennstäbe werden poliert: Initiale Befüllung des Entropiepools eingeleitet.",
		reactorRefill:
			"☢️ Planerfüllung gesichert: Entropie-Nachschub aus dem Kernreaktor rollt an.",
		reactorSuccess:
			"☢️ Genosse, der Reaktor summt! Entropievorrat ist auf 100% Staatsvorgabe.",

		cloudStart:
			"☁️ Verbindung zur atmosphärischen Entropiequelle wird aufgebaut.",
		cloudStop:
			"☁️ Cloud abgeschaltet. Atmosphärisches Rauschen temporär offline.",
		cloudInitialFill:
			"☁️ Westliche Dekadenz wird nützlich: Initialer Import kapitalistischer Cloud-Entropie gestartet.",
		cloudRefill:
			"☁️ Devisen werden knapp: Cloud-Importquote für atmosphärische Entropie wird ausgeschöpft.",
		cloudSuccess:
			"☁️ Die Cloud liefert! Kapitalistisches Rauschen erfolgreich in sozialistische Zufallszahlen umgewandelt."
	};

	const finalMessage = messages[statusOrMessage] || statusOrMessage;
	if (type === "warn") {
		console.warn(`%c${prefix}WARNUNG: ${finalMessage}`, warnStyle);
	}
	else if (type === "error") {
		console.error(`%c${prefix}KATASTROPHE: ${finalMessage}`, errorStyle);
	}
	else {
		console.log(`%c${prefix}${finalMessage}`, style);
	}
};
