/**
 * CircularGallery - A WebGL-powered interactive gallery.
 * Features:
 * - Immersive circular bending effect with smooth real-time curvature transitions
 * - Smooth inertia-based wheel, trackpad, and touch/drag scrolling
 * - Modulo infinite wrapping with symmetric initial framing & off-screen culling
 * - Responsive WebGL rendering with OGL
 * - Pure zero-text minimal mode by default (optional label support preserved)
 * - Center-first loading, multi-URL CORS fallback & gentle shimmer crossfade
 * - Click-to-focus & click-to-inspect raycasting
 */
import { Camera, Mesh, Plane, Program, Raycast, Renderer, Texture, Transform, Vec2 } from 'ogl';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

type GL = Renderer['gl'];

export interface CircularGalleryItem {
  image: string;
  fallbacks?: string[];
  text?: string;
}

export interface CircularGalleryHandle {
  reset: () => void;
  scrollToIndex: (index: number) => void;
  next: () => void;
  prev: () => void;
}

interface SharedTextureEntry {
  texture: Texture;
  naturalWidth: number;
  naturalHeight: number;
  isLoaded: boolean;
  listeners: Set<() => void>;
}

function debounce<T extends (...args: any[]) => void>(func: T, wait: number) {
  let timeout: number;
  return function (this: any, ...args: Parameters<T>) {
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => func.apply(this, args), wait);
  };
}

function lerp(p1: number, p2: number, t: number): number {
  return p1 + (p2 - p1) * t;
}

function autoBind(instance: any): void {
  const proto = Object.getPrototypeOf(instance);
  Object.getOwnPropertyNames(proto).forEach(key => {
    if (key !== 'constructor' && typeof instance[key] === 'function') {
      instance[key] = instance[key].bind(instance);
    }
  });
}

function getFontSize(font: string): number {
  const match = font.match(/(\d+)px/);
  return match ? parseInt(match[1], 10) : 30;
}

function createTextTexture(
  gl: GL,
  text: string,
  font: string = 'bold 30px sans-serif',
  color: string = 'black'
): { texture: Texture; width: number; height: number } {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not get 2d context');
  context.font = font;
  const metrics = context.measureText(text);
  const textWidth = Math.ceil(metrics.width);
  const fontSize = getFontSize(font);
  const textHeight = Math.ceil(fontSize * 1.2);
  canvas.width = Math.max(textWidth + 20, 4);
  canvas.height = Math.max(textHeight + 20, 4);
  context.font = font;
  context.fillStyle = color;
  context.textBaseline = 'middle';
  context.textAlign = 'center';
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new Texture(gl, { generateMipmaps: false });
  texture.image = canvas;
  return { texture, width: canvas.width, height: canvas.height };
}

interface TitleProps {
  gl: GL;
  plane: Mesh;
  renderer: Renderer;
  text: string;
  textColor?: string;
  font?: string;
}

class Title {
  gl: GL;
  plane: Mesh;
  renderer: Renderer;
  text: string;
  textColor: string;
  font: string;
  mesh!: Mesh;

  constructor({
    gl,
    plane,
    renderer,
    text,
    textColor = '#545050',
    font = '30px sans-serif'
  }: TitleProps) {
    autoBind(this);
    this.gl = gl;
    this.plane = plane;
    this.renderer = renderer;
    this.text = text;
    this.textColor = textColor;
    this.font = font;
    this.createMesh();
  }

