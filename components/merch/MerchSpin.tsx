import React, { useRef, useState } from "react";
import { Animated, Image, PanResponder, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { variantsFor } from "../../features/commerce/merchVariants";
import { hoodiePhotos } from "./hoodiePhotos";
import { HoodieViews } from "./HoodieViews";
import { spins } from "./spins";
import { catalogImage, hasIllustratedGallery } from "./productGallery";

// These are illustrations of the same product and color, not supplier photos.
// Use matching front/back pairs here when approved photographs are available.
export const teeViews: Readonly<Record<string, { front: number; back: number }>> = {
  tee_nova_glow: {
    front: spins.tee_nova_glow.poster, back: require("../../assets/merch360/tee_nova_glow-back.jpg"),
  },
  tee_nova_glow_navy: {
    front: spins.tee_nova_glow_navy.poster, back: require("../../assets/merch360/tee_nova_glow_navy-back.jpg"),
  },
  tee_nova_glow_maroon: {
    front: spins.tee_nova_glow_maroon.poster, back: require("../../assets/merch360/tee_nova_glow_maroon-back.jpg"),
  },
  tee_nova_glow_sport_grey: {
    front: spins.tee_nova_glow_sport_grey.poster, back: require("../../assets/merch360/tee_nova_glow_sport_grey-back.jpg"),
  },
};

const FRAMES = 36;
const ATLAS_SIZE = 960;
const FRAME_SIZE = 160;
const wrap = (n: number) => (n % FRAMES + FRAMES) % FRAMES;
const navy = "#10213b", aqua = "#55ece2", ice = "#f1f5f9";
type GalleryProps = {
  sku: string;
  compact?: boolean;
  photo?: React.ReactNode;
  onSelect: (sku: string) => void;
};

// One decoded 960 × 960 sheet is about 3.5 MiB. Leave every other
// card on its lightweight front photo, even after a shopper has spun it.
let active: (() => void) | null = null;
function Turntable({ sku, compact, photo, showPhoto, togglePhoto }: Omit<GalleryProps, "onSelect"> & {
  showPhoto: boolean;
  togglePhoto: () => void;
}) {
  const [frame, setFrame] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const [onScreen, setOnScreen] = useState(true);
  const current = useRef(0);
  const start = useRef(0);
  const span = useRef(260);
  const stageRef = useRef<View>(null);
  const atlasX = useRef(new Animated.Value(0)).current;
  const atlasY = useRef(new Animated.Value(0)).current;
  const sideRef = useRef(1);
  const placeAtlas = React.useCallback((value: number, side: number) => {
    const col = value % 6;
    const row = Math.floor(value / 6);
    atlasX.setValue(-col * FRAME_SIZE);
    atlasY.setValue(-row * FRAME_SIZE);
    sideRef.current = side;
  }, [atlasX, atlasY]);
  const clear = React.useCallback(() => {
    current.current = 0;
    setReady(false);
    setFrame(0);
    placeAtlas(0, sideRef.current);
  }, [placeAtlas]);
  React.useEffect(() => () => { if (active === clear) active = null; }, [clear]);
  React.useEffect(() => {
    if (Platform.OS !== "web" || typeof IntersectionObserver === "undefined") return;
    const node = stageRef.current as unknown as Element | null;
    if (!node || typeof (node as any).nodeType !== "number") return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio > 0);
      setOnScreen(visible);
      if (!visible && active === clear) {
        active = null;
        clear();
      }
    }, { root: null, threshold: 0.01 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [clear, sku]);
  const turn = React.useCallback((value: number) => {
    if (active !== clear) {
      active?.();
      active = clear;
    }
    const next = wrap(value);
    if (next === current.current && ready) {
      placeAtlas(next, sideRef.current);
      return;
    }
    current.current = next;
    placeAtlas(next, sideRef.current);
    setFrame(next);
  }, [clear, placeAtlas, ready]);
  const drag = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onStartShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponder: (_, {dx, dy}) =>
      Math.abs(dx) > 8 && Math.abs(dx) > 1.5 * Math.abs(dy),
    onMoveShouldSetPanResponderCapture: () => false,
    onPanResponderGrant: () => { start.current = current.current; },
    onPanResponderMove: (_, {dx}) => {
      const next = wrap(start.current + Math.round(dx * FRAMES / span.current));
      if (next === current.current) return;
      turn(next);
    },
    onPanResponderTerminationRequest: () => true,
    onShouldBlockNativeResponder: () => false,
  }), [turn]);
  const height = compact ? 226 : 300;
  const side = Math.max(1, Math.floor(Math.min(width || height, height)));
  sideRef.current = side;
  span.current = Math.max(185, side * 1.23);
  const data = spins[sku];
  if (!data) return <>{photo}</>;
  const photoMode = !!photo && showPhoto;
  const illustrated = hasIllustratedGallery(sku);
  const sideLogo = sku.startsWith("sweat_bottoms");
  const views = [
    { label: "Front", frame: 0 },
    { label: sideLogo ? "Side logo" : "Angle", frame: sideLogo ? 27 : 4 },
    { label: "Back", frame: 18 },
  ];
  const shown = failed ? 0 : frame;
  const words = shown === 0 ? "Front" : shown === 18 ? "Back" :
    shown === 9 || shown === 27 ? "Side" : shown * 10 + "°";
  const atlasScale = side / FRAME_SIZE;
  const showAtlas = onScreen && (frame !== 0 || ready) && !failed;
  return (
    <View ref={stageRef} style={styles.stage} testID={"spin-" + sku} collapsable={false}>
      {photoMode ? photo : (
        <View
          onLayout={e => setWidth(e.nativeEvent.layout.width)}
          style={[styles.window, {height}, Platform.OS === "web" && ({touchAction: "pan-y"} as ViewStyle)]}
          {...(failed ? {} : drag.panHandlers)}
          accessible accessibilityRole={failed ? "image" : "adjustable"} accessibilityLabel={failed ? "Front illustration" : "360 degree product mockup"}
          accessibilityValue={failed ? undefined : {min: 0, max: 350, now: frame * 10, text: words}}
          accessibilityHint={failed ? undefined : "Drag sideways or use the rotate buttons to see another angle"}
          accessibilityActions={failed ? [] : [{name:"increment"}, {name:"decrement"}]}
          onAccessibilityAction={({nativeEvent}) => turn(frame + (nativeEvent.actionName === "increment" ? 3 : -3))}
        >
          <View style={{width:side,height:side,overflow:"hidden"}} pointerEvents="none">
            <Image source={data.poster} fadeDuration={0} style={{width:side,height:side}} accessible={false} />
            {showAtlas && (
              <Animated.View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  width: ATLAS_SIZE,
                  height: ATLAS_SIZE,
                  top: 0,
                  left: 0,
                  opacity: ready ? 1 : 0,
                  transformOrigin: "top left",
                  transform: [
                    { scale: atlasScale },
                    { translateX: atlasX },
                    { translateY: atlasY },
                  ],
                }}
              >
                <Image source={data.atlas} resizeMethod="resize" resizeMode="stretch" fadeDuration={0}
                  onLoad={() => setReady(true)} onError={() => { clear(); setFailed(true); }}
                  accessible={false}
                  style={{width: ATLAS_SIZE, height: ATLAS_SIZE}} />
              </Animated.View>
            )}
          </View>
          {!failed && <Text style={styles.badge}>360°</Text>}
          <Text style={styles.angle}>{failed ? "Front" : frame && !ready ? "…" : words}</Text>
        </View>
      )}
      <View style={styles.tools}>
        {photoMode || failed ? (
          <Text style={styles.hint}>{photoMode ? (illustrated ? "Artwork" : "Product photos") : "Spin unavailable"}</Text>
        ) : (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="Rotate left"
              style={styles.arrow} onPress={() => turn(frame - 3)}><Text style={styles.chevron}>‹</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Reset to front"
              onPress={() => turn(0)} style={styles.center}>
              <Text style={styles.hint}>{frame === 0 ? "Drag to turn" : "Reset view"}</Text>
              <View style={styles.dots}>
                {Array.from({length:12}, (_,i) => <View key={i} style={[
                  styles.dot, Math.round(frame/3)%12 === i && styles.lit,
                ]} />)}
              </View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Rotate right"
              style={styles.arrow} onPress={() => turn(frame + 3)}><Text style={styles.chevron}>›</Text></Pressable>
          </>
        )}
        {!!photo && (
          <Pressable accessibilityRole="button" accessibilityLabel={photoMode ? "Show 360 view" : illustrated ? "Show artwork" : "Show product photos"}
            style={styles.mode} onPress={() => { clear(); togglePhoto(); }}>
            <Text style={styles.modeText}>{photoMode ? "360°" : illustrated ? "Artwork" : "Photos"}</Text>
          </Pressable>
        )}
      </View>
      {!photo && !failed && (
        <View style={styles.shortcuts}>
          {views.map(view => (
            <Pressable key={view.label} accessibilityRole="button" accessibilityLabel={"View " + view.label}
              accessibilityState={{ selected: frame === view.frame }}
              style={[styles.shortcut, frame === view.frame && styles.activeShortcut]}
              onPress={() => turn(view.frame)}>
              <Text style={[styles.modeText, frame === view.frame && { color: aqua }]}>{view.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function MerchSpin({sku, compact, photo, onSelect}: GalleryProps) {
  // Preserve the shopper's preferred view across colors. Remount only the SKU
  // artwork so that a previous photo or loaded atlas cannot bleed into a new one.
  const [showPhoto, setShowPhoto] = useState(false);
  const available = (catalogImage(sku) || hasIllustratedGallery(sku)) ? photo : undefined;
  const options = variantsFor(sku);
  const current = options.find(option => option.sku === sku);
  return (
    <View style={styles.gallery}>
      {teeViews[sku] ? (
        <>
          <HoodieViews key={sku} sku={sku} photos={teeViews[sku]} color={current?.label}
            product="Nova Glow Tee illustration" compact={compact} />
          <Text style={styles.caption}>Illustrated front and back · Matching photos unavailable</Text>
        </>
      ) : hoodiePhotos[sku] ? (
        <>
          <HoodieViews key={sku} sku={sku} photos={hoodiePhotos[sku]} color={current?.label} compact={compact} />
          <Text style={styles.caption}>Front and back mockups</Text>
        </>
      ) : (
        <>
          <Turntable key={sku} sku={sku} compact={compact} photo={available}
            showPhoto={showPhoto} togglePhoto={() => setShowPhoto(value => !value)} />
          {!available && (
            <Text style={styles.caption} accessibilityLiveRegion="polite">
              {sku === "phone_case"
                ? "Illustration · Camera openings vary by phone model"
                : "Illustration · Matching photo unavailable"}
            </Text>
          )}
        </>
      )}
      {current && (
        <View style={styles.picker}>
          <Text style={styles.label}>{current.hex ? "Color" : "Design"}   <Text style={styles.choice}>{current.label}</Text></Text>
          <View style={styles.row} accessibilityRole="radiogroup">
            {options.map(option => {
              const selected = option.sku === sku;
              return (
                <Pressable key={option.sku} accessibilityRole="radio" accessibilityState={{checked:selected}}
                  accessibilityLabel={option.label} onPress={() => onSelect(option.sku)}
                  style={({pressed})=>[styles.option,selected && styles.selected,pressed && {opacity:.8}]}>
                  {option.hex ? (
                    <View style={[styles.swatch,{backgroundColor:option.hex}]}>
                      {selected && <Text style={[styles.tick,option.label === "Sport Grey" && {color:navy}]}>✓</Text>}
                    </View>
                  ) : (
                    spins[option.sku]?.poster ? (
                      <Image source={spins[option.sku].poster} style={styles.thumb} accessible={false} />
                    ) : (
                      <View style={[styles.thumb, { backgroundColor: ice }]} />
                    )
                  )}
                  <Text style={[styles.name, selected && {color:aqua}]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  caption:{color:"#d3e1f1",textAlign:"center",fontSize:12,lineHeight:17,paddingHorizontal:10,paddingVertical:7},
  shortcuts:{flexDirection:"row",flexWrap:"wrap",gap:5,padding:5,backgroundColor:"#e2ebf2"},
  shortcut:{flexGrow:1,flexBasis:70,minHeight:44,paddingHorizontal:5,alignItems:"center",justifyContent:"center",borderRadius:11},
  activeShortcut:{backgroundColor:navy},
  gallery:{backgroundColor:navy,borderRadius:17,overflow:"hidden", marginBottom:10},
  stage:{backgroundColor:ice,borderRadius:15,overflow:"hidden"},
  window:{alignItems:"center",justifyContent:"center",overflow:"hidden"},
  badge:{position:"absolute",left:9,top:9,fontSize:12,fontWeight:"900",color:navy,
    backgroundColor:"#dce7ef",borderRadius:13,paddingHorizontal:9,paddingVertical:5},
  angle:{position:"absolute",right:11,top:13,color:"#44617b",fontWeight:"700",fontSize:12},
  tools:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",backgroundColor:"#e2ebf2",justifyContent:"space-evenly",minHeight:46},
  hint:{fontWeight:"700",fontSize:12,color:navy,textAlign:"center"},
  center:{flex:1,maxWidth:128,minHeight:46,alignItems:"center",justifyContent:"center",gap:5},
  dots:{flexDirection:"row",gap:3},
  dot:{width:4,height:4,borderRadius:2,backgroundColor:"#91a9bd"},
  lit:{backgroundColor:"#037875",width:9},
  arrow:{height:46,minWidth:44,alignItems:"center",justifyContent:"center"},
  chevron:{color:navy,fontSize:28,lineHeight:32,fontWeight:"700"},
  mode:{minWidth:60,minHeight:44,justifyContent:"center",alignItems:"center",paddingHorizontal:7},
  modeText:{color:"#005f5c",textAlign:"center",fontWeight:"800",fontSize:13},
  picker:{padding:10,gap:8},
  label:{fontSize:13,color:"#c4d5e8",fontWeight:"600"},
  choice:{fontWeight:"900",color:"white"},
  row:{flexDirection:"row",gap:5,flexWrap:"wrap"},
  option:{flexGrow:1,flexBasis:50,minWidth:50,alignItems:"center",justifyContent:"center",paddingVertical:6,
    gap:5,borderRadius:11,borderWidth:1.5,borderColor:"#445b74",backgroundColor:"#192c47"},
  selected:{borderColor:aqua,backgroundColor:"#143b49"},
  swatch:{width:26,height:26,borderRadius:13,borderWidth:1,borderColor:"#8298b4",alignItems:"center",justifyContent:"center"},
  tick:{fontSize:15,fontWeight:"900",color:"white"},
  thumb:{width:44,height:44,borderRadius:7,backgroundColor:ice},
  name:{fontSize:11,fontWeight:"700",textAlign:"center",color:"#eff8ff"},
});
