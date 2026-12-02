export const ARCHIVE_ID = "auto-archive";
export const archiveActive = () => !!game.modules.get(ARCHIVE_ID)?.active;
export const loadArchive = () => import(`../../${ARCHIVE_ID}/scripts/archive.js`);
export const loadArchiveViewer = () => import(`../../${ARCHIVE_ID}/scripts/archive-viewer.js`);
