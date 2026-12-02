export const S = {
	reactorPool: [],
	cloudPool: [],
	lastDiceSource: "software",
	fallbackWarnArmed: false,
	isFetching: { reactor: false, cloud: false },
	poolFillTime: { reactor: 0, cloud: 0 },
	rollsSourcesArray: [],
	countedMessages: new Set(),

	auditLog: [],
	auditSeq: 0,
	auditDist: {},
	auditDistTotal: 0,
	auditInvalid: 0,
	rejectedDraws: 0,

	biasWindow: { reactor: [], cloud: [] },
	biasStrikes: { reactor: 0, cloud: 0 },

	usageStats: { reactor: 0, cloud: 0, software: 0 },
	lastUsageAdjustment: 0,

	retryCount: { reactor: 0, cloud: 0 },
	maintenanceMode: { reactor: false, cloud: false },
	maintenanceSince: { reactor: 0, cloud: 0 },
	lastHealthCheck: { reactor: 0, cloud: 0 },

	lastFetchTime: { reactor: 0, cloud: 0 },

	lastHudHTML: ""
};

export const BIAS_WINDOW = 50;
export const AUDIT_LOG_SIZE = 200;
export const AUDIT_DICE = { 4: 11.345, 6: 15.086, 8: 18.475, 10: 21.666, 12: 24.725, 20: 36.191 };
export const AUDIT_REPORT_INTERVAL = 100;
export const MAX_RETRIES = 3;
export const MIN_FETCH_INTERVAL = 1000;
