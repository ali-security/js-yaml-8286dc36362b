'use strict';


var assert = require('assert');
var yaml   = require('../../');

// The published tarball ships dist/ (see package.json "files"): `import
// 'js-yaml'` resolves to dist/js-yaml.mjs and unpkg/jsDelivr serve
// dist/js-yaml.min.js. The bundles are rebuilt from index.js + lib/, so the
// sequence key bound has to hold through them too.
var umd = require('../../dist/js-yaml.js');
var min = require('../../dist/js-yaml.min.js');


// One large anchored scalar referenced `count` times from a single flow
// sequence key. The document stays O(length + count), but stringifying the key
// the way String(array) does takes O(length * count) time and memory.
function createAliasFanOut(length, count) {
  var refs = [];
  var i;

  for (i = 0; i < count; i++) {
    refs.push('*s');
  }

  return 'scalar: &s ' + 'x'.repeat(length) + '\n' +
    '? [' + refs.join(', ') + ']\n: value\n';
}


function repeatItem(item, count) {
  var items = [];
  var i;

  for (i = 0; i < count; i++) {
    items.push(item);
  }

  return items;
}


describe('Pathological tests', function () {
  describe('Sequence key aliases', function () {
    this.timeout(60000);

    it('loads a sequence key with large string alias fan-out without expanding it', function () {
      // Unbounded stringification would create a key with over 10 billion characters.
      var source = createAliasFanOut(100000, 100000);

      assert.doesNotThrow(function () { yaml.load(source); });
    });

    it('dist bundles load a sequence key with large string alias fan-out', function () {
      var source = createAliasFanOut(100000, 100000);

      assert.doesNotThrow(function () { umd.load(source); });
      assert.doesNotThrow(function () { min.load(source); });
    });

    it('truncates a fanned-out sequence key to the length bound', function () {
      var loaded = yaml.load(createAliasFanOut(100000, 100000));
      var keys = Object.keys(loaded);

      assert.strictEqual(keys.length, 2);
      assert.strictEqual(keys[0], 'scalar');
      assert.strictEqual(keys[1], 'x'.repeat(256) + '...');
      assert.strictEqual(loaded[keys[1]], 'value');
    });

    it('bounds the number of stringified sequence key items', function () {
      var refs = repeatItem('*a', 100000);
      var loaded = yaml.load('a: &a x\n? [' + refs.join(', ') + ']\n: value\n');

      assert.deepStrictEqual(Object.keys(loaded), [ 'a', repeatItem('x', 20).join(',') + '...' ]);
    });
  });

  describe('Sequence key normalization', function () {
    it('joins a short sequence key with commas', function () {
      assert.deepStrictEqual(yaml.load('? [a, b]\n: v\n'), { 'a,b': 'v' });
    });

    it('keeps a sequence key of exactly 20 items intact', function () {
      var items = [];
      var i;

      for (i = 0; i < 20; i++) items.push('i' + i);

      var expected = {};
      expected[items.join(',')] = 'v';

      assert.deepStrictEqual(yaml.load('? [' + items.join(', ') + ']\n: v\n'), expected);
    });

    it('truncates a sequence key with more than 20 items', function () {
      var items = [];
      var i;

      for (i = 0; i < 25; i++) items.push('i' + i);

      var expected = {};
      expected[items.slice(0, 20).join(',') + '...'] = 'v';

      assert.deepStrictEqual(yaml.load('? [' + items.join(', ') + ']\n: v\n'), expected);
    });

    it('truncates a long aliased item to 256 characters', function () {
      var loaded = yaml.load('s: &s ' + 'x'.repeat(300) + '\n? [*s, *s]\n: v\n');

      assert.deepStrictEqual(Object.keys(loaded), [ 's', 'x'.repeat(256) + '...' ]);
    });

    it('counts preceding items and separators against the length bound', function () {
      var loaded = yaml.load('s: &s ' + 'x'.repeat(300) + '\n? [abc, *s]\n: v\n');

      assert.deepStrictEqual(Object.keys(loaded), [ 's', 'abc,' + 'x'.repeat(252) + '...' ]);
    });

    it('stringifies null, mapping and binary items without expanding them', function () {
      assert.deepStrictEqual(yaml.load('? [~, a]\n: v\n'), { ',a': 'v' });
      assert.deepStrictEqual(yaml.load('? [{ a: 1 }, b]\n: v\n'), { '[object Object],b': 'v' });
      assert.deepStrictEqual(yaml.load('? [!!binary AQID, a]\n: v\n'), { '[Binary],a': 'v' });
    });

    it('does not call the own toString property of a mapping key', function () {
      assert.deepStrictEqual(yaml.load('? { toString: 1 }\n: v\n'), { '[object Object]': 'v' });
      assert.deepStrictEqual(yaml.load('? [{ toString: 1 }]\n: v\n'), { '[object Object]': 'v' });
    });

    it('rejects a binary key', function () {
      assert.throws(function () {
        yaml.load('? !!binary AQID\n: v\n');
      }, /binary keys are not supported/);

      assert.throws(function () {
        yaml.load('b: &b !!binary AQID\n? *b\n: v\n');
      }, /binary keys are not supported/);
    });

    it('rejects a nested array key', function () {
      assert.throws(function () {
        yaml.load('? [[a]]\n: v\n');
      }, /nested arrays are not supported inside keys/);
    });
  });
});
