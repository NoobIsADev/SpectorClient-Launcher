const fs = require('node:fs');
const path = require('node:path');
const { app, nativeImage } = require('electron');
function configureWindowBranding(window) {
  if (process.platform !== 'win32' || !window || window.isDestroyed()) return;
  // The Windows shell needs a real file outside app.asar for its taskbar icon.
  const iconPath = app.isPackaged ? path.join(process.resourcesPath,'spectorclient.ico') : path.join(__dirname,'assets/spectorclient.ico');
  if (!fs.existsSync(iconPath)) throw new Error('The Windows SpectorClient icon is missing. Rebuild the branding assets.');
  const icon=nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) throw new Error('The Windows SpectorClient icon could not be decoded.');
  window.setIcon(icon);
  window.setAppDetails({
    appId:'client.spector.launcher',
    appIconPath:iconPath,
    appIconIndex:0,
    relaunchCommand: app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${path.resolve(__dirname,'..')}"`,
    relaunchDisplayName:'SpectorClient'
  });
}
module.exports={configureWindowBranding};
