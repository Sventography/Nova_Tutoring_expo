import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { ClipPath, Defs, Path, Rect } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CANVAS_BASES, MAX_POUR_BLOBS, MAX_POUR_COLORS, MAX_STROKES, PAINT_PALETTES,
  advancePaint, dryPainting, emptyPainting, extendStroke, hasPaint, makeArtwork, normalizePoint, paintLayers, pourPaint, restorePaintArtwork, setCanvasBase, startStroke,
  type PaintArtwork, type PaintPalette, type PaintState,
} from "../../features/creativeIsland/paint";
import { usePaintTilt } from "./usePaintTilt";

export type PaintExportAction = "save" | "print" | "share";
type Props = {
  onBack: () => void;
  onSave: (art: PaintArtwork) => void | Promise<void>;
  initialArtwork?: PaintArtwork;
  onExport?: (art: PaintArtwork, action: PaintExportAction) => Promise<string | void>;
};
type PaintMode = "brush" | "pour";
const PAPER_WIDTH = 520;
const PAPER_HEIGHT = 450;
let nextView = 0;

/** Reusable for session-gallery cards; all drawing coordinates are normalized. */
export function PaintArtworkView({ artwork: art, width, height = 240 }: { artwork: PaintState; width?: number; height?: number }) {
  const id = useRef(`creative-paint-clip-${++nextView}`).current;
  const layers = useMemo(() => paintLayers(art, PAPER_WIDTH, PAPER_HEIGHT), [art]);
  return (
    <Svg width={width ?? "100%"} height={height} viewBox={`0 0 ${PAPER_WIDTH} ${PAPER_HEIGHT}`} preserveAspectRatio="none" pointerEvents="none">
      <Defs><ClipPath id={id}><Rect width={PAPER_WIDTH} height={PAPER_HEIGHT} rx={8} /></ClipPath></Defs>
      <Rect width={PAPER_WIDTH} height={PAPER_HEIGHT} fill={art.background} />
      {layers.map((layer) => <Path key={layer.key} d={layer.d} fill={layer.fill} opacity={layer.opacity} stroke={layer.stroke} strokeWidth={layer.strokeWidth} strokeLinecap="round" strokeLinejoin="round" clipPath={`url(#${id})`} />)}
    </Svg>
  );
}