  createMesh() {
    const { texture, width, height } = createTextTexture(
      this.gl,
      this.text,
      this.font,
      this.textColor
    );
    const geometry = new Plane(this.gl);
    const program = new Program(this.gl, {
      vertex: `
        attribute vec3 position;
        attribute vec2 uv;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragment: `
        precision highp float;
        uniform sampler2D tMap;
        varying vec2 vUv;
        void main() {
          vec4 color = texture2D(tMap, vUv);
          if (color.a < 0.1) discard;
          gl_FragColor = color;
        }
      `,
      uniforms: { tMap: { value: texture } },
      transparent: true
    });
    this.mesh = new Mesh(this.gl, { geometry, program });
    const aspect = width / height;
    const textHeightScaled = this.plane.scale.y * 0.15;
    const textWidthScaled = textHeightScaled * aspect;
    this.mesh.scale.set(textWidthScaled, textHeightScaled, 1);
    this.mesh.position.y = -this.plane.scale.y * 0.5 - textHeightScaled * 0.5 - 0.05;
    this.mesh.setParent(this.plane);
  }
}

interface ScreenSize {
  width: number;
  height: number;
}

interface Viewport {
  width: number;
  height: number;
}

interface MediaProps {
  geometry: Plane;
  gl: GL;
  textureEntry: SharedTextureEntry;
  index: number;
  originalIndex: number;
  length: number;
  renderer: Renderer;
  scene: Transform;
  screen: ScreenSize;
  text: string;
  showText: boolean;
  viewport: Viewport;
  bend: number;
  textColor: string;
  borderRadius?: number;
  placeholderTone: [number, number, number];
  font?: string;
}

class Media {
  geometry: Plane;
  gl: GL;
  textureEntry: SharedTextureEntry;
  index: number;
  originalIndex: number;
  length: number;
  renderer: Renderer;
  scene: Transform;
  screen: ScreenSize;
  text: string;
  showText: boolean;
  viewport: Viewport;
  bend: number;
  targetBend: number;
  textColor: string;
  borderRadius: number;
  targetBorderRadius: number;
  placeholderTone: [number, number, number];
  font?: string;
  program!: Program;
  plane!: Mesh;
  title?: Title;
  scale!: number;
  padding!: number;
  width!: number;
  widthTotal!: number;
  x!: number;
  speed: number = 0;
  loadedProgress: number = 0;
  isLoaded: boolean = false;
  unsubscribeLoad?: () => void;

  constructor({
    geometry,
    gl,
    textureEntry,
    index,
    originalIndex,
    length,
    renderer,
    scene,
    screen,
    text,
    showText,
    viewport,
    bend,
    textColor,
    borderRadius = 0.06,
    placeholderTone,
    font
  }: MediaProps) {
    this.geometry = geometry;
    this.gl = gl;
    this.textureEntry = textureEntry;
    this.index = index;
    this.originalIndex = originalIndex;
    this.length = length;
    this.renderer = renderer;
    this.scene = scene;
    this.screen = screen;
    this.text = text;
    this.showText = showText;
    this.viewport = viewport;
    this.bend = bend;
    this.targetBend = bend;
    this.textColor = textColor;
    this.borderRadius = borderRadius;
    this.targetBorderRadius = borderRadius;
    this.placeholderTone = placeholderTone;
    this.font = font;
    this.createShader();
    this.createMesh();
    if (this.showText && this.text.trim().length > 0) {
      this.createTitle();
    }
    this.onResize();
  }

  createShader() {
    this.program = new Program(this.gl, {
      depthTest: false,
      depthWrite: false,
      vertex: `
        precision highp float;
        attribute vec3 position;
        attribute vec2 uv;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        uniform float uTime;
        uniform float uSpeed;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.z = (sin(p.x * 4.0 + uTime) * 1.5 + cos(p.y * 2.0 + uTime) * 1.5) * (0.08 + min(abs(uSpeed), 1.4) * 0.45);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragment: `
        precision highp float;
        uniform vec2 uImageSizes;
        uniform vec2 uPlaneSizes;
        uniform sampler2D tMap;
        uniform float uBorderRadius;
        uniform float uLoaded;
        uniform float uTime;
        uniform vec3 uPlaceholder;
        varying vec2 vUv;

        float roundedBoxSDF(vec2 p, vec2 b, float r) {
          vec2 d = abs(p) - b;
          return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0) - r;
        }

        void main() {
          vec2 safeImage = max(uImageSizes, vec2(1.0));
          vec2 ratio = vec2(
            min((uPlaneSizes.x / uPlaneSizes.y) / (safeImage.x / safeImage.y), 1.0),
            min((uPlaneSizes.y / uPlaneSizes.x) / (safeImage.y / safeImage.x), 1.0)
          );
          vec2 uv = vec2(
            vUv.x * ratio.x + (1.0 - ratio.x) * 0.5,
            vUv.y * ratio.y + (1.0 - ratio.y) * 0.5
          );

          vec4 texColor = texture2D(tMap, uv);

          // Gentle shimmer placeholder while Google Drive photo streams in
          float shimmer = 0.024 * sin((vUv.x + vUv.y) * 5.0 + uTime * 1.4);
          vec3 placeholder = clamp(uPlaceholder + shimmer, 0.0, 1.0);
          vec3 finalRgb = mix(placeholder, texColor.rgb, uLoaded);

          float d = roundedBoxSDF(vUv - 0.5, vec2(0.5 - uBorderRadius), uBorderRadius);
          float edgeSmooth = 0.0025;
          float alpha = 1.0 - smoothstep(-edgeSmooth, edgeSmooth, d);

          gl_FragColor = vec4(finalRgb, alpha);
        }
      `,
      uniforms: {
        tMap: { value: this.textureEntry.texture },
        uPlaneSizes: { value: [1, 1] },
        uImageSizes: { value: [1, 1] },
        uSpeed: { value: 0 },
        uTime: { value: 100 * Math.random() },
        uBorderRadius: { value: this.borderRadius },
        uLoaded: { value: 0 },
        uPlaceholder: { value: this.placeholderTone }
      },
      transparent: true
    });

    const syncLoaded = () => {
      if (this.textureEntry.isLoaded) {
        this.program.uniforms.uImageSizes.value = [
          this.textureEntry.naturalWidth,
          this.textureEntry.naturalHeight
        ];
        this.isLoaded = true;
      }
    };

    if (this.textureEntry.isLoaded) {
      syncLoaded();
    } else {
      this.textureEntry.listeners.add(syncLoaded);
      this.unsubscribeLoad = () => {
        this.textureEntry.listeners.delete(syncLoaded);
      };
    }
  }

