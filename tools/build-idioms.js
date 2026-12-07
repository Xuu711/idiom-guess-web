/* 从 data/idioms.json 生成浏览器可直接加载的 js/idioms.js */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'data', 'idioms.json');
const target = path.join(root, 'js', 'idioms.js');

const data = JSON.parse(fs.readFileSync(source, 'utf8')).map((item) => ({
  ...item,
  image: String(item.image || '').replace(/^\//, ''),
}));

const header = '/* 由 data/idioms.json 生成；请勿手工修改。运行 node tools/build-idioms.js 重新生成。 */\n';
fs.writeFileSync(target, header + 'window.IDIOMS = ' + JSON.stringify(data, null, 2) + ';\n', 'utf8');
console.log('已生成 js/idioms.js，共 ' + data.length + ' 个成语。');
