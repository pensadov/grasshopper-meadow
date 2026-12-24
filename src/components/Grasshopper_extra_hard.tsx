import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  getGrasshopperGeometries,
  getGrasshopperTextures,
  MORPH_PALETTES,
} from './grasshopperExtraHardAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';

interface GrasshopperModelProps {
  rightLegRef: React.RefObject<THREE.Group | null>;
  leftLegRef: React.RefObject<THREE.Group | null>;
  frontRightLegRef: React.RefObject<THREE.Group | null>;
  frontLeftLegRef: React.RefObject<THREE.Group | null>;
  antennaeRef: React.RefObject<THREE.Group | null>;
  legRotation: number;
  highlighted?: boolean;
  isFlying?: boolean;
  variant?: number;
  detail?: 'meadow' | 'closeup';
  paused?: boolean;
}

const extraHardMaterialCache = new Map<string, ReturnType<typeof createExtraHardMaterialSet>>();

function createExtraHardMaterialSet(
  tex: ReturnType<typeof getGrasshopperTextures>,
  pal: (typeof MORPH_PALETTES)[number],
  highlighted: boolean,
  isCloseup: boolean
) {
  const emColor = highlighted ? '#65a30d' : '#000000';
  const emInt = highlighted ? 0.22 : 0;
  const makeMat = (opts: THREE.MeshPhysicalMaterialParameters): THREE.Material => {
    const stdOpts: THREE.MeshStandardMaterialParameters = {};
    if (opts.color !== undefined) stdOpts.color = opts.color;
    if (opts.map !== undefined) stdOpts.map = opts.map;
    if (opts.roughness !== undefined) stdOpts.roughness = opts.roughness;
    if (opts.metalness !== undefined) stdOpts.metalness = opts.metalness;
    if (opts.transparent !== undefined) stdOpts.transparent = opts.transparent;
    if (opts.opacity !== undefined) stdOpts.opacity = opts.opacity;
    if (opts.side !== undefined) stdOpts.side = opts.side;
    if (opts.emissive !== undefined) stdOpts.emissive = opts.emissive;
    if (opts.emissiveIntensity !== undefined) stdOpts.emissiveIntensity = opts.emissiveIntensity;
    return new THREE.MeshStandardMaterial(stdOpts);
  };
  return {
    cranium: makeMat({
      map: tex.craniumMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.008,
      roughnessMap: tex.chitinRoughness,
      roughness: 0.44,
      metalness: 0.04,
      clearcoat: 0.42,
      clearcoatRoughness: 0.34,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    pronotum: makeMat({
      map: tex.pronotumMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.011,
      roughnessMap: tex.chitinRoughness,
      roughness: 0.4,
      metalness: 0.05,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    thoraxSternum: makeMat({
      color: pal.belly,
      bumpMap: tex.chitinBump,
      bumpScale: 0.006,
      roughness: 0.65,
      metalness: 0.02,
      clearcoat: 0.15,
      clearcoatRoughness: 0.5,
    }),
    abdomen: makeMat({
      map: tex.abdomenMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.009,
      roughnessMap: tex.chitinRoughness,
      roughness: 0.48,
      metalness: 0.04,
      clearcoat: 0.35,
      clearcoatRoughness: 0.38,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    eye: makeMat({
      map: tex.eyeMap,
      bumpMap: tex.eyeBump,
      bumpScale: 0.006,
      roughness: 0.14,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 0.9,
    }),
    ocellus: makeMat({
      color: '#c97a16',
      roughness: 0.08,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    }),
    tegmen: makeMat({
      map: tex.tegmenMap,
      bumpMap: tex.tegmenBump,
      bumpScale: 0.012,
      roughness: 0.42,
      metalness: 0.03,
      clearcoat: 0.28,
      clearcoatRoughness: 0.42,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    hindwing: makeMat({
      color: '#b8be89',
      roughness: 0.28,
      metalness: 0.02,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    }),
    hindFemur: makeMat({
      map: tex.femurMap,
      bumpMap: tex.femurBump,
      bumpScale: 0.016,
      roughness: 0.38,
      metalness: 0.04,
      clearcoat: 0.48,
      clearcoatRoughness: 0.32,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    hindTibia: makeMat({
      map: tex.tibiaMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.006,
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.45,
      clearcoatRoughness: 0.3,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    limb: makeMat({
      color: pal.femurTop,
      bumpMap: tex.chitinBump,
      bumpScale: 0.007,
      roughness: 0.46,
      metalness: 0.04,
      clearcoat: 0.38,
      clearcoatRoughness: 0.35,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    tarsus: makeMat({
      color: pal.tibiaBase,
      roughness: 0.5,
      metalness: 0.04,
      clearcoat: 0.3,
      clearcoatRoughness: 0.4,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    pulvillus: new THREE.MeshStandardMaterial({
      color: '#c9bd88',
      roughness: 0.85,
      metalness: 0.0,
    }),
    scleriteDark: makeMat({
      color: '#19160d',
      roughness: 0.24,
      metalness: 0.12,
      clearcoat: 0.78,
      clearcoatRoughness: 0.18,
    }),
    tympanum: makeMat({
      color: '#2e291d',
      roughness: 0.18,
      metalness: 0.2,
      clearcoat: 0.65,
      clearcoatRoughness: 0.15,
    }),
    mouthpart: makeMat({
      color: pal.dorsalCarina,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.5,
      clearcoatRoughness: 0.28,
    }),
  };
}

export const GrasshopperExtraHard: React.FC<GrasshopperModelProps> = React.memo(({
  rightLegRef,
  leftLegRef,
  frontRightLegRef,
  frontLeftLegRef,
  antennaeRef,
  legRotation,
  highlighted = false,
  isFlying = false,
  variant = 0,
  detail = 'meadow',
  paused = false,
}) => {
  const isCloseup = detail === 'closeup';
  const { gl } = useThree();
  const maxAnisotropy = useMemo(
    () => (IS_MOBILE_DEVICE ? 1 : Math.min(8, gl.capabilities.getMaxAnisotropy?.() || 4)),
    [gl]
  );

  const morphIdx =
    IS_MOBILE_DEVICE && !isCloseup
      ? ((variant % 2) + 2) % 2
      : ((variant % MORPH_PALETTES.length) + MORPH_PALETTES.length) % MORPH_PALETTES.length;
  const pal = MORPH_PALETTES[morphIdx];

  const geos = useMemo(() => getGrasshopperGeometries(detail), [detail]);
  const tex = useMemo(
    () => getGrasshopperTextures(morphIdx, maxAnisotropy, isCloseup),
    [morphIdx, maxAnisotropy, isCloseup]
  );

  const palpsRef = useRef<THREE.Group>(null);
  const mandiblesRef = useRef<THREE.Group>(null);
  const abdomenRef = useRef<THREE.Group>(null);
  const rightFemurPivotRef = useRef<THREE.Group>(null);
  const leftFemurPivotRef = useRef<THREE.Group>(null);
  const rightTibiaPivotRef = useRef<THREE.Group>(null);
  const leftTibiaPivotRef = useRef<THREE.Group>(null);
  const rightTarsusRef = useRef<THREE.Group>(null);
  const leftTarsusRef = useRef<THREE.Group>(null);
  const rightWingRef = useRef<THREE.Group>(null);
  const leftWingRef = useRef<THREE.Group>(null);
  const rightHindWingRef = useRef<THREE.Group>(null);
  const leftHindWingRef = useRef<THREE.Group>(null);
  const jumpBlendRef = useRef(0);
  const flyBlendRef = useRef(0);
  const phaseOffset = useMemo(() => (variant * 1.73) % (Math.PI * 2), [variant]);

  useEffect(() => {
    [rightWingRef, leftWingRef, rightHindWingRef, leftHindWingRef].forEach((r) => {
      if (r.current) r.current.rotation.order = 'YXZ';
    });
  }, []);

  // Shared cached PBR materials per morph + highlight + LOD state
  const materials = useMemo(() => {
    const cacheKey = `${morphIdx}:${highlighted ? 1 : 0}:${isCloseup ? 'c' : 'm'}`;
    let matSet = extraHardMaterialCache.get(cacheKey);
    if (!matSet) {
      matSet = createExtraHardMaterialSet(tex, pal, highlighted, isCloseup);
      extraHardMaterialCache.set(cacheKey, matSet);
    }
    return matSet;
  }, [morphIdx, highlighted, isCloseup, tex, pal]);

  // Organic respiratory, sensory, and jump-extension kinematics
  useFrame((state, delta) => {
    if (paused) return;
    const t = state.clock.getElapsedTime() + phaseOffset;

    // 1. Smoothly blend jump extension (0 = crouched/idle, 1 = airborne thrust)
    const targetJump = legRotation < -0.1 ? 1 : 0;
    jumpBlendRef.current = THREE.MathUtils.damp(jumpBlendRef.current, targetJump, 16, delta);
    const jb = jumpBlendRef.current;

    flyBlendRef.current = THREE.MathUtils.damp(flyBlendRef.current, isFlying ? 1 : 0, 14, delta);
    const fb = flyBlendRef.current;

    // Wing spread & rapid aerodynamic flutter during flight
    if (rightWingRef.current && leftWingRef.current && rightHindWingRef.current && leftHindWingRef.current) {
      const flap = Math.sin(state.clock.getElapsedTime() * 48 + phaseOffset) * 0.44 * fb;
      const tegmenFlap = flap * 0.65;
      rightWingRef.current.rotation.set(0.2 * fb + tegmenFlap, -0.74 * fb, 0);
      leftWingRef.current.rotation.set(0.2 * fb + tegmenFlap, 0.74 * fb, 0);
      rightHindWingRef.current.rotation.set(0.28 * fb + flap, -1.04 * fb, 0);
      leftHindWingRef.current.rotation.set(0.28 * fb + flap, 1.04 * fb, 0);
    }

    // 2. Realistic abdominal spiracular breathing pump (slow rhythmic dorsoventral heave)
    if (abdomenRef.current) {
      const breathWave = Math.sin(t * 2.6) * 0.5 + 0.5;
      const breathScaleY = 1 + breathWave * 0.032;
      const breathScaleX = 1 - breathWave * 0.012;
      abdomenRef.current.scale.set(breathScaleX, breathScaleY, 1);
      abdomenRef.current.rotation.x = Math.sin(t * 2.6) * 0.015 - jb * 0.06;
    }

    // 3. Palp & mandible micro-grooming / sensory probing
    if (palpsRef.current) {
      palpsRef.current.rotation.x = 0.08 + Math.sin(t * 7.2) * 0.07 + Math.sin(t * 13.1) * 0.03;
      palpsRef.current.rotation.z = Math.cos(t * 4.5) * 0.04;
    }
    if (mandiblesRef.current) {
      const chew = Math.max(0, Math.sin(t * 1.9)) * 0.05;
      mandiblesRef.current.rotation.x = chew;
    }

    // 4. Subtle independent antenna probing sweep
    if (antennaeRef.current) {
      antennaeRef.current.rotation.x = Math.sin(t * 2.1) * 0.05 - jb * 0.18 - fb * 0.12;
      antennaeRef.current.rotation.z = Math.cos(t * 1.6) * 0.03;
    }

    // 5. Realistic saltatorial hind-leg jump kick & knee extension (plus sleek tuck in flight)
    const femurPitch = jb * 0.42 + fb * 0.28;
    const tibiaPitch = 0.279 + jb * 1.08 + fb * 0.22;
    const tarsusPitch = -0.279 - jb * 0.85;

    if (rightFemurPivotRef.current) rightFemurPivotRef.current.rotation.x = femurPitch;
    if (leftFemurPivotRef.current) leftFemurPivotRef.current.rotation.x = femurPitch;
    if (rightTibiaPivotRef.current) rightTibiaPivotRef.current.rotation.x = tibiaPitch;
    if (leftTibiaPivotRef.current) leftTibiaPivotRef.current.rotation.x = tibiaPitch;
    if (rightTarsusRef.current) rightTarsusRef.current.rotation.x = tarsusPitch;
    if (leftTarsusRef.current) leftTarsusRef.current.rotation.x = tarsusPitch;
  });

  // Shared helper using merged geometries (1-3 draw calls instead of 8!)
  const renderTarsus = (scale = 1) => (
    <group scale={scale}>
      <mesh geometry={geos.tarsusSegments} material={materials.tarsus} />
      {isCloseup && <mesh geometry={geos.tarsusPulvilli} material={materials.pulvillus} />}
      {isCloseup && <mesh geometry={geos.tarsusClaws} material={materials.scleriteDark} />}
    </group>
  );

  // Shared Hind Leg builder (coxa -> femur -> lunate knee -> spined tibia -> tarsus)
  const renderHindLeg = (
    side: 1 | -1,
    legRef: React.RefObject<THREE.Group | null>,
    femurPivotRef: React.RefObject<THREE.Group | null>,
    tibiaPivotRef: React.RefObject<THREE.Group | null>,
    tarsusRef: React.RefObject<THREE.Group | null>
  ) => (
    <group ref={legRef} position={[side * 0.11, 0.21, -0.04]} rotation={[0, 0, side * 0.2]}>
      {isCloseup && (
        <mesh
          geometry={geos.unitSphereLow}
          material={materials.limb}
          position={[side * 0.005, 0, 0]}
          rotation={[0.2, 0, -side * 0.3]}
          scale={0.032}
        />
      )}

      {/* Femur pivot for dynamic jump extension */}
      <group ref={femurPivotRef}>
          {/* Hind Femur */}
          <mesh
            geometry={side === 1 ? geos.hindFemurRight : geos.hindFemurLeft}
            material={materials.hindFemur}
            position={[0, 0, 0]}
            rotation={[-1.016, 0, -side * 0.05]}
            castShadow
            receiveShadow={isCloseup}
          />

        {/* Knee Joint Group at exact distal tip of femur */}
        <group position={[side * 0.025, 0.263, -0.425]}>
          {isCloseup && (
            <>
              <mesh
                geometry={geos.unitSphereLow}
                material={materials.scleriteDark}
                scale={[0.024 * 0.85, 0.024 * 1.1, 0.024 * 1.15]}
              />
              <mesh
                geometry={geos.kneeTorus}
                material={materials.scleriteDark}
                position={[side * 0.015, 0, 0.004]}
                rotation={[0, Math.PI / 2, 0]}
              />
            </>
          )}

          {/* Hind Tibia articulated at the knee */}
          <group ref={tibiaPivotRef} position={[0, 0, 0]} rotation={[0.279, 0, side * 0.05]}>
            <mesh geometry={geos.hindTibia} material={materials.hindTibia} castShadow={isCloseup} receiveShadow={isCloseup} />

            {/* Merged tibial spines + apical spurs (closeup only) */}
            {isCloseup && (
              <mesh
                geometry={side === 1 ? geos.hindTibiaSpinesRight : geos.hindTibiaSpinesLeft}
                material={materials.scleriteDark}
              />
            )}

            {/* 3-Segmented Hind Tarsus resting level on ground */}
            <group position={[0, -0.49, 0]}>
              <group
                ref={tarsusRef}
                position={[0, -0.004, 0]}
                rotation={[-0.279, Math.PI + side * 0.18, 0]}
              >
                {renderTarsus(1.15)}
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );

  return (
    <group>
      {/* ===================== 1. SCULPTED HYPOGNATHOUS HEAD ===================== */}
      <group position={[0, 0.285, 0.385]} rotation={[0.24, 0, 0]}>
        <mesh geometry={geos.cranium} material={materials.cranium} castShadow={isCloseup} receiveShadow={isCloseup} />

        {isCloseup && (
          <>
            <mesh geometry={geos.unitSphereLow} material={materials.ocellus} position={[0, 0.06, 0.082]} scale={0.0075} />
            <mesh geometry={geos.unitSphereLow} material={materials.ocellus} position={[0.036, 0.088, 0.062]} scale={0.006} />
            <mesh geometry={geos.unitSphereLow} material={materials.ocellus} position={[-0.036, 0.088, 0.062]} scale={0.006} />
          </>
        )}

        {/* Almond-shaped Compound Eyes */}
        {!isCloseup && geos.meadowEyes ? (
          <mesh geometry={geos.meadowEyes} material={materials.eye} />
        ) : (
          <>
            <group position={[0.064, 0.062, 0.02]} rotation={[0.18, 0.24, -0.18]}>
              <mesh geometry={geos.eyeRight} material={materials.eye} />
            </group>
            <group position={[-0.064, 0.062, 0.02]} rotation={[0.18, -0.24, 0.18]}>
              <mesh geometry={geos.eyeLeft} material={materials.eye} />
            </group>
          </>
        )}

        {/* Antennal Sockets & Filiform Segmented Antennae */}
        <group ref={antennaeRef} position={[0, 0.1, 0.058]}>
          {!isCloseup && geos.meadowAntennae ? (
            <mesh geometry={geos.meadowAntennae} material={materials.scleriteDark} />
          ) : (
            <>
              <group position={[0.026, 0, 0]}>
                {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.01} />}
                <mesh geometry={geos.antennaRight} material={materials.scleriteDark} />
              </group>
              <group position={[-0.026, 0, 0]}>
                {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.01} />}
                <mesh geometry={geos.antennaLeft} material={materials.scleriteDark} />
              </group>
            </>
          )}
        </group>

        {isCloseup && (
          <group position={[0, -0.138, 0.048]}>
            <mesh geometry={geos.labrum} material={materials.mouthpart} position={[0, 0.012, 0.016]} />
            <group ref={mandiblesRef} position={[0, -0.005, 0.005]}>
              <mesh geometry={geos.mandibleRight} material={materials.scleriteDark} position={[0.02, 0, 0]} />
              <mesh geometry={geos.mandibleLeft} material={materials.scleriteDark} position={[-0.02, 0, 0]} />
            </group>
            <group ref={palpsRef} position={[0, -0.014, 0.012]}>
              <group position={[0.032, 0, 0]} rotation={[0.35, 0.25, 0.15]}>
                <mesh geometry={geos.palpSegment} material={materials.mouthpart} position={[0, -0.012, 0]} />
                <mesh
                  geometry={geos.palpSegment}
                  material={materials.mouthpart}
                  position={[0.003, -0.032, 0.01]}
                  rotation={[0.6, 0, -0.1]}
                  scale={[0.85, 0.9, 0.85]}
                />
              </group>
              <group position={[-0.032, 0, 0]} rotation={[0.35, -0.25, -0.15]}>
                <mesh geometry={geos.palpSegment} material={materials.mouthpart} position={[0, -0.012, 0]} />
                <mesh
                  geometry={geos.palpSegment}
                  material={materials.mouthpart}
                  position={[-0.003, -0.032, 0.01]}
                  rotation={[0.6, 0, 0.1]}
                  scale={[0.85, 0.9, 0.85]}
                />
              </group>
              <mesh
                geometry={geos.palpSegment}
                material={materials.mouthpart}
                position={[0.012, -0.015, 0.008]}
                rotation={[0.5, 0, 0]}
                scale={0.7}
              />
              <mesh
                geometry={geos.palpSegment}
                material={materials.mouthpart}
                position={[-0.012, -0.015, 0.008]}
                rotation={[0.5, 0, 0]}
                scale={0.7}
              />
            </group>
          </group>
        )}
      </group>

      {/* ===================== 2. SCULPTED PRONOTUM SADDLE & THORAX ===================== */}
      <group position={[0, 0.275, 0.165]}>
        <mesh geometry={geos.pronotum} material={materials.pronotum} castShadow receiveShadow={isCloseup} />
        {isCloseup && <mesh geometry={geos.thoraxSternum} material={materials.thoraxSternum} receiveShadow />}

        {isCloseup && (
          <>
            <mesh
              geometry={geos.tympanumCyl}
              material={materials.tympanum}
              position={[0.094, -0.01, -0.175]}
              rotation={[0, 0.25, Math.PI / 2]}
            />
            <mesh
              geometry={geos.tympanumCyl}
              material={materials.tympanum}
              position={[-0.094, -0.01, -0.175]}
              rotation={[0, -0.25, Math.PI / 2]}
            />
          </>
        )}
      </group>

      {/* ===================== 3. TELESCOPING SEGMENTED ABDOMEN ===================== */}
      <group ref={abdomenRef} position={[0, 0.245, -0.02]}>
        <mesh geometry={geos.abdomen} material={materials.abdomen} castShadow receiveShadow={isCloseup} />

        {isCloseup && (
          <group position={[0, 0.016, -0.775]}>
            <mesh
              geometry={geos.claw}
              material={materials.scleriteDark}
              position={[0.014, 0.008, -0.006]}
              rotation={[-2.2, 0.3, 0]}
              scale={1.35}
            />
            <mesh
              geometry={geos.claw}
              material={materials.scleriteDark}
              position={[-0.014, 0.008, -0.006]}
              rotation={[-2.2, -0.3, 0]}
              scale={1.35}
            />
          </group>
        )}
      </group>

      {/* ===================== 4. VEINED CAMBERED TEGMINA & HINDWINGS ===================== */}
      <group position={[0, 0.345, 0.02]}>
        {!isCloseup && !isFlying && geos.meadowTegmina ? (
          <mesh geometry={geos.meadowTegmina} material={materials.tegmen} />
        ) : (
          <>
            <group ref={rightWingRef}>
              <mesh geometry={geos.tegmenRight} material={materials.tegmen} castShadow={isCloseup} receiveShadow={isCloseup} />
            </group>
            <group ref={leftWingRef}>
              <mesh geometry={geos.tegmenLeft} material={materials.tegmen} castShadow={isCloseup} receiveShadow={isCloseup} />
            </group>
          </>
        )}
        {(isCloseup || isFlying) && (
          <>
            <group ref={rightHindWingRef}>
              <mesh geometry={geos.hindwingRight} material={materials.hindwing} />
            </group>
            <group ref={leftHindWingRef}>
              <mesh geometry={geos.hindwingLeft} material={materials.hindwing} />
            </group>
          </>
        )}
      </group>

      {/* ===================== 5. SALTATORIAL HOPPING HIND LEGS ===================== */}
      {renderHindLeg(1, rightLegRef, rightFemurPivotRef, rightTibiaPivotRef, rightTarsusRef)}
      {renderHindLeg(-1, leftLegRef, leftFemurPivotRef, leftTibiaPivotRef, leftTarsusRef)}

      {/* ===================== 6. ARTICULATED MID LEGS (GROUNDED) ===================== */}
      {!isCloseup && geos.meadowMidLegs ? (
        <mesh geometry={geos.meadowMidLegs} material={materials.limb} />
      ) : (
        [1, -1].map((side) => (
          <group key={side} position={[side * 0.095, 0.17, 0.09]}>
            {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.limb} scale={0.02} />}
            <mesh
              geometry={side === 1 ? geos.midFemurRight : geos.midFemurLeft}
              material={materials.limb}
              receiveShadow
            />
            <group position={[side * 0.105, 0.045, 0.028]}>
              {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.014} />}
              <mesh
                geometry={side === 1 ? geos.midTibiaRight : geos.midTibiaLeft}
                material={materials.tarsus}
                receiveShadow
              />
              <group position={[side * 0.062, -0.202, -0.05]} rotation={[0, side * 0.55, 0]}>
                {renderTarsus(0.72)}
              </group>
            </group>
          </group>
        ))
      )}

      {/* ===================== 7. ARTICULATED FORE LEGS (GROUNDED) ===================== */}
      {[
        { side: 1 as const, ref: frontRightLegRef, ry: 0.2 },
        { side: -1 as const, ref: frontLeftLegRef, ry: -0.2 },
      ].map(({ side, ref, ry }) => (
        <group
          key={side}
          ref={ref}
          position={[side * 0.085, 0.18, 0.25]}
          rotation={[0.4, ry, 0]}
        >
          {!isCloseup && geos.meadowForeLegRight && geos.meadowForeLegLeft ? (
            <mesh
              geometry={side === 1 ? geos.meadowForeLegRight : geos.meadowForeLegLeft}
              material={materials.limb}
            />
          ) : (
            <>
              {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.limb} scale={0.018} />}
              <mesh
                geometry={side === 1 ? geos.foreFemurRight : geos.foreFemurLeft}
                material={materials.limb}
                receiveShadow
              />
              <group position={[side * 0.025, -0.005, 0.13]}>
                {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.013} />}
                <mesh
                  geometry={side === 1 ? geos.foreTibiaRight : geos.foreTibiaLeft}
                  material={materials.tarsus}
                  receiveShadow
                />
                <group position={[0, -0.096, 0.098]} rotation={[-0.4, side * 0.15, 0]}>
                  {renderTarsus(0.65)}
                </group>
              </group>
            </>
          )}
        </group>
      ))}
    </group>
  );
});
