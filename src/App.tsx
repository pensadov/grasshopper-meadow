/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, Suspense, useRef, useEffect } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Environment, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { Grasshopper } from './components/Grasshopper';
import { Meadow } from './components/Meadow';
import { 
  ZoomIn, ZoomOut, RotateCcw, Bug, Zap, ZapOff, Leaf, Skull, Eye, EyeOff,
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight
} from 'lucide-react';

// Helper component to sync camera distance with zoom slider
const CameraSync = ({ 
  zoomDistance, 
  setZoomDistance, 
  followMode,
  isInteracting
}: { 
  zoomDistance: number, 
  setZoomDistance: (v: number) => void, 
  followMode: boolean,
  isInteracting: React.MutableRefObject<boolean>
}) => {
  const { camera, controls } = useThree();
  const lastStateZoom = useRef(zoomDistance);

  const lastUpdateRef = useRef(0);

  // Use a single frame loop to handle all synchronization
  useFrame((state) => {
    if (!controls) return;
    const orbit = controls as any;
    const target = orbit.target || new THREE.Vector3(0, 0, 0);
    const currentDist = camera.position.distanceTo(target);

    // 1. Check if the zoom state was updated by the UI (slider or buttons)
    const stateWasUpdatedByUI = Math.abs(zoomDistance - lastStateZoom.current) > 0.001;

    if (stateWasUpdatedByUI && !isInteracting.current && !followMode) {
      // Apply UI zoom to camera
      const direction = new THREE.Vector3().subVectors(camera.position, target);
      const spherical = new THREE.Spherical().setFromVector3(direction);
      spherical.phi = Math.min(spherical.phi, Math.PI / 2.2);
      direction.setFromSpherical(spherical);
      camera.position.copy(target.clone().add(direction.setLength(zoomDistance)));
      orbit.update();
      lastStateZoom.current = zoomDistance;
    } else {
      // Sync camera zoom back to UI state
      // We throttle this to avoid tanking performance with 60fps React state updates
      const now = state.clock.getElapsedTime();
      if (now - lastUpdateRef.current > 0.05) { // Update UI at ~20fps
        if (Math.abs(currentDist - zoomDistance) > 0.05) {
          setZoomDistance(currentDist);
          lastStateZoom.current = currentDist;
          lastUpdateRef.current = now;
        }
      }
    }
  });

  // Attach event listeners to track when the user is manually orbiting/zooming
  useEffect(() => {
    if (controls) {
      const orbit = controls as any;
      const onStart = () => { isInteracting.current = true; };
      const onEnd = () => { isInteracting.current = false; };
      
      orbit.addEventListener('start', onStart);
      orbit.addEventListener('end', onEnd);
      
      return () => {
        orbit.removeEventListener('start', onStart);
        orbit.removeEventListener('end', onEnd);
      };
    }
  }, [controls]);

  return null;
};

const SHADE_SPOTS = [
  { pos: [8, 0, 8], radius: 3, type: 'rock' },
  { pos: [-10, 0, -5], radius: 4, type: 'leaf' },
  { pos: [5, 0, -12], radius: 2.5, type: 'rock' },
  { pos: [-12, 0, 10], radius: 3.5, type: 'leaf' },
];

// Component to follow a specific grasshopper
const CameraFollow = ({ 
  enabled, 
  targetId, 
  positionsRef, 
  zoomDistance,
  isInteracting
}: { 
  enabled: boolean, 
  targetId: number | null, 
  positionsRef: React.MutableRefObject<Map<number, THREE.Vector3>>,
  zoomDistance: number,
  isInteracting: React.MutableRefObject<boolean>
}) => {
  const { camera, controls } = useThree();

  useFrame((state, delta) => {
    if (!enabled || targetId === null || !controls) return;

    const targetPos = positionsRef.current.get(targetId);
    if (targetPos) {
      const orbit = controls as any;
      const lerpFactor = 1 - Math.pow(0.0001, delta);
      
      // 1. Smoothly interpolate the orbit target
      orbit.target.lerp(targetPos, lerpFactor);
      
      // 2. Smoothly adjust camera distance to match zoomDistance slider
      // ONLY if the user is not manually interacting
      if (!isInteracting.current) {
        const direction = new THREE.Vector3().subVectors(camera.position, orbit.target);
        const spherical = new THREE.Spherical().setFromVector3(direction);
        // Clamp polar angle to stay above ground
        spherical.phi = Math.min(spherical.phi, Math.PI / 2.2);
        direction.setFromSpherical(spherical);
        
        const desiredPosition = orbit.target.clone().add(direction.setLength(zoomDistance));
        camera.position.lerp(desiredPosition, lerpFactor);
      }
      
      // 3. Update controls to reflect changes
      orbit.update();
    }
  });

  return null;
};

