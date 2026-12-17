const { anchoredBounds } = require('./bounds.cjs');

function visibility({petHidden, controlVisible, appHidden, gameMode}) {
  return {pet: !appHidden && !petHidden, control: !appHidden && !gameMode && controlVisible};
}

function stageConfig({petHidden, uiLang, theme, viewMode, targetFps, lighting, autoBehavior, pmxPath}) {
  return {petHidden, uiLang, theme, viewMode, targetFps, lighting, autoBehavior, pmxPath};
}

function dockBounds(pet, work, width = 460, height = 640) {
  const left = pet.x - width - 6;
  const right = pet.x + pet.width + 6;
  const x = left >= work.x || right + width > work.x + work.width && left - work.x >= work.x + work.width - right - width
    ? left : right;
  return anchoredBounds({x,y:pet.y+pet.height-height,width,height}, width,height,work);
}

function characterMenu(state, tr, actions) {
  return [
    {label:tr('top'), type:'checkbox', checked:state.alwaysOnTop, click:item=>actions.top(item.checked)},
    {label:tr('gameMode') + '  Alt+Shift+G', type:'checkbox', checked:state.gameMode, click:item=>actions.gameMode(item.checked)},
    {label:tr('hidePet'), click:actions.hide},
    {type:'separator'},
    {label:tr(state.controlVisible ? 'hidePanel':'showPanel'), click:actions.toggle},
    {label:tr('resetSize'), click:actions.reset},
    {label:tr('hideToTray') + '  Alt+Shift+H', click:actions.hideToTray}
  ];
}

module.exports = {visibility, stageConfig, dockBounds, characterMenu};
