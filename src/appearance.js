'use strict';
function normalizeAppearance(value = {}) {
  return {
    layoutDensity: 'comfortable',
    accentColor: /^#[0-9a-f]{6}$/i.test(value.accentColor || '') ? value.accentColor : '',
    backgroundDim: Number.isFinite(Number(value.backgroundDim)) ? Math.min(75, Math.max(0, Number(value.backgroundDim))) : 35,
    customBackground: typeof value.customBackground === 'string' && value.customBackground.length < 4.2e6 && /^(?:spector-background:\/\/local\/current\?v=\d+|data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/.test(value.customBackground) ? value.customBackground : '',
    friendsCollapsed: value.friendsCollapsed === true
  };
}
module.exports = { normalizeAppearance };
