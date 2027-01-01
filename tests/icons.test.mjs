import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('every icon referenced by the app has a bundled vector outline', () => {
  const root = new URL('../', import.meta.url);
  const catalog = JSON.parse(fs.readFileSync(new URL('src/icon-paths.json', root)));
  const glyphs = JSON.parse(fs.readFileSync(new URL('node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json', root)));
  const source = ['App.js', 'src/core.mjs'].map(file => fs.readFileSync(new URL(file, root), 'utf8')).join('\n');
  const names = [...source.matchAll(/["']([a-z][a-z-]*)["']/g)].map(match => match[1]).filter(name => name in glyphs);
  for (const name of names) assert.ok(catalog.paths[name]?.length > 0, `Regenerate the missing icon: ${name}`);
  assert.match(catalog.viewBox, /^0 -\d+ \d+ \d+$/);
  assert.ok(fs.readFileSync(new URL('assets/Icons-LICENSE.txt', root), 'utf8').includes('MIT'));
});
