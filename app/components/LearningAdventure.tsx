import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { choosePath, startAdventure, advanceAdventure, type Adventure } from "../_lib/adventureModel";

import { adventureKey, readAdventure, saveAdventure } from "../../features/discover/adventureCheckpoint";
import { emitCompanionActivity } from "../_lib/companionActivity";

export default function LearningAdventure({ owner, adventure, onSceneChange, onExit, onComplete, completed, saving, ready, saveStatus, onRetryLoad }: { owner: string | null; adventure: Adventure; onSceneChange?: (id: string) => void; onExit: () => void; onComplete: () => void; completed: boolean; saving: boolean; ready: boolean; saveStatus: string; onRetryLoad: () => void }) {
  const { tokens } = useTheme();
  const [run,setRun] = useState(()=>startAdventure(adventure));
  const [selected,setSelected] = useState<number | null>(null);
  const key = adventureKey(owner, adventure.id);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [writing, setWriting] = useState(false);
  const pending = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    let live = true;
    setError("");
    void readAdventure(adventure, key).then(next => {
      if (!live) return;
      setRun(next.run);
      setSelected(next.selected);
      setLoaded(true);
    }).catch(() => { if (live) setError("Could not load this adventure."); });
    return () => { live = false; active.current = false; };
  }, [adventure, key, retry]);
  async function checkpoint(next: typeof run, choice: number | null, finish = false) {
    if (pending.current) return;
    pending.current = true;
    setWriting(true);
    try {
      await saveAdventure(key, next, choice);
      if (!active.current) return;
      setError("");
      setRun(next);
      setSelected(choice);
      if (finish && !completed) {
        emitCompanionActivity({ activity: "adventure", summary: "Adventure scene saved.", award: true });
        onComplete();
      }
    } catch { if (active.current) setError("Could not save this choice. Try again."); }
    finally { pending.current = false; if (active.current) setWriting(false); }
  }
  const sceneId=run.sceneId;
  useEffect(() => { onSceneChange?.(sceneId); }, [sceneId, onSceneChange]);
  const scene = adventure.scenes[sceneId];
  const response=selected===null?undefined:choosePath(adventure,sceneId,selected);
  const ink = { color: tokens.text };
  const action = (label: string, run: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={run} style={[s.button,{borderColor:tokens.border,backgroundColor:tokens.card,opacity:disabled ? .5 : 1}]}>
      <Text style={[s.label,ink]}>{label}</Text>
    </Pressable>
  );
  function reset() { void checkpoint(startAdventure(adventure), null); }
  function continueStory() {
    if(selected===null)return;
    const next=advanceAdventure(adventure,run,selected);
    if(next===run)return;
    void checkpoint(next, null, !adventure.scenes[next.sceneId].choices.length);
  }
  if (!loaded) return <View style={s.panel}>
    <Text style={ink}>{error || "Opening your saved adventure…"}</Text>
    {!!error && action("Retry loading adventure", () => setRetry(n => n + 1))}
    {action("Leave adventure", onExit)}
  </View>;
  if (!scene) return <View>{action("Return to Discover",onExit)}</View>;
  return <View style={[s.panel,{borderColor:tokens.border,backgroundColor:tokens.card}]}>
    <Text style={[s.kicker,ink]}>LEARNING ADVENTURE · {adventure.title}</Text>
    <Text accessibilityRole="header" style={[s.title,ink]}>{scene.title}</Text>
    <Text style={[s.body,ink]}>{scene.story}</Text>
    {response ? <View style={s.feedback}>
      <Text style={[s.kicker,ink]}>YOUR CHOICE</Text>
      <Text style={[s.label,ink]}>{response.label}</Text>
      <Text accessibilityLiveRegion="polite" style={[s.body,ink]}>{response.feedback}</Text>
      {action("Continue the story",continueStory,writing)}
      {action("Try another choice",()=>void checkpoint(run,null),writing)}
    </View> : scene.choices.length ? scene.choices.map((choice,index)=>
      <Pressable key={index} accessibilityRole="button" disabled={writing} onPress={()=>void checkpoint(run,index)}
        style={[s.button,{borderColor:tokens.border,backgroundColor:tokens.bg}]}>
        <Text style={[s.label,ink]}>{choice.label}</Text>
      </Pressable>
    ) : <>
      <Text accessibilityRole="header" style={[s.label,ink]}>How your choices shaped this ending</Text>
      {run.steps.map((step,i)=><View key={i} style={s.feedback}>
        <Text style={[s.kicker,ink]}>{i+1}. {adventure.scenes[step.sceneId].title}</Text>
        <Text style={[s.body,ink]}>{choosePath(adventure,step.sceneId,step.choiceIndex)?.label}</Text>
      </View>)}
      {!completed && <>
        <Text accessibilityLiveRegion="polite" style={ink}>{!ready ? "Your journey is not loaded. Your ending is still here." : saving ? "Saving your journey…" : saveStatus || "This adventure is not saved yet."}</Text>
        {!ready ? action("Retry loading journey",onRetryLoad) : action(saving ? "Saving…" : "Save this adventure to my journey",onComplete,saving)}
      </>}
      {completed && <Text style={ink}>Saved to your learning journey.</Text>}
      {action("Replay and experiment",reset,writing)}
      {action("Back to Discover",onExit)}
    </>}
    {scene.choices.length > 0 && action("Leave adventure",onExit)}
    {!!error && <Text accessibilityLiveRegion="polite" style={ink}>{error}</Text>}
    <Text style={[s.kicker,ink]}>Free to explore · no scores, timers or penalties</Text>
  </View>;
}
const s=StyleSheet.create({
  panel:{padding:16,gap:12,borderWidth:1,borderRadius:16},
  title:{fontSize:23,fontWeight:"800"},kicker:{fontSize:12,fontWeight:"700"},
  body:{fontSize:16,lineHeight:24},label:{fontSize:15,fontWeight:"600"},
  button:{padding:12,borderWidth:1,borderRadius:10,minHeight:44,justifyContent:"center"},
  feedback:{gap:10}
});
