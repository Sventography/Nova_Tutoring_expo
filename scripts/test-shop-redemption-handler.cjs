const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const filename = "app/(tabs)/shop.tsx";
const source = ts.createSourceFile(filename, fs.readFileSync(filename, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let handler;
function find(node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === "buyWithCoins") handler = node.getText(source);
  else ts.forEachChild(node, find);
}
find(source);
const helperJs = ts.transpileModule(
  fs.readFileSync("app/_lib/comingLaterPlushie.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText;
const helperExports = {};
vm.runInNewContext(helperJs, { exports: helperExports, module: { exports: helperExports } });
const notices = [];
let attempts = 0, balance = 13000, owned = false, visible = 13000, inventory = false, release;
const wait = new Promise(resolve => { release = resolve; });
const env = {
  redeeming: {current:false}, isRetiredNeonBundle:()=>false, isPhysicalMerchItem:()=>false,
  isComingLaterPlushie: helperExports.isComingLaterPlushie,
  supabaseUserId:"owner", merchOwnerRef:{current:"owner"}, isComingSoon:()=>false, canonId:()=> "theme:starry",
  dailyDeal:null, alertMerch:(...args)=>notices.push(args), setNeed(){}, setShowInsufficient(){},
  refreshCoins:async()=>{visible=balance;}, reload:async()=>{inventory=owned;},
  async verifiedWalletRequest(owner, operation, payload) {
    assert.equal(owner, "owner");
    assert.equal(operation, "purchase");
    assert.equal(payload.item_id, "theme:starry");
    assert.equal(payload.max_coins, 6000);
    attempts++;
    if (!owned) {
      await wait;
      balance -= 6000;
      owned = true;
      throw Error("dropped reply");
    }
    return {status:"owned", balance};
  },
};
const code = ts.transpileModule(handler + "\nbuyWithCoins;", {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
let buy = vm.runInNewContext(code, env);
(async () => {
  const item = {id:"theme_starry",category:"theme",priceCoins:6000};
  const first = buy(item);
  await buy(item);
  assert.equal(attempts,1);
  release();
  await first;
  assert.equal(notices[0][0],"Purchase not confirmed");
  assert.equal(balance,7000);
  assert.equal(visible,13000);
  // Recreate the handler and its in-memory tap guard as after an app restart.
  // Only the server's wallet/inventory remain; no client flag proves ownership.
  env.redeeming = {current:false};
  buy = vm.runInNewContext(code, env);
  await buy(item);
  assert.equal(visible,7000);
  assert.equal(inventory,true);
  assert.equal(attempts,2);
  console.log("PASS actual Shop handler double tap, lost response, restart and retry: 13000 → 7000 once, ownership refreshed");
})().catch(error => {console.error(error);process.exitCode=1;});
