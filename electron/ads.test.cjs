const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
for (const name of ['AdSlotScript', 'AdBannerScript', 'AdBannerScriptSt', 'AdSlot']) {
 test(`${name}: desktop skips ad reads, website retains them`, async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/components', `${name}.tsx`), 'utf8');
  const start = source.indexOf('  useEffect(() => {') + '  useEffect(() => {'.length;
  const body = source.slice(start, source.indexOf('\n  },', start));
  for (const desktop of [true, false]) {
   let reads = 0;
   const chain = { select() { return this; }, eq() { return this; }, contains() { return this; }, limit: async () => ({data: []}), maybeSingle: async () => ({data: {value: {code: 'void 0'}}}) };
   const context = {navigator: {userAgent: desktop ? 'OSGDesktop/0.1' : 'Chrome'}, supabase: {from() {reads++; return chain;}}, ref: {current: {appendChild() {}}}, document: {createElement() {return {};}}, setHasCode() {}, setAd() {}, contentKey: 'ad_script_home', placement: 'feed', DEFAULT_AD_SCRIPT: 'void 0'};
   const js = require('typescript').transpileModule(`(() => {${body}})()`, {compilerOptions: {target: require('typescript').ScriptTarget.ES2022}}).outputText;
   vm.runInNewContext(js, context);
   await new Promise(resolve => setImmediate(resolve));
   assert.equal(reads, desktop ? 0 : 1);
  }
 });
}
