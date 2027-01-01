import * as T from "./vendor/three.module.min.js";
import { GLTFLoader } from "./vendor/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "./vendor/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "./vendor/addons/libs/meshopt_decoder.module.js";
import { prepareShips } from "./ship-presentation.js";
import { loadRocks } from "./rock-library.js";
import { createHaven } from "./planet.js?v=0.5.0";

export async function loadLibrary(renderer, progress = () => {}) {
  let tier = "1k";
  try {
    if (localStorage.getItem("ig:textures") === "2k") tier = "2k";
  } catch {}
  const ktx = new KTX2Loader()
    .setTranscoderPath("./vendor/addons/libs/basis/")
    .setWorkerLimit(2)
    .detectSupport(renderer);
  const loader = new GLTFLoader()
    .setKTX2Loader(ktx)
    .setMeshoptDecoder(MeshoptDecoder);
  progress("Loading spacecraft and scanned regolith…");
  const planetPromise = createHaven();
  const skyPromise = new T.TextureLoader().loadAsync(
    tier === "2k"
      ? "./assets/sky-milky-way-8k.jpg"
      : "./assets/sky-milky-way.jpg",
  );
  const [high, low, families] = await Promise.all([
    loader.loadAsync("./assets/interceptor-high.glb"),
    loader.loadAsync("./assets/interceptor-low.glb"),
    loadRocks(tier, renderer.capabilities.getMaxAnisotropy()),
  ]);
  const ships = prepareShips(
    high.scene,
    low.scene,
    renderer.capabilities.getMaxAnisotropy(),
  );
  ktx.dispose();
  progress("Flight systems ready");
  return {
    ...ships,
    rocks: families,
    planet: await planetPromise,
    sky: await skyPromise,
  };
}
