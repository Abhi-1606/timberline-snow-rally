// The exports of the named game modules as one object, in the shape the old scripts gave window.
const path = require('node:path');
module.exports = (...names) =>
  Object.assign({}, ...names.flat().map(name => require(path.resolve(process.cwd(), name.endsWith('.js') ? name : name + '.js'))));
