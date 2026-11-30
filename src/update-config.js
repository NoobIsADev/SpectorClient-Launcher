'use strict';
const yaml = require('js-yaml');
function validateUpdateConfig(text, owner, repo) {
  const config=yaml.load(text);
  if (!config || config.provider!=='github' || String(config.owner).toLowerCase()!==owner.toLowerCase() || String(config.repo).toLowerCase()!==repo.toLowerCase()) throw new Error('Automatic-update metadata does not match the SpectorClient release feed.');
  return config;
}
module.exports={validateUpdateConfig};