  createMesh() {
    this.plane = new Mesh(this.gl, {
      geometry: this.geometry,
      program: this.program
    });
    this.plane.setParent(this.scene);
  }

  createTitle() {
    this.title = new Title({
      gl: this.gl,
      plane: this.plane,
      renderer: this.renderer,
      text: this.text,
      textColor: this.textColor,
      font: this.font
    });
  }

  setPlaceholderTone(tone: [number, number, number]) {
    this.placeholderTone = tone;
    if (this.program?.uniforms?.uPlaceholder) {
      this.program.uniforms.uPlaceholder.value = tone;
    }
  }

  update(scroll: { current: number; last: number }) {
    // Seamless symmetric modulo wrapping around [-widthTotal/2, +widthTotal/2]
    const total = this.widthTotal;
    let relX = (((this.x - scroll.current) % total) + total) % total;
    if (relX > total * 0.5) relX -= total;
    this.plane.position.x = relX;

    // Cull off-screen planes for locked smooth frame pacing across large Drive folders
    const visibleHalf = this.viewport.width * 0.5 + this.plane.scale.x * 1.35;
    const isVisible = Math.abs(relX) <= visibleHalf;
    this.plane.visible = isVisible;

    this.bend = lerp(this.bend, this.targetBend, 0.08);
    this.borderRadius = lerp(this.borderRadius, this.targetBorderRadius, 0.12);

    if (this.isLoaded && this.loadedProgress < 1) {
      this.loadedProgress = Math.min(1, this.loadedProgress + 0.06);
      this.program.uniforms.uLoaded.value = this.loadedProgress;
    }

    if (!isVisible) return;

    this.program.uniforms.uBorderRadius.value = this.borderRadius;

    const H = this.viewport.width / 2;
    if (Math.abs(this.bend) < 0.005) {
      this.plane.position.y = 0;
      this.plane.rotation.z = 0;
    } else {
      const B_abs = Math.abs(this.bend);
      const R = (H * H + B_abs * B_abs) / (2 * B_abs);
      const effectiveX = Math.min(Math.abs(relX), H);
      const arc = R - Math.sqrt(Math.max(0, R * R - effectiveX * effectiveX));
      if (this.bend > 0) {
        this.plane.position.y = -arc;
        this.plane.rotation.z = -Math.sign(relX) * Math.asin(Math.min(1, effectiveX / R));
      } else {
        this.plane.position.y = arc;
        this.plane.rotation.z = Math.sign(relX) * Math.asin(Math.min(1, effectiveX / R));
      }
    }

    this.speed = scroll.current - scroll.last;
    this.program.uniforms.uTime.value += 0.035;
    this.program.uniforms.uSpeed.value = this.speed;
  }

