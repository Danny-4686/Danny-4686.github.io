export const UPGRADES = [
  {
    slot: 10,
    name: "Vector drive",
    detail: "+9 m/s cruise speed",
    base: 80,
    scaling: 1.65,
    max: 8,
  },
  {
    slot: 11,
    name: "Fuel cells",
    detail: "+30 fuel capacity",
    base: 65,
    scaling: 1.6,
    max: 8,
  },
  {
    slot: 12,
    name: "Mining array",
    detail: "+8 damage per pulse",
    base: 95,
    scaling: 1.7,
    max: 8,
  },
];
export const price = (u, level) => Math.ceil(u.base * u.scaling ** level);
export const capacity = (s) => 100 + s[11] * 30;
export const format = (n) =>
  new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
export const ROCK_COUNT = 700;
export function field() {
  const a = new Float64Array(ROCK_COUNT * 8);
  let seed = 4686;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < ROCK_COUNT; i++) {
    const b = i * 8,
      angle = random() * Math.PI * 2,
      radius = 170 + random() * 1550,
      size = 2 + random() ** 2 * 10;
    a.set(
      [
        Math.cos(angle) * radius,
        (random() - 0.5) * 380,
        Math.sin(angle) * radius - 350,
        size,
        45 + size * 5,
        Math.round(size * 5) * (i % 9 === 0 ? 3 : 1),
        0,
        45 + size * 5,
      ],
      b,
    );
  }
  // A readable first mining target directly ahead of the launch corridor.
  a.set([0, 0, -85, 10, 65, 60, 0, 65], 0);
  a.set([0, 0, -145, 8, 55, 60, 0, 55], 8);
  a.set([0, 0, -205, 8, 55, 60, 0, 55], 16);
  return a;
}