export default function PaintWorkshop({ onBack, onSave, onExport, initialArtwork }: Props) {
  const insets = useSafeAreaInsets();
  const [initial] = useState(() => restorePaintArtwork(initialArtwork));
  const [paint, setPaint] = useState<PaintState>(() => initial ?? emptyPainting());
  const [mode, setMode] = useState<PaintMode>("brush");
  const [palette, setPalette] = useState<PaintPalette>("Lagoon");
  const [color, setColor] = useState<string>(PAINT_PALETTES.Lagoon[1]);
  const [brush, setBrush] = useState(0.028);
  const [viscosity, setViscosity] = useState(0.2);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [pourColors, setPourColors] = useState<string[]>(() => initial?.blobs.length ? [...new Set(initial.blobs.map((blob) => blob.color))].slice(0, MAX_POUR_COLORS) : [PAINT_PALETTES.Lagoon[1]]);
  const [customColor, setCustomColor] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [dried, setDried] = useState(!!initial);
  const [busy, setBusy] = useState<PaintExportAction | "gallery" | null>(null);
  const [history, setHistory] = useState<PaintState[]>([]);
  const [notice, setNotice] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [canvasWidth, setCanvasWidth] = useState(320);
  const scrollRef = useRef<ScrollView>(null);
  const canvasY = useRef(0);
  const sequence = useRef(initial ? Date.now() : 0);
  const id = useRef(initial?.id ?? `paint-${Date.now().toString(36)}`).current;
  const dirtyRef = useRef(false);
  const actionRef = useRef(false);
  const liveRef = useRef(true);
  const layout = useRef({ width: 320, height: 280 });
  const paintRef = useRef(paint);
  const settings = useRef({ mode, color, brush, palette, pourColors });
  const validStroke = useRef(false);
  const tilt = usePaintTilt(mode === "pour");
  const tiltRef = useRef(tilt.tilt);
  const viscosityRef = useRef(viscosity);
  const canvasHeight = Math.min(360, Math.max(250, canvasWidth * 0.86));
  paintRef.current = paint;
  settings.current = { mode, color, brush, palette, pourColors };
  tiltRef.current = tilt.tilt;
  viscosityRef.current = viscosity;

  useEffect(() => { if (dried) tilt.disableMotion(); }, [dried, tilt.disableMotion]);
  useEffect(() => { liveRef.current = true; return () => { liveRef.current = false; }; }, []);

  const changePaint = useCallback((next: PaintState) => {
    if (next !== paintRef.current) dirtyRef.current = true;
    paintRef.current = next;
    setPaint(next);
  }, []);

  const remember = useCallback(() => {
    const snapshot = paintRef.current;
    setHistory((past) => [...past.slice(-15), snapshot]);
  }, []);

  const showCanvas = useCallback(() => {
    requestAnimationFrame(() => { if (liveRef.current) scrollRef.current?.scrollTo({ y: Math.max(0, canvasY.current - 8), animated: true }); });
  }, []);

  const addPour = useCallback((x = 0.5, y = 0.5, bringIntoView = true) => {
    if (!settings.current.pourColors.length) { setNotice("Choose at least one colour for your cup first."); return; }
    if (paintRef.current.blobs.length >= MAX_POUR_BLOBS) {
      setNotice("This canvas is full of wet layers. Dry and save it, or undo a pour.");
      return;
    }
    remember();
    setClearing(false);
    setDried(false);
    setNotice("");
    changePaint(pourPaint(paintRef.current, { x, y }, settings.current.pourColors, `${id.slice(0, 50)}-pour-${++sequence.current}`));
    if (bringIntoView) showCanvas();
  }, [changePaint, id, remember, showCanvas]);

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const point = normalizePoint(event.nativeEvent.locationX, event.nativeEvent.locationY, layout.current.width, layout.current.height, event.nativeEvent.force, event.timeStamp);
      setLeaving(false);
      setClearing(false);
      if (settings.current.mode === "pour") {
        addPour(point.x, point.y, false);
        return;
      }
      if (paintRef.current.strokes.length >= MAX_STROKES) {
        validStroke.current = false;
        setNotice("This sketch has reached its stroke limit. Save it or undo a stroke to continue.");
        return;
      }
      remember();
      validStroke.current = true;
      setDrawing(true);
      setDried(false);
      setNotice("");
      changePaint(startStroke(paintRef.current, point, settings.current.color, settings.current.brush, `${id.slice(0, 50)}-stroke-${++sequence.current}`));
    },
    onPanResponderMove: (event) => {
      if (settings.current.mode !== "brush" || !validStroke.current) return;
      const point = normalizePoint(event.nativeEvent.locationX, event.nativeEvent.locationY, layout.current.width, layout.current.height, event.nativeEvent.force, event.timeStamp);
      changePaint(extendStroke(paintRef.current, point));
    },
    onPanResponderRelease: () => { validStroke.current = false; setDrawing(false); },
    onPanResponderTerminate: () => { validStroke.current = false; setDrawing(false); },
  }), [addPour, changePaint, id, remember]);

  useEffect(() => {
    if (mode !== "pour" || dried) return;
    let live = true;
    let foreground = AppState.currentState === "active" || Platform.OS === "web";
    let last = 0;
    let raf = 0;
    const tick = (now: number) => {
      if (!live || !foreground) return;
      raf = requestAnimationFrame(tick);
      if (!last) { last = now; return; }
      if (now - last < 40) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const next = advancePaint(paintRef.current, tiltRef.current, dt, viscosityRef.current);
      if (next !== paintRef.current) changePaint(next);
    };
    const resume = (active: boolean) => {
      foreground = active;
      cancelAnimationFrame(raf);
      last = 0;
      if (active) raf = requestAnimationFrame(tick);
    };
    const app = AppState.addEventListener("change", (state) => resume(state === "active"));
    const visibility = () => resume(typeof document === "undefined" || !document.hidden);
    if (Platform.OS === "web" && typeof document !== "undefined") document.addEventListener("visibilitychange", visibility);
    raf = requestAnimationFrame(tick);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      app.remove();
      if (Platform.OS === "web" && typeof document !== "undefined") document.removeEventListener("visibilitychange", visibility);
    };
  }, [mode, dried, changePaint]);

  function undo() {
    if (!history.length) return;
    changePaint(dryPainting(history[history.length - 1]));
    setHistory((past) => past.slice(0, -1));
    setDried(true);
    tilt.level();
    setNotice("Last mark undone. Add paint to resume pouring.");
  }

  function clear() {
    if (!hasPaint(paintRef.current)) return;
    remember();
    changePaint(emptyPainting(paintRef.current.background));
    setClearing(false);
    setDried(false);
    setNotice("Fresh canvas. Undo brings your painting back.");
  }

  function requestBack() {
    // Drying only freezes motion. It never saves a canvas. Also protect a canvas
    // that was just cleared but is still recoverable through this session's Undo.
    if (dirtyRef.current && (hasPaint(paintRef.current) || history.some(hasPaint))) {
      setLeaving(true);
      setClearing(false);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    onBack();
  }

  async function save() {
    if (actionRef.current) return;
    const art = makeArtwork(paintRef.current, title || `${palette} study`, id);
    if (!art) return;
    actionRef.current = true;
    setBusy("gallery");
    setDried(true);
    tilt.disableMotion();
    try {
      await onSave(art);
      dirtyRef.current = false;
      if (liveRef.current) setNotice(`“${art.title}” was saved to your collection.`);
    } catch (error) {
      if (liveRef.current) setNotice(error instanceof Error ? error.message : "Your painting could not be saved. The canvas is still here; please try again.");
    } finally {
      actionRef.current = false;
      if (liveRef.current) setBusy(null);
    }
  }

  async function exportArtwork(action: PaintExportAction) {
    if (!onExport || actionRef.current) return;
    const art = makeArtwork(paintRef.current, title || `${palette} study`, id);
    if (!art) return;
    actionRef.current = true;
    setBusy(action);
    setDried(true);
    tilt.disableMotion();
    try {
      const outcome = await onExport(art, action);
      if (liveRef.current) setNotice(outcome || (action === "print" ? "Print options opened." : action === "share" ? "Share options closed. Your creation is unchanged." : "Your painting file is ready."));
    } catch (error) {
      if (liveRef.current) setNotice(error instanceof Error ? error.message : "That action could not be completed. Your canvas is still here.");
    } finally {
      actionRef.current = false;
      if (liveRef.current) setBusy(null);
    }
  }

  function selectPourColor(swatch: string) {
    setPourColors((colors) => colors.includes(swatch) ? colors.filter((item) => item !== swatch) : [...colors, swatch].slice(0, MAX_POUR_COLORS));
  }

  function useCustomColor() {
    const selected = customColor.startsWith("#") ? customColor : "#" + customColor;
    if (!/^#[0-9a-f]{6}$/i.test(selected)) { setNotice("Enter a six-digit colour, such as #387D8A."); return; }
    setColor(selected.toLowerCase());
    if (mode === "pour") setPourColors((colors) => colors.includes(selected.toLowerCase()) ? colors : [...colors, selected.toLowerCase()].slice(0, MAX_POUR_COLORS));
    setCustomColor("");
    setNotice("");
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to creative island" disabled={!!busy} style={styles.back} onPress={requestBack}><Text style={styles.backText}>‹ Island</Text></Pressable>
        <View style={styles.heading}><Text style={styles.eyebrow}>THE COLOUR HOUSE</Text><Text style={styles.title}>Make something yours.</Text></View>
      </View>
      <ScrollView ref={scrollRef} scrollEnabled={!drawing && !busy} pointerEvents={busy ? "none" : "auto"} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.subtitle}>A quiet place for brushwork, colour, and little happy accidents.</Text>
        {leaving ? <View style={styles.notice}><Text style={styles.noticeText}>Leave this unsaved canvas? Keep it in your collection or save a file before leaving.</Text><View style={styles.row}><Action label="Keep painting" onPress={() => setLeaving(false)} /><Action label="Leave canvas" onPress={onBack} /></View></View> : null}
        <View style={styles.panel}>
          <Text style={styles.label}>1 · Choose your canvas base</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.baseRow}>
            {CANVAS_BASES.map((base) => <Pressable key={base.color} accessibilityRole="button" accessibilityLabel={`${base.name} canvas base`} accessibilityState={{ selected: paint.background === base.color }} onPress={() => { remember(); changePaint(setCanvasBase(paintRef.current, base.color)); }} style={[styles.baseChoice, paint.background === base.color && styles.selectedBorder]}><View style={[styles.baseSwatch, { backgroundColor: base.color }]} /><Text style={styles.buttonText}>{base.name}</Text></Pressable>)}
          </ScrollView>
        </View>
        <View style={styles.segment}>
          {(["brush", "pour"] as const).map((value) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: mode === value }} style={[styles.segmentButton, mode === value && styles.segmentActive]} onPress={() => { setMode(value); setDried(false); }}><Text style={[styles.segmentText, mode === value && styles.segmentTextActive]}>{value === "brush" ? "Brush painting" : "Paint pouring"}</Text></Pressable>)}
        </View>
        <View style={styles.canvasFrame} onLayout={(event) => { canvasY.current = event.nativeEvent.layout.y; }}>
          <View testID="paint-canvas" accessibilityLabel={mode === "brush" ? "Painting canvas. Drag slowly for a fuller brush stroke, quickly for a finer mark." : "Pouring canvas. Tap to pour your chosen colours."} {...pan.panHandlers} style={[styles.canvas, { backgroundColor: paint.background }, Platform.OS === "web" && ({ touchAction: "none", userSelect: "none" } as any)]} onLayout={(event) => { const width = event.nativeEvent.layout.width; layout.current = { width, height: canvasHeight }; if (width > 0) setCanvasWidth(width); }}>
            <PaintArtworkView artwork={paint} height={canvasHeight} />
            {!hasPaint(paint) ? <View pointerEvents="none" style={styles.empty}><Text style={styles.emptyMark}>{mode === "brush" ? "✦" : "◉"}</Text><Text style={[styles.emptyTitle, (paint.background === "#142735" || paint.background === "#303239") && styles.lightEmpty]}>{mode === "brush" ? "Your canvas is waiting" : "Start with a little colour"}</Text><Text style={[styles.emptyHint, (paint.background === "#142735" || paint.background === "#303239") && styles.lightEmpty]}>{mode === "brush" ? "Choose a colour, then draw with your finger." : "Choose your cup colours below, then tap to pour."}</Text></View> : null}
          </View>
          {mode === "pour" && <View style={styles.compactTilt}>
            <Pressable testID="paint-tilt-left" accessibilityRole="button" accessibilityLabel="Tilt canvas left" onPress={() => { setDried(false); tilt.setManualTilt({ x: -0.85, y: 0 }); }} style={[styles.compactTiltButton, tilt.tilt.x < -0.3 && styles.tiltActive]}><Text style={styles.arrow}>←</Text></Pressable>
            <Pressable testID="paint-tilt-up" accessibilityRole="button" accessibilityLabel="Tilt canvas up" onPress={() => { setDried(false); tilt.setManualTilt({ x: 0, y: -0.85 }); }} style={[styles.compactTiltButton, tilt.tilt.y < -0.3 && styles.tiltActive]}><Text style={styles.arrow}>↑</Text></Pressable>
            <Pressable testID="paint-level" accessibilityRole="button" accessibilityLabel="Level canvas and recalibrate phone tilt" onPress={tilt.level} style={[styles.compactTiltButton, styles.tiltCenter]}><Text style={styles.levelText}>Level</Text></Pressable>
            <Pressable testID="paint-tilt-down" accessibilityRole="button" accessibilityLabel="Tilt canvas down" onPress={() => { setDried(false); tilt.setManualTilt({ x: 0, y: 0.85 }); }} style={[styles.compactTiltButton, tilt.tilt.y > 0.3 && styles.tiltActive]}><Text style={styles.arrow}>↓</Text></Pressable>
            <Pressable testID="paint-tilt-right" accessibilityRole="button" accessibilityLabel="Tilt canvas right" onPress={() => { setDried(false); tilt.setManualTilt({ x: 0.85, y: 0 }); }} style={[styles.compactTiltButton, tilt.tilt.x > 0.3 && styles.tiltActive]}><Text style={styles.arrow}>→</Text></Pressable>
          </View>}
          <View style={styles.canvasCaption}><Text style={styles.caption}>{dried ? "DRY STUDY" : mode === "pour" ? "WET COLOUR" : "OPEN CANVAS"}</Text><Text style={styles.caption}>YOUR PREVIEW GALLERY</Text></View>
        </View>
        <View style={styles.paletteRow}>{(Object.keys(PAINT_PALETTES) as PaintPalette[]).map((name) => <Pressable accessibilityRole="button" accessibilityState={{ selected: palette === name }} key={name} onPress={() => { setPalette(name); setColor(PAINT_PALETTES[name][1]); }} style={[styles.paletteButton, palette === name && styles.selectedBorder]}><View style={styles.miniPalette}>{PAINT_PALETTES[name].slice(0, 4).map((swatch) => <View key={swatch} style={[styles.miniSwatch, { backgroundColor: swatch }]} />)}</View><Text style={styles.buttonText}>{name}</Text></Pressable>)}</View>
        {mode === "brush" ? <View style={styles.panel}>
          <Text style={styles.label}>2 · Colour & brush</Text>
          <View style={styles.row}>{PAINT_PALETTES[palette].map((swatch, index) => <Pressable key={swatch} accessibilityRole="button" accessibilityLabel={`Colour ${index + 1}, ${swatch}`} accessibilityState={{ selected: color === swatch }} onPress={() => setColor(swatch)} style={[styles.swatchTarget, color === swatch && styles.selectedBorder]}><View style={[styles.swatch, { backgroundColor: swatch }]} /></Pressable>)}</View>
          <View style={styles.row}>{[{ title: "Fine", width: 0.01 }, { title: "Medium", width: 0.028 }, { title: "Broad", width: 0.055 }].map((size) => <Pressable accessibilityRole="button" accessibilityState={{ selected: brush === size.width }} style={[styles.option, brush === size.width && styles.selectedBorder]} key={size.title} onPress={() => setBrush(size.width)}><View style={[styles.brushDot, { width: size.width * 400 + 3, height: size.width * 400 + 3 }]} /><Text style={styles.buttonText}>{size.title}</Text></Pressable>)}</View>
          <Text style={styles.small}>Slow strokes lay down fuller paint. Quick strokes taper, with fine bristle marks showing through.</Text>
        </View> : <View style={styles.panel}>
          <Text style={styles.label}>2 · Choose each colour for your cup</Text>
          <Text style={styles.small}>Tap colours to add or remove them. They pour in the order you choose, up to six.</Text>
          <View style={styles.row}>{PAINT_PALETTES[palette].map((swatch) => <Pressable key={swatch} accessibilityRole="button" accessibilityLabel={`${pourColors.includes(swatch) ? "Remove" : "Add"} ${swatch} ${pourColors.includes(swatch) ? "from" : "to"} pour cup`} accessibilityState={{ selected: pourColors.includes(swatch) }} onPress={() => selectPourColor(swatch)} style={[styles.swatchTarget, pourColors.includes(swatch) && styles.selectedBorder]}><View style={[styles.swatch, { backgroundColor: swatch }]} /></Pressable>)}</View>
          <View style={styles.cupRow}>{pourColors.map((swatch, index) => <Pressable key={swatch} accessibilityRole="button" accessibilityLabel={`Remove cup colour ${index + 1}, ${swatch}`} onPress={() => selectPourColor(swatch)} style={styles.cupColor}><View style={[styles.cupSwatch, { backgroundColor: swatch }]} /><Text style={styles.buttonText}>{index + 1}</Text></Pressable>)}{!pourColors.length && <Text style={styles.small}>Your cup is empty.</Text>}</View>
          <Action label={`Use ${palette} mix`} onPress={() => setPourColors([...PAINT_PALETTES[palette]])} />
          <View style={styles.row}><Action label="Pour a cup" disabled={!pourColors.length} onPress={() => addPour()} primary /><Action label="Dry canvas" disabled={dried} onPress={() => { changePaint(dryPainting(paintRef.current)); setDried(true); tilt.level(); }} /></View>
          <Text style={styles.label}>Paint feel</Text><View style={styles.wrap}>{[{ label: "Flowing", value: 0.2 }, { label: "Creamy", value: 0.55 }, { label: "Thick", value: 0.9 }].map((item) => <Pressable key={item.label} accessibilityRole="button" accessibilityState={{ selected: viscosity === item.value }} onPress={() => setViscosity(item.value)} style={[styles.smallOption, viscosity === item.value && styles.selectedBorder]}><Text style={styles.buttonText}>{item.label}</Text></Pressable>)}</View>
          <Text style={styles.small}>Use the arrows beside your canvas while the paint is wet. Level lets it settle.</Text>
          <Action label={tilt.status === "requesting" ? "Waiting for phone tilt…" : tilt.status === "listening" ? "Turn phone tilt off" : "Enable phone tilt"} disabled={tilt.status === "requesting"} onPress={() => { setDried(false); if (tilt.status === "listening") tilt.disableMotion(); else { void tilt.enableMotion(); showCanvas(); } }} />
          <Text accessibilityLiveRegion="polite" style={styles.small}>{tilt.message}</Text>
          <Text style={styles.footnote}>Let the wet edge spread; the colour behind it stays in place.</Text>
        </View>}
        <View style={styles.panel}><Text style={styles.label}>Mix in your own colour</Text><View style={styles.row}><TextInput accessibilityLabel="Custom paint colour hex" maxLength={7} value={customColor} onChangeText={setCustomColor} autoCapitalize="none" autoCorrect={false} placeholder="#387D8A" placeholderTextColor="#8a9da9" style={[styles.input, styles.colorInput]} /><Action label={mode === "pour" ? "Add to cup" : "Use brush colour"} onPress={useCustomColor} /></View></View>
        <View style={styles.row}><Action label="Undo" disabled={!history.length} onPress={undo} /><Action label="Clear canvas" disabled={!hasPaint(paint)} onPress={() => setClearing(true)} /></View>
        {clearing ? <View style={styles.notice}><Text style={styles.noticeText}>Clear this canvas? Undo can restore it while you stay in the studio.</Text><View style={styles.row}><Action label="Keep this canvas" onPress={() => setClearing(false)} /><Action label="Clear this canvas" onPress={clear} /></View></View> : null}
        <View style={styles.panel}><Text style={styles.label}>Name your study</Text><TextInput testID="paint-title" accessibilityLabel="Painting title" maxLength={72} value={title} onChangeText={(value) => { dirtyRef.current = true; setTitle(value); }} placeholder={`${palette} study`} placeholderTextColor="#8a9da9" style={styles.input} /><Action label={busy === "gallery" ? "Saving your painting…" : "Dry & save to gallery"} disabled={!hasPaint(paint) || !!busy} onPress={() => { void save(); }} primary />{onExport && <View style={styles.row}><Action label={busy === "save" ? "Preparing file…" : "Save file"} disabled={!hasPaint(paint) || !!busy} onPress={() => { void exportArtwork("save"); }} /><Action label={busy === "print" ? "Preparing print…" : "Print"} disabled={!hasPaint(paint) || !!busy} onPress={() => { void exportArtwork("print"); }} /><Action label={busy === "share" ? "Opening share…" : "Share"} disabled={!hasPaint(paint) || !!busy} onPress={() => { void exportArtwork("share"); }} /></View>}<Text style={styles.small}>Save to your collection, or keep a printable copy with Save file, Print, or Share. Nothing is uploaded automatically.</Text></View>
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.noticeText}>{notice}</Text> : null}
      </ScrollView>
    </View>
  );
}

