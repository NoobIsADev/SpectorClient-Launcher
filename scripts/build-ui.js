const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'../src');
// Ordered foundations preserve the established behavior on all existing views.
const foundations = ['styles.css','overhaul.css','redesign-v1645.css','refinements-v1646.css','refinements-v1647.css','refinements-v1648.css','refinements-v1649.css','refinements-v1650.css','refinements-v1651.css','refinements-v1658.css','refinements-v1659.css','refinements-v1660.css','refinements-v1661.css','refinements-v1662.css','refinements-v1663.css'];
const bundle = foundations.map(file => `/* Preserved foundation: ${file} */\n${fs.readFileSync(path.join(root,file),'utf8')}`).join('\n')+'\n'+fs.readFileSync(path.join(root,'modern.css'),'utf8');
fs.writeFileSync(path.join(root,'ui.css'),bundle);
console.log('Built consolidated UI stylesheet.');
