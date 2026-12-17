const fs = require('fs');
const path = require('path');

const DEFAULT_APP_ICON = '01';
const ICON_COUNT = 28;

const APP_ICONS = Array.from({ length: ICON_COUNT }, (_, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  return { id: num, code: num, name: `#${num}` };
});

const APP_ICON_ID_SET = new Set(APP_ICONS.map((item) => item.id));

function resolveAppIconId(id) {
  return typeof id === 'string' && APP_ICON_ID_SET.has(id) ? id : DEFAULT_APP_ICON;
}

function resolveAppIconPaths(appRoot, id) {
  const safeId = resolveAppIconId(id);
  const iconsDir = path.join(appRoot, 'assets', 'icons');
  const fallbackIco = path.join(appRoot, 'assets', 'aemeath-avatar.ico');
  const fallbackPng = path.join(appRoot, 'assets', 'aemeath-avatar.png');
  const candidateIco = path.join(iconsDir, `${safeId}.ico`);
  const candidatePng = path.join(iconsDir, `${safeId}.png`);
  return {
    id: safeId,
    ico: fs.existsSync(candidateIco) ? candidateIco : fallbackIco,
    png: fs.existsSync(candidatePng) ? candidatePng : fallbackPng
  };
}

module.exports = {
  DEFAULT_APP_ICON,
  APP_ICONS,
  resolveAppIconId,
  resolveAppIconPaths
};