  onResize({ screen, viewport }: { screen?: ScreenSize; viewport?: Viewport } = {}) {
    if (screen) this.screen = screen;
    if (viewport) {
      this.viewport = viewport;
      if (this.plane.program.uniforms.uViewportSizes) {
        this.plane.program.uniforms.uViewportSizes.value = [
          this.viewport.width,
          this.viewport.height
        ];
      }
    }
    this.scale = Math.max(this.screen.height / 1450, 0.36);
    this.plane.scale.y =
      (this.viewport.height * (920 * this.scale)) / Math.max(this.screen.height, 1);
    this.plane.scale.x =
      (this.viewport.width * (710 * this.scale)) / Math.max(this.screen.width, 1);
    this.plane.program.uniforms.uPlaneSizes.value = [this.plane.scale.x, this.plane.scale.y];
    this.padding = 1.75;
    this.width = this.plane.scale.x + this.padding;
    this.widthTotal = this.width * this.length;
    this.x = this.width * this.index;
  }

  dispose() {
    this.unsubscribeLoad?.();
  }
}

interface AppConfig {
  items?: CircularGalleryItem[];
  bend?: number;
  textColor?: string;
  showText?: boolean;
  borderRadius?: number;
  font?: string;
  scrollSpeed?: number;
  scrollEase?: number;
  darkMode?: boolean;
  onActiveIndexChange?: (index: number) => void;
  onItemOpen?: (index: number, item: CircularGalleryItem) => void;
  onItemError?: (index: number, item: CircularGalleryItem) => void;
}

class AppCore {
  container: HTMLElement;
  scrollSpeed: number;
  scroll: {
    ease: number;
    current: number;
    target: number;
    last: number;
    position?: number;
  };
  onCheckDebounce: (...args: any[]) => void;
  renderer!: Renderer;
  gl!: GL;
  camera!: Camera;
  scene!: Transform;
  planeGeometry!: Plane;
  raycast!: Raycast;
  mouseVec: Vec2 = new Vec2();
  medias: Media[] = [];
  baseItems: CircularGalleryItem[] = [];
  textureEntries: SharedTextureEntry[] = [];
  screen!: { width: number; height: number };
  viewport!: { width: number; height: number };
  raf: number = 0;
  lastReportedIndex: number = -1;
  disposed: boolean = false;
  loadTimers: number[] = [];

  onActiveIndexChange?: (index: number) => void;
  onItemOpen?: (index: number, item: CircularGalleryItem) => void;
  onItemError?: (index: number, item: CircularGalleryItem) => void;

  boundOnResize!: () => void;
  boundOnWheel!: (e: WheelEvent) => void;
  boundOnTouchDown!: (e: MouseEvent | TouchEvent) => void;
  boundOnTouchMove!: (e: MouseEvent | TouchEvent) => void;
  boundOnTouchUp!: (e: MouseEvent | TouchEvent) => void;

  isDown: boolean = false;
  startX: number = 0;
  startY: number = 0;
  dragDistance: number = 0;

  constructor(
    container: HTMLElement,
    {
      items,
      bend = 3,
      textColor = '#ffffff',
      showText = false,
      borderRadius = 0.06,
      font = 'bold 30px sans-serif',
      scrollSpeed = 2,
      scrollEase = 0.05,
      darkMode = false,
      onActiveIndexChange,
      onItemOpen,
      onItemError
    }: AppConfig
  ) {
    this.container = container;
    this.scrollSpeed = scrollSpeed;
    this.scroll = { ease: scrollEase, current: 0, target: 0, last: 0 };
    this.onActiveIndexChange = onActiveIndexChange;
    this.onItemOpen = onItemOpen;
    this.onItemError = onItemError;
    this.onCheckDebounce = debounce(this.onCheck.bind(this), 180);
    this.raycast = new Raycast();

    this.createRenderer();
    this.createCamera();
    this.createScene();
    this.onResize();
    this.createGeometry();
    this.createMedias(items ?? [], bend, textColor, showText, borderRadius, font, darkMode);
    this.update();
    this.addEventListeners();
  }

