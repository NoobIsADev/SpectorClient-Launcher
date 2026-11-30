const fs = require('./source-fs');
const path = require('node:path');
module.exports = function hasStylesheet(html, name) {
  if (html.includes(`href="${name}"`)) return true;
  if (!html.includes('href="ui.css"')) return false;
  const dir = path.join(__dirname,'../src');
  return fs.readFileSync(path.join(dir,'ui.css'),'utf8').includes(fs.readFileSync(path.join(dir,name),'utf8'));
};
