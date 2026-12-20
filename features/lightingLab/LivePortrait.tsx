import React from "react";
import { AppState, Platform } from "react-native";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { ACESFilmicToneMapping, PCFShadowMap, Scene, WebGLRenderer } from "three";
import { createStudio, portraitCamera } from "./studio";
import type { Setup } from "./model";

type Props = {
  setup: Setup;
  onReady: () => void;
  onFailure: (reason: "graphics") => void;
};

// Expo owns the native surface and its lifetime. Three only needs the drawing
// size and context for this static mesh. Touch input belongs to LightingLab.
function nativeSurface(context: ExpoWebGLRenderingContext) {
  return {
    width: context.drawingBufferWidth,
    height: context.drawingBufferHeight,
    getContext: () => context,
    addEventListener() {},
    removeEventListener() {},
  } as unknown as HTMLCanvasElement;
}

// Keep a single demand-driven renderer for this tiny scene. In particular,
// failed initialization must not leave an unconfigured render root around.
export default class LivePortrait extends React.Component<Props> {
  private web = React.createRef<HTMLCanvasElement>();
  private active = false;
  private frame: number | null = null;
  private renderer?: WebGLRenderer;
  private surface?: ExpoWebGLRenderingContext;
  private studio?: ReturnType<typeof createStudio>;
  private scene = new Scene();
  private camera = portraitCamera();
  private ready = false;

  componentDidMount() {
    this.active = true;
    if (this.web.current) {
      this.web.current.addEventListener("webglcontextlost", this.fail);
      this.open();
    }
  }

  componentDidUpdate(previous: Props) {
    if (previous.setup !== this.props.setup) this.requestDraw();
  }

  componentWillUnmount() {
    this.active = false;
    this.web.current?.removeEventListener("webglcontextlost", this.fail);
    this.release();
  }

  private fail = () => {
    if (!this.active) return;
    this.active = false;
    this.release();
    this.props.onFailure("graphics");
  };

  private release() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    const { studio, renderer } = this;
    this.studio = undefined;
    this.renderer = undefined;
    this.surface = undefined;
    this.ready = false;
    this.scene.clear();
    // Context loss can make teardown itself throw. Always drop both owners.
    try { studio?.dispose(); } catch { /* Surface already gone. */ }
    try { renderer?.dispose(); } catch { /* Surface already gone. */ }
    const canvas = this.web.current;
    if (canvas && renderer) {
      // Avoid destroying a canvas immediately reused by a strict-mode remount.
      setTimeout(() => {
        if (canvas.isConnected) return;
        try { renderer.forceContextLoss(); } catch { /* The browser reclaimed it. */ }
      }, 0);
    }
  }

  private open = (context?: ExpoWebGLRenderingContext) => {
    if (!this.active || AppState.currentState !== "active") return;
    this.release();
    try {
      this.surface = context;
      const canvas = context ? nativeSurface(context) : this.web.current;
      if (!canvas?.width || !canvas.height) return this.fail();
      this.renderer = new WebGLRenderer({
        canvas, alpha: true, antialias: !context, powerPreference: "low-power",
      });
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFShadowMap;
      this.renderer.toneMapping = ACESFilmicToneMapping;
      this.renderer.debug.onShaderError = () => { throw new Error("Portrait shader unavailable"); };
      this.studio = createStudio(context ? 384 : 512);
      this.scene.add(this.studio.root);
      this.requestDraw();
    } catch {
      this.fail();
    }
  };

  private requestDraw() {
    if (!this.active || !this.renderer || this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      if (!this.active || !this.renderer || !this.studio || AppState.currentState !== "active") return;
      try {
        this.studio.update(this.props.setup);
        this.renderer.render(this.scene, this.camera);
        this.surface?.endFrameEXP();
        if (!this.ready) {
          this.ready = true;
          this.props.onReady();
        }
      } catch {
        this.fail();
      }
    });
  }

  render() {
    return Platform.OS === "web"
      ? <canvas ref={this.web} width={390} height={390} style={{ width: "100%", height: "100%" }} />
      : <GLView style={{ flex: 1 }} msaaSamples={0} onContextCreate={this.open} />;
  }
}