  getPlaceholderTone(darkMode: boolean): [number, number, number] {
    return darkMode ? [0.13, 0.13, 0.15] : [0.88, 0.87, 0.85];
  }

  createRenderer() {
    this.renderer = new Renderer({
      alpha: true,
      antialias: true,
      dpr: Math.min(window.devicePixelRatio || 1, 2)
    });
    this.gl = this.renderer.gl;
    this.gl.clearColor(0, 0, 0, 0);
    const canvas = this.renderer.gl.canvas as HTMLCanvasElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.appendChild(canvas);
  }

  createCamera() {
    this.camera = new Camera(this.gl);
    this.camera.fov = 45;
    this.camera.position.z = 20;
  }

  createScene() {
    this.scene = new Transform();
  }

  createGeometry() {
    this.planeGeometry = new Plane(this.gl, {
      heightSegments: 28,
      widthSegments: 48
    });
    this.planeGeometry.computeBoundingBox();
    this.planeGeometry.computeBoundingSphere();
    if (this.planeGeometry.bounds) {
      this.planeGeometry.bounds.min.z = -0.25;
      this.planeGeometry.bounds.max.z = 0.25;
    }
  }

  loadTextureWithFallbacks(
    entry: SharedTextureEntry,
    candidates: string[],
    originalIndex: number
  ) {
    const valid = candidates.filter(Boolean);
    let attempt = 0;

    const tryNext = () => {
      if (this.disposed) return;
      if (attempt >= valid.length) {
        // Every URL failed (file deleted or made private): report the dead item so
        // the app can evict its card instead of shimmering forever. While fully
        // offline, keep the placeholder — evicting everything would empty the gallery.
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        const item = this.baseItems[originalIndex];
        if (item) this.onItemError?.(originalIndex, item);
        return;
      }
      const src = valid[attempt];
      attempt += 1;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';

      img.onload = () => {
        if (this.disposed) return;
        entry.texture.image = img;
        entry.naturalWidth = img.naturalWidth || 800;
        entry.naturalHeight = img.naturalHeight || 1000;
        entry.isLoaded = true;
        entry.listeners.forEach(fn => fn());
        entry.listeners.clear();
      };

      img.onerror = () => {
        if (this.disposed) return;
        tryNext();
      };

      img.src = src;
    };

    tryNext();
  }

