export type TimeOfDay = 'morning' | 'afternoon' | 'golden' | 'dusk';

export interface TimeOfDayPreset {
  id: TimeOfDay;
  label: string;
  sunOffset: [number, number, number];
  sunDirection: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  basicSunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  basicHemiIntensity: number;
  fogColor: string;
  backgroundColor: string;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  skyBelowHorizon: string;
  skySunHaze: string;
  skySunDisc: string;
  cloudLit: string;
  cloudShadow: string;
  cloudMeshTint: string;
  starsAlpha: number;
  pollenColor: string;
  pollenSize: number;
  pollenGlow: number;
}

export const TIME_OF_DAY_ORDER: TimeOfDay[] = ['morning', 'afternoon', 'golden', 'dusk'];

export const TIME_OF_DAY_PRESETS: Record<TimeOfDay, TimeOfDayPreset> = {
  morning: {
    id: 'morning',
    label: 'Morning',
    sunOffset: [42, 22, -24],
    sunDirection: [42, 18, -24],
    sunColor: '#fff6e0',
    sunIntensity: 1.95,
    basicSunIntensity: 1.3,
    hemiSky: '#d8f1ff',
    hemiGround: '#6f9c3e',
    hemiIntensity: 1.12,
    basicHemiIntensity: 0.62,
    fogColor: '#d9ecfa',
    backgroundColor: '#d9ecfa',
    skyZenith: '#2c70c7',
    skyMid: '#70b3f2',
    skyHorizon: '#e5f2fb',
    skyBelowHorizon: '#cfe4f2',
    skySunHaze: '#ffe4b8',
    skySunDisc: '#fffaf0',
    cloudLit: '#fffaf2',
    cloudShadow: '#bfd6eb',
    cloudMeshTint: '#fff9f2',
    starsAlpha: 0,
    pollenColor: '#fffbe0',
    pollenSize: 1.0,
    pollenGlow: 0.62,
  },
  afternoon: {
    id: 'afternoon',
    label: 'Afternoon',
    sunOffset: [34, 32, 20],
    sunDirection: [32, 22, 18],
    sunColor: '#fffbeb',
    sunIntensity: 2.1,
    basicSunIntensity: 1.35,
    hemiSky: '#e0f2fe',
    hemiGround: '#769e38',
    hemiIntensity: 1.15,
    basicHemiIntensity: 0.6,
    fogColor: '#cfe6fb',
    backgroundColor: '#cfe6fb',
    skyZenith: '#2973d4',
    skyMid: '#63b0f2',
    skyHorizon: '#cfe8fc',
    skyBelowHorizon: '#bfdcf2',
    skySunHaze: '#ffd89e',
    skySunDisc: '#fff8e6',
    cloudLit: '#f9fcff',
    cloudShadow: '#bad6f2',
    cloudMeshTint: '#ffffff',
    starsAlpha: 0,
    pollenColor: '#fffce8',
    pollenSize: 0.95,
    pollenGlow: 0.55,
  },
  golden: {
    id: 'golden',
    label: 'Golden',
    sunOffset: [-48, 12, -32],
    sunDirection: [-52, 9.5, -34],
    sunColor: '#ffbd73',
    sunIntensity: 2.35,
    basicSunIntensity: 1.45,
    hemiSky: '#ffd9b0',
    hemiGround: '#6b6f2f',
    hemiIntensity: 0.96,
    basicHemiIntensity: 0.54,
    fogColor: '#f3c394',
    backgroundColor: '#f3c394',
    skyZenith: '#2c4c8a',
    skyMid: '#8a76a6',
    skyHorizon: '#ffbe82',
    skyBelowHorizon: '#e6a577',
    skySunHaze: '#ff8a3d',
    skySunDisc: '#ffe8b8',
    cloudLit: '#ffd8ad',
    cloudShadow: '#93779c',
    cloudMeshTint: '#ffd9b3',
    starsAlpha: 0.08,
    pollenColor: '#ffe08a',
    pollenSize: 1.2,
    pollenGlow: 0.85,
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    sunOffset: [-52, 6, -36],
    sunDirection: [-56, 3.2, -38],
    sunColor: '#e8a28c',
    sunIntensity: 1.05,
    basicSunIntensity: 0.78,
    hemiSky: '#7d92c4',
    hemiGround: '#2f4526',
    hemiIntensity: 0.82,
    basicHemiIntensity: 0.48,
    fogColor: '#5c5a7c',
    backgroundColor: '#3d4568',
    skyZenith: '#101d3b',
    skyMid: '#2a3f6e',
    skyHorizon: '#8f6989',
    skyBelowHorizon: '#4f4869',
    skySunHaze: '#db7a6c',
    skySunDisc: '#ffc39e',
    cloudLit: '#cca4b8',
    cloudShadow: '#425078',
    cloudMeshTint: '#baa1b8',
    starsAlpha: 0.85,
    pollenColor: '#ffe97d',
    pollenSize: 1.45,
    pollenGlow: 1.0,
  },
};
