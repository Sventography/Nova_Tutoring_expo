import React,{useCallback,useEffect,useRef,useState} from "react";
import {AppState,Platform,Pressable,StyleSheet,Text,View} from "react-native";
import {useFocusEffect} from "expo-router";
import {Audio} from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import {useTheme} from "../context/ThemeContext";
import {KEY_NOTES} from "../_lib/discoveryLabs";
import {guitarWave,GUITAR_STRINGS,harmonyWave,waveBase64} from "../_lib/harmonyAudio";

type ToneRequest={keys:readonly number[];kind:"keyboard"|"guitar";label:string};
const WHITE=[0,2,4,5,7,9,11,12];
const BLACK=[{key:1,between:1},{key:3,between:2},{key:6,between:4},{key:8,between:5},{key:10,between:6}];
type ActiveTone={sound:Audio.Sound;file:string|null};
let fileCounter=0;
async function dispose(tone:ActiveTone){
 await tone.sound.unloadAsync().catch(()=>{});
 if(tone.file)await FileSystem.deleteAsync(tone.file,{idempotent:true}).catch(()=>{});
}
export default function HarmonyPlayback({notes}:{notes:readonly number[]}){
 const {tokens}=useTheme();
 const current=useRef<ActiveTone|null>(null);
 const generation=useRef(0);
 const inFlight=useRef(false);
 const queued=useRef<ToneRequest|null>(null);
 const focused=useRef(false);
 const mounted=useRef(true);
 const [instrument,setInstrument]=useState<ToneRequest["kind"]>("keyboard");
 const [activeLabel,setActiveLabel]=useState("");
 const [status,setStatus]=useState("");
 const stop=useCallback(()=>{
  generation.current++;
  queued.current=null;
  const tone=current.current;
  current.current=null;
  if(tone)void dispose(tone);
 },[]);
 useEffect(()=>{
  mounted.current=true;
  const sub=AppState.addEventListener("change",state=>{
   if(state!=="active"){
    stop();
    if(mounted.current){setStatus("");setActiveLabel("");}
   }
  });
  return()=>{mounted.current=false;sub.remove();stop();};
 },[stop]);
 useFocusEffect(useCallback(()=>{
  focused.current=true;
  return()=>{focused.current=false;stop();if(mounted.current){setStatus("");setActiveLabel("");}};
 },[stop]));
 async function play(requested:ToneRequest){
  if(!focused.current||AppState.currentState==="background"||AppState.currentState==="inactive")return;
  if(inFlight.current){queued.current=requested;return;}
  const {keys,kind,label}=requested;
  inFlight.current=true;
  setActiveLabel(label);
  const request=++generation.current;
  const valid=()=>mounted.current&&focused.current&&request===generation.current;
  const previous=current.current;current.current=null;
  let tone:ActiveTone|null=null;
  let file:string|null=null;
  try{
   if(previous)await dispose(previous);
   if(!valid())return;
   const data=waveBase64(kind==="guitar"?guitarWave(keys[0]):harmonyWave(keys));
   let uri="data:audio/wav;base64,"+data;
   if(Platform.OS!=="web"){
    if(!FileSystem.cacheDirectory)throw new Error("Audio cache unavailable");
    file=FileSystem.cacheDirectory+"nova-harmony-"+Date.now()+"-"+(++fileCounter)+".wav";
    await FileSystem.writeAsStringAsync(file,data,{encoding:FileSystem.EncodingType.Base64});
    uri=file;
   }
   if(!valid())return;
   const sound=new Audio.Sound();
   tone={sound,file};
   await sound.loadAsync({uri},{shouldPlay:false,isLooping:false,volume:0.65});
   if(!valid())return;
   const playing=tone;
   current.current=playing;
   sound.setOnPlaybackStatusUpdate(update=>{
    if(!valid()||current.current!==playing)return;
    if(!update.isLoaded||update.didJustFinish){
     current.current=null;
     if(mounted.current){setActiveLabel("");setStatus(update.isLoaded?"":"Sound unavailable. You can still explore the instrument.");}
     void dispose(playing);
    }
   });
   await sound.playAsync();
   if(valid()&&current.current===playing)setStatus("Playing "+label);
   // Ownership has transferred to current/cleanup (including completion callback).
   tone=null;file=null;
  }catch{
   if(valid()){setActiveLabel("");setStatus("Sound unavailable. You can still explore the instrument.");}
  }finally{
   if(tone){
    if(current.current===tone)current.current=null;
    await dispose(tone);
   }else if(file)await FileSystem.deleteAsync(file,{idempotent:true}).catch(()=>{});
   inFlight.current=false;
   const next=queued.current;queued.current=null;
   if(next&&mounted.current&&focused.current)void play(next);
  }
 }
 const select=(kind:ToneRequest["kind"])=>{
  stop();setStatus("");setActiveLabel("");setInstrument(kind);
 };
 const button=(title:string,onPress:()=>void,selected?:boolean)=>(
  <Pressable key={title} accessibilityRole="button" accessibilityState={selected===undefined?undefined:{selected}}
   onPress={onPress} style={[styles.button,{borderColor:selected?tokens.accent:tokens.border,backgroundColor:tokens.bg}]}>
   <Text style={{color:tokens.text,fontWeight:"600"}}>{title}</Text>
  </Pressable>
 );
 function playKey(key:number){
  void play({keys:[key],kind:"keyboard",label:KEY_NOTES[key]});
 }
 function keyControl(key:number,dark=false,between=0){
  const note=KEY_NOTES[key];
  const chordTone=notes.includes(key);
  const sounding=activeLabel===note;
  const backgroundColor=sounding?"#a6dce9":chordTone?"#f5c76a":dark?"#252b35":"#ffffff";
  return <Pressable key={key} testID={"harmony-key-"+key} accessibilityRole="button"
    accessibilityLabel={"Play "+note+(chordTone?", chord tone":"")}
    onPress={()=>playKey(key)}
    style={[
     styles.key,dark?{position:"absolute",zIndex:1,elevation:1,width:"8%",left:`${between*12.5-4}%`,height:68}:{flex:1},
     {backgroundColor},
    ]}>
   <Text accessible={false} style={{fontSize:dark?10:12,fontWeight:"700",color:backgroundColor==="#252b35"?"#fff":"#151515"}}>{note}</Text>
  </Pressable>;
 }
 return <View style={{gap:8}}>
  <View style={styles.row}>
   {button("Keyboard",()=>select("keyboard"),instrument==="keyboard")}
   {button("Guitar",()=>select("guitar"),instrument==="guitar")}
  </View>
  {instrument==="keyboard"?<>
   <Text style={{color:tokens.text}}>Tap a key to hear that note. Gold keys show the selected chord.</Text>
   <View style={styles.keyboard}>
    {WHITE.map(key=>keyControl(key))}
    {BLACK.map(({key,between})=>keyControl(key,true,between))}
   </View>
   {button("Play chord",()=>void play({keys:notes,kind:"keyboard",label:notes.map(k=>KEY_NOTES[k]).join(" + ")}))}
   <Text style={{color:tokens.text}}>Compare C4 and C5: doubling the frequency creates an octave.</Text>
  </>:<>
   <Text style={{color:tokens.text}}>Pluck an open string. Standard tuning, low to high: E2, A2, D3, G3, B3, E4.</Text>
   <View style={{gap:4}}>
    {GUITAR_STRINGS.map(({name,midi},index)=><Pressable key={name} testID={"harmony-string-"+name}
     accessibilityRole="button" accessibilityLabel={`Pluck string ${6-index}, ${name}`}
     onPress={()=>void play({kind:"guitar",keys:[midi],label:name})}
     style={[styles.string,{borderColor:activeLabel===name?tokens.accent:tokens.border,backgroundColor:tokens.bg}]}>
     <Text accessible={false} style={{color:tokens.text,fontWeight:"700",width:60}}>{6-index} · {name}</Text>
     <View accessible={false} style={{flex:1,backgroundColor:activeLabel===name?tokens.accent:tokens.text,opacity:0.6,height:3-index*0.32}}/>
    </Pressable>)}
   </View>
  </>}
  {button("Stop sound",()=>{stop();setStatus("");setActiveLabel("");})}
  {!!status&&<Text accessibilityLiveRegion="polite" style={{color:tokens.text}}>{status}</Text>}
  <Text style={{color:tokens.text}}>These are synthesized tones. Sound plays only when you choose it; start with your device volume low.</Text>
 </View>;
}
const styles=StyleSheet.create({
 row:{flexDirection:"row",flexWrap:"wrap",gap:8},
 button:{padding:10,minHeight:44,borderWidth:1,borderRadius:9,justifyContent:"center",alignSelf:"flex-start"},
 keyboard:{flexDirection:"row",position:"relative",height:124},
 key:{alignItems:"center",justifyContent:"flex-end",paddingBottom:8,borderWidth:1,borderColor:"#5a626b",borderBottomLeftRadius:5,borderBottomRightRadius:5},
 string:{flexDirection:"row",alignItems:"center",gap:10,minHeight:44,paddingHorizontal:8,borderWidth:1,borderRadius:7},
});
