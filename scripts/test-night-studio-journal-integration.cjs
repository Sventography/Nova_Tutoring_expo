'use strict';
// Real Night Studio + Journal screens and persistence. No live services.
// Each phase runs in a fresh Node process against disposable file-backed storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');
const noteId = 'night-studio-photo-1';
const phases = ['offline-save-open', 'cold-restart-a', 'account-isolation', 'cold-restart-b',
  'reconnect', 'cold-restart-synced', 'intentional-delete', 'cold-restart-deleted', 'conflict-review', 'inflight-owner-switch',
  'next-lesson-route', 'cold-restart-two-lessons'];
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise,resolve}; }
function fixture(dir) {
  const localPath = path.join(dir, 'local.json'), remotePath = path.join(dir, 'remote.json');
  const read = file => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : {};
  const write = (file, data) => { fs.writeFileSync(file+'.tmp', JSON.stringify(data)); fs.renameSync(file+'.tmp',file); };
  const f = {owner:'fixture-a',params:{},routes:[],online:false,walletCalls:0,networkCalls:0,dialogs:[],gate:null};
  const storage = {
    getItem: async key => read(localPath)[key] ?? null,
    async setItem(key,value) {
      if (f.gate && key === f.gate.key) await f.gate.promise;
      const data=read(localPath); data[key]=value; write(localPath,data);
    },
    async removeItem(key) { const data=read(localPath);delete data[key];write(localPath,data); },
  };
  const remote = () => ({notes:{},cursors:{},writes:0,...read(remotePath)});
  const payload = row => row ? Object.fromEntries(['title','subject','body','pinned','created_at','updated_at'].map(k=>[k,row[k]])) : null;
  const supabase = {
    auth:{getSession:async()=>{
      if (!f.online) throw Error('fixture offline');
      return {data:{session:f.owner?{user:{id:f.owner}}:null},error:null};
    }},
    async rpc(name,a) {
      assert.equal(name,'nova_apply_journal_mutation');assert.equal(a.p_owner,f.owner);
      assert.ok(f.online);const data=remote();const key=a.p_owner+'/'+a.p_id;
      const cursorKey=a.p_owner+'/'+a.p_client, cursor=data.cursors[cursorKey];
      let status='replayed';
      if (a.p_op!=='confirm' && !(cursor?.sequence===a.p_sequence && cursor?.mutation===a.p_mutation)) {
        if (a.p_expected && JSON.stringify(payload(data.notes[key]))!==JSON.stringify(a.p_expected.base)) status='conflict';
        else {
          status='applied';data.writes++;
          data.cursors[cursorKey]={sequence:a.p_sequence,mutation:a.p_mutation};
          if(a.p_op==='save') data.notes[key]={...a.p_note,id:a.p_id,user_id:a.p_owner};
          else {assert.equal(a.p_op,'delete');delete data.notes[key];}
          write(remotePath,data);
        }
      }
      return {data:{status,present:!!data.notes[key]},error:null};
    },
    from(table) {
      assert.equal(table,'journal_notes');
      return {select(){return {eq(field,owner){
        assert.equal(field,'user_id');assert.equal(owner,f.owner);let after='';
        return {
          gt(field,id){assert.equal(field,'id');after=id;return this;},
          order(field){assert.equal(field,'id');return {limit:async count=>({data:Object.values(remote().notes)
            .filter(n=>n.user_id===owner&&n.id>after).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,count),error:null})};},
          eq(field,id){assert.equal(field,'id');return {maybeSingle:async()=>({data:remote().notes[owner+'/'+id]??null,error:null})};},
        };
      }};}};
    },
  };
  const noop=()=>{};
  const native={...Object.fromEntries(['ActivityIndicator','Pressable','ScrollView','Text','TextInput','View'].map(n=>[n,n])),
    Platform:{OS:'ios'},StyleSheet:{create:x=>x,hairlineWidth:1},
    Keyboard:{addListener:()=>({remove:noop}),dismiss:noop},Alert:{alert:(...args)=>f.dialogs.push(args)}};
  const router={push:r=>{f.routes.push(r);},replace:r=>{f.routes.push(r);},canGoBack:()=>false,back:noop};
  const mocks={
    react:React,'react/jsx-runtime':require('react/jsx-runtime'),'react-native':native,
    '@react-native-async-storage/async-storage':storage,'react-native-get-random-values':{},
    'expo-router':{useRouter:()=>router,useLocalSearchParams:()=>f.params,useFocusEffect:cb=>React.useEffect(cb,[cb])},
    'expo-font':{useFonts:()=>[true]},'expo-print':{},'expo-clipboard':{},'expo-sharing':{},
    'expo-av':{Audio:{}},'expo-file-system/legacy':{},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})},
  };
  const cache=new Map();
  function load(file) {
    if(cache.has(file))return cache.get(file).exports;
    const module={exports:{}};cache.set(file,module);
    const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,
      target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
    function req(name) {
      if(name in mocks)return mocks[name];
      if(/context\/ThemeContext$/.test(name))return {useTheme:()=>({tokens:{text:'#fff',card:'#111',border:'#333',accent:'#0ff'}})};
      if(/context\/UserContext$/.test(name))return {useUser:()=>({ready:true,session:f.owner?{user:{id:f.owner},access_token:'fixture-only'}:null})};
      if(/context\/CoinsContext$/.test(name))return {useCoins:()=>({coins:0,refreshCoins:async()=>{throw Error('Unexpected wallet refresh');}})};
      if(/utils\/argState$/.test(name))return {getArgDiscoveryState:async()=>({}),getArchiveFlags:async()=>({}),canImportGuestDiscoveries:async()=>false};
      if(/lib\/supabase$/.test(name))return {supabase};
      if(/\/connectivity$/.test(name))return {noteTransportFailure:noop,noteTransportSuccess:noop};
      if(/usePracticeSession$/.test(name))return {usePracticeSession:noop};
      if(/activityStore$/.test(name))return {recordPractice:async()=>{}};
      if(/verifiedWalletRequest$/.test(name))return {verifiedWalletRequest:async()=>{f.walletCalls++;throw Error('Unexpected reward request');}};
      if(/\.ttf$/.test(name))return 1;
      assert.ok(name.startsWith('.'),'Unexpected import '+name);
      const base=path.resolve(path.dirname(file),name);
      const found=[base,base+'.ts',base+'.tsx'].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
      assert.ok(found,'Missing module '+name);return load(found);
    }
    new Function('require','module','exports','fetch',code)(req,module,module.exports,()=>{f.networkCalls++;throw Error('Unexpected network');});
    return module.exports;
  }
  f.Studio=load(path.join(root,'app/night-studio.tsx')).default;
  f.Journal=load(path.join(root,'app/(tabs)/journal.tsx')).default;
  f.model=load(path.join(root,'app/_lib/journalModel.ts'));
  f.store=load(path.join(root,'app/_lib/journalStorage.ts'));
  f.catalog=load(path.join(root,'app/_lib/nightCatalog.ts'));
  f.progress=load(path.join(root,'features/nightStudio/progress.ts'));
  f.storage=storage;f.remote=remote;
  f.seedRemote=note=>{const data=remote();data.notes[f.owner+'/'+note.id]={id:note.id,user_id:f.owner,title:note.title,
    subject:note.subject,body:note.body,pinned:note.pinned,created_at:note.createdAt,updated_at:note.updatedAt};write(remotePath,data);};
  f.seedStudio=async()=>storage.setItem(f.progress.studioKey(f.owner),JSON.stringify({tonight:['photo','music','weld'],
    done:[],paid:[],served:{photo:'photo-1',music:'music-1',weld:'weld-1'}}));
  return f;
}
const text=n=>typeof n==='string'?n:typeof n==='number'?String(n):n.children.map(text).join('');
const allText=tree=>[...tree.root.findAllByType('Text').map(text),
  ...tree.root.findAllByType('TextInput').map(n=>n.props.value??'')].join('\n');
