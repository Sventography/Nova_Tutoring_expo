import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CreativeWorldScene from "./CreativeWorldScene";
import GuitarWorkshop from "./GuitarWorkshop";
import PaintWorkshop, { PaintArtworkView } from "./PaintWorkshop";
import WritingWorkshop from "./WritingWorkshop";
import useCreativeCollection from "./useCreativeCollection";
import CreationActions from "./CreationActions";
import { exportCreation } from "./exportCreation";
import { putArtwork, putStory } from "../../features/creativeIsland/collection";
import type { Creation, ExportAction } from "../../features/creativeIsland/creationExport";
import OrbitLabModal from "../../app/components/island3d/OrbitLabModal";
import type { PaintArtwork } from "../../features/creativeIsland/paint";
import type { DistrictId, WorldDestination } from "../../features/creativeIsland/world";
import {
  completeCreativeCheckpoint, createCreativeStory, discoverCreativePlace, DISTRICT_INFO,
  nextCreativeCheckpoint, PLACES, SUBJECTS,
  type CreativeStory, type CreativeSubject,
} from "../../features/creativeIsland/progress";

type Sheet = "studios" | "map" | "collection" | "reset" | "remove" | null;

/** Separate device-local preview collection. No app providers, real rewards or network. */
export default function CreativeIslandPrototype({ onClose, storageOwner = null }: { onClose?: () => void; storageOwner?: string | null }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useState<"overview" | "explore">("overview");
  const collection = useCreativeCollection(storageOwner, !onClose);
  const { progress, artworks, stories } = collection.data;
  const [screen, setScreen] = useState<DistrictId | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [near, setNear] = useState<DistrictId | null>(null);
  const [selected, setSelected] = useState<DistrictId | null>(null);
  const [destination, setDestination] = useState<WorldDestination>("home");
  const [travelToken, setTravelToken] = useState(0);
  const [editingArt, setEditingArt] = useState<PaintArtwork | undefined>();
  const [editingStory, setEditingStory] = useState<CreativeStory | undefined>();
  const [removing, setRemoving] = useState<Creation | null>(null);
  const [saving, setSaving] = useState(false);
  const [recoverConfirm, setRecoverConfirm] = useState(false);
  const [notice, setNotice] = useState("");
  const [appActive, setAppActive] = useState(AppState.currentState !== "background");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setAppActive(state === "active"));
    return () => { sub.remove(); if (noticeTimer.current) clearTimeout(noticeTimer.current); };
  }, []);

  function announce(message: string) {
    setNotice(message);
    AccessibilityInfo.announceForAccessibility(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 5500);
  }

  function travel(place: WorldDestination) {
    setDestination(place);
    setTravelToken((value) => value + 1);
    setSelected(place === "home" ? null : place);
    setNear(null);
    setSheet(null);
  }

  function enter(place: DistrictId) {
    setEditingArt(undefined);
    setEditingStory(undefined);
    let discovered = false;
    void collection.update((data) => {
      const after = discoverCreativePlace(data.progress, place);
      discovered = after !== data.progress;
      return discovered ? { ...data, progress: after } : data;
    }).then(() => { if (discovered) announce("Discovered: " + DISTRICT_INFO[place].keepsake + ". Saved in your preview collection."); }).catch(() => announce("The studio is open, but this device could not save its keepsake. Your previous collection is unchanged."));
    setSheet(null);
    setScreen(place);
  }

  function finishCheckpoint(subject: CreativeSubject, grew: boolean) {
    setScreen(null);
    setMode("overview");
    travel(subject);
    announce(grew
      ? DISTRICT_INFO[subject].addition + " just appeared in " + DISTRICT_INFO[subject].name + "."
      : "Your creation is saved on this device.");
  }

  async function checkpoint(subject: CreativeSubject) {
    let grew = false;
    await collection.update((data) => {
      const after = completeCreativeCheckpoint(data.progress, subject);
      grew = after !== data.progress;
      return grew ? { ...data, progress: after } : data;
    });
    finishCheckpoint(subject, grew);
  }

  async function savePainting(art: PaintArtwork) {
    const grew = !progress.checkpoints.painting;
    await collection.update((data) => putArtwork(data, art));
    finishCheckpoint("painting", grew);
  }

  async function saveStory(story: CreativeStory) {
    const clean = createCreativeStory(story.title, story.body, story.id, story);
    if (!clean) throw Error("Write at least 20 characters before saving.");
    const grew = !progress.checkpoints.writing;
    await collection.update((data) => putStory(data, clean));
    finishCheckpoint("writing", grew);
  }

  async function exportPiece(piece: Creation, action: ExportAction) {
    const outcome = await exportCreation(piece, action);
    announce(outcome);
    return outcome;
  }

  function editPiece(piece: Creation) {
    setSheet(null);
    if (piece.kind === "painting") { setEditingArt(piece.value); setScreen("painting"); }
    else { setEditingStory(piece.value); setScreen("writing"); }
  }

  async function removePiece() {
    if (!removing || saving) return;
    setSaving(true);
    try {
      await collection.update((data) => removing.kind === "painting" ? { ...data, artworks: data.artworks.filter((art) => art.id !== removing.value.id) } : { ...data, stories: data.stories.filter((story) => story.id !== removing.value.id) });
      setRemoving(null); setSheet("collection"); announce("Removed from this device. Your exported copies are unchanged.");
    } catch (error) { announce(error instanceof Error ? error.message : "The piece could not be removed. Try again."); }
    finally { setSaving(false); }
  }

  async function resetSession() {
    if (saving) return;
    setSaving(true);
    try {
    await collection.reset();
    setScreen(null);
    setMode("overview");
    travel("home");
    announce("A fresh island is ready to grow.");
    setRecoverConfirm(false);
    } catch { announce("The saved preview could not be cleared. Your existing collection is unchanged."); }
    finally { setSaving(false); }
  }

  const next = nextCreativeCheckpoint(progress);
  const focus = mode === "explore" ? near : selected;
  const completed = SUBJECTS.filter((id) => progress.checkpoints[id]).length;
  const sceneHeight = Math.max(330, Math.min(width >= 760 ? 600 : 470, height * 0.52));
  const galleryArtWidth = Math.max(160, Math.min(width - 32, 660) - 64);
  const workshop = screen && screen !== "science";

  if (!collection.ready) return <View style={[styles.root, { padding: 28, justifyContent: "center", gap: 18 }]}>
    <Text style={styles.title}>Your creative collection</Text>
    {collection.error ? <><Text style={styles.sheetIntro}>{collection.error}</Text><Pressable accessibilityRole="button" onPress={() => void collection.retry()} style={styles.keepButton}><Text style={styles.keepText}>Try opening again</Text></Pressable>
      {recoverConfirm ? <><Text style={styles.sheetIntro}>Clear only this prototype's saved creations and checkpoints on this device? Exported files are kept.</Text><Pressable accessibilityRole="button" disabled={saving} onPress={() => void resetSession()} style={styles.reset}><Text style={styles.resetText}>Confirm clear saved preview</Text></Pressable></> : <Pressable accessibilityRole="button" onPress={() => setRecoverConfirm(true)} style={styles.reset}><Text style={styles.resetText}>Clear unreadable preview…</Text></Pressable>}
    </> : <><ActivityIndicator color="#e6bc75" /><Text style={styles.sheetIntro}>Opening your saved pieces…</Text></>}
    {onClose && <Pressable accessibilityRole="button" onPress={onClose} style={styles.homeTravel}><Text style={styles.homeTravelText}>Return to my Island</Text></Pressable>}
  </View>;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={[styles.home, workshop && styles.hidden]} pointerEvents={workshop || sheet ? "none" : "auto"} accessibilityElementsHidden={!!workshop || !!sheet} importantForAccessibility={workshop || sheet ? "no-hide-descendants" : "auto"}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={styles.headerText}><Text style={styles.eyebrow}>NOVA · A WORLD YOU MAKE</Text><Text style={styles.title}>Creative Island</Text></View>
            {onClose ? <Pressable accessibilityRole="button" accessibilityLabel="Leave prototype" onPress={onClose} style={styles.close}><Text style={styles.closeText}>✕</Text></Pressable> : <View style={styles.draftTag}><Text style={styles.draftText}>DRAFT</Text></View>}
          </View>
          <Text style={styles.intro}>Play a chord. Pour some color. Write a beginning.<Text style={styles.introAccent}> Watch your world grow.</Text></Text>
          <View style={styles.toolbar}>
            <View style={styles.segment}>
              {(["overview", "explore"] as const).map((value) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: mode === value }} onPress={() => { setMode(value); setNear(null); }} style={[styles.modeButton, mode === value && styles.modeSelected]}><Text style={[styles.modeText, mode === value && styles.modeSelectedText]}>{value === "overview" ? "Overview" : "Explore"}</Text></Pressable>)}
            </View>
            <Pressable accessibilityRole="button" onPress={() => setSheet("studios")} style={styles.studiosButton}><Text style={styles.studiosButtonText}>Studios ›</Text></Pressable>
          </View>

          <View style={[styles.stage, { height: sceneHeight }]}>
            <CreativeWorldScene mode={mode} unlocked={progress.checkpoints} destination={destination} travelToken={travelToken} active={appActive && !screen && !sheet} onNearChange={setNear} onLandmarkPress={(place) => setSelected(place)} />
            <View pointerEvents="box-none" style={styles.sceneHeader}>
              <View pointerEvents="none"><Text style={styles.sceneEyebrow}>{mode === "overview" ? "THE CREATIVE SHORES" : "TAKE YOUR TIME"}</Text><Text style={styles.sceneCaption}>{mode === "overview" ? "Tap a landmark to see what's inside" : "Move with the stick · release to stop"}</Text></View>
              <Pressable accessibilityRole="button" onPress={() => setSheet("map")} style={styles.mapButton}><Text style={styles.mapText}>Map</Text></Pressable>
            </View>
            {focus ? <View style={[styles.contextCard, mode === "explore" && styles.contextWalking]}>
              <Text style={[styles.contextEyebrow, { color: DISTRICT_INFO[focus].color }]}>{DISTRICT_INFO[focus].name.toUpperCase()}</Text>
              <Pressable accessibilityRole="button" onPress={() => enter(focus)} style={styles.enterButton}><Text style={styles.enterText}>Enter {DISTRICT_INFO[focus].studio} ›</Text></Pressable>
            </View> : mode === "overview" ? <View pointerEvents="none" style={styles.sceneHint}><Text style={styles.sceneHintText}>Drag to look around · pinch to zoom</Text></View> : null}
            {mode === "explore" && <Pressable accessibilityRole="button" onPress={() => setMode("overview")} style={styles.stopButton}><Text style={styles.stopText}>Stop exploring</Text></Pressable>}
          </View>

          <View style={styles.collectionBar}>
            <View><Text style={styles.progressLabel}>{completed} of 3 creative checkpoints</Text><View style={styles.dots}>{SUBJECTS.map((id) => <View key={id} style={[styles.dot, { backgroundColor: progress.checkpoints[id] ? DISTRICT_INFO[id].color : "#314353" }]} />)}</View></View>
            <Pressable accessibilityRole="button" onPress={() => setSheet("collection")} style={styles.collectionButton}><Text style={styles.collectionText}>My collection <Text style={styles.collectionCount}>{artworks.length + stories.length + progress.discoveries.length}</Text></Text></Pressable>
          </View>
          {next ? <Pressable accessibilityRole="button" onPress={() => enter(next)} style={styles.nextCard}>
            <View style={[styles.nextIcon, { backgroundColor: DISTRICT_INFO[next].color }]}><Text style={styles.nextIconText}>{DISTRICT_INFO[next].icon}</Text></View>
            <View style={styles.nextText}><Text style={styles.nextEyebrow}>YOUR NEXT ADDITION</Text><Text style={styles.nextTitle}>{DISTRICT_INFO[next].verb}</Text><Text style={styles.nextDescription}>{DISTRICT_INFO[next].addition}</Text></View>
            <Text style={styles.nextArrow}>›</Text>
          </Pressable> : <View style={styles.nextCard}><Text style={styles.grownIcon}>✧</Text><View style={styles.nextText}><Text style={styles.nextTitle}>Your creative shores are awake.</Text><Text style={styles.nextDescription}>Keep making things. Your studios are always open.</Text></View></View>}
          <Text style={styles.sessionNote}>Saved on this device · keep a file copy of your favorite pieces. Lessons remain available through Discover.</Text>
        </ScrollView>
      </View>

      {screen === "music" && <View style={styles.workshop}><GuitarWorkshop onBack={() => setScreen(null)} onMilestone={() => checkpoint("music")} /></View>}
      {screen === "painting" && <View style={styles.workshop}><PaintWorkshop key={editingArt?.id ?? "new-painting"} initialArtwork={editingArt} onBack={() => setScreen(null)} onSave={savePainting} onExport={(value, action) => exportPiece({ kind: "painting", value }, action)} /></View>}
      {screen === "writing" && <View style={styles.workshop}><WritingWorkshop key={editingStory?.id ?? "new-writing"} initialStory={editingStory} onBack={() => setScreen(null)} onSave={saveStory} onExport={(value, action) => exportPiece({ kind: "writing", value }, action)} /></View>}
      <OrbitLabModal visible={screen === "science"} onClose={() => setScreen(null)} />

      {sheet && <View style={styles.scrim} accessibilityViewIsModal>
        <View style={[styles.sheet, { maxHeight: height - insets.top - insets.bottom - 36 }]}>
          <View style={styles.sheetHeading}><Text style={styles.sheetTitle}>{sheet === "studios" ? "Make something." : sheet === "map" ? "Your creative shores" : sheet === "collection" ? "Your collection" : sheet === "remove" ? "Remove this piece?" : "Clear saved preview?"}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close panel" disabled={saving} onPress={() => setSheet(null)} style={styles.close}><Text style={styles.closeText}>✕</Text></Pressable></View>
          <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            {sheet === "studios" && <>
              <Text style={styles.sheetIntro}>Every studio is one tap away. Walking is an optional way to explore.</Text>
              {PLACES.map((place) => <Pressable key={place} accessibilityRole="button" onPress={() => enter(place)} style={styles.placeCard}>
                <View style={[styles.placeIcon, { backgroundColor: DISTRICT_INFO[place].color }]}><Text style={styles.placeSymbol}>{DISTRICT_INFO[place].icon}</Text></View>
                <View style={styles.placeBody}><Text style={styles.placeName}>{DISTRICT_INFO[place].studio}</Text><Text style={styles.placeDetail}>{DISTRICT_INFO[place].checkpoint}</Text></View><Text style={styles.nextArrow}>›</Text>
              </Pressable>)}
            </>}
            {sheet === "map" && <>
              <Text style={styles.sheetIntro}>Travel straight to a shore, or explore the bridges at your own pace.</Text>
              <Pressable accessibilityRole="button" onPress={() => travel("home")} style={styles.homeTravel}><Text style={styles.homeTravelText}>⌂ Return to the central meadow</Text></Pressable>
              {PLACES.map((place) => <View key={place} style={styles.mapCard}>
                <Text style={[styles.placeName, { color: DISTRICT_INFO[place].color }]}>{DISTRICT_INFO[place].icon}  {DISTRICT_INFO[place].name}</Text>
                <Text style={styles.placeDetail}>{place === "science" ? "Observatory open" : progress.checkpoints[place] ? "Your landmark has grown" : DISTRICT_INFO[place].checkpoint}</Text>
                <View style={styles.mapActions}><Pressable accessibilityRole="button" onPress={() => travel(place)} style={styles.travel}><Text style={styles.travelText}>Travel here</Text></Pressable><Pressable accessibilityRole="button" onPress={() => enter(place)} style={styles.direct}><Text style={styles.directText}>Open studio</Text></Pressable></View>
              </View>)}
            </>}
            {sheet === "collection" && <>
              <Text style={styles.sheetIntro}>First visits leave a keepsake. Finished pieces make this place yours. These are preview keepsakes, with no coins or XP attached.</Text>
              <Text style={styles.sectionTitle}>Discovery keepsakes · {progress.discoveries.length}/4</Text>
              <View style={styles.keepsakes}>{PLACES.map((place) => {
                const found = progress.discoveries.includes(place);
                return <View key={place} style={[styles.keepsake, !found && { opacity: 0.4 }]}><Text style={[styles.keepsakeIcon, { color: DISTRICT_INFO[place].color }]}>{found ? DISTRICT_INFO[place].icon : "◇"}</Text><Text style={styles.keepsakeName}>{DISTRICT_INFO[place].keepsake}</Text><Text style={styles.keepsakeStatus}>{found ? "Discovered" : "Awaiting a visit"}</Text></View>;
              })}</View>
              <Text style={styles.sectionTitle}>Your paintings · {artworks.length}/8</Text>
              {artworks.length ? artworks.map((art) => <View key={art.id} style={styles.artCard}><View style={styles.artPreview}><PaintArtworkView artwork={art} width={galleryArtWidth} height={galleryArtWidth * 450 / 520} /></View><Text style={styles.creationTitle}>{art.title}</Text><CreationActions creation={{ kind: "painting", value: art }} onEdit={() => editPiece({ kind: "painting", value: art })} onRemove={() => { setRemoving({ kind: "painting", value: art }); setSheet("remove"); }} /></View>) : <Text style={styles.empty}>Your first canvas is waiting in Pigment Cove.</Text>}
              <Text style={styles.sectionTitle}>Your writing · {stories.length}/8</Text>
              {stories.length ? stories.map((story) => <View key={story.id} style={styles.storyCard}><Text style={styles.storyTitle}>{story.title}</Text><Text selectable style={styles.storyBody}>{story.body}</Text><CreationActions creation={{ kind: "writing", value: story }} onEdit={() => editPiece({ kind: "writing", value: story })} onRemove={() => { setRemoving({ kind: "writing", value: story }); setSheet("remove"); }} /></View>) : <Text style={styles.empty}>A first page is waiting in Storybrook.</Text>}
              <Text style={styles.sessionNote}>Up to eight paintings and eight pieces of writing stay on this device. Nothing is uploaded. Save a file copy before clearing browser data or uninstalling. Printing opens print options; sharing opens your device's share choices.</Text>
              <Pressable accessibilityRole="button" onPress={() => setSheet("reset")} style={styles.reset}><Text style={styles.resetText}>Clear saved preview…</Text></Pressable>
            </>}
            {sheet === "reset" && <>
              <Text style={styles.sheetIntro}>This removes the saved paintings, writing, keepsakes and creative checkpoints from this prototype on this device. Your exported files and original Island are kept.</Text>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => setSheet("collection")} style={styles.keepButton}><Text style={styles.keepText}>Keep my collection</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => void resetSession()} style={styles.reset}><Text style={styles.resetText}>Clear preview and start fresh</Text></Pressable>
            </>}
            {sheet === "remove" && removing && <>
              <Text style={styles.sheetIntro}>Remove “{removing.value.title}” from this device's collection? Exported copies and the landmark you unlocked are kept.</Text>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => setSheet("collection")} style={styles.keepButton}><Text style={styles.keepText}>Keep this piece</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => void removePiece()} style={styles.reset}><Text style={styles.resetText}>Remove from this device</Text></Pressable>
            </>}
          </ScrollView>
        </View>
      </View>}
      {!!notice && <View pointerEvents="none" accessibilityLiveRegion="polite" style={[styles.toast, { bottom: insets.bottom + 16 }]}><Text style={styles.toastText}>{notice}</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#091729" }, home: { flex: 1 }, hidden: { opacity: 0 },
  page: { width: "100%", maxWidth: 1100, alignSelf: "center", padding: 18, paddingBottom: 24, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }, headerText: { flex: 1 },
  eyebrow: { color: "#a9bcbf", fontSize: 10, fontWeight: "700", letterSpacing: 2.1, marginBottom: 5 },
  title: { color: "#fff3d2", fontSize: 30, lineHeight: 36, fontWeight: "800", letterSpacing: -0.8 },
  close: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: "#1c2d40" }, closeText: { color: "#c7d5db", fontSize: 18 },
  draftTag: { borderColor: "#6e6146", borderWidth: 1, borderRadius: 6, padding: 7 }, draftText: { color: "#e6bc75", letterSpacing: 2, fontSize: 10, fontWeight: "800" },
  intro: { color: "#9eafbd", fontSize: 14, lineHeight: 22, maxWidth: 670 }, introAccent: { color: "#cfdacc" },
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  segment: { flexDirection: "row", backgroundColor: "#14263b", borderRadius: 14, padding: 4 }, modeButton: { minHeight: 44, paddingHorizontal: 18, justifyContent: "center", alignItems: "center", borderRadius: 10 },
  modeSelected: { backgroundColor: "#e6bc75" }, modeText: { fontSize: 14, color: "#b5c4ce", fontWeight: "700" }, modeSelectedText: { color: "#252819" },
  studiosButton: { minHeight: 48, paddingHorizontal: 13, justifyContent: "center", alignItems: "center", borderRadius: 12, borderWidth: 1, borderColor: "#426064" }, studiosButtonText: { color: "#a5dfd2", fontSize: 14, fontWeight: "700" },
  stage: { backgroundColor: "#10283b", borderRadius: 22, overflow: "hidden", borderWidth: 1, borderColor: "#2c4c59" },
  sceneHeader: { position: "absolute", left: 15, right: 14, top: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  sceneEyebrow: { color: "#dbe9de", fontWeight: "800", fontSize: 10, letterSpacing: 1.5 }, sceneCaption: { color: "#a9c9ce", fontSize: 11, marginTop: 5, maxWidth: 230 },
  mapButton: { minWidth: 48, minHeight: 44, backgroundColor: "rgba(9,23,41,0.85)", borderWidth: 1, borderColor: "#5b797c", borderRadius: 12, alignItems: "center", justifyContent: "center" }, mapText: { color: "#d5e6db", fontWeight: "700", fontSize: 13 },
  contextCard: { position: "absolute", bottom: 16, alignSelf: "center", backgroundColor: "rgba(9,23,41,0.94)", borderRadius: 16, borderWidth: 1, borderColor: "#4d686b", padding: 11, maxWidth: "88%", minWidth: 210 }, contextWalking: { bottom: 146 },
  contextEyebrow: { fontSize: 9, letterSpacing: 1.4, fontWeight: "800", textAlign: "center", marginBottom: 4 }, enterButton: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }, enterText: { fontSize: 14, fontWeight: "800", color: "#fff3d2", textAlign: "center" },
  sceneHint: { position: "absolute", bottom: 16, alignSelf: "center", borderRadius: 12, backgroundColor: "rgba(9,23,41,0.64)", paddingHorizontal: 12, paddingVertical: 7 }, sceneHintText: { color: "#bfd3d8", fontSize: 11 },
  stopButton: { position: "absolute", bottom: 18, right: 12, minHeight: 44, backgroundColor: "#e6bc75", paddingHorizontal: 12, borderRadius: 12, justifyContent: "center" }, stopText: { color: "#252819", fontSize: 12, fontWeight: "800" },
  collectionBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, progressLabel: { color: "#acbcc6", fontSize: 11 }, dots: { flexDirection: "row", gap: 5, marginTop: 7 }, dot: { height: 4, width: 34, borderRadius: 3 },
  collectionButton: { minHeight: 46, justifyContent: "center", paddingLeft: 7 }, collectionText: { color: "#d9e4df", fontSize: 13, fontWeight: "600" }, collectionCount: { color: "#e6bc75", fontWeight: "800" },
  nextCard: { flexDirection: "row", alignItems: "center", gap: 13, backgroundColor: "#14263b", borderWidth: 1, borderColor: "#2e4354", borderRadius: 18, padding: 14 },
  nextIcon: { height: 48, width: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" }, nextIconText: { color: "#152c38", fontSize: 26 }, nextText: { flex: 1 }, nextEyebrow: { fontSize: 9, letterSpacing: 1.7, color: "#90a4b3", fontWeight: "800" },
  nextTitle: { color: "#f5eacf", fontSize: 16, lineHeight: 23, fontWeight: "700", marginVertical: 2 }, nextDescription: { fontSize: 12, lineHeight: 18, color: "#9eafbd" }, nextArrow: { color: "#b9c8bc", fontSize: 22 }, grownIcon: { color: "#e6bc75", fontSize: 36 },
  sessionNote: { color: "#8da4b1", fontSize: 11, lineHeight: 17 }, workshop: { ...StyleSheet.absoluteFillObject, backgroundColor: "#091729" },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(2,8,18,0.78)", justifyContent: "center", alignItems: "center", padding: 16 },
  sheet: { width: "100%", maxWidth: 660, backgroundColor: "#102033", borderRadius: 24, borderWidth: 1, borderColor: "#3d5364", overflow: "hidden" }, sheetHeading: { padding: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, sheetTitle: { color: "#fff3d2", fontSize: 24, lineHeight: 30, fontWeight: "800", flex: 1 }, sheetContent: { padding: 18, paddingTop: 0, gap: 14 }, sheetIntro: { color: "#b0c0cd", fontSize: 14, lineHeight: 22, marginBottom: 3 },
  placeCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#172c40", borderRadius: 16, borderWidth: 1, borderColor: "#354f5c", padding: 13 }, placeIcon: { width: 42, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" }, placeSymbol: { color: "#152b36", fontSize: 24 }, placeBody: { flex: 1 }, placeName: { color: "#f5eacf", fontSize: 16, fontWeight: "700", lineHeight: 23 }, placeDetail: { color: "#a5b6c4", fontSize: 12, lineHeight: 18, marginTop: 3 },
  homeTravel: { borderRadius: 12, minHeight: 48, justifyContent: "center", alignItems: "center", padding: 10, borderWidth: 1, borderColor: "#4e686e" }, homeTravelText: { color: "#bce5dc", fontSize: 14, fontWeight: "600", textAlign: "center" },
  mapCard: { backgroundColor: "#172b3f", borderRadius: 16, padding: 16, gap: 5 }, mapActions: { flexDirection: "row", gap: 10, marginTop: 7 }, travel: { flex: 1, minHeight: 44, backgroundColor: "#2d484e", borderRadius: 10, justifyContent: "center", alignItems: "center" }, travelText: { color: "#c8e8db", fontSize: 13, fontWeight: "700" }, direct: { flex: 1, minHeight: 44, borderRadius: 10, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "#53666a" }, directText: { color: "#d4d9c9", fontSize: 13, fontWeight: "600" },
  sectionTitle: { color: "#e5ddca", fontSize: 16, fontWeight: "700", marginTop: 6 }, keepsakes: { flexDirection: "row", flexWrap: "wrap", gap: 9 }, keepsake: { width: "48%", backgroundColor: "#1b3043", padding: 12, borderRadius: 14, alignItems: "center", gap: 5 }, keepsakeIcon: { fontSize: 28 }, keepsakeName: { color: "#e8ddc4", fontSize: 12, textAlign: "center", fontWeight: "700" }, keepsakeStatus: { color: "#a4b5c3", fontSize: 10 }, empty: { color: "#91a9b8", fontSize: 13, lineHeight: 20 },
  artCard: { padding: 12, backgroundColor: "#213444", borderRadius: 16, gap: 8 }, artPreview: { borderRadius: 10, overflow: "hidden", backgroundColor: "#faf2df", alignSelf: "center" }, creationTitle: { color: "#ebdfcb", fontSize: 15, fontWeight: "700" }, storyCard: { backgroundColor: "#f4eddc", padding: 20, borderRadius: 14, gap: 12 }, storyTitle: { color: "#223545", fontSize: 19, fontWeight: "700" }, storyBody: { color: "#3c4854", fontSize: 15, lineHeight: 24 }, reset: { minHeight: 46, justifyContent: "center", alignItems: "center", padding: 10 }, resetText: { color: "#cfb4a4", fontSize: 13, textAlign: "center" }, keepButton: { minHeight: 50, backgroundColor: "#e6bc75", borderRadius: 12, alignItems: "center", justifyContent: "center" }, keepText: { fontWeight: "800", fontSize: 15, color: "#252819" },
  toast: { position: "absolute", left: 24, right: 24, maxWidth: 600, alignSelf: "center", backgroundColor: "#284440", borderWidth: 1, borderColor: "#699487", padding: 14, borderRadius: 14 }, toastText: { color: "#e4f2de", fontSize: 13, lineHeight: 20, textAlign: "center" },
});
