// Run after npm ci: node scripts/test-harmony-audio.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../app/_lib/harmonyAudio.ts'),'utf8');
const {outputText,diagnostics}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});
assert.equal(diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const mod={exports:{}};
new Function('module','exports',outputText)(mod,mod.exports);
const {harmonyWave,waveBase64,TONE_SAMPLE_RATE,TONE_SECONDS,cachedTeachingTones,TONE_ASSET_BYTES}=mod.exports;
assert.equal(TONE_SAMPLE_RATE,44100);
assert.ok(TONE_SECONDS>=1.6 && TONE_SECONDS<=2.4);
assert.equal(TONE_ASSET_BYTES,0);
const keys=Array.from({length:13},(_,i)=>[i]);
for(const root of [0,2,5])for(const third of [3,4])keys.push([root,root+third,root+7]);
const waves=new Set();
for(const notes of keys){
 const bytes=harmonyWave(notes);
 const view=new DataView(bytes.buffer);
 const tag=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
 assert.equal(tag(0,4),'RIFF');assert.equal(tag(8,4),'WAVE');assert.equal(tag(36,4),'data');
 assert.equal(view.getUint32(4,true),bytes.length-8);
 assert.equal(view.getUint32(24,true),TONE_SAMPLE_RATE);
 assert.equal(view.getUint16(20,true),1);assert.equal(view.getUint16(22,true),1);
 assert.equal(view.getUint16(34,true),16);
 assert.equal(view.getUint32(40,true),TONE_SAMPLE_RATE*TONE_SECONDS*2);
 assert.equal(view.getInt16(44,true),0);
 assert.equal(view.getInt16(bytes.length-2,true),0);
 let nonzero=false;
 for(let i=44;i<bytes.length;i+=2){
  const sample=view.getInt16(i,true);
  assert.ok(Math.abs(sample)<=5900);
  if(sample!==0)nonzero=true;
 }
 assert.ok(nonzero);
 const encoded=waveBase64(bytes);
 assert.deepEqual(Buffer.from(encoded,'base64'),Buffer.from(bytes));
 assert.equal(waveBase64(harmonyWave(notes)),encoded);
 assert.equal(harmonyWave(notes),harmonyWave(notes));
 waves.add(encoded);
}
assert.equal(waves.size,19);
for(const invalid of [[],[0,0],[13],[-1],[1.5],[0,1,2,3],[NaN]])assert.throws(()=>harmonyWave(invalid));
for(let len=0;len<=5;len++){
 const bytes=Uint8Array.from({length:len},(_,i)=>i*47);
 assert.equal(waveBase64(bytes),Buffer.from(bytes).toString('base64'));
}
console.log('Harmony audio waveform checks passed');

// Every open guitar string is tuned to concert pitch and synthesized distinctly.
const {guitarWave,GUITAR_STRINGS,midiFrequency}=mod.exports;
function pitchHz(bytes, sampleRate) {
 const view=new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
 const start=44+Math.floor(sampleRate*0.12)*2;
 const length=Math.floor(sampleRate*0.18);
 const samples=[];
 for(let i=0;i<length;i++) samples.push(view.getInt16(start+i*2,true));
 let bestLag=0, best=-Infinity;
 const minLag=Math.floor(sampleRate/900);
 const maxLag=Math.floor(sampleRate/70);
 for(let lag=minLag; lag<=maxLag; lag++){
  let sum=0;
  for(let i=0;i<samples.length-lag;i+=2) sum+=samples[i]*samples[i+lag];
  if(sum>best){best=sum; bestLag=lag;}
 }
 return sampleRate/bestLag;
}
function harmonicRichness(bytes, freq) {
 const view=new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
 const start=Math.floor(TONE_SAMPLE_RATE*0.04);
 const n=Math.floor(TONE_SAMPLE_RATE*0.22);
 let ss=0, sc=0, cc=0, sx=0, cx=0, xx=0;
 for(let i=0;i<n;i++){
  const x=view.getInt16(44+(start+i)*2,true);
  const s=Math.sin(2*Math.PI*freq*i/TONE_SAMPLE_RATE);
  const c=Math.cos(2*Math.PI*freq*i/TONE_SAMPLE_RATE);
  ss+=s*s; cc+=c*c; sc+=s*c; sx+=s*x; cx+=c*x; xx+=x*x;
 }
 const det=ss*cc-sc*sc;
 const a=(sx*cc-cx*sc)/det;
 const b=(cx*ss-sx*sc)/det;
 let err=0;
 for(let i=0;i<n;i++){
  const x=view.getInt16(44+(start+i)*2,true);
  const fitted=a*Math.sin(2*Math.PI*freq*i/TONE_SAMPLE_RATE)+b*Math.cos(2*Math.PI*freq*i/TONE_SAMPLE_RATE);
  err+=(x-fitted)*(x-fitted);
 }
 return err / Math.max(1, xx);
}
assert.deepEqual(GUITAR_STRINGS.map(({name,midi})=>[name,midi]),[
 ['E2',40],['A2',45],['D3',50],['G3',55],['B3',59],['E4',64],
]);
const guitarWaves=new Set();
for(const [index,{midi}] of GUITAR_STRINGS.entries()){
 const expected=[82.41,110,146.83,196,246.94,329.63][index];
 assert.ok(Math.abs(midiFrequency(midi)-expected)<0.01);
 const wave=guitarWave(midi);
 const pcm=new DataView(wave.buffer);
 const heard=pitchHz(wave, TONE_SAMPLE_RATE);
 assert.ok(Math.abs(heard-expected)/expected<0.02, 'open string '+midi+' heard '+heard);
 assert.ok(harmonicRichness(wave, expected)>0.08, 'guitar tone should keep pick and body energy');
 assert.equal(pcm.getInt16(44,true),0);
 assert.equal(pcm.getInt16(wave.length-2,true),0);
 guitarWaves.add(waveBase64(wave));
}
assert.equal(guitarWaves.size,6);
assert.notEqual(waveBase64(guitarWave(64)),waveBase64(harmonyWave([4])));
for(const invalid of [42,69,NaN,-1])assert.throws(()=>guitarWave(invalid));
console.log('Six standard-tuned guitar strings passed pitch and waveform checks');

const {TUNINGS, guitarVoicing, pluckWave, WHITE_KEYS, BLACK_KEYS, keyAt, strumAcross} = mod.exports;
assert.deepEqual(TUNINGS, {
  Standard: [40,45,50,55,59,64], 'Drop D': [38,45,50,55,59,64], 'D standard': [38,43,48,53,57,62],
});
const played = new Set();
for (const [name, tuning] of Object.entries(TUNINGS)) {
  const open = guitarVoicing(name, null);
  assert.deepEqual(open.map(s => s.midi), tuning);
  for (const midi of tuning) played.add(midi);
  for (const root of [0,2,5]) {
    const voicings = [4,3].map(third => {
      const chord = [root, root + third, root + 7];
      const strings = guitarVoicing(name, chord);
      const audible = strings.filter(s => s.midi !== null);
      assert.deepEqual(new Set(audible.map(s => s.midi % 12)), new Set(chord.map(n => n % 12)));
      strings.forEach((s, index) => {
        if (s.midi === null) return assert.equal(s.fret, -1);
        assert.equal(s.midi, tuning[index] + s.fret);
        assert.ok(s.fret >= 0 && s.fret <= 12);
        played.add(s.midi);
      });
      return audible.map(s => s.midi);
    });
    // One audible third moves down one fret. No other changes in bass or voicing.
    assert.deepEqual(voicings[0].map((m,i) => m - voicings[1][i]).filter(Boolean), [1]);
  }
}
function assertPitch(bytes, midi) {
  const heard = pitchHz(bytes, TONE_SAMPLE_RATE);
  assert.ok(Math.abs(heard - midiFrequency(midi)) / midiFrequency(midi) < 0.02, 'MIDI ' + midi + ' heard ' + heard);
}
for (const midi of played) assertPitch(pluckWave(midi), midi);
for (let key=0;key<13;key++) {
  const wave = harmonyWave([key]);
  assertPitch(wave, key + 60);
  assert.ok(harmonicRichness(wave, midiFrequency(key + 60))>0.06, 'piano tone should keep hammer and partial energy');
}
assert.ok(cachedTeachingTones()>=19);
const firstPiano = harmonyWave([0]);
assert.equal(harmonyWave([0]), firstPiano);
const firstPluck = pluckWave(40);
assert.equal(pluckWave(40), firstPluck);
for (const invalid of [37, 77, 52.2, NaN]) assert.throws(() => pluckWave(invalid));
for (const invalid of [[0,5,7], [1,5,8], [0,4]]) assert.throws(() => guitarVoicing("Standard", invalid));
assert.deepEqual(strumAcross(undefined, 0), [0]);
assert.deepEqual(strumAcross(0, 5), [1,2,3,4,5]);
assert.deepEqual(strumAcross(3, 0), [2,1,0]);
assert.deepEqual(strumAcross(3, 3), []);
WHITE_KEYS.forEach((key, i) => assert.equal(keyAt((i + 0.5) / 8, 0.9), key));
BLACK_KEYS.forEach(({ key, between }) => {
  assert.equal(keyAt(between / 8, 0.3), key);
  assert.equal(keyAt(between / 8, 0.8), WHITE_KEYS[between]);
});
assert.equal(keyAt(-0.1, 0.4), null);
assert.equal(keyAt(0.1, 1.1), null);
console.log('Guitar voicings, all three tunings, all pitches, key positions and strums passed');
