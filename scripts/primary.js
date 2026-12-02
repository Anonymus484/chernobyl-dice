import { MODULE_ID } from "./config.js";

let primary = false;

export const isActiveGM = () => primary && game.user === game.users.activeGM;

export function claimPrimaryTab(onTakeover) {
	if (!navigator.locks) {
		primary = true;
		return Promise.resolve();
	}
	const name = `${MODULE_ID}.primary.${game.world.id}.${game.user.id}`;
	const hold = () => new Promise(() => {});
	return new Promise(decided => {
		navigator.locks.request(name, { ifAvailable: true }, lock => {
			decided();
			if (lock) {
				primary = true;
				return hold();
			}
			navigator.locks.request(name, () => {
				primary = true;
				onTakeover();
				return hold();
			});
		});
	});
}