// Component to show a pulsing circle under the followed bug
const TargetIndicator = ({ 
  enabled, 
  targetId, 
  positionsRef 
}: { 
  enabled: boolean, 
  targetId: number | null, 
  positionsRef: React.MutableRefObject<Map<number, THREE.Vector3>>
}) => {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (!enabled || targetId === null || !meshRef.current) {
      if (meshRef.current) meshRef.current.visible = false;
      return;
    }

    const targetPos = positionsRef.current.get(targetId);
    if (targetPos) {
      meshRef.current.visible = true;
      // Keep it on the ground (y=0.01 to avoid z-fighting)
      meshRef.current.position.set(targetPos.x, 0.01, targetPos.z);
      
      // Fixed scale (no pulsing)
      meshRef.current.scale.set(1, 1, 1);
      
      // Slow rotation
      meshRef.current.rotation.z = state.clock.getElapsedTime() * 0.5;
    } else {
      meshRef.current.visible = false;
    }
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[0.7, 0.85, 32]} />
      <meshBasicMaterial color="#3b82f6" transparent opacity={0.6} side={THREE.DoubleSide} />
    </mesh>
  );
};

// Component to handle manual first-person style movement
const MovementControls = ({ 
  movement, 
  followMode 
}: { 
  movement: { forward: boolean, backward: boolean },
  followMode: boolean
}) => {
  const { camera, controls } = useThree();

  useFrame((state, delta) => {
    if (followMode || !controls) return;
    
    const orbit = controls as any;
    const moveSpeed = 15 * delta;

    // Get forward direction (projected on XZ plane)
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();

    if (movement.forward) {
      const offset = forward.clone().multiplyScalar(moveSpeed);
      camera.position.add(offset);
      orbit.target.add(offset);
    }
    if (movement.backward) {
      const offset = forward.clone().multiplyScalar(-moveSpeed);
      camera.position.add(offset);
      orbit.target.add(offset);
    }

    orbit.update();
  });

  return null;
};

