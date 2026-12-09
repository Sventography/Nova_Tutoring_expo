import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { choosePath, startAdventure, advanceAdventure, type Adventure } from "../_lib/adventureModel";

import { adventureKey, readAdventure, saveAdventure } from "../../features/discover/adventureCheckpoint";
import { isChapterGate, parseBoss, type BossQuiz } from "../../features/discover/bossGate";
import { verifiedWalletRequest } from "../../features/commerce/verifiedWalletRequest";
import { emitCompanionActivity } from "../_lib/companionActivity";

export default function LearningAdventure({ owner, adventure, onExit, onComplete, completed, saving, ready, saveStatus, onRetryLoad }: { owner: string | null; adventure: Adventure; onExit: () => void; onComplete: () => void; completed: boolean; saving: boolean; ready: boolean; saveStatus: string; onRetryLoad: () => void }) {
  const { tokens } = useTheme();
  const [run,setRun] = useState(()=>startAdventure(adventure));
  const [selected,setSelected] = useState<number | null>(null);
  const key = adventureKey(owner, adventure.id);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [writing, setWriting] = useState(false);
  const [bossCleared, setBossCleared] = useState(false);
  const [bossOff, setBossOff] = useState(false);
  const [bossQuiz, setBossQuiz] = useState<BossQuiz | null>(null);
  const [bossPicks, setBossPicks] = useState<[number | null, number | null]>([null, null]);
  const [bossNote, setBossNote] = useState("");
  const pending = useRef(false);
  const pendingNext = useRef<{ next: ReturnType<typeof startAdventure>; finish: boolean } | null>(null);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    let live = true;
    setError("");
    void readAdventure(adventure, key).then(next => {
      if (!live) return;
      setRun(next.run);
      setSelected(next.selected);
      setBossCleared(next.bossCleared);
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
  const scene = adventure.scenes[sceneId];
  const response=selected===null?undefined:choosePath(adventure,sceneId,selected);
  const ink = { color: tokens.text };
  const action = (label: string, run: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={run} style={[s.button,{borderColor:tokens.border,backgroundColor:tokens.card,opacity:disabled ? .5 : 1}]}>
      <Text style={[s.label,ink]}>{label}</Text>
    </Pressable>
  );
  function reset() { void checkpoint(startAdventure(adventure), null); }
  async function openBoss(next: ReturnType<typeof startAdventure>, finish: boolean) {
    if (!owner) return false;
    try {
      const gate = parseBoss(await verifiedWalletRequest(owner, "boss", { adventure_id: adventure.id }));
      if (!active.current) return true;
      if (gate.status === "closed") { setBossOff(true); return false; }
      if (gate.status === "cleared" || gate.status === "applied" || gate.status === "duplicate") {
        setBossCleared(true);
        await saveAdventure(key, run, selected, true);
        return false;
      }
      if (gate.status === "quiz") {
        pendingNext.current = { next, finish };
        setBossQuiz(gate);
        setBossPicks([null, null]);
        return true;
      }
    } catch {
      if (bossCleared) return false;
      if (active.current) setError("The chapter checkpoint needs a connection. Try again.");
      return true;
    }
    return false;
  }
  async function answerBoss() {
    if (!owner || !bossQuiz || bossPicks[0] === null || bossPicks[1] === null || writing || pending.current) return;
    setWriting(true);
    setBossNote("");
    try {
      const gate = parseBoss(await verifiedWalletRequest(owner, "boss", {
        adventure_id: adventure.id, choices: [bossPicks[0], bossPicks[1]],
      }));
      if (!active.current) return;
      if (gate.status === "incorrect") {
        setBossNote("Those answers keep this chapter closed.");
        return;
      }
      if (gate.status === "applied" || gate.status === "duplicate" || gate.status === "cleared") {
        const pendingGate = pendingNext.current;
        setBossCleared(true);
        setBossQuiz(null);
        setBossNote(gate.status === "applied" ? "Chapter 2 is open, and a rare keepsake is yours." : "Chapter 2 is open.");
        if (pendingGate) {
          await saveAdventure(key, run, selected, true);
          setWriting(false);
          void checkpoint(pendingGate.next, null, pendingGate.finish);
        }
      }
    } catch {
      if (active.current) setBossNote("The checkpoint could not be confirmed. Try again.");
    } finally {
      if (active.current) setWriting(false);
    }
  }
  async function continueStory() {
    if (selected === null || writing || pending.current) return;
    const next = advanceAdventure(adventure, run, selected);
    if (next === run) return;
    const finish = !adventure.scenes[next.sceneId].choices.length;
    if (owner && !bossOff && isChapterGate(adventure.id, run.sceneId, adventure.start)) {
      setWriting(true);
      const waiting = await openBoss(next, finish);
      if (active.current) setWriting(false);
      if (waiting) return;
    }
    void checkpoint(next, null, finish);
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
      {bossQuiz ? <View style={s.feedback}>
        <Text style={[s.kicker,ink]}>CHAPTER CHECK</Text>
        {bossQuiz.prompts.map((item, index) => <View key={item.prompt} style={s.feedback}>
          <Text style={[s.label,ink]}>{item.prompt}</Text>
          {item.choices.map((choice, choiceIndex) => action((bossPicks[index] === choiceIndex ? "• " : "") + choice, () => setBossPicks(current => {
            const picks: [number | null, number | null] = [current[0], current[1]];
            picks[index] = choiceIndex;
            return picks;
          }), writing))}
        </View>)}
        {action(writing ? "Checking…" : "Open the next chapter", () => void answerBoss(), writing || bossPicks[0] === null || bossPicks[1] === null)}
        {!!bossNote && <Text accessibilityLiveRegion="polite" style={ink}>{bossNote}</Text>}
      </View> : action("Continue the story",() => void continueStory(),writing)}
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
