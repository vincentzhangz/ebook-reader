import * as THREE from "three";

/**
 * Conical page deformation (Xerox PARC → iBooks-style).
 * Flat page verts wrap a cone (theta, A) then rotate around the spine (rho).
 */
const VERT = /* glsl */ `
uniform float uProgress;
uniform float uDirection;
uniform float uAspect;

varying vec2 vUv;
varying float vShade;
varying float vFresnel;

// NaN-safe check (WebGL1 has no isfinite)
bool fine(float v) {
  return v == v && abs(v) < 1.0e10;
}

void main() {
  vUv = uv;

  float x01 = position.x + 0.5;
  float pageX = uDirection > 0.0 ? x01 : (1.0 - x01);
  float pageY = position.y;

  float PI = 3.14159265;
  float t = clamp(uProgress, 0.0, 1.0);

  float rho = t * PI;
  float theta = mix(PI * 0.495, 0.14, smoothstep(0.0, 0.95, t));
  float A = mix(0.62, -0.08, smoothstep(0.0, 1.0, t));

  vec3 deformed = vec3(pageX, pageY, 0.0);
  vShade = 0.0;
  vFresnel = 0.0;

  // Progress ~0: full flat opaque page (textures must already be bound).
  if (t >= 0.0005 && pageX > 1e-5) {
    float dx = pageX;
    float dy = pageY - A;
    float R = sqrt(dx * dx + dy * dy);
    float sinTheta = max(sin(theta), 1e-4);

    if (R > 1e-5 && fine(R)) {
      float r = R * sinTheta;
      float asinArg = clamp(dx / R, -1.0, 1.0);
      float beta = clamp(asin(asinArg) / sinTheta, -PI, PI);

      if (fine(beta) && fine(r)) {
        float oneMinusCos = 1.0 - cos(beta);
        float ySign = dy >= 0.0 ? 1.0 : -1.0;

        vec3 v1;
        v1.x = r * sin(beta);
        v1.y = A + ySign * (R - r * oneMinusCos * sinTheta);
        v1.z = r * oneMinusCos * cos(theta);

        if (fine(v1.x) && fine(v1.y) && fine(v1.z)) {
          float cr = cos(rho);
          float sr = sin(rho);
          deformed.x = v1.x * cr - v1.z * sr;
          deformed.y = v1.y;
          deformed.z = v1.x * sr + v1.z * cr;

          if (!fine(deformed.x) || !fine(deformed.y) || !fine(deformed.z)) {
            deformed = vec3(pageX, pageY, 0.0);
          } else {
            vShade = smoothstep(0.0, 1.1, oneMinusCos) * 0.4;
            vFresnel = pow(clamp(sin(beta), 0.0, 1.0), 1.8) * 0.2;
          }
        }
      }
    }
  }

  float outX = uDirection > 0.0 ? deformed.x : (1.0 - deformed.x);
  vec3 pos = vec3(outX - 0.5, deformed.y, deformed.z + 0.012);

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uFront;
uniform sampler2D uBack;

varying vec2 vUv;
varying float vShade;
varying float vFresnel;

void main() {
  vec4 front = texture2D(uFront, vUv);
  vec2 backUv = vec2(1.0 - vUv.x, vUv.y);
  vec4 back = texture2D(uBack, backUv);
  back.rgb *= vec3(0.90, 0.91, 0.93);

  vec4 color = gl_FrontFacing ? front : back;
  color.rgb *= (1.0 - vShade);
  if (gl_FrontFacing) {
    color.rgb += vec3(vFresnel);
  }
  gl_FragColor = color;
}
`;

const SHADOW_VERT = /* glsl */ `
uniform float uProgress;
uniform float uDirection;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 pos = position;
  float drift = mix(0.2, -0.08, uProgress) * uDirection;
  pos.x += drift * 0.12;
  pos.z = -0.025;
  float s = mix(1.02, 0.72, uProgress);
  pos.xy *= s;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const SHADOW_FRAG = /* glsl */ `