export default function App() {
  const [bugCount, setBugCount] = useState(10);
  const [jumpingEnabled, setJumpingEnabled] = useState(true);
  const [zoomDistance, setZoomDistance] = useState(35);
  const [mode, setMode] = useState<'easy' | 'hard'>('hard');
  const [followMode, setFollowMode] = useState(false);
  const [followedBugId, setFollowedBugId] = useState<number | null>(null);
  const [movement, setMovement] = useState({ forward: false, backward: false });
  
  // Shared registry for collision detection
  const positionsRef = useRef<Map<number, THREE.Vector3>>(new Map());
  
  // Shared interaction state for camera components
  const isInteractingRef = useRef(false);

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key.toLowerCase()) {
        case 'w': case 'arrowup': setMovement(m => ({ ...m, forward: true })); break;
        case 's': case 'arrowdown': setMovement(m => ({ ...m, backward: true })); break;
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      switch (e.key.toLowerCase()) {
        case 'w': case 'arrowup': setMovement(m => ({ ...m, forward: false })); break;
        case 's': case 'arrowdown': setMovement(m => ({ ...m, backward: false })); break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Pick a random bug to follow when mode is enabled
  useEffect(() => {
    if (followMode) {
      const ids = Array.from({ length: bugCount }, (_, i) => i);
      setFollowedBugId(ids[Math.floor(Math.random() * ids.length)]);
    } else {
      setFollowedBugId(null);
      // Reset camera target to center when disabling
      if (positionsRef.current) {
        // We'll let OrbitControls handle the manual reset if needed, 
        // but typically users want to go back to center.
      }
    }
  }, [followMode, bugCount]);

  const grasshoppers = useMemo(() => {
    return Array.from({ length: 15 }).map((_, i) => ({
      id: i,
      position: [
        (Math.random() - 0.5) * 20,
        0,
        (Math.random() - 0.5) * 20
      ] as [number, number, number],
      rotation: [0, Math.random() * Math.PI * 2, 0] as [number, number, number],
      scale: 0.8 + Math.random() * 0.4
    }));
  }, []);

  const visibleGrasshoppers = grasshoppers.slice(0, bugCount);

  return (
    <div className="w-full h-screen bg-sky-100 relative overflow-hidden font-sans">
      {/* 3D Scene */}
      <Canvas shadows>
        <CameraSync 
          zoomDistance={zoomDistance} 
          setZoomDistance={setZoomDistance} 
          followMode={followMode} 
          isInteracting={isInteractingRef}
        />
        <CameraFollow 
          enabled={followMode} 
          targetId={followedBugId} 
          positionsRef={positionsRef} 
          zoomDistance={zoomDistance} 
          isInteracting={isInteractingRef}
        />
        <TargetIndicator 
          enabled={followMode} 
          targetId={followedBugId} 
          positionsRef={positionsRef} 
        />
        <MovementControls 
          movement={movement} 
          followMode={followMode} 
        />
        <PerspectiveCamera makeDefault position={[10, 8, 10]} fov={50} />
        <OrbitControls 
          makeDefault
          enableDamping 
          dampingFactor={0.05}
          minDistance={2}
          maxDistance={50}
          maxPolarAngle={Math.PI / 2.1}
          enableZoom={true}
          enableRotate={true}
          enablePan={false}
          zoomSpeed={1.5}
          domElement={typeof window !== 'undefined' ? document.body : undefined}
          onChange={(e) => {
            // Optional: could also sync here instead of useFrame
          }}
        />
        
        <Suspense fallback={null}>
          <Meadow shadeSpots={SHADE_SPOTS} />
          {visibleGrasshoppers.map((gh) => (
            <Grasshopper 
              key={gh.id}
              id={gh.id}
              position={gh.position} 
              rotation={gh.rotation} 
              scale={gh.scale} 
              jumpingEnabled={jumpingEnabled}
              allPositions={positionsRef}
              shadeSpots={SHADE_SPOTS}
              mode={mode}
            />
          ))}
          {/* Standard shadows from directional light are used instead of ContactShadows for better stability */}
        </Suspense>
      </Canvas>

      {/* UI Overlay */}
      <div className="absolute top-0 left-0 w-full h-full p-6 pointer-events-none">
        {/* Top Left Controls */}
        <div className="absolute top-6 left-6 pointer-events-auto flex flex-col gap-4">
          <div 
            className="bg-white/80 backdrop-blur-md p-3 rounded-2xl shadow-xl border border-white/50 flex flex-col gap-3 min-w-[200px]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bug className="text-lime-600 w-4 h-4" />
                <h1 className="text-xs font-bold text-slate-800 uppercase tracking-tight">Meadow Calm</h1>
              </div>
              <button 
                onClick={() => window.location.reload()}
                className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 transition-colors"
                title="Reset All"
              >
                <RotateCcw size={14} />
              </button>
            </div>
            
            <div className="flex items-center gap-3 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
              <div className="flex-1 flex flex-col">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Exposure</span>
                  <span className="text-[10px] font-bold text-lime-600">{bugCount}</span>
                </div>
                <input 
                  type="range" 
                  min="1" 
                  max="15" 
                  value={bugCount} 
                  onChange={(e) => setBugCount(parseInt(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-lime-600"
                />
              </div>
              <div className="w-px h-6 bg-slate-200" />
              <button 
                onClick={() => setJumpingEnabled(!jumpingEnabled)}
                className={`p-2 rounded-lg transition-all ${
                  jumpingEnabled 
                    ? 'bg-lime-100 text-lime-700 shadow-sm shadow-lime-200' 
                    : 'bg-slate-200 text-slate-500'
                }`}
                title={jumpingEnabled ? "Disable Jumping" : "Enable Jumping"}
              >
                {jumpingEnabled ? <Zap size={16} /> : <ZapOff size={16} />}
              </button>
            </div>

            <div className="flex items-center gap-3 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
              <button
                onClick={() => setMode(mode === 'easy' ? 'hard' : 'easy')}
                className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg transition-all ${
                  mode === 'easy'
                    ? 'bg-lime-100 text-lime-700 shadow-sm shadow-lime-200'
                    : 'bg-red-100 text-red-700 shadow-sm shadow-red-200'
                }`}
              >
                {mode === 'easy' ? <Leaf size={16} /> : <Skull size={16} />}
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  {mode === 'easy' ? 'Easy Mode' : 'Hard Mode'}
                </span>
              </button>
              
              <button
                onClick={() => setFollowMode(!followMode)}
                className={`p-2 rounded-lg transition-all ${
                  followMode 
                    ? 'bg-blue-100 text-blue-700 shadow-sm shadow-blue-200' 
                    : 'bg-slate-200 text-slate-500'
                }`}
                title={followMode ? "Disable Follow Mode" : "Enable Follow Mode"}
              >
                {followMode ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
            </div>
          </div>

          {/* Zoom Bar - Moved under the control box for a cleaner left-side grouping */}
          <div 
            className="bg-white/80 backdrop-blur-md p-2 py-4 rounded-full shadow-xl border border-white/50 flex flex-col items-center gap-4 w-10"
          >
            <button 
              onClick={() => setZoomDistance(prev => Math.max(2, prev - 5))}
              className="p-1.5 hover:bg-lime-100 rounded-full transition-colors text-slate-600 hover:text-lime-700"
              title="Zoom In"
            >
              <ZoomIn size={16} />
            </button>
            
            <div className="h-32 w-1 relative flex items-center justify-center">
              <input 
                type="range" 
                min="2" 
                max="50" 
                step="0.1" 
                value={52 - zoomDistance} 
                onChange={(e) => setZoomDistance(52 - parseFloat(e.target.value))}
                className="absolute w-28 -rotate-90 cursor-pointer accent-lime-600 appearance-none bg-slate-200 h-1 rounded-full"
                style={{ transformOrigin: 'center' }}
              />
            </div>

            <button 
              onClick={() => setZoomDistance(prev => Math.min(50, prev + 5))}
              className="p-1.5 hover:bg-lime-100 rounded-full transition-colors text-slate-600 hover:text-lime-700"
              title="Zoom Out"
            >
              <ZoomOut size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Interaction Hint & Movement Controls */}
      <div className="absolute bottom-6 right-6 pointer-events-none flex flex-col items-end gap-6">
        {/* Movement Controls */}
        <div 
          className="pointer-events-auto bg-white/80 backdrop-blur-md p-3 rounded-3xl shadow-2xl border border-white/50 flex flex-col items-center gap-2"
        >
          <button 
            onPointerDown={() => setMovement(m => ({ ...m, forward: true }))}
            onPointerUp={() => setMovement(m => ({ ...m, forward: false }))}
            onPointerLeave={() => setMovement(m => ({ ...m, forward: false }))}
            className={`p-4 rounded-2xl transition-all ${movement.forward ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            title="Move Forward"
          >
            <ArrowUp size={24} />
          </button>
          <button 
            onPointerDown={() => setMovement(m => ({ ...m, backward: true }))}
            onPointerUp={() => setMovement(m => ({ ...m, backward: false }))}
            onPointerLeave={() => setMovement(m => ({ ...m, backward: false }))}
            className={`p-4 rounded-2xl transition-all ${movement.backward ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            title="Move Backward"
          >
            <ArrowDown size={24} />
          </button>
        </div>

        <div className="flex items-center gap-3 text-slate-400 bg-white/40 backdrop-blur-sm px-4 py-2 rounded-full border border-white/20">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest">
            <ZoomIn size={12} />
            Scroll to Zoom
          </div>
          <div className="w-px h-3 bg-slate-300" />
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest">
            <RotateCcw size={12} />
            W/S to Move
          </div>
        </div>
      </div>
    </div>
  );
}

