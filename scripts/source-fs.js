'use strict';
const fs = require('node:fs');
// Regression fixtures compare source fragments and evaluate extracted function
// bodies. LF and CRLF represent the same source; binary reads stay byte-exact.
module.exports = {
  ...fs,
  readFileSync(...args) {
    const value = fs.readFileSync(...args);
    return typeof value === 'string' ? value.replace(/\r\n/g, '\n') : value;
  }
};