uniform float uProgress;
uniform float uDirection;
varying vec2 vUv;
void main() {
  float life = sin(clamp(uProgress, 0.0, 1.0) * 3.14159265);
  vec2 centered = vUv - vec2(0.5);
  float edgeU = uDirection > 0.0 ? vUv.x : (1.0 - vUv.x);
  float radial = 1.0 - length(centered * vec2(1.15, 1.35));
  float alpha = life * 0.34 * smoothstep(0.0, 0.5, radial);
  alpha *= mix(0.35, 1.0, edgeU);
  alpha *= mix(0.75, 1.15, 1.0 - vUv.y);
  gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(alpha, 0.0, 0.45));
}
`;

export class CurlRenderer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private material: THREE.ShaderMaterial;
  private shadowMaterial: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private shadowMesh: THREE.Mesh;
  private frontTex: THREE.CanvasTexture | null = null;
  private backTex: THREE.CanvasTexture | null = null;
  private width = 1;
  private height = 1;
  private _disposed = false;
  private hasTextures = false;

  get disposed(): boolean {
    return this._disposed;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
    this.camera.position.set(0, -0.04, 2.5);
    this.camera.lookAt(0, 0, 0);

    // Placeholder 1x1 so the shader always has a sampler bound.
    const placeholder = new THREE.DataTexture(new Uint8Array([250, 249, 246, 255]), 1, 1);
    placeholder.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uDirection: { value: 1 },
        uAspect: { value: 1 },
        uFront: { value: placeholder },
        uBack: { value: placeholder },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
    });

    const geo = new THREE.PlaneGeometry(1, 1, 72, 56);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.scene.add(this.mesh);

    this.shadowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uDirection: { value: 1 },
      },
      vertexShader: SHADOW_VERT,
      fragmentShader: SHADOW_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.12), this.shadowMaterial);
    this.shadowMesh.position.z = -0.04;
    this.scene.add(this.shadowMesh);
  }

  static isSupported(): boolean {
    try {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      return false;
    }
  }

  resize(width: number, height: number): void {
    if (this._disposed) return;
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.renderer.setSize(this.width, this.height, false);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    const aspect = this.width / this.height;
    this.material.uniforms.uAspect.value = aspect;
    this.camera.aspect = aspect;

    const dist = this.camera.position.z;
    const vFov = (this.camera.fov * Math.PI) / 180;
    const halfH = Math.tan(vFov / 2) * dist;
    const halfW = halfH * aspect;
    const sx = 2 * halfW * 0.99;
    const sy = 2 * halfH * 0.99;
    this.mesh.scale.set(sx, sy, sy);
    this.shadowMesh.scale.set(sx, sy, sy);
    this.camera.updateProjectionMatrix();

    if (this.hasTextures) this.render();
  }

  setTextures(front: HTMLCanvasElement, back: HTMLCanvasElement, direction: 1 | -1): void {
    if (this._disposed) return;
    this.frontTex?.dispose();
    this.backTex?.dispose();

    this.frontTex = new THREE.CanvasTexture(front);
    this.backTex = new THREE.CanvasTexture(back);
    for (const tex of [this.frontTex, this.backTex]) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
    }

    this.material.uniforms.uFront.value = this.frontTex;
    this.material.uniforms.uBack.value = this.backTex;
    this.material.uniforms.uDirection.value = direction;
    this.shadowMaterial.uniforms.uDirection.value = direction;
    this.hasTextures = true;
    // Draw flat page immediately so the first visible frame is opaque.
    this.material.uniforms.uProgress.value = 0;
    this.shadowMaterial.uniforms.uProgress.value = 0;
    this.render();
  }

  setProgress(progress: number): void {
    if (this._disposed || !this.hasTextures) return;
    const p = Math.min(1, Math.max(0, progress));
    this.material.uniforms.uProgress.value = p;
    this.shadowMaterial.uniforms.uProgress.value = p;
    this.render();
  }

  private render(): void {
    if (this._disposed) return;
    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      // Context may be lost mid-frame.
    }
  }

  clear(): void {
    if (this._disposed) return;
    this.material.uniforms.uProgress.value = 0;
    this.shadowMaterial.uniforms.uProgress.value = 0;
    this.hasTextures = false;
    try {
      this.renderer.clear();
    } catch {
      // ignore
    }
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this.hasTextures = false;
    this.frontTex?.dispose();
    this.backTex?.dispose();
    this.frontTex = null;
    this.backTex = null;
    this.mesh.geometry.dispose();
    this.shadowMesh.geometry.dispose();
    this.material.dispose();
    this.shadowMaterial.dispose();
    this.renderer.dispose();
  }
}
