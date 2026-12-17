// Combines the source files into one HTML file: node build.js
const fs = require('fs');
const read = n => fs.readFileSync(__dirname + '/' + n, 'utf8');
fs.writeFileSync(__dirname + '/cpu_scheduling_visualizer.html', read('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}</style>`)
  .replace('<script src="engine.js"></script>', () => `<script>\n${read('engine.js')}</script>`)
  .replace('<script src="app.js"></script>', () => `<script>\n${read('app.js')}</script>`));