  createMedias(
    items: CircularGalleryItem[],
    bend: number,
    textColor: string,
    showText: boolean,
    borderRadius: number,
    font: string,
    darkMode: boolean
  ) {
    this.baseItems = items;
    if (this.baseItems.length === 0) return;

    // Create one shared WebGL Texture per unique photo
    this.textureEntries = this.baseItems.map(() => ({
      texture: new Texture(this.gl, { generateMipmaps: true }),
      naturalWidth: 1,
      naturalHeight: 1,
      isLoaded: false,
      listeners: new Set()
    }));

    // Load center-visible photos first (0, 1, N-1, 2, N-2, ...) for instantaneous first paint
    const n = this.baseItems.length;
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
      const distA = Math.min(a, n - a);
      const distB = Math.min(b, n - b);
      return distA - distB;
    });

    order.forEach((origIdx, rank) => {
      const item = this.baseItems[origIdx];
      const entry = this.textureEntries[origIdx];
      const candidates = [item.image, ...(item.fallbacks ?? [])];
      if (rank < 8) {
        this.loadTextureWithFallbacks(entry, candidates, origIdx);
      } else {
        const delay = Math.min(80 + (rank - 8) * 35, 900);
        const timer = window.setTimeout(() => {
          if (!this.disposed) {
            this.loadTextureWithFallbacks(entry, candidates, origIdx);
          }
        }, delay);
        this.loadTimers.push(timer);
      }
    });

    // Only repeat planes if there are fewer than 10 unique photos
    const repeats = n >= 10 ? 1 : Math.max(2, Math.ceil(12 / n));
    const entries: { item: CircularGalleryItem; originalIndex: number }[] = [];
    for (let r = 0; r < repeats; r++) {
      this.baseItems.forEach((item, originalIndex) => {
        entries.push({ item, originalIndex });
      });
    }

    const tone = this.getPlaceholderTone(darkMode);

    this.medias = entries.map((entry, index) => {
      return new Media({
        geometry: this.planeGeometry,
        gl: this.gl,
        textureEntry: this.textureEntries[entry.originalIndex],
        index,
        originalIndex: entry.originalIndex,
        length: entries.length,
        renderer: this.renderer,
        scene: this.scene,
        screen: this.screen,
        text: entry.item.text ?? '',
        showText,
        viewport: this.viewport,
        bend,
        textColor,
        borderRadius,
        placeholderTone: tone,
        font
      });
    });
  }

  setBend(bend: number) {
    this.medias.forEach(m => {
      m.targetBend = bend;
    });
  }

  setBorderRadius(radius: number) {
    this.medias.forEach(m => {
      m.targetBorderRadius = radius;
    });
  }

  setScrollPhysics(speed: number, ease: number) {
    this.scrollSpeed = speed;
    this.scroll.ease = ease;
  }

  setDarkMode(darkMode: boolean) {
    const tone = this.getPlaceholderTone(darkMode);
    this.medias.forEach(m => m.setPlaceholderTone(tone));
  }

  resetScroll() {
    this.scrollToOriginalIndex(0);
  }

  step(deltaItems: number) {
    if (!this.medias[0]) return;
    const w = this.medias[0].width;
    const snapped = Math.round(this.scroll.target / w) * w;
    this.scroll.target = snapped + deltaItems * w;
  }

  scrollToOriginalIndex(targetOrigIndex: number) {
    if (!this.medias.length || !this.baseItems.length) return;
    let bestMedia: Media | null = null;
    let bestDist = Infinity;
    for (const m of this.medias) {
      if (m.originalIndex === targetOrigIndex) {
        const dist = Math.abs(m.plane.position.x);
        if (dist < bestDist) {
          bestDist = dist;
          bestMedia = m;
        }
      }
    }
    if (bestMedia) {
      this.scroll.target = this.scroll.current + bestMedia.plane.position.x;
    }
  }

  onTouchDown(e: MouseEvent | TouchEvent) {
    this.isDown = true;
    this.scroll.position = this.scroll.current;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    this.startX = clientX;
    this.startY = clientY;
    this.dragDistance = 0;
  }

  onTouchMove(e: MouseEvent | TouchEvent) {
    if (!this.isDown) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    this.dragDistance = Math.hypot(clientX - this.startX, clientY - this.startY);
    const distance = (this.startX - clientX) * (this.scrollSpeed * 0.025);
    this.scroll.target = (this.scroll.position ?? 0) + distance;
  }

  onTouchUp(e: MouseEvent | TouchEvent) {
    if (!this.isDown) return;
    this.isDown = false;

    if (this.dragDistance < 6) {
      const clientX =
        'changedTouches' in e && e.changedTouches.length > 0
          ? e.changedTouches[0].clientX
          : (e as MouseEvent).clientX;
      const clientY =
        'changedTouches' in e && e.changedTouches.length > 0
          ? e.changedTouches[0].clientY
          : (e as MouseEvent).clientY;
      this.handleClick(clientX, clientY);
      return;
    }

    this.onCheck();
  }

  handleClick(clientX: number, clientY: number) {
    const rect = this.container.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return;
    }

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.mouseVec.set(ndcX, ndcY);

    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    this.raycast.castMouse(this.camera, this.mouseVec);

    const visiblePlanes = this.medias.filter(m => m.plane.visible).map(m => m.plane);
    const hits = this.raycast.intersectBounds(visiblePlanes);

    if (hits.length > 0) {
      const hitMesh = hits[0];
      const hitMedia = this.medias.find(m => m.plane === hitMesh);
      if (hitMedia) {
        if (Math.abs(hitMedia.plane.position.x) < hitMedia.width * 0.28) {
          const item = this.baseItems[hitMedia.originalIndex];
          if (item && this.onItemOpen) {
            this.onItemOpen(hitMedia.originalIndex, item);
          }
        } else {
          this.scroll.target = this.scroll.current + hitMedia.plane.position.x;
        }
      }
    }
  }

  onWheel(e: WheelEvent) {
    const dominantDelta =
      Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (dominantDelta === 0) return;
    const normalized =
      Math.sign(dominantDelta) * Math.min(Math.abs(dominantDelta), 120) * 0.004;
    this.scroll.target += normalized * this.scrollSpeed * 1.3;
    this.onCheckDebounce();
  }

  onCheck() {
    if (!this.medias || !this.medias[0]) return;
    const width = this.medias[0].width;
    if (width <= 0) return;
    const itemIndex = Math.round(this.scroll.target / width);
    this.scroll.target = width * itemIndex;
  }

  onResize() {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.screen = { width: w, height: h };
    this.renderer.setSize(w, h);
    this.camera.perspective({
      aspect: w / h
    });
    const fov = (this.camera.fov * Math.PI) / 180;
    const height = 2 * Math.tan(fov / 2) * this.camera.position.z;
    const width = height * this.camera.aspect;
    this.viewport = { width, height };
    if (this.medias && this.medias.length > 0) {
      const prevWidth = this.medias[0].width || 1;
      const ratio = this.scroll.current / prevWidth;
      const targetRatio = this.scroll.target / prevWidth;
      this.medias.forEach(media =>
        media.onResize({ screen: this.screen, viewport: this.viewport })
      );
      const nextWidth = this.medias[0].width;
      this.scroll.current = ratio * nextWidth;
      this.scroll.target = targetRatio * nextWidth;
      this.scroll.last = this.scroll.current;
    }
  }

  update() {
    this.scroll.current = lerp(this.scroll.current, this.scroll.target, this.scroll.ease);

    let closestMedia: Media | null = null;
    let minAbsX = Infinity;

    if (this.medias) {
      for (const media of this.medias) {
        media.update(this.scroll);
        const absX = Math.abs(media.plane.position.x);
        if (absX < minAbsX) {
          minAbsX = absX;
          closestMedia = media;
        }
      }
    }

    if (closestMedia && closestMedia.originalIndex !== this.lastReportedIndex) {
      this.lastReportedIndex = closestMedia.originalIndex;
      this.onActiveIndexChange?.(closestMedia.originalIndex);
    }

    this.renderer.render({ scene: this.scene, camera: this.camera });
    this.scroll.last = this.scroll.current;
    this.raf = window.requestAnimationFrame(this.update.bind(this));
  }

  addEventListeners() {
    this.boundOnResize = this.onResize.bind(this);
    this.boundOnWheel = this.onWheel.bind(this);
    this.boundOnTouchDown = this.onTouchDown.bind(this);
    this.boundOnTouchMove = this.onTouchMove.bind(this);
    this.boundOnTouchUp = this.onTouchUp.bind(this);

    window.addEventListener('resize', this.boundOnResize);
    this.container.addEventListener('wheel', this.boundOnWheel, { passive: true });
    this.container.addEventListener('mousedown', this.boundOnTouchDown);
    window.addEventListener('mousemove', this.boundOnTouchMove);
    window.addEventListener('mouseup', this.boundOnTouchUp);
    this.container.addEventListener('touchstart', this.boundOnTouchDown, { passive: true });
    window.addEventListener('touchmove', this.boundOnTouchMove, { passive: true });
    window.addEventListener('touchend', this.boundOnTouchUp);
  }

  destroy() {
    this.disposed = true;
    this.loadTimers.forEach(t => window.clearTimeout(t));
    this.loadTimers = [];
    window.cancelAnimationFrame(this.raf);
    this.medias.forEach(m => m.dispose());
    window.removeEventListener('resize', this.boundOnResize);
    this.container.removeEventListener('wheel', this.boundOnWheel);
    this.container.removeEventListener('mousedown', this.boundOnTouchDown);
    window.removeEventListener('mousemove', this.boundOnTouchMove);
    window.removeEventListener('mouseup', this.boundOnTouchUp);
    this.container.removeEventListener('touchstart', this.boundOnTouchDown);
    window.removeEventListener('touchmove', this.boundOnTouchMove);
    window.removeEventListener('touchend', this.boundOnTouchUp);
    if (this.renderer && this.renderer.gl && this.renderer.gl.canvas.parentNode) {
      this.renderer.gl.canvas.parentNode.removeChild(
        this.renderer.gl.canvas as HTMLCanvasElement
      );
    }
  }
}