const buttons=(tree,label)=>tree.root.findAllByType('Pressable').filter(n=>n.props.accessibilityLabel===label||text(n)===label);
async function press(tree,label,index=0){const b=buttons(tree,label)[index];assert.ok(b,'Missing '+label);assert.ok(!b.props.disabled,'Disabled '+label);
  await act(async()=>{b.props.onPress();await tick();});}
async function mount(Component){let tree;await act(async()=>{tree=create(React.createElement(Component));await tick();});return tree;}
async function close(tree){await act(async()=>tree.unmount());}
async function solve(tree){await press(tree,'Set to 8 percent',0);await press(tree,'Set to 68 percent',1);}
async function openFromStudio(f,expectedId=noteId){const studio=await mount(f.Studio);try{
  assert.match(allText(studio),/Lesson complete · saved to Journal/);await press(studio,'View saved lesson in Journal');
}finally{await close(studio);}const route=f.routes.at(-1);assert.deepEqual(route,{pathname:'/journal',params:{studioNote:expectedId}});
  f.params=route.params;return mount(f.Journal);}
function assertLesson(f,tree){assert.ok(allText(tree).includes(f.catalog.challengeById('photo-1').lesson));
  assert.ok(!allText(tree).includes('Other private A'));}
async function phase(name,dir){const f=fixture(dir);let tree;
  if(name==='offline-save-open'){
    await f.seedStudio();await f.store.saveJournalNote(f.owner,f.model.makeJournalNote('A unrelated','Other private A'));
    tree=await mount(f.Studio);await solve(tree);assert.match(allText(tree),/Lesson saved on this device/);
    await press(tree,'View saved lesson in Journal');const route=f.routes.at(-1);
    assert.deepEqual(route,{pathname:'/journal',params:{studioNote:noteId}});await close(tree);
    f.params=route.params;tree=await mount(f.Journal);assertLesson(f,tree);await close(tree);
    const local=await f.store.loadJournalLocal(f.owner);assert.equal(local.notes.filter(n=>n.id===noteId).length,1);assert.equal(local.pending,2);
    assert.deepEqual((await f.progress.readStudio(f.progress.studioKey(f.owner))).paid,[]);
  }else if(name==='cold-restart-a'){
    tree=await openFromStudio(f);assertLesson(f,tree);await close(tree);
    assert.equal((await f.store.loadJournalLocal(f.owner)).notes.filter(n=>n.id===noteId).length,1);
  }else if(name==='account-isolation'){
    await f.store.writeJournalDraft('fixture-a',f.model.makeJournalNote('A draft secret','Only A draft'));
    f.owner='fixture-b';f.params={studioNote:noteId};tree=await mount(f.Journal);
    assert.match(allText(tree),/This lesson note is unavailable/);assert.ok(!allText(tree).includes('Only A draft'));await close(tree);
    await f.seedStudio();tree=await mount(f.Studio);await solve(tree);await close(tree);
    tree=await openFromStudio(f);assertLesson(f,tree);await press(tree,'Edit');
    await act(async()=>{tree.root.findByProps({accessibilityLabel:'Note body'}).props.onChangeText('B private annotation');await tick();});
    await press(tree,'Save note');assert.ok(allText(tree).includes('B private annotation'));await close(tree);
    const a=await f.store.loadJournalLocal('fixture-a'),b=await f.store.loadJournalLocal('fixture-b');
    assert.equal(a.notes.find(n=>n.id===noteId).body,f.catalog.challengeById('photo-1').lesson);
    assert.equal(b.notes.find(n=>n.id===noteId).body,'B private annotation');
  }else if(name==='cold-restart-b'){
    f.owner='fixture-b';tree=await openFromStudio(f);assert.ok(allText(tree).includes('B private annotation'));
    assert.ok(!allText(tree).includes('Only A draft'));
    f.owner='fixture-a';await act(async()=>{tree.update(React.createElement(f.Journal));await tick();});
    assertLesson(f,tree);assert.ok(allText(tree).includes('Only A draft'));assert.ok(!allText(tree).includes('B private annotation'));
    f.owner=null;await act(async()=>{tree.update(React.createElement(f.Journal));await tick();});
    assert.match(allText(tree),/This lesson note is unavailable/);assert.ok(!allText(tree).includes('Only A draft'));
    assert.ok(!allText(tree).includes('B private annotation'));await close(tree);
  }else if(name==='reconnect'){
    f.online=true;const a=await f.store.syncJournal(f.owner);assert.equal(a.pending,0);assert.equal(a.syncFailed,false);
    const denied=await f.store.syncJournal('fixture-b');assert.equal(denied.syncFailed,true);
    assert.equal(f.remote().notes['fixture-b/'+noteId],undefined);
    f.owner='fixture-b';assert.equal((await f.store.syncJournal(f.owner)).pending,0);
    assert.equal(f.remote().notes['fixture-a/'+noteId].body,f.catalog.challengeById('photo-1').lesson);
    assert.equal(f.remote().notes['fixture-b/'+noteId].body,'B private annotation');
    assert.equal(f.remote().writes,3);await f.store.syncJournal(f.owner);assert.equal(f.remote().writes,3);
  }else if(name==='cold-restart-synced'){
    f.online=true;for(const owner of ['fixture-a','fixture-b']){f.owner=owner;tree=await openFromStudio(f);
      if(owner==='fixture-a')assertLesson(f,tree);else assert.ok(allText(tree).includes('B private annotation'));
      assert.equal((await f.store.loadJournalLocal(owner)).pending,0);await close(tree);}
    assert.equal(f.remote().writes,3);
  }else if(name==='intentional-delete'){
    f.owner='fixture-b';f.online=true;tree=await openFromStudio(f);await press(tree,'Delete');
    const confirm=f.dialogs.at(-1)[2].find(button=>button.text==='Delete');assert.ok(confirm);
    await act(async()=>{confirm.onPress();await tick();});
    assert.match(allText(tree),/This lesson note is unavailable/);await close(tree);
    assert.equal((await f.store.loadJournalLocal(f.owner)).notes.some(n=>n.id===noteId),false);
  }else if(name==='cold-restart-deleted'){
    f.owner='fixture-b';f.online=true;tree=await openFromStudio(f);
    assert.match(allText(tree),/This lesson note is unavailable/);assert.ok(!allText(tree).includes('B private annotation'));await close(tree);
    assert.equal(f.remote().notes['fixture-b/'+noteId],undefined);
    f.owner='fixture-a';tree=await openFromStudio(f);assertLesson(f,tree);await close(tree);
  }else if(name==='conflict-review'){
    f.owner='fixture-review';f.online=true;await f.seedStudio();
    f.seedRemote({...f.model.makeJournalNote('Newer account note','Newer remote annotation'),id:noteId});
    tree=await mount(f.Studio);await solve(tree);
    assert.match(allText(tree),/Open Journal to review the saved copy/);await close(tree);
    tree=await openFromStudio(f);assert.match(allText(tree),/Local changes to review/);
    assert.ok(allText(tree).includes('Newer remote annotation'));assertLesson(f,tree);
    await press(tree,'Save as a separate note');assert.equal((await f.store.loadJournalLocal(f.owner)).reviews.length,0);
    await press(tree,'Show all notes');assertLesson(f,tree);assert.ok(allText(tree).includes('Newer remote annotation'));await close(tree);
    const notes=(await f.store.loadJournalLocal(f.owner)).notes;assert.equal(notes.length,2);
    assert.ok(notes.some(n=>n.id!==noteId&&n.body===f.catalog.challengeById('photo-1').lesson));
  }else if(name==='inflight-owner-switch'){
    f.owner='fixture-late-a';await f.seedStudio();const gate=deferred();f.gate={...gate,key:f.model.journalStorageKey(f.owner)};
    tree=await mount(f.Studio);await solve(tree);assert.match(allText(tree),/Saving lesson to Journal/);
    f.owner='fixture-late-b';await act(async()=>{tree.update(React.createElement(f.Studio));await tick();});
    await act(async()=>{gate.resolve();await tick();});
    assert.ok(!allText(tree).includes('Lesson complete · saved to Journal'));await close(tree);
    assert.deepEqual((await f.store.loadJournalLocal(f.owner)).notes,[]);
    f.owner='fixture-late-a';tree=await openFromStudio(f);assertLesson(f,tree);await close(tree);
    assert.deepEqual((await f.progress.readStudio(f.progress.studioKey('fixture-late-b'))).done,[]);
  }else if(name==='next-lesson-route'){
    f.owner='fixture-two-lessons';await f.seedStudio();tree=await mount(f.Studio);await solve(tree);
    await press(tree,'Next lesson: Order of a setup');
    const challenge=f.catalog.challengeById('photo-2');
    for(let target=0;target<challenge.order.length;target++){
      const step=challenge.order[target];
      for(let guard=0;guard<challenge.order.length;guard++){
        const up=tree.root.findAllByType('Pressable').filter(n=>n.props.accessibilityLabel?.startsWith('Move up: '));
        const current=up.findIndex(n=>n.props.accessibilityLabel==='Move up: '+step);
        if(current<0||current===target)break;
        assert.ok(current>target);await press(tree,'Move up: '+step);
      }
    }
    assert.match(allText(tree),/Lesson complete · saved to Journal/);await press(tree,'View saved lesson in Journal');
    assert.deepEqual(f.routes.at(-1),{pathname:'/journal',params:{studioNote:'night-studio-photo-2'}});await close(tree);
    f.params=f.routes.at(-1).params;tree=await mount(f.Journal);
    assert.ok(allText(tree).includes(challenge.lesson));assert.ok(!allText(tree).includes(f.catalog.challengeById('photo-1').lesson));
    f.params={studioNote:noteId};await act(async()=>{tree.update(React.createElement(f.Journal));await tick();});
    assertLesson(f,tree);assert.ok(!allText(tree).includes(challenge.lesson));await close(tree);
  }else if(name==='cold-restart-two-lessons'){
    f.owner='fixture-two-lessons';tree=await openFromStudio(f,'night-studio-photo-2');
    assert.ok(allText(tree).includes(f.catalog.challengeById('photo-2').lesson));await close(tree);
    assert.equal((await f.store.loadJournalLocal(f.owner)).notes.length,2);
    f.owner=null;f.params={studioNote:'night-studio-photo-2'};tree=await mount(f.Journal);
    assert.match(allText(tree),/This lesson note is unavailable/);
    assert.ok(!allText(tree).includes(f.catalog.challengeById('photo-2').lesson));await close(tree);
  }else assert.fail('Unknown phase '+name);
  assert.equal(f.walletCalls,0);assert.equal(f.networkCalls,0);
  console.log('PASS '+name+' (pid '+process.pid+')');
}
if(process.argv[2]==='--phase')phase(process.argv[3],process.argv[4]).catch(e=>{console.error(e);process.exitCode=1;});
else{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nova-studio-journal-fixture-'));
  try{
    for(const name of phases){const result=spawnSync(process.execPath,[__filename,'--phase',name,dir],{encoding:'utf8',timeout:60000});
      process.stdout.write(result.stdout??'');if(result.status!==0){process.stderr.write(result.stderr??'');throw Error(name+' failed: '+result.status);}}
    console.log('PASS 12/12 integration phases in separate processes; fixtures only, zero wallet or external requests.');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
