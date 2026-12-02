import { GenericSystemParser }      from "./generic.js";
import { Pf2eSystemParser }         from "./pf2e.js";
import { Dnd5eSystemParser }        from "./dnd5e.js";
import { Shadowrun5eSystemParser }  from "./shadowrun5e.js";
import { ImpMalSystemParser }       from "./impmal.js";

const PARSERS = {
	pf2e: Pf2eSystemParser,
	dnd5e: Dnd5eSystemParser,
	shadowrun5e: Shadowrun5eSystemParser,
	impmal: ImpMalSystemParser
};

export class SystemParserFactory {
	static create(systemId) {
		const id = systemId ?? game?.system?.id;
		const Parser = PARSERS[id] ?? GenericSystemParser;
		return new Parser();
	}
}

let _parser = null;

export function getSystemParser() {
	if (!_parser) _parser = SystemParserFactory.create();
	return _parser;
}