export interface CircularGalleryProps {
  /** Array of items to display in the gallery */
  items?: CircularGalleryItem[];
  /** Bending intensity of the circular layout (higher = more curved, 0 = flat) */
  bend?: number;
  /** Color of the text labels (when showText is enabled) */
  textColor?: string;
  /** Whether to render text labels under images (false by default for zero-text minimal mode) */
  showText?: boolean;
  /** Border radius of the images (0 to 0.5) */
  borderRadius?: number;
  /** CSS font string for the labels */
  font?: string;
  /** Scroll sensitivity */
  scrollSpeed?: number;
  /** Scroll inertia (0 to 1) */
  scrollEase?: number;
  /** Adapts loading shimmer placeholder to dark or light gallery canvas */
  darkMode?: boolean;
  /** Callback fired when centered item index changes */
  onActiveIndexChange?: (index: number) => void;
  /** Callback fired when centered item is clicked */
  onItemOpen?: (index: number, item: CircularGalleryItem) => void;
  /** Callback fired when every image URL for an item fails (e.g. file deleted from Drive) */
  onItemError?: (index: number, item: CircularGalleryItem) => void;
  /** Additional container classes */
  className?: string;
}

/**
 * A WebGL-powered circular gallery component.
 */
export const CircularGallery = forwardRef<CircularGalleryHandle, CircularGalleryProps>(
  function CircularGallery(
    {
      items,
      bend = 3,
      textColor = '#ffffff',
      showText = false,
      borderRadius = 0.06,
      font = 'bold 30px sans-serif',
      scrollSpeed = 2.2,
      scrollEase = 0.045,
      darkMode = false,
      onActiveIndexChange,
      onItemOpen,
      onItemError,
      className = ''
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const appRef = useRef<AppCore | null>(null);
    const callbacksRef = useRef({ onActiveIndexChange, onItemOpen, onItemError });
    callbacksRef.current = { onActiveIndexChange, onItemOpen, onItemError };

    useImperativeHandle(ref, () => ({
      reset: () => appRef.current?.resetScroll(),
      scrollToIndex: (index: number) => appRef.current?.scrollToOriginalIndex(index),
      next: () => appRef.current?.step(1),
      prev: () => appRef.current?.step(-1)
    }));

    // Rebuild WebGL scene only when the items array or showText changes
    useEffect(() => {
      if (!containerRef.current) return;
      const app = new AppCore(containerRef.current, {
        items,
        bend,
        textColor,
        showText,
        borderRadius,
        font,
        scrollSpeed,
        scrollEase,
        darkMode,
        onActiveIndexChange: idx => callbacksRef.current.onActiveIndexChange?.(idx),
        onItemOpen: (idx, item) => callbacksRef.current.onItemOpen?.(idx, item),
        onItemError: (idx, item) => callbacksRef.current.onItemError?.(idx, item)
      });
      appRef.current = app;
      return () => {
        app.destroy();
        appRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, showText]);

    // Smooth 60fps reactive updates without recreating WebGL context
    useEffect(() => {
      appRef.current?.setBend(bend);
    }, [bend]);

    useEffect(() => {
      appRef.current?.setBorderRadius(borderRadius);
    }, [borderRadius]);

    useEffect(() => {
      appRef.current?.setScrollPhysics(scrollSpeed, scrollEase);
    }, [scrollSpeed, scrollEase]);

    useEffect(() => {
      appRef.current?.setDarkMode(darkMode);
    }, [darkMode]);

    return (
      <div
        className={`w-full h-full overflow-hidden cursor-grab active:cursor-grabbing ${className}`}
        ref={containerRef}
      />
    );
  }
);

export default CircularGallery;
