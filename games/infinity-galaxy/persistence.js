const KEY = "cloudlab:infinity-galaxy:v1";
export function fresh() {
  return [0, 0, 45, 0, 0, 0, 100, 100, 100, 0, 0, 0, 0, 0];
}
export function load(storage = localStorage) {
  try {
    const data = JSON.parse(storage.getItem(KEY));
    if (
      data?.version !== 1 ||
      !Array.isArray(data.state) ||
      data.state.length !== 14 ||
      !data.state.every(Number.isFinite)
    )
      return fresh();
    const s = data.state;
    if (
      s.slice(10, 13).some((n) => n < 0 || n > 8 || !Number.isInteger(n)) ||
      s[9] < 0 ||
      s[9] > 1e15 ||
      s[13] < 0
    )
      return fresh();
    // Resume safely at Haven; velocity and location are session state.
    s.splice(0, 6, ...fresh().slice(0, 6));
    s[6] = Math.max(0, Math.min(100 + s[11] * 30, s[6]));
    s[7] = Math.max(1, Math.min(100, s[7]));
    s[8] = Math.max(0, Math.min(100, s[8]));
    return s;
  } catch {
    return fresh();
  }
}
export function save(state, storage = localStorage) {
  try {
    storage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        state: Array.from(state),
        savedAt: Date.now(),
      }),
    );
    return true;
  } catch {
    return false;
  }
}
