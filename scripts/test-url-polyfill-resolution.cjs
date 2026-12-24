'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const moduleFixture = {exports:{}};
vm.runInNewContext(fs.readFileSync('metro.config.js','utf8'), {
  module:moduleFixture, __dirname:process.cwd(), process:{env:{}},
  require(name){
    if(name==='node:crypto') return require(name);
    if(name==='expo/metro-config')return {getDefaultConfig:()=>({cacheVersion:'fixture',resolver:{assetExts:[]},server:{}})};
    if(name==='./compat/metro-watcher-events.cjs')return require('../compat/metro-watcher-events.cjs');
    throw Error('Unexpected import '+name);
  }
});
for(const platform of ['web','ios','android']) {
 const context={resolveRequest(_context,name,requestedPlatform){assert.equal(requestedPlatform,platform);return name;}};
 const target=moduleFixture.exports.resolver.resolveRequest(context,'punycode',platform);
 assert.equal(target,'punycode/punycode.js');
 const cjs=require(target);
 assert.deepEqual(cjs.ucs2.decode('A🌴'),[65,0x1f334]);
 assert.equal(moduleFixture.exports.resolver.resolveRequest(context,'react',platform),'react');
}
console.log('PASS: Metro resolves the URL parser punycode dependency with the CommonJS ucs2 API on web, iOS and Android');
