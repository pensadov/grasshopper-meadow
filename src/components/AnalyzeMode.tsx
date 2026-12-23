import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import { Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { GrasshopperHard } from './Grasshopper_hard';
import { GrasshopperExtraHard } from './Grasshopper_extra_hard';
import { GrasshopperUltraHard } from './Grasshopper_ultra_hard';
import { MORPH_PALETTES } from './grasshopperExtraHardAssets';

export type AnalyzeModelId = 'classic' | 'lifelike' | 'lubber';

interface AnalyzeModeProps {
  initialModel?: AnalyzeModelId;
  onExit: () => void;
}

const MIN_DISTANCE = 0.55;
const MAX_DISTANCE = 9.0;
const DEFAULT_DISTANCE = (MIN_DISTANCE + MAX_DISTANCE) / 2;
const TARGET_POS = new THREE.Vector3(0, 0.24, 0);
const DEFAULT_CAM_DIR = new THREE.Vector3(1.38, 0.48, 1.48).normalize();
const DEFAULT_CAM_POS = TARGET_POS.clone().addScaledVector(DEFAULT_CAM_DIR, DEFAULT_DISTANCE);

const LUBBER_SWATCHES = [
  { label: 'Golden Ochre', color: '#cf8c32' },
  { label: 'Mahogany Amber', color: '#bf7728' },
  { label: 'Warm Straw', color: '#dba242' },
];

function createStudioEnvTexture(): THREE.DataTexture {
  const width = 64;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  const ceiling = new THREE.Color('#f8fafc');
  const mid = new THREE.Color('#d6e0cf');
  const floor = new THREE.Color('#78716c');
  const softbox = new THREE.Color('#ffffff');
  const tmp = new THREE.Color();

  for (let y = 0; y < height; y++) {
    const dirY = (y / (height - 1) - 0.5) * 2;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      if (dirY >= 0) {
        tmp.lerpColors(mid, ceiling, Math.pow(dirY, 0.55));
        const keyDist = Math.hypot((u - 0.32) * 2.2, (dirY - 0.55) * 2.0);
        const rimDist = Math.hypot((u - 0.78) * 2.2, (dirY - 0.35) * 2.0);
        if (keyDist < 0.42) tmp.lerp(softbox, Math.pow(1 - keyDist / 0.42, 2) * 0.9);
        if (rimDist < 0.35) tmp.lerp(softbox, Math.pow(1 - rimDist / 0.35, 2) * 0.65);
      } else {
        tmp.lerpColors(mid, floor, Math.pow(-dirY, 0.55));
      }
      const idx = (y * width + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.clamp(tmp.r * 255, 0, 255));
      data[idx + 1] = Math.round(THREE.MathUtils.clamp(tmp.g * 255, 0, 255));
      data[idx + 2] = Math.round(THREE.MathUtils.clamp(tmp.b * 255, 0, 255));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const StudioEnvironment: React.FC = () => {
  const { scene } = useThree();

  useEffect(() => {
    const envTex = createStudioEnvTexture();
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;

    scene.environment = envTex;
    scene.environmentIntensity = 0.78;

    return () => {
      scene.environment = prevEnv;
      scene.environmentIntensity = prevIntensity;
      envTex.dispose();
    };
  }, [scene]);

  return null;
};

const SpecimenStage: React.FC<{
  model: AnalyzeModelId;
  variant: number;
}> = ({ model, variant }) => {
  const rightLegRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const frontRightLegRef = useRef<THREE.Group>(null);
  const frontLeftLegRef = useRef<THREE.Group>(null);
  const antennaeRef = useRef<THREE.Group>(null);

  const modelProps = useMemo(
    () => ({
      rightLegRef,
      leftLegRef,
      frontRightLegRef,
      frontLeftLegRef,
      antennaeRef,
      legRotation: 0,
      highlighted: false,
      isFlying: false,
      detail: 'closeup' as const,
    }),
    []
  );

  return (
    <group position={[0, 0, 0]} rotation={[0, Math.PI * 0.16, 0]}>
      {model === 'classic' && <GrasshopperHard {...modelProps} />}
      {model === 'lifelike' && <GrasshopperExtraHard {...modelProps} variant={variant} />}
      {model === 'lubber' && <GrasshopperUltraHard {...modelProps} variant={variant} />}
    </group>
  );
};

export interface AnalyzeSceneProps {
  model: AnalyzeModelId;
  variant: number;
  controlsRef: React.RefObject<any>;
}

export const AnalyzeScene: React.FC<AnalyzeSceneProps> = ({
  model,
  variant,
  controlsRef,
}) => {
  return (
    <>
      <color attach="background" args={['#e9eee4']} />
      <StudioEnvironment />

      <PerspectiveCamera
        makeDefault
        position={[DEFAULT_CAM_POS.x, DEFAULT_CAM_POS.y, DEFAULT_CAM_POS.z]}
        fov={40}
        near={0.05}
        far={50}
      />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={[TARGET_POS.x, TARGET_POS.y, TARGET_POS.z]}
        enableRotate={true}
        enableZoom={true}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={MIN_DISTANCE}
        maxDistance={MAX_DISTANCE}
        minPolarAngle={0.06}
        maxPolarAngle={Math.PI - 0.12}
        rotateSpeed={0.85}
        zoomSpeed={0.95}
      />

      {/* Studio 3-Point Specimen Lighting */}
      <hemisphereLight args={['#f0f9ff', '#57534e', 0.65]} />
      <directionalLight
        position={[3.2, 4.8, 3.6]}
        color="#fffbeb"
        intensity={1.65}
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.015}
        shadow-camera-left={-1.6}
        shadow-camera-right={1.6}
        shadow-camera-top={1.6}
        shadow-camera-bottom={-1.6}
        shadow-camera-near={0.5}
        shadow-camera-far={14}
      />
      <directionalLight position={[-3.2, 2.2, -3.4]} color="#e0f2fe" intensity={0.75} />

      {/* Stationary Specimen */}
      <SpecimenStage model={model} variant={variant} />

      {/* Ground Shadow Catcher & Subtle Specimen Scale Ring (transparent from underside) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <circleGeometry args={[3.5, 48]} />
        <shadowMaterial transparent opacity={0.18} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.012, 0]}>
        <ringGeometry args={[0.92, 0.935, 64]} />
        <meshBasicMaterial color="#94a3b8" transparent opacity={0.28} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
};

export interface AnalyzeOverlayProps {
  selectedModel: AnalyzeModelId;
  onModelChange: (model: AnalyzeModelId) => void;
  variant: number;
  onVariantChange: (variant: number) => void;
  controlsRef: React.RefObject<any>;
  onExit: () => void;
}

export const AnalyzeOverlay: React.FC<AnalyzeOverlayProps> = ({
  selectedModel,
  onModelChange,
  variant,
  onVariantChange,
  controlsRef,
  onExit,
}) => {
  const handleResetCamera = () => {
    const orbit = controlsRef.current;
    if (!orbit) return;
    orbit.target.copy(TARGET_POS);
    orbit.object.position.copy(DEFAULT_CAM_POS);
    orbit.update();
  };

  const handleZoomStep = (factor: number) => {
    const orbit = controlsRef.current;
    if (!orbit) return;
    const cam: THREE.Camera = orbit.object;
    const offset = cam.position.clone().sub(orbit.target);
    const nextDist = THREE.MathUtils.clamp(offset.length() * factor, MIN_DISTANCE, MAX_DISTANCE);
    offset.normalize().multiplyScalar(nextDist);
    cam.position.copy(orbit.target).add(offset);
    orbit.update();
  };

  return (
    <div className="fixed inset-0 z-50 pointer-events-none select-none overflow-hidden font-sans">
      {/* Small Top Model Selector */}
      <div className="absolute top-5 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2 bg-white/85 backdrop-blur-md px-2 py-1.5 rounded-2xl shadow-lg border border-white/70">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'classic', label: 'Classic' },
              { id: 'lifelike', label: 'Lifelike' },
              { id: 'lubber', label: 'Lubber' },
            ] as const
          ).map((item) => {
            const active = selectedModel === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onModelChange(item.id)}
                className={`px-3 py-1 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-all ${
                  active
                    ? 'bg-lime-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {selectedModel === 'lifelike' && (
          <>
            <div className="w-px h-4 bg-slate-200" />
            <div className="flex items-center gap-1.5 px-1" title="Color Morph">
              {MORPH_PALETTES.map((pal, idx) => (
                <button
                  key={pal.name}
                  onClick={() => onVariantChange(idx)}
                  className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                    variant === idx
                      ? 'border-slate-800 scale-115 ring-2 ring-lime-500/40'
                      : 'border-white/80 opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: pal.pronotum }}
                  title={pal.name}
                  aria-label={pal.name}
                />
              ))}
            </div>
          </>
        )}

        {selectedModel === 'lubber' && (
          <>
            <div className="w-px h-4 bg-slate-200" />
            <div className="flex items-center gap-1.5 px-1" title="Color Variant">
              {LUBBER_SWATCHES.map((sw, idx) => (
                <button
                  key={sw.label}
                  onClick={() => onVariantChange(idx)}
                  className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                    variant === idx
                      ? 'border-slate-800 scale-115 ring-2 ring-amber-500/40'
                      : 'border-white/80 opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: sw.color }}
                  title={sw.label}
                  aria-label={sw.label}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Top-Right Exit Analyze Button */}
      <div className="absolute top-5 right-5 pointer-events-auto">
        <button
          onClick={onExit}
          className="flex items-center gap-1.5 bg-white/85 hover:bg-white text-slate-700 px-3.5 py-2 rounded-xl shadow-lg border border-white/70 text-xs font-bold uppercase tracking-wider transition-all"
          title="Exit Analyze Mode (Esc)"
        >
          <Minimize2 size={14} />
          <span>Exit Analyze</span>
        </button>
      </div>

      {/* Bottom-Right Compact Zoom & Reset Controls */}
      <div className="absolute bottom-5 right-5 pointer-events-auto flex items-center gap-1.5 bg-white/80 backdrop-blur-md p-1.5 rounded-2xl shadow-lg border border-white/60">
        <button
          onClick={() => handleZoomStep(0.8)}
          className="p-2 rounded-xl text-slate-600 hover:bg-lime-100 hover:text-lime-700 transition-colors"
          title="Zoom In"
          aria-label="Zoom In"
        >
          <ZoomIn size={16} />
        </button>
        <button
          onClick={() => handleZoomStep(1.25)}
          className="p-2 rounded-xl text-slate-600 hover:bg-lime-100 hover:text-lime-700 transition-colors"
          title="Zoom Out"
          aria-label="Zoom Out"
        >
          <ZoomOut size={16} />
        </button>
        <div className="w-px h-5 bg-slate-200" />
        <button
          onClick={handleResetCamera}
          className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
          title="Reset Camera"
          aria-label="Reset Camera"
        >
          <RotateCcw size={15} />
        </button>
      </div>

      {/* Subtle Interaction Hint */}
      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 pointer-events-none hidden sm:flex items-center gap-2 bg-white/70 backdrop-blur-sm px-3.5 py-1.5 rounded-full border border-white/50 shadow-sm text-[10px] font-bold uppercase tracking-wider text-slate-500">
        Drag to rotate • Scroll or pinch to zoom
      </div>
    </div>
  );
};

export const AnalyzeMode: React.FC<AnalyzeModeProps> = ({
  initialModel = 'lubber',
  onExit,
}) => {
  const [selectedModel, setSelectedModel] = useState<AnalyzeModelId>(initialModel);
  const [variant, setVariant] = useState(0);
  const controlsRef = useRef<any>(null);

  const handleModelChange = (model: AnalyzeModelId) => {
    setSelectedModel(model);
    setVariant(0);
  };

  return (
    <div className="fixed inset-0 z-50 w-full h-screen bg-[#e9eee4] select-none overflow-hidden font-sans">
      <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'high-performance' }}>
        <AnalyzeScene model={selectedModel} variant={variant} controlsRef={controlsRef} />
      </Canvas>
      <AnalyzeOverlay
        selectedModel={selectedModel}
        onModelChange={handleModelChange}
        variant={variant}
        onVariantChange={setVariant}
        controlsRef={controlsRef}
        onExit={onExit}
      />
    </div>
  );
};
