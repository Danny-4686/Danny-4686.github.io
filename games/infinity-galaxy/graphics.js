export const PRESETS = {
  low: {
    resolution: 0.75,
    density: 0.55,
    particles: 0.35,
    shadows: false,
    reflections: 0.35,
    atmosphere: false,
    bloom: false,
  },
  medium: {
    resolution: 1,
    density: 0.8,
    particles: 0.65,
    shadows: false,
    reflections: 0.55,
    atmosphere: true,
    bloom: true,
  },
  high: {
    resolution: 1.5,
    density: 1,
    particles: 1,
    shadows: true,
    reflections: 0.65,
    atmosphere: true,
    bloom: true,
  },
  ultra: {
    resolution: 2,
    density: 1,
    particles: 1,
    shadows: true,
    reflections: 0.75,
    atmosphere: true,
    bloom: true,
  },
};
export function graphicsPreset(name) {
  return { ...(PRESETS[name] || PRESETS.high) };
}
export function customGraphics(value) {
  const result = graphicsPreset("high");
  for (const [key, min, max] of [
    ["resolution", 0.5, 2],
    ["density", 0.25, 1],
    ["particles", 0, 1],
    ["reflections", 0, 1],
  ])
    if (Number.isFinite(value?.[key]))
      result[key] = Math.max(min, Math.min(max, value[key]));
  for (const key of ["shadows", "atmosphere", "bloom"])
    if (typeof value?.[key] === "boolean") result[key] = value[key];
  return result;
}
