import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  getUltraHardGeometries,
  getUltraHardTextures,
} from './grasshopperUltraHardAssets';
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

const ultraHardMaterialCache = new Map<string, ReturnType<typeof createUltraHardMaterialSet>>();

function createUltraHardMaterialSet(
  tex: ReturnType<typeof getUltraHardTextures>,
  highlighted: boolean,
  isCloseup: boolean
) {
  const emColor = highlighted ? '#d97706' : '#000000';
  const emInt = highlighted ? 0.2 : 0;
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
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    pronotum: makeMat({
      map: tex.pronotumMap,
      bumpMap: tex.pronotumBump,
      bumpScale: 0.015,
      roughnessMap: tex.chitinRoughness,
      roughness: 0.38,
      metalness: 0.06,
      clearcoat: 0.58,
      clearcoatRoughness: 0.26,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    pleura: makeMat({
      map: tex.pleuraMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.01,
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    thoraxSternum: makeMat({
      color: '#9c5b22',
      bumpMap: tex.chitinBump,
      bumpScale: 0.007,
      roughness: 0.62,
      metalness: 0.02,
      clearcoat: 0.2,
    }),
    abdomen: makeMat({
      map: tex.abdomenMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.01,
      roughnessMap: tex.chitinRoughness,
      roughness: 0.44,
      metalness: 0.05,
      clearcoat: 0.48,
      clearcoatRoughness: 0.32,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    eye: makeMat({
      map: tex.eyeMap,
      bumpMap: tex.eyeBump,
      bumpScale: 0.007,
      roughness: 0.12,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.92,
    }),
    ocellus: makeMat({
      color: '#d97706',
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    }),
    tegmen: makeMat({
      map: tex.tegmenMap,
      bumpMap: tex.tegmenBump,
      bumpScale: 0.018,
      roughness: 0.38,
      metalness: 0.04,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
      side: THREE.DoubleSide,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    hindFemur: makeMat({
      map: tex.femurMap,
      bumpMap: tex.femurBump,
      bumpScale: 0.018,
      roughness: 0.36,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    hindTibia: makeMat({
      map: tex.tibiaMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.006,
      roughness: 0.38,
      metalness: 0.05,
      clearcoat: 0.52,
      clearcoatRoughness: 0.26,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    limb: makeMat({
      map: tex.limbMap,
      bumpMap: tex.chitinBump,
      bumpScale: 0.008,
      roughness: 0.4,
      metalness: 0.05,
      clearcoat: 0.48,
      clearcoatRoughness: 0.3,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    antenna: makeMat({
      map: tex.antennaMap,
      roughness: 0.35,
      metalness: 0.06,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
    }),
    tarsus: makeMat({
      color: '#c98830',
      roughness: 0.44,
      metalness: 0.05,
      clearcoat: 0.4,
      emissive: emColor,
      emissiveIntensity: emInt,
    }),
    pulvillus: new THREE.MeshStandardMaterial({
      color: '#d9c698',
      roughness: 0.85,
    }),
    ovipositorBase: makeMat({
      color: '#d4be8e',
      roughness: 0.36,
      metalness: 0.05,
      clearcoat: 0.5,
    }),
    scleriteDark: makeMat({
      color: '#14100c',
      roughness: 0.2,
      metalness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughness: 0.15,
    }),
    spineOchre: makeMat({
      color: '#b87624',
      roughness: 0.32,
      metalness: 0.08,
      clearcoat: 0.65,
    }),
    mouthpart: makeMat({
      color: '#8a521b',
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.52,
    }),
  };
}

export const GrasshopperUltraHard: React.FC<GrasshopperModelProps> = React.memo(({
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

  const effectiveVariant = IS_MOBILE_DEVICE && !isCloseup ? ((variant % 2) + 2) % 2 : variant;
  const geos = useMemo(() => getUltraHardGeometries(detail), [detail]);
  const tex = useMemo(
    () => getUltraHardTextures(effectiveVariant, maxAnisotropy, isCloseup),
    [effectiveVariant, maxAnisotropy, isCloseup]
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
  const jumpBlendRef = useRef(0);
  const flyBlendRef = useRef(0);
  const phaseOffset = useMemo(() => (variant * 2.13) % (Math.PI * 2), [variant]);

  useEffect(() => {
    [rightWingRef, leftWingRef].forEach((r) => {
      if (r.current) r.current.rotation.order = 'YXZ';
    });
  }, []);

  const vIdx = ((effectiveVariant % 3) + 3) % 3;
  const materials = useMemo(() => {
    const cacheKey = `${vIdx}:${highlighted ? 1 : 0}:${isCloseup ? 'c' : 'm'}`;
    let matSet = ultraHardMaterialCache.get(cacheKey);
    if (!matSet) {
      matSet = createUltraHardMaterialSet(tex, highlighted, isCloseup);
      ultraHardMaterialCache.set(cacheKey, matSet);
    }
    return matSet;
  }, [vIdx, highlighted, isCloseup, tex]);

  useFrame((state, delta) => {
    if (paused) return;
    const t = state.clock.getElapsedTime() + phaseOffset;

    const targetJump = legRotation < -0.1 ? 1 : 0;
    jumpBlendRef.current = THREE.MathUtils.damp(jumpBlendRef.current, targetJump, 15, delta);
    const jb = jumpBlendRef.current;

    flyBlendRef.current = THREE.MathUtils.damp(flyBlendRef.current, isFlying ? 1 : 0, 14, delta);
    const fb = flyBlendRef.current;

    if (rightWingRef.current && leftWingRef.current) {
      const flap = Math.sin(state.clock.getElapsedTime() * 44 + phaseOffset) * 0.36 * fb;
      rightWingRef.current.rotation.set(0.24 * fb + flap, -0.58 * fb, 0);
      leftWingRef.current.rotation.set(0.24 * fb + flap, 0.58 * fb, 0);
    }

    // Rhythmic spiracular breathing pump in the stout lubber abdomen
    if (abdomenRef.current) {
      const breath = Math.sin(t * 2.2) * 0.5 + 0.5;
      abdomenRef.current.scale.set(1 - breath * 0.01, 1 + breath * 0.028, 1);
      abdomenRef.current.rotation.x = Math.sin(t * 2.2) * 0.012 - jb * 0.05;
    }

    // Sensory palp probing & mandible micro-motion
    if (palpsRef.current) {
      palpsRef.current.rotation.x = 0.06 + Math.sin(t * 6.5) * 0.07;
      palpsRef.current.rotation.z = Math.cos(t * 4.1) * 0.04;
    }
    if (mandiblesRef.current) {
      mandiblesRef.current.rotation.x = Math.max(0, Math.sin(t * 1.7)) * 0.045;
    }

    // Banded antennae subtle sweep
    if (antennaeRef.current) {
      antennaeRef.current.rotation.x = Math.sin(t * 1.9) * 0.045 - jb * 0.16 - fb * 0.1;
      antennaeRef.current.rotation.z = Math.cos(t * 1.4) * 0.03;
    }

    // Saltatorial hind-leg jump kick & knee extension
    const femurPitch = jb * 0.42 + fb * 0.25;
    const tibiaPitch = 0.183 + jb * 1.15 + fb * 0.2;
    const tarsusPitch = -0.183 - jb * 0.9;

    if (rightFemurPivotRef.current) rightFemurPivotRef.current.rotation.x = femurPitch;
    if (leftFemurPivotRef.current) leftFemurPivotRef.current.rotation.x = femurPitch;
    if (rightTibiaPivotRef.current) rightTibiaPivotRef.current.rotation.x = tibiaPitch;
    if (leftTibiaPivotRef.current) leftTibiaPivotRef.current.rotation.x = tibiaPitch;
    if (rightTarsusRef.current) rightTarsusRef.current.rotation.x = tarsusPitch;
    if (leftTarsusRef.current) leftTarsusRef.current.rotation.x = tarsusPitch;
  });

  const renderTarsus = (scale = 1) => (
    <group scale={scale}>
      <mesh geometry={geos.tarsusSegments} material={materials.tarsus} />
      {isCloseup && <mesh geometry={geos.tarsusPulvilli} material={materials.pulvillus} />}
      {isCloseup && <mesh geometry={geos.tarsusDarkParts} material={materials.scleriteDark} />}
    </group>
  );

  const renderHindLeg = (
    side: 1 | -1,
    legRef: React.RefObject<THREE.Group | null>,
    femurPivotRef: React.RefObject<THREE.Group | null>,
    tibiaPivotRef: React.RefObject<THREE.Group | null>,
    tarsusRef: React.RefObject<THREE.Group | null>
  ) => (
    <group ref={legRef} position={[side * 0.115, 0.21, -0.05]} rotation={[0, 0, side * 0.2]}>
      {isCloseup && (
        <mesh geometry={geos.unitSphereLow} material={materials.limb} position={[side * 0.006, 0, 0]} scale={0.036} />
      )}

      <group ref={femurPivotRef}>
        <group rotation={[0, -side * 0.38, 0]}>
          <mesh
            geometry={side === 1 ? geos.hindFemurRight : geos.hindFemurLeft}
            material={materials.hindFemur}
            rotation={[-0.963, 0, 0]}
            castShadow
            receiveShadow={isCloseup}
          />
        </group>

        {/* High Elevated Glossy Jet-Black Knee Joint */}
        <group position={[side * 0.172, 0.322, -0.43]}>
          {isCloseup && (
            <>
              <mesh
                geometry={geos.unitSphereLow}
                material={materials.scleriteDark}
                scale={[0.028 * 0.9, 0.028 * 1.15, 0.028 * 1.2]}
              />
              <mesh
                geometry={geos.kneeTorus}
                material={materials.scleriteDark}
                position={[side * 0.017, 0, 0.004]}
                rotation={[0, Math.PI / 2, 0]}
              />
              <mesh
                geometry={geos.unitSphereLow}
                material={materials.ovipositorBase}
                position={[side * 0.022, -0.006, -0.004]}
                scale={0.007}
              />
            </>
          )}

          {/* Almost-vertical Hind Tibia dropping from high knee to ground */}
          <group ref={tibiaPivotRef} rotation={[0.183, 0, -side * 0.143]}>
            <mesh geometry={geos.hindTibia} material={materials.hindTibia} castShadow={isCloseup} receiveShadow={isCloseup} />

            {/* Ochre & dark tibial spines + apical calcars (closeup only) */}
            {isCloseup && (
              <>
                <mesh
                  geometry={side === 1 ? geos.hindTibiaSpinesDarkRight : geos.hindTibiaSpinesDarkLeft}
                  material={materials.scleriteDark}
                />
                <mesh
                  geometry={side === 1 ? geos.hindTibiaSpinesOchreRight : geos.hindTibiaSpinesOchreLeft}
                  material={materials.spineOchre}
                />
              </>
            )}

            {/* Grounded Hind Tarsus */}
            <group position={[0, -0.555, 0]}>
              <group
                ref={tarsusRef}
                position={[0, -0.004, 0]}
                rotation={[-0.183, Math.PI + side * 0.25, side * 0.143]}
              >
                {renderTarsus(1.2)}
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );

  return (
    <group>
      {/* ===================== 1. BROAD LUBBER HEAD & ANNULATED ANTENNAE ===================== */}
      <group position={[0, 0.295, 0.405]} rotation={[0.22, 0, 0]}>
        <mesh geometry={geos.cranium} material={materials.cranium} castShadow={isCloseup} receiveShadow={isCloseup} />

        {isCloseup && (
          <>
            <mesh geometry={geos.unitSphereLow} material={materials.ocellus} position={[0, 0.062, 0.092]} scale={0.008} />
            <mesh geometry={geos.unitSphereLow} material={materials.ocellus} position={[0.038, 0.09, 0.072]} scale={0.0065} />
            <mesh geometry={geos.unitSphereLow} material={materials.ocellus} position={[-0.038, 0.09, 0.072]} scale={0.0065} />
          </>
        )}

        {/* Deep Mahogany-Reddish Compound Eyes */}
        {!isCloseup && geos.meadowEyes ? (
          <mesh geometry={geos.meadowEyes} material={materials.eye} />
        ) : (
          <>
            <group position={[0.072, 0.064, 0.025]} rotation={[0.16, 0.25, -0.18]}>
              <mesh geometry={geos.eyeRight} material={materials.eye} />
            </group>
            <group position={[-0.072, 0.064, 0.025]} rotation={[0.16, -0.25, 0.18]}>
              <mesh geometry={geos.eyeLeft} material={materials.eye} />
            </group>
          </>
        )}

        {/* Black-and-Ochre Banded (Annulated) Antennae */}
        <group ref={antennaeRef} position={[0, 0.105, 0.062]}>
          {!isCloseup && geos.meadowAntennae ? (
            <mesh geometry={geos.meadowAntennae} material={materials.antenna} />
          ) : (
            <>
              <group position={[0.028, 0, 0]}>
                {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.011} />}
                <mesh geometry={geos.antennaRight} material={materials.antenna} />
              </group>
              <group position={[-0.028, 0, 0]}>
                {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.011} />}
                <mesh geometry={geos.antennaLeft} material={materials.antenna} />
              </group>
            </>
          )}
        </group>

        {isCloseup && (
          <group position={[0, -0.142, 0.052]}>
            <mesh geometry={geos.labrum} material={materials.mouthpart} position={[0, 0.014, 0.018]} />
            <group ref={mandiblesRef} position={[0, -0.004, 0.006]}>
              <mesh geometry={geos.mandibleRight} material={materials.scleriteDark} position={[0.022, 0, 0]} />
              <mesh geometry={geos.mandibleLeft} material={materials.scleriteDark} position={[-0.022, 0, 0]} />
            </group>
            <group ref={palpsRef} position={[0, -0.01, 0.014]}>
              <mesh geometry={geos.palpRight} material={materials.antenna} position={[0.032, 0, 0]} />
              <mesh geometry={geos.palpLeft} material={materials.antenna} position={[-0.032, 0, 0]} />
            </group>
          </group>
        )}
      </group>

      {/* ===================== 2. ROMALEA TRAPEZOIDAL PRONOTUM & PLEURA ===================== */}
      <group position={[0, 0.28, 0.17]}>
        <mesh geometry={geos.pronotum} material={materials.pronotum} castShadow receiveShadow={isCloseup} />
        {!isCloseup && geos.meadowPleura ? (
          <mesh geometry={geos.meadowPleura} material={materials.pleura} />
        ) : (
          <>
            <mesh geometry={geos.pleuraRight} material={materials.pleura} castShadow={isCloseup} receiveShadow />
            <mesh geometry={geos.pleuraLeft} material={materials.pleura} castShadow={isCloseup} receiveShadow />
          </>
        )}
        {isCloseup && <mesh geometry={geos.thoraxSternum} material={materials.thoraxSternum} receiveShadow />}
      </group>

      {/* ===================== 3. STOUT SEGMENTED ABDOMEN & OVIPOSITOR VALVES ===================== */}
      <group ref={abdomenRef} position={[0, 0.245, -0.02]}>
        <mesh geometry={geos.abdomen} material={materials.abdomen} castShadow receiveShadow={isCloseup} />

        {isCloseup && (
          <group position={[0, 0.022, -0.84]}>
            <mesh geometry={geos.ovipositorUpper} material={materials.ovipositorBase} position={[0.012, 0.01, 0]} />
            <mesh geometry={geos.ovipositorUpper} material={materials.ovipositorBase} position={[-0.012, 0.01, 0]} />
            <mesh geometry={geos.ovipositorLower} material={materials.scleriteDark} position={[0.012, -0.012, 0]} />
            <mesh geometry={geos.ovipositorLower} material={materials.scleriteDark} position={[-0.012, -0.012, 0]} />
            <mesh
              geometry={geos.claw}
              material={materials.ovipositorBase}
              position={[0.022, 0.005, -0.005]}
              rotation={[-2.1, 0.35, 0]}
              scale={1.3}
            />
            <mesh
              geometry={geos.claw}
              material={materials.ovipositorBase}
              position={[-0.022, 0.005, -0.005]}
              rotation={[-2.1, -0.35, 0]}
              scale={1.3}
            />
          </group>
        )}
      </group>

      {/* ===================== 4. BRACHYPTEROUS CRIMSON & BLACK-RETICULATED TEGMINA ===================== */}
      <group position={[0, 0.355, 0.02]}>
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
      </group>

      {/* ===================== 5. SALTATORIAL HIGH-KNEE HIND LEGS ===================== */}
      {renderHindLeg(1, rightLegRef, rightFemurPivotRef, rightTibiaPivotRef, rightTarsusRef)}
      {renderHindLeg(-1, leftLegRef, leftFemurPivotRef, leftTibiaPivotRef, leftTarsusRef)}

      {/* ===================== 6. SPLAYED MID LEGS (GROUNDED) ===================== */}
      {!isCloseup && geos.meadowMidLegs ? (
        <mesh geometry={geos.meadowMidLegs} material={materials.limb} />
      ) : (
        [1, -1].map((side) => (
          <group key={side} position={[side * 0.105, 0.175, 0.06]}>
            {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.limb} scale={0.024} />}
            <mesh
              geometry={side === 1 ? geos.midFemurRight : geos.midFemurLeft}
              material={materials.limb}
              receiveShadow
            />
            <group position={[side * 0.145, 0.035, -0.02]}>
              {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.016} />}
              <mesh
                geometry={side === 1 ? geos.midTibiaRight : geos.midTibiaLeft}
                material={materials.limb}
                receiveShadow
              />
              <group position={[side * 0.075, -0.195, -0.04]} rotation={[0, side * 0.72, 0]}>
                {renderTarsus(0.8)}
              </group>
            </group>
          </group>
        ))
      )}

      {/* ===================== 7. FORE LEGS (GROUNDED) ===================== */}
      {[
        { side: 1 as const, ref: frontRightLegRef, ry: 0.2 },
        { side: -1 as const, ref: frontLeftLegRef, ry: -0.2 },
      ].map(({ side, ref, ry }) => (
        <group
          key={side}
          ref={ref}
          position={[side * 0.09, 0.19, 0.25]}
          rotation={[0.4, ry, 0]}
        >
          {!isCloseup && geos.meadowForeLegRight && geos.meadowForeLegLeft ? (
            <mesh
              geometry={side === 1 ? geos.meadowForeLegRight : geos.meadowForeLegLeft}
              material={materials.limb}
            />
          ) : (
            <>
              {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.limb} scale={0.022} />}
              <mesh
                geometry={side === 1 ? geos.foreFemurRight : geos.foreFemurLeft}
                material={materials.limb}
                receiveShadow
              />
              <group position={[side * 0.048, -0.005, 0.135]}>
                {isCloseup && <mesh geometry={geos.unitSphereLow} material={materials.scleriteDark} scale={0.015} />}
                <mesh
                  geometry={side === 1 ? geos.foreTibiaRight : geos.foreTibiaLeft}
                  material={materials.limb}
                  receiveShadow
                />
                <group position={[side * -0.008, -0.102, 0.105]} rotation={[-0.4, side * 0.15, 0]}>
                  {renderTarsus(0.75)}
                </group>
              </group>
            </>
          )}
        </group>
      ))}
    </group>
  );
});