function Action({ label, onPress, primary = false, disabled = false }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, primary && styles.actionPrimary, disabled && styles.disabled]}><Text style={[styles.actionText, primary && styles.actionPrimaryText]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#091729" },
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, flexDirection: "row", gap: 14, alignItems: "center", borderBottomWidth: 1, borderColor: "#24394b" },
  back: { minWidth: 64, minHeight: 44, justifyContent: "center" }, backText: { color: "#e6bc75", fontSize: 16, fontWeight: "600" },
  heading: { flex: 1, gap: 4 }, eyebrow: { color: "#7dd3c7", fontSize: 10, letterSpacing: 2, fontWeight: "800" }, title: { color: "#fff3d2", fontSize: 22, fontWeight: "700" },
  content: { padding: 18, gap: 16, paddingBottom: 40, width: "100%", maxWidth: 740, alignSelf: "center" }, subtitle: { color: "#bdcdd7", lineHeight: 22, fontSize: 15 },
  segment: { backgroundColor: "#14283b", borderRadius: 14, padding: 4, flexDirection: "row", gap: 4 }, segmentButton: { minHeight: 44, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 11, paddingHorizontal: 8 }, segmentActive: { backgroundColor: "#e6bc75" }, segmentText: { color: "#bfcfdb", fontWeight: "700", fontSize: 14 }, segmentTextActive: { color: "#211e19" },
  canvasFrame: { padding: 10, backgroundColor: "#c4ac85", borderRadius: 14, borderWidth: 1, borderColor: "#e7d2aa" }, canvas: { overflow: "hidden", borderRadius: 5, backgroundColor: "#f4eee2" }, canvasCaption: { flexDirection: "row", justifyContent: "space-between", paddingTop: 10, gap: 12 }, caption: { color: "#494334", fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  empty: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 }, emptyMark: { fontSize: 38, color: "#b88c56" }, emptyTitle: { color: "#6d6455", fontSize: 20, fontWeight: "600", textAlign: "center" }, emptyHint: { color: "#7a7468", fontSize: 13, lineHeight: 20, textAlign: "center" },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" }, wrap: { flexDirection: "row", gap: 7, flexWrap: "wrap" },
  baseRow: { gap: 8 }, baseChoice: { padding: 8, minHeight: 64, minWidth: 66, borderWidth: 1, borderColor: "#385263", borderRadius: 10, alignItems: "center", gap: 7 }, baseSwatch: { width: 38, height: 25, borderRadius: 5, borderWidth: 1, borderColor: "#718085" }, lightEmpty: { color: "#d3ddd9" }, cupRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" }, cupColor: { minWidth: 40, minHeight: 44, gap: 4, alignItems: "center" }, cupSwatch: { width: 32, height: 28, borderRadius: 7, borderWidth: 1, borderColor: "#82989b" }, colorInput: { width: 118, minWidth: 100 },
  paletteRow: { flexDirection: "row", gap: 8 }, paletteButton: { flex: 1, alignItems: "center", backgroundColor: "#132a3c", borderWidth: 1, borderColor: "#2a4354", borderRadius: 12, paddingVertical: 10, gap: 8, minHeight: 64 }, miniPalette: { flexDirection: "row" }, miniSwatch: { width: 13, height: 13, borderRadius: 7, marginHorizontal: -1 }, buttonText: { color: "#e3eceb", fontSize: 13, fontWeight: "600" },
  panel: { padding: 14, gap: 12, backgroundColor: "#102033", borderWidth: 1, borderColor: "#284153", borderRadius: 16 }, label: { color: "#e4e8e4", fontSize: 13, fontWeight: "700" }, small: { color: "#aec1cf", fontSize: 12, lineHeight: 18 }, footnote: { color: "#91a8b9", fontSize: 11, lineHeight: 17 },
  swatchTarget: { minWidth: 44, minHeight: 44, padding: 5, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent", borderRadius: 22 }, swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,.4)" }, selectedBorder: { borderColor: "#e6bc75" },
  option: { flexDirection: "row", gap: 8, minHeight: 44, flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#193449", borderWidth: 1, borderColor: "#385263", borderRadius: 10, paddingHorizontal: 8 }, brushDot: { backgroundColor: "#cde9df", borderRadius: 30 },
  action: { minHeight: 46, paddingVertical: 11, paddingHorizontal: 15, backgroundColor: "#1b3548", borderWidth: 1, borderColor: "#395567", borderRadius: 12, alignItems: "center", justifyContent: "center", flexGrow: 1 }, actionText: { color: "#ecf2e8", fontSize: 14, fontWeight: "700", textAlign: "center" }, actionPrimary: { backgroundColor: "#e6bc75", borderColor: "#e6bc75" }, actionPrimaryText: { color: "#2a251b" }, disabled: { opacity: 0.4 },
  compactTilt: { flexDirection: "row", gap: 4, marginTop: 10 }, compactTiltButton: { flex: 1, minWidth: 40, minHeight: 44, backgroundColor: "#1c394b", borderWidth: 1, borderColor: "#3c5966", borderRadius: 10, alignItems: "center", justifyContent: "center" }, tiltCenter: { backgroundColor: "#224a51" }, tiltActive: { borderColor: "#e6bc75", backgroundColor: "#355452" }, arrow: { fontSize: 25, color: "#f4deab" }, levelText: { color: "#bde8db", fontSize: 12, fontWeight: "700" }, smallOption: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center", borderWidth: 1, borderColor: "#385263", borderRadius: 9, backgroundColor: "#193449" },
  input: { minHeight: 48, borderWidth: 1, borderColor: "#3b5364", backgroundColor: "#0b1b2c", color: "#fff3d2", borderRadius: 11, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15 }, notice: { gap: 12, borderRadius: 12, backgroundColor: "#243d46", padding: 14 }, noticeText: { color: "#cde8dd", fontSize: 13, lineHeight: 21 },
});
