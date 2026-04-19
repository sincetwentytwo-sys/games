import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import Stats from "stats.js";
import { ACTIVE_MISSION } from "./missions/neon-courier.js";

if (typeof window !== "undefined" && typeof window.__nightDriftTeardown === "function") {
  window.__nightDriftTeardown();
}

const WORLD_HALF = 148;
const PLAYER_RADIUS = 1.05;
const CAR_RADIUS = 2.7;
const DELIVERY_RADIUS = 6.4;
const MAX_HEAT = 100;
const searchParams = new URLSearchParams(window.location.search);
const TEST_MODE = searchParams.has("autotest");
const TEST_RENDER = searchParams.get("render") !== "0";
const requestedQuality = searchParams.get("quality")?.toLowerCase();
const hardwareThreads = navigator.hardwareConcurrency ?? 8;
const deviceMemory = navigator.deviceMemory ?? 8;
const autoLowSpec = !TEST_MODE && (hardwareThreads <= 10 || deviceMemory <= 12);
const qualityPreset = requestedQuality === "high" || requestedQuality === "ultra"
  ? "high"
  : requestedQuality === "balanced"
    ? "balanced"
  : requestedQuality === "low"
    ? "low"
    : autoLowSpec
      ? "low"
      : "balanced";
const QUALITY = qualityPreset === "high"
  ? {
      pixelRatio: 1.2,
      shadows: true,
      shadowMapSize: 1024,
      useBloom: true,
      bloomStrength: 0.18,
      bloomRadius: 0.48,
      bloomThreshold: 0.84,
      minimapInterval: 0.1,
      animationInterval: 0,
      trafficLoopCount: 4,
      useAccentLights: true,
      useLampLights: true,
      useKioskLights: true,
      useSignalLights: true,
      useSearchlightGlow: true,
    }
  : qualityPreset === "low"
    ? {
        pixelRatio: 0.8,
        shadows: false,
        shadowMapSize: 512,
        useBloom: false,
        bloomStrength: 0,
        bloomRadius: 0,
        bloomThreshold: 1,
        minimapInterval: 0.22,
        animationInterval: 1 / 24,
        trafficLoopCount: 3,
        useAccentLights: false,
        useLampLights: false,
        useKioskLights: false,
        useSignalLights: false,
        useSearchlightGlow: false,
      }
    : {
        pixelRatio: 0.95,
        shadows: false,
        shadowMapSize: 768,
        useBloom: false,
        bloomStrength: 0,
        bloomRadius: 0,
        bloomThreshold: 1,
        minimapInterval: 0.16,
        animationInterval: 1 / 30,
        trafficLoopCount: 3,
        useAccentLights: false,
        useLampLights: false,
        useKioskLights: false,
        useSignalLights: false,
        useSearchlightGlow: false,
      };
const NORTH_BOULEVARD_ZONE = { x: 0, z: 46, width: 206, depth: 14 };
const GETAWAY_START_POCKET = ACTIVE_MISSION.getaway.pocket;
const GETAWAY_START_POSITION = new THREE.Vector3(
  ACTIVE_MISSION.getaway.position.x,
  ACTIVE_MISSION.getaway.position.y,
  ACTIVE_MISSION.getaway.position.z,
);
const GETAWAY_START_ROTATION = ACTIVE_MISSION.getaway.rotation;
const PLAYER_START_POSITION = new THREE.Vector3(-31.4, 0, 42.1);

const keys = new Set();
const ui = {
  objective: document.querySelector("#objective-text"),
  controls: document.querySelector("#control-text"),
  heatFill: document.querySelector("#heat-fill"),
  status: document.querySelector("#status-text"),
  banner: document.querySelector("#center-banner"),
  dispatch: document.querySelector("#dispatch-text"),
  stage: document.querySelector("#stage-pill"),
  district: document.querySelector("#district-text"),
  clock: document.querySelector("#clock-text"),
  wanted: document.querySelector("#wanted-text"),
  ride: document.querySelector("#ride-text"),
  speed: document.querySelector("#speed-text"),
  integrityFill: document.querySelector("#integrity-fill"),
  integrityText: document.querySelector("#integrity-text"),
  startScreen: document.querySelector("#start-screen"),
  startButton: document.querySelector("#start-button"),
  startHint: document.querySelector("#start-hint"),
  minimap: document.querySelector("#minimap"),
  minimapStatus: document.querySelector("#minimap-status"),
  tracker: document.querySelector("#objective-tracker"),
  trackerLabel: document.querySelector("#tracker-label"),
  trackerDistance: document.querySelector("#tracker-distance"),
  dangerOverlay: document.querySelector("#danger-overlay"),
  dangerLabel: document.querySelector("#danger-label"),
  dangerValue: document.querySelector("#danger-value"),
};
const minimapCtx = ui.minimap.getContext("2d");
let lastMinimapDrawAt = -Infinity;

const canvas = document.querySelector("#scene");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: qualityPreset !== "low",
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = QUALITY.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 2.24;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x10203a, 0.0052);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 340);
camera.position.set(0, 6, 12);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
if (QUALITY.useBloom) {
  composer.addPass(
    new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      QUALITY.bloomStrength,
      QUALITY.bloomRadius,
      QUALITY.bloomThreshold,
    ),
  );
}

const clock = new THREE.Clock();
let testElapsed = 0;
const world = {
  colliders: [],
  vehicleColliders: [],
  driveZones: [],
  animated: [],
  occluders: [],
  responseGates: [],
  // AABB rectangles for standable surfaces above y=0 (curbs/sidewalks).
  // Populated by addCurbStripInstance; queried by sampleGroundHeight().
  sidewalkRects: [],
};
const trafficCars = [];
const civilianCars = [];
const pedestrians = [];
let animationAccumulator = 0;
let runtimeDisposed = false;
const textureCache = {
  ground: new Map(),
  road: new Map(),
  sidewalk: null,
  sign: new Map(),
};

const materials = createMaterials();

const gameState = {
  mission: "find-car",
  heat: 0,
  promptText: "",
  bannerText: "",
  bannerTimer: 0,
  pointerLocked: false,
  started: TEST_MODE,
  elapsed: 0,
};

const player = createPlayer();
const getawayCar = createCar({
  label: ACTIVE_MISSION.getaway.label,
  displayName: ACTIVE_MISSION.getaway.displayName,
  position: GETAWAY_START_POSITION.clone(),
  rotation: GETAWAY_START_ROTATION,
  bodyColor: ACTIVE_MISSION.getaway.bodyColor,
  roofColor: ACTIVE_MISSION.getaway.roofColor,
  trimColor: ACTIVE_MISSION.getaway.trimColor,
  headlightColor: ACTIVE_MISSION.getaway.headlightColor,
  police: false,
  objectiveMarker: true,
});
civilianCars.push(getawayCar);

const policeCars = ACTIVE_MISSION.policeCars.map((spec) => createCar({
  label: spec.label,
  position: new THREE.Vector3(spec.x, 0, spec.z),
  rotation: spec.rotation,
  bodyColor: spec.bodyColor,
  roofColor: spec.roofColor,
  trimColor: spec.trimColor,
  headlightColor: spec.headlightColor,
  police: true,
}));

const deliveryZone = createDeliveryZone(new THREE.Vector3(
  ACTIVE_MISSION.delivery.x, ACTIVE_MISSION.delivery.y, ACTIVE_MISSION.delivery.z,
));
const interactionMarker = createInteractionMarker();

buildDistrict();
resetMission();
setupInput();

// Stats.js 오버레이 — FPS/ms/mem 기본 3패널 + 드로우콜 전용 커스텀 패널.
// CLAUDE.md §3 요구사항: BatchedMesh 전/후 드로우콜 수 실측.
const statsOverlay = TEST_MODE ? null : setupStatsOverlay();
let drawCallsLogged = false;

if (TEST_MODE) {
  ui.startScreen.classList.add("is-hidden");
  installPlaytestBridge();
  stepFrame(0, testElapsed);
} else {
  animate();
}

function setupStatsOverlay() {
  const stats = new Stats();
  stats.showPanel(0); // fps by default
  stats.dom.style.position = "fixed";
  stats.dom.style.left = "auto";
  stats.dom.style.right = "8px";
  stats.dom.style.top = "8px";
  document.body.appendChild(stats.dom);

  // 커스텀 드로우콜 패널 — renderer.info.render.calls를 그대로 그림.
  const callsPanel = new Stats.Panel("calls", "#ff8", "#221");
  stats.addPanel(callsPanel);
  return { stats, callsPanel };
}

function animate() {
  requestAnimationFrame(animate);
  statsOverlay?.stats.begin();
  const dt = Math.min(clock.getDelta(), 0.033);
  stepFrame(dt, clock.elapsedTime);
  if (statsOverlay) {
    statsOverlay.callsPanel.update(renderer.info.render.calls, 200);
    statsOverlay.stats.end();
  }
}

function stepFrame(dt, elapsed) {
  gameState.elapsed = elapsed;
  updateMission(dt);
  updatePlayer(dt);
  updatePolice(dt);
  updateTraffic(dt);
  updatePedestrians(dt);
  animationAccumulator += dt;
  if (QUALITY.animationInterval === 0 || animationAccumulator >= QUALITY.animationInterval) {
    updateAnimatedWorld(elapsed);
    animationAccumulator = 0;
  }
  updateCamera(dt, elapsed);
  updateUi();
  if (!TEST_MODE || TEST_RENDER) {
    composer.render();
    if (!drawCallsLogged && renderer.info.render.calls > 0) {
      drawCallsLogged = true;
      logStreetLampDrawCalls();
    }
  }
}

function renderFrame() {
  composer.render();
}

function buildDistrict() {
  createSkyBackdrop();
  createGroundBase();
  createMoon();
  createGroundLights();
  createRoadNetwork();
  createRoadDetails();
  createDistrictBlocks();
  createOuterDistrictBlocks();
  createParkingAndPark();
  createStreetFurniture();
  createOuterStreetLife();
  createResponseGates();
  createSteamVents();
  createBackdropTowers();
  createSearchLights();
  createTraffic();
  createPedestrians();
  syncVehicleCollisionMap();

  scene.add(player.group);
  scene.add(getawayCar.group);
  policeCars.forEach((car) => scene.add(car.group));
  scene.add(deliveryZone.group);
  scene.add(interactionMarker.group);
}

function createGroundBase() {
  const size = WORLD_HALF * 2 + 108;
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    materials.offroad,
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0;
  base.receiveShadow = true;
  scene.add(base);

  const boroughPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_HALF * 2 + 42, WORLD_HALF * 2 + 42),
    materials.cityBase,
  );
  boroughPlate.rotation.x = -Math.PI / 2;
  boroughPlate.position.y = 0.01;
  scene.add(boroughPlate);
}

function createSkyBackdrop() {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(240, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        colorTop: { value: new THREE.Color(0x12233c) },
        colorMid: { value: new THREE.Color(0x0a1221) },
        colorBottom: { value: new THREE.Color(0x04070c) },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 colorTop;
        uniform vec3 colorMid;
        uniform vec3 colorBottom;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y * 0.5 + 0.5;
          vec3 color = mix(colorBottom, colorMid, smoothstep(0.0, 0.46, h));
          color = mix(color, colorTop, smoothstep(0.46, 1.0, h));
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    }),
  );
  scene.add(sky);

  const starCount = 850;
  const positions = new Float32Array(starCount * 3);
  const random = mulberry32(19);
  for (let index = 0; index < starCount; index += 1) {
    const radius = 150 + random() * 48;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.lerp(0.08, 0.92, random()));
    positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[index * 3 + 1] = Math.abs(radius * Math.cos(phi)) + 30;
    positions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({
      color: 0xd7ecff,
      size: 0.9,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.82,
    }),
  );
  scene.add(stars);

  const haze = new THREE.Mesh(
    new THREE.SphereGeometry(208, 32, 20),
    new THREE.MeshBasicMaterial({
      color: 0x15355c,
      transparent: true,
      opacity: 0.06,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  scene.add(haze);

  const horizonGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(152, 172, 46, 56, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x2a5d8d,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  horizonGlow.position.y = 13;
  scene.add(horizonGlow);

  world.animated.push({
    update(time) {
      haze.material.opacity = 0.05 + Math.sin(time * 0.18) * 0.008;
      horizonGlow.rotation.y = time * 0.01;
      horizonGlow.material.opacity = 0.06 + Math.sin(time * 0.24) * 0.015;
    },
  });
}

function createMoon() {
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(5.4, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xf4ebcd }),
  );
  moon.position.set(-96, 72, -88);
  scene.add(moon);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      color: 0xe8c98b,
      transparent: true,
      opacity: 0.2,
    }),
  );
  glow.position.copy(moon.position);
  glow.scale.setScalar(26);
  scene.add(glow);
}

function createGroundLights() {
  const moon = new THREE.DirectionalLight(0xd3e7ff, 2.38);
  moon.position.set(-28, 44, 14);
  moon.castShadow = QUALITY.shadows;
  moon.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
  moon.shadow.camera.left = -120;
  moon.shadow.camera.right = 120;
  moon.shadow.camera.top = 120;
  moon.shadow.camera.bottom = -120;
  scene.add(moon);

  scene.add(new THREE.HemisphereLight(0x6f99c8, 0x15202c, 1.42));

  if (QUALITY.useAccentLights) {
    const magentaFill = new THREE.PointLight(0xb254ff, 14, 108, 2);
    magentaFill.position.set(-44, 10, 8);
    scene.add(magentaFill);

    const amberFill = new THREE.PointLight(0xff9b59, 16, 112, 2);
    amberFill.position.set(22, 9, 32);
    scene.add(amberFill);

    const cyanFill = new THREE.PointLight(0x58d9ff, 14, 108, 2);
    cyanFill.position.set(56, 8, -22);
    scene.add(cyanFill);

    const streetGlow = new THREE.PointLight(0x8fc1ff, 8, 220, 2);
    streetGlow.position.set(0, 5, 0);
    scene.add(streetGlow);
  }
}

function createRoadNetwork() {
  addBox([24, 0.18, WORLD_HALF * 2 + 28], [0, 0.05, 0], materials.asphalt);
  addBox([WORLD_HALF * 2 + 28, 0.18, 24], [0, 0.05, 0], materials.asphalt);
  addBox([20, 0.18, 212], [-46, 0.05, 0], materials.asphalt);
  addBox([20, 0.18, 212], [46, 0.05, 0], materials.asphalt);
  addBox([212, 0.18, 20], [0, 0.05, -46], materials.asphalt);
  addBox([212, 0.18, 20], [0, 0.05, 46], materials.asphalt);
  addBox([18, 0.18, 232], [-88, 0.05, 0], materials.asphalt);
  addBox([18, 0.18, 232], [88, 0.05, 0], materials.asphalt);
  addBox([232, 0.18, 18], [0, 0.05, -88], materials.asphalt);
  addBox([232, 0.18, 18], [0, 0.05, 88], materials.asphalt);
  addBox([16, 0.18, 264], [-118, 0.05, 0], materials.asphalt);
  addBox([16, 0.18, 264], [118, 0.05, 0], materials.asphalt);
  addBox([264, 0.18, 16], [0, 0.05, -118], materials.asphalt);
  addBox([264, 0.18, 16], [0, 0.05, 118], materials.asphalt);
  addDriveZoneFrame(0, 0, 24, WORLD_HALF * 2 + 28);
  addDriveZoneFrame(0, 0, WORLD_HALF * 2 + 28, 24);
  addDriveZoneFrame(-46, 0, 20, 212);
  addDriveZoneFrame(46, 0, 20, 212);
  addDriveZoneFrame(0, -46, 212, 20);
  addDriveZoneFrame(0, 46, 212, 20);
  addDriveZoneFrame(-88, 0, 18, 232);
  addDriveZoneFrame(88, 0, 18, 232);
  addDriveZoneFrame(0, -88, 232, 18);
  addDriveZoneFrame(0, 88, 232, 18);
  addDriveZoneFrame(-118, 0, 16, 264);
  addDriveZoneFrame(118, 0, 16, 264);
  addDriveZoneFrame(0, -118, 264, 16);
  addDriveZoneFrame(0, 118, 264, 16);

  // Sidewalk curbs flank each road in segments, broken at every intersection so the
  // asphalt grid stays visually connected. Without this, the curbs from perpendicular
  // roads criss-cross through intersections and carve the road into isolated squares.
  const roadsNS = [
    { x: 0, length: WORLD_HALF * 2 + 28, width: 24 },
    { x: -46, length: 212, width: 20 },
    { x: 46, length: 212, width: 20 },
    { x: -88, length: 232, width: 18 },
    { x: 88, length: 232, width: 18 },
    { x: -118, length: 264, width: 16 },
    { x: 118, length: 264, width: 16 },
  ];
  const roadsEW = [
    { z: 0, length: WORLD_HALF * 2 + 28, width: 24 },
    { z: -46, length: 212, width: 20 },
    { z: 46, length: 212, width: 20 },
    { z: -88, length: 232, width: 18 },
    { z: 88, length: 232, width: 18 },
    { z: -118, length: 264, width: 16 },
    { z: 118, length: 264, width: 16 },
  ];
  const subtractGaps = (min, max, gaps) => {
    let segments = [[min, max]];
    for (const [gmin, gmax] of gaps) {
      const next = [];
      for (const [smin, smax] of segments) {
        if (gmax <= smin || gmin >= smax) {
          next.push([smin, smax]);
          continue;
        }
        if (gmin > smin) next.push([smin, gmin]);
        if (gmax < smax) next.push([gmax, smax]);
      }
      segments = next;
    }
    return segments.filter(([a, b]) => b - a > 0.05);
  };
  const curbOffset = (width) => width / 2 + 2;
  const curbThickness = 4;
  for (const road of roadsNS) {
    const offset = curbOffset(road.width);
    const gaps = roadsEW
      .filter((ew) => ew.length / 2 + 0.01 >= Math.abs(road.x))
      .map((ew) => [ew.z - ew.width / 2, ew.z + ew.width / 2])
      .sort((a, b) => a[0] - b[0]);
    const segments = subtractGaps(-road.length / 2, road.length / 2, gaps);
    for (const [zmin, zmax] of segments) {
      const segLen = zmax - zmin;
      const segCenter = (zmin + zmax) / 2;
      addCurbStripInstance(curbThickness, 0.32, segLen, road.x - offset, 0.16, segCenter);
      addCurbStripInstance(curbThickness, 0.32, segLen, road.x + offset, 0.16, segCenter);
    }
  }
  for (const road of roadsEW) {
    const offset = curbOffset(road.width);
    const gaps = roadsNS
      .filter((ns) => ns.length / 2 + 0.01 >= Math.abs(road.z))
      .map((ns) => [ns.x - ns.width / 2, ns.x + ns.width / 2])
      .sort((a, b) => a[0] - b[0]);
    const segments = subtractGaps(-road.length / 2, road.length / 2, gaps);
    for (const [xmin, xmax] of segments) {
      const segLen = xmax - xmin;
      const segCenter = (xmin + xmax) / 2;
      addCurbStripInstance(segLen, 0.32, curbThickness, segCenter, 0.16, road.z - offset);
      addCurbStripInstance(segLen, 0.32, curbThickness, segCenter, 0.16, road.z + offset);
    }
  }

  for (let z = -116; z <= 116; z += 14) {
    addBox([0.9, 0.05, 5.6], [0, 0.13, z], materials.lane);
  }
  for (let x = -116; x <= 116; x += 14) {
    addBox([5.6, 0.05, 0.9], [x, 0.13, 0], materials.lane);
  }
  for (let z = -102; z <= 102; z += 16) {
    addBox([0.72, 0.05, 4.6], [-88, 0.13, z], materials.lane);
    addBox([0.72, 0.05, 4.6], [88, 0.13, z], materials.lane);
  }
  for (let x = -102; x <= 102; x += 16) {
    addBox([4.6, 0.05, 0.72], [x, 0.13, -88], materials.lane);
    addBox([4.6, 0.05, 0.72], [x, 0.13, 88], materials.lane);
  }
  for (let z = -124; z <= 124; z += 18) {
    addBox([0.68, 0.05, 4.2], [-118, 0.13, z], materials.lane);
    addBox([0.68, 0.05, 4.2], [118, 0.13, z], materials.lane);
  }
  for (let x = -124; x <= 124; x += 18) {
    addBox([4.2, 0.05, 0.68], [x, 0.13, -118], materials.lane);
    addBox([4.2, 0.05, 0.68], [x, 0.13, 118], materials.lane);
  }

  for (let offset = -6; offset <= 6; offset += 2.7) {
    addBox([1.15, 0.06, 7], [offset, 0.14, 12], materials.crosswalk);
    addBox([1.15, 0.06, 7], [offset, 0.14, -12], materials.crosswalk);
    addBox([7, 0.06, 1.15], [12, 0.14, offset], materials.crosswalk);
    addBox([7, 0.06, 1.15], [-12, 0.14, offset], materials.crosswalk);
  }

  addBox([5, 0.14, 18], [-10.5, 0.11, 58], materials.median);
  addBox([5, 0.14, 18], [10.5, 0.11, -58], materials.median);

  // Drive zones match the visible asphalt footprint so the player can reach the
  // painted road edges instead of hitting invisible walls mid-lane.
  registerDriveZone(0, 0, 24, WORLD_HALF * 2 + 28);
  registerDriveZone(0, 0, WORLD_HALF * 2 + 28, 24);
  registerDriveZone(-46, 0, 20, 212);
  registerDriveZone(46, 0, 20, 212);
  registerDriveZone(0, -46, 212, 20);
  registerDriveZone(0, 46, 212, 20);
  registerDriveZone(-88, 0, 18, 232);
  registerDriveZone(88, 0, 18, 232);
  registerDriveZone(0, -88, 232, 18);
  registerDriveZone(0, 88, 232, 18);
  registerDriveZone(-118, 0, 16, 264);
  registerDriveZone(118, 0, 16, 264);
  registerDriveZone(0, -118, 264, 16);
  registerDriveZone(0, 118, 264, 16);
  createGetawayStartPocket();
}

function createGetawayStartPocket() {
  addBox(
    [GETAWAY_START_POCKET.width, 0.18, GETAWAY_START_POCKET.depth],
    [GETAWAY_START_POCKET.x, 0.06, GETAWAY_START_POCKET.z],
    materials.asphalt,
  );
  registerDriveZone(
    GETAWAY_START_POCKET.x,
    GETAWAY_START_POCKET.z,
    GETAWAY_START_POCKET.width,
    GETAWAY_START_POCKET.depth,
  );
  addBox(
    [GETAWAY_START_POCKET.width - 1.2, 0.05, 0.28],
    [GETAWAY_START_POCKET.x, 0.13, GETAWAY_START_POCKET.z - GETAWAY_START_POCKET.depth * 0.5 + 0.72],
    materials.crosswalk,
  );
  addBox(
    [GETAWAY_START_POCKET.width - 1.2, 0.05, 0.28],
    [GETAWAY_START_POCKET.x, 0.13, GETAWAY_START_POCKET.z + GETAWAY_START_POCKET.depth * 0.5 - 0.72],
    materials.crosswalk,
  );
  addBox(
    [0.28, 0.05, GETAWAY_START_POCKET.depth - 1.2],
    [GETAWAY_START_POCKET.x - GETAWAY_START_POCKET.width * 0.5 + 0.72, 0.13, GETAWAY_START_POCKET.z],
    materials.crosswalk,
  );
  addDriveZoneFrame(
    GETAWAY_START_POCKET.x,
    GETAWAY_START_POCKET.z,
    GETAWAY_START_POCKET.width,
    GETAWAY_START_POCKET.depth,
  );
}

function addDriveZoneFrame(x, z, width, depth, rotation = 0) {
  const frameMaterial = materials.roadEdge;
  const y = 0.155;
  const inset = 0.55;
  const thickness = 0.48;
  const longWidth = Math.max(0.2, width - inset * 2);
  const longDepth = Math.max(0.2, depth - inset * 2);

  const makeStrip = (size, position) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), frameMaterial);
    strip.position.set(position[0], position[1], position[2]);
    strip.rotation.y = rotation;
    scene.add(strip);
  };

  makeStrip([longWidth, 0.035, thickness], [x, y, z - depth * 0.5 + inset]);
  makeStrip([longWidth, 0.035, thickness], [x, y, z + depth * 0.5 - inset]);
  makeStrip([thickness, 0.035, longDepth], [x - width * 0.5 + inset, y, z]);
  makeStrip([thickness, 0.035, longDepth], [x + width * 0.5 - inset, y, z]);
}

function createRoadDetails() {
  const puddles = [
    { x: -34, z: 14, width: 10, depth: 4.6, color: 0x5eb5ff, rot: 0.08 },
    { x: 18, z: -12, width: 12, depth: 5.2, color: 0xffa560, rot: -0.12 },
    { x: 44, z: 36, width: 8.6, depth: 3.8, color: 0x62e4ff, rot: 0.2 },
    { x: -52, z: -42, width: 9.2, depth: 4.2, color: 0xd47dff, rot: -0.16 },
    { x: 0, z: 24, width: 14, depth: 4.8, color: 0x8bb6ff, rot: 0.02 },
  ];
  puddles.forEach((entry) => addPuddle(entry));

  const arrows = [
    { x: 0, z: -28, rotation: 0, color: 0x90d4ff },
    { x: 0, z: 28, rotation: Math.PI, color: 0xffb56f },
    { x: -28, z: 0, rotation: Math.PI * 0.5, color: 0xb89cff },
    { x: 28, z: 0, rotation: -Math.PI * 0.5, color: 0x71f0c1 },
    { x: -46, z: -58, rotation: 0, color: 0xff8c66 },
    { x: 46, z: 58, rotation: Math.PI, color: 0x73d8ff },
  ];
  arrows.forEach((entry) => addRoadArrow(entry));

  const hatches = [
    [-18, -18], [18, 18], [-46, 18], [46, -18], [-58, 46], [58, -46],
  ];
  hatches.forEach(([x, z]) => addManhole(x, z));

  const edgeLights = [
    { x: -15, z: 58.8, width: 18, depth: 0.4, color: 0xff934f },
    { x: 16, z: -58.8, width: 20, depth: 0.4, color: 0x5ed6ff },
    { x: -58.8, z: -10, width: 0.4, depth: 18, color: 0xc083ff },
    { x: 58.8, z: 12, width: 0.4, depth: 18, color: 0x63f0bf },
  ];
  edgeLights.forEach((entry) => addCurbGlow(entry));
}

function addPuddle({ x, z, width, depth, color, rot = 0 }) {
  const puddle = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  puddle.rotation.x = -Math.PI / 2;
  puddle.rotation.z = rot;
  puddle.position.set(x, 0.095, z);
  scene.add(puddle);

  world.animated.push({
    update(time) {
      puddle.material.opacity = 0.1 + Math.sin(time * 1.4 + x * 0.03 + z * 0.02) * 0.025;
    },
  });
}

function addRoadArrow({ x, z, rotation, color }) {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    toneMapped: false,
  });

  const shaft = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 4.8), material);
  shaft.rotation.x = -Math.PI / 2;
  shaft.position.z = -0.4;
  group.add(shaft);

  const head = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.1), material.clone());
  head.rotation.x = -Math.PI / 2;
  head.position.z = 2.1;
  group.add(head);

  const cutLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.8),
    new THREE.MeshBasicMaterial({ color: 0x050914, transparent: true, opacity: 1, depthWrite: false, toneMapped: false }),
  );
  cutLeft.rotation.set(-Math.PI / 2, 0, Math.PI * 0.23);
  cutLeft.position.set(-0.78, 0.002, 2.06);
  group.add(cutLeft);

  const cutRight = cutLeft.clone();
  cutRight.position.x = 0.78;
  cutRight.rotation.z *= -1;
  group.add(cutRight);

  group.position.set(x, 0.11, z);
  group.rotation.y = rotation;
  scene.add(group);

  world.animated.push({
    update(time) {
      const pulse = 0.36 + Math.sin(time * 2.1 + x * 0.05) * 0.06;
      shaft.material.opacity = pulse;
      head.material.opacity = pulse + 0.06;
    },
  });
}

function addManhole(x, z) {
  const cover = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.82, 0.06, 18),
    new THREE.MeshStandardMaterial({
      color: 0x4b5360,
      roughness: 0.88,
      metalness: 0.28,
      emissive: 0x10161e,
      emissiveIntensity: 0.16,
    }),
  );
  cover.position.set(x, 0.08, z);
  scene.add(cover);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.06, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0x2b313b, roughness: 0.82, metalness: 0.24 }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(x, 0.09, z);
  scene.add(rim);
}

function addCurbGlow({ x, z, width, depth, color }) {
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(x, 0.18, z);
  scene.add(glow);
}

function createDistrictBlocks() {
  // Each tower lot is sized to fit inside its city block (the square of real estate
  // between four surrounding roads) with ~2 unit margin to the curb. Block centers:
  //   inner quadrants between x=0 (edge ±12) and x=±46 (edge ±36) → center ±24, width 24
  //   mid quadrants between x=±46 (edge ±56) and x=±88 (edge ±79) → center ±67.5, width 23
  // Same for Z. Roads are no longer obstructed.
  createTowerLot(new THREE.Vector3(-67, 0, -67), {
    width: 20,
    depth: 20,
    podiumHeight: 9,
    towerHeight: 30,
    neon: 0xff6e9a,
    sign: "MOTEL",
  });
  createTowerLot(new THREE.Vector3(-24, 0, -67), {
    width: 20,
    depth: 20,
    podiumHeight: 10,
    towerHeight: 36,
    neon: 0x4fd9ff,
    sign: "ARCADE",
  });
  createTowerLot(new THREE.Vector3(67, 0, -67), {
    width: 20,
    depth: 20,
    podiumHeight: 9,
    towerHeight: 28,
    neon: 0xffae53,
    sign: "CLUB",
  });
  createTowerLot(new THREE.Vector3(-67, 0, 24), {
    width: 20,
    depth: 20,
    podiumHeight: 8,
    towerHeight: 40,
    neon: 0x76a2ff,
    sign: "HOTEL",
  });
  createTowerLot(new THREE.Vector3(-24, 0, 24), {
    width: 20,
    depth: 20,
    podiumHeight: 8,
    towerHeight: 24,
    neon: 0xc05cff,
    sign: "EATS",
  });
  createTowerLot(new THREE.Vector3(67, 0, 24), {
    width: 20,
    depth: 20,
    podiumHeight: 9,
    towerHeight: 32,
    neon: 0x53ffd1,
    sign: "LOUNGE",
  });

  addCrates([-22, 20]);
  addCrates([20, -24]);
}

function createOuterDistrictBlocks() {
  // Outer lots sit in the perimeter ring past x=±126 or z=±126 (outer road edges), or
  // between outer rings at block center (±103, ±103). All sized to clear surrounding roads.
  createTowerLot(new THREE.Vector3(-24, 0, -137), {
    width: 20,
    depth: 20,
    podiumHeight: 7,
    towerHeight: 22,
    neon: 0x61dfff,
    sign: "MOTEL",
  });
  createTowerLot(new THREE.Vector3(24, 0, 137), {
    width: 20,
    depth: 20,
    podiumHeight: 7,
    towerHeight: 24,
    neon: 0xff9463,
    sign: "MARKET",
  });
  createTowerLot(new THREE.Vector3(-137, 0, -24), {
    width: 20,
    depth: 20,
    podiumHeight: 8,
    towerHeight: 24,
    neon: 0xc17cff,
    sign: "GARAGE",
  });
  createTowerLot(new THREE.Vector3(137, 0, 24), {
    width: 20,
    depth: 20,
    podiumHeight: 8,
    towerHeight: 24,
    neon: 0x67ffc8,
    sign: "DINER",
  });
  createTowerLot(new THREE.Vector3(-103, 0, -103), {
    width: 10,
    depth: 10,
    podiumHeight: 7,
    towerHeight: 22,
    neon: 0xff965e,
    sign: "DINER",
  });
  createTowerLot(new THREE.Vector3(103, 0, -103), {
    width: 10,
    depth: 10,
    podiumHeight: 7,
    towerHeight: 24,
    neon: 0x59ddff,
    sign: "MART",
  });
  createTowerLot(new THREE.Vector3(-103, 0, 103), {
    width: 10,
    depth: 10,
    podiumHeight: 8,
    towerHeight: 26,
    neon: 0xbf7eff,
    sign: "AUTO",
  });
  createTowerLot(new THREE.Vector3(103, 0, 103), {
    width: 10,
    depth: 10,
    podiumHeight: 8,
    towerHeight: 26,
    neon: 0x62ffcf,
    sign: "HOTEL",
  });
  createTowerLot(new THREE.Vector3(-137, 0, 137), {
    width: 20,
    depth: 20,
    podiumHeight: 7,
    towerHeight: 18,
    neon: 0x73b7ff,
    sign: "CAFE",
  });
  createTowerLot(new THREE.Vector3(137, 0, -137), {
    width: 20,
    depth: 20,
    podiumHeight: 7,
    towerHeight: 18,
    neon: 0xffba6d,
    sign: "BAR",
  });
}

function createTowerLot(origin, config) {
  const lot = new THREE.Group();
  lot.position.copy(origin);

  const baseShell = new THREE.Mesh(
    new THREE.BoxGeometry(config.width, config.podiumHeight, config.depth),
    materials.building.clone(),
  );
  baseShell.position.y = config.podiumHeight * 0.5;
  baseShell.castShadow = true;
  baseShell.receiveShadow = true;
  lot.add(baseShell);
  registerOccluder(baseShell, origin.x, origin.z, config.width, config.depth);

  const towerWidth = config.width * 0.72;
  const towerDepth = config.depth * 0.72;
  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(towerWidth, config.towerHeight, towerDepth),
    materials.building.clone(),
  );
  tower.position.set(0, config.podiumHeight + config.towerHeight * 0.5, 0);
  tower.castShadow = true;
  tower.receiveShadow = true;
  lot.add(tower);
  registerOccluder(tower, origin.x, origin.z, towerWidth, towerDepth);

  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(towerWidth * 0.86, 1.1, towerDepth * 0.86),
    new THREE.MeshStandardMaterial({
      color: 0x0f131b,
      emissive: config.neon,
      emissiveIntensity: 0.32,
      roughness: 0.28,
      metalness: 0.25,
    }),
  );
  crown.position.set(0, config.podiumHeight + config.towerHeight + 0.9, 0);
  lot.add(crown);

  addWindowBands(origin, config.width, config.depth, config.podiumHeight, config.neon);
  addWindowBands(origin, towerWidth, towerDepth, config.towerHeight, config.neon, config.podiumHeight);
  addBillboard(lot, config.sign, config.neon, new THREE.Vector3(0, config.podiumHeight * 0.55, config.depth * 0.5 + 0.55));
  addRoofUnits(lot, towerWidth, towerDepth, config.podiumHeight + config.towerHeight);

  lot.position.copy(origin);
  scene.add(lot);
  registerSharedCollider(origin.x, origin.z, config.width, config.depth);
}

function addWindowBands(origin, width, depth, height, neon, baseY = 0) {
  // 전역 WindowPanelBatch에 instance 추가. origin은 lot 월드 좌표(lot.position
  // 적용 전 상태에서 local 좌표로 계산하던 것을 그대로 world로 변환).
  const floors = Math.max(3, Math.floor((height - 4) / 3.1));
  const columns = Math.max(3, Math.floor((width - 4) / 2.8));
  const spacingX = (width - 4.2) / Math.max(1, columns - 1);
  const spacingY = Math.min(3.2, (height - 4) / Math.max(1, floors - 1));

  for (let floor = 0; floor < floors; floor += 1) {
    for (let column = 0; column < columns; column += 1) {
      if ((floor + column) % 4 === 0) {
        continue;
      }
      const intensity = 0.18 + ((floor + column) % 3) * 0.06;
      const localX = -width * 0.5 + 2.1 + column * spacingX;
      const localY = baseY - height * 0.5 + 2.8 + floor * spacingY + height * 0.5;
      const frontZ = depth * 0.5 + 0.09;
      const rearZ = -depth * 0.5 - 0.09;
      addWindowPanelInstance(origin.x + localX, origin.y + localY, origin.z + frontZ, neon, intensity);
      addWindowPanelInstance(origin.x + localX, origin.y + localY, origin.z + rearZ, neon, intensity);
    }
  }
}

function addBillboard(parent, label, color, position) {
  const texture = createSignTexture(label, color);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    toneMapped: false,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 2.6), material);
  sign.position.copy(position);
  parent.add(sign);

  world.animated.push({
    update(time) {
      sign.material.opacity = 0.9 + Math.sin(time * 4.2) * 0.06;
    },
  });
}

function addRoofUnits(parent, width, depth, topY) {
  const unitMaterial = new THREE.MeshStandardMaterial({ color: 0x121822, roughness: 0.86, metalness: 0.18 });
  for (let index = 0; index < 3; index += 1) {
    const unit = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.8), unitMaterial);
    unit.position.set(-width * 0.22 + index * 2.5, topY + 0.9, -depth * 0.16 + (index % 2) * 1.6);
    unit.castShadow = true;
    parent.add(unit);
  }
}

function createParkingAndPark() {
  addBox([26, 0.5, 18], [58, 0.28, -50], materials.planter);
  addBox([22, 0.18, 14], [58, 0.5, -50], materials.grass);

  for (let index = 0; index < 5; index += 1) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.42, 3.8, 9),
      new THREE.MeshStandardMaterial({ color: 0x4d341f, roughness: 0.88 }),
    );
    trunk.position.set(50 + index * 4, 2.2, -48 - (index % 2) * 4.2);
    trunk.castShadow = true;
    scene.add(trunk);

    const leaves = new THREE.Mesh(
      new THREE.SphereGeometry(1.8, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x2a5938, roughness: 0.94 }),
    );
    leaves.position.copy(trunk.position).add(new THREE.Vector3(0, 2.7, 0));
    leaves.castShadow = true;
    scene.add(leaves);
    registerVehicleCollider(trunk.position.x, trunk.position.z, 1.2, 1.2);
  }

  addBox([24, 0.18, 30], [58, 0.08, 46], materials.parking);
  addDriveZoneFrame(58, 46, 24, 30);
  registerDriveZone(58, 46, 22, 28);
  for (let x = 49; x <= 67; x += 3.6) {
    addBox([0.18, 0.05, 2.5], [x, 0.11, 38.7], materials.crosswalk);
    addBox([0.18, 0.05, 2.5], [x, 0.11, 53.3], materials.crosswalk);
  }

  createParkedCar(new THREE.Vector3(58, 0, 39), 0.02, 0x3d6af0);
  createParkedCar(new THREE.Vector3(64, 0, 53), Math.PI, 0xd94f70);
  createParkedCar(new THREE.Vector3(-60, 0, 40), Math.PI * 0.5, 0xd4a14f);
  createParkedCar(new THREE.Vector3(-60, 0, 52), Math.PI * 0.5, 0x4db4a2);
}

function createOuterStreetLife() {
  // Lamps on the curb corners of each outer intersection (not in the intersection itself).
  // Curb offset = asphalt half-width + 2 (matches sidewalk strip offset).
  const outerLampPositions = [
    // ±88 × ±88 intersections (width 18 → offset 11)
    [-99, -99], [-77, -99], [-99, -77], [-77, -77],
    [77, -99], [99, -99], [77, -77], [99, -77],
    [-99, 77], [-77, 77], [-99, 99], [-77, 99],
    [77, 77], [99, 77], [77, 99], [99, 99],
    // 0 × ±88 intersections (center road width 24 → offset 14, cross width 18 → 11)
    [-14, -99], [14, -99], [-14, -77], [14, -77],
    [-14, 77], [14, 77], [-14, 99], [14, 99],
    // ±88 × 0 intersections
    [-99, -14], [-77, -14], [-99, 14], [-77, 14],
    [77, -14], [99, -14], [77, 14], [99, 14],
    // Along outer x=±118 road (width 16 → offset 10), curb side, between intersections
    [-128, -60], [-108, -60], [-128, 60], [-108, 60],
    [108, -60], [128, -60], [108, 60], [128, 60],
    // Along outer z=±118 road curb sides
    [-60, -128], [-60, -108], [60, -128], [60, -108],
    [-60, 108], [-60, 128], [60, 108], [60, 128],
  ];
  outerLampPositions.forEach(([x, z]) => addStreetLamp(x, z));

  // Kiosks on the sidewalk between roads (off asphalt), aligned to face the street.
  addNeonKiosk(new THREE.Vector3(-108, 0, -18), Math.PI * 0.5, 0xff8f63, "TUNES");
  addNeonKiosk(new THREE.Vector3(108, 0, 18), -Math.PI * 0.5, 0x62dcff, "TAXI");
  addNeonKiosk(new THREE.Vector3(18, 0, 108), Math.PI, 0x73ffcb, "FUEL");
  addNeonKiosk(new THREE.Vector3(-18, 0, -108), 0, 0xc47bff, "BODEGA");

  // Benches sit on the sidewalk, not on the asphalt edge.
  addBench(new THREE.Vector3(-106, 0.18, 24), Math.PI * 0.5);
  addBench(new THREE.Vector3(106, 0.18, -24), -Math.PI * 0.5);
  addBench(new THREE.Vector3(28, 0.18, 106), Math.PI);
  addBench(new THREE.Vector3(-28, 0.18, -106), 0);

  addDumpster(new THREE.Vector3(-106, 0.6, -34), Math.PI * 0.5);
  addDumpster(new THREE.Vector3(106, 0.6, 32), -Math.PI * 0.5);
  addDumpster(new THREE.Vector3(34, 0.6, 106), 0);
  addDumpster(new THREE.Vector3(-34, 0.6, -106), Math.PI);

  // Parked cars in the block margin between outer (x/z=±118) and mid (±88) roads.
  createParkedCar(new THREE.Vector3(-104, 0, -58), Math.PI * 0.5, 0x6f93ff);
  createParkedCar(new THREE.Vector3(-104, 0, 58), Math.PI * 0.5, 0xc67cff);
  createParkedCar(new THREE.Vector3(104, 0, -58), -Math.PI * 0.5, 0xff8f5f);
  createParkedCar(new THREE.Vector3(104, 0, 58), -Math.PI * 0.5, 0x6de2c6);
  createParkedCar(new THREE.Vector3(-58, 0, -104), 0, 0xe06a72);
  createParkedCar(new THREE.Vector3(58, 0, 104), Math.PI, 0x7bc8ff);
}

function createResponseGates() {
  ACTIVE_MISSION.responseGates.forEach((entry) => {
    const gate = createResponseGate(entry);
    world.responseGates.push(gate);
    scene.add(gate.group);
  });
}

function createStreetFurniture() {
  // Lamps at curb corners of inner intersections (NOT on asphalt).
  // Central x=0/z=0 roads are width 24 → curb offset 14.
  // Inner ±46 roads are width 20 → curb offset 12.
  const lampPositions = [
    // Center intersection curb corners
    [-14, -14], [14, -14], [-14, 14], [14, 14],
    // ±46 × ±46 intersection curb corners
    [-58, -58], [-34, -58], [-58, -34], [-34, -34],
    [34, -58], [58, -58], [34, -34], [58, -34],
    [-58, 34], [-34, 34], [-58, 58], [-34, 58],
    [34, 34], [58, 34], [34, 58], [58, 58],
    // Center road × ±46 crossings
    [-14, -58], [14, -58], [-14, -34], [14, -34],
    [-14, 34], [14, 34], [-14, 58], [14, 58],
    [-58, -14], [-34, -14], [-58, 14], [-34, 14],
    [34, -14], [58, -14], [34, 14], [58, 14],
  ];

  for (const [x, z] of lampPositions) {
    addStreetLamp(x, z);
  }

  // Bus stops on the sidewalks just past the curb (central road curb at ±14).
  addBusStop(new THREE.Vector3(-10, 0.2, 62), Math.PI);
  addBusStop(new THREE.Vector3(12, 0.2, -62), 0);
  addBusStop(new THREE.Vector3(-62, 0.2, 8), Math.PI * 0.5);
  addBusStop(new THREE.Vector3(62, 0.2, -8), -Math.PI * 0.5);

  // Benches in the block interiors near the curb (not on asphalt edge).
  addBench(new THREE.Vector3(-40, 0.18, 60), Math.PI);
  addBench(new THREE.Vector3(24, 0.18, -60), 0);
  addBench(new THREE.Vector3(-60, 0.18, -22), Math.PI * 0.5);
  addBench(new THREE.Vector3(60, 0.18, 24), -Math.PI * 0.5);

  addDumpster(new THREE.Vector3(-24, 0.6, 28), Math.PI * 0.16);
  addDumpster(new THREE.Vector3(26, 0.6, -30), -Math.PI * 0.2);
  addDumpster(new THREE.Vector3(-60, 0.6, 32), Math.PI * 0.5);

  addNeonKiosk(new THREE.Vector3(-30, 0, -60), Math.PI, 0xff8d54, "OPEN");
  addNeonKiosk(new THREE.Vector3(28, 0, 60), 0, 0x57d7ff, "24HR");

  addTrafficSignals();
  addBollards();
}

function createSteamVents() {
  const vents = [
    { x: -18, z: 30, color: 0x8bd6ff },
    { x: 18, z: -28, color: 0xffad62 },
    { x: -44, z: -18, color: 0xc27cff },
    { x: 42, z: 22, color: 0x57d8ff },
  ];

  vents.forEach(({ x, z, color }) => {
    const group = new THREE.Group();

    const grate = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.06, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.82, metalness: 0.34 }),
    );
    grate.position.y = 0.05;
    group.add(grate);

    const plumes = [];
    for (let index = 0; index < 4; index += 1) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          color,
          transparent: true,
          opacity: 0.16 - index * 0.02,
          depthWrite: false,
        }),
      );
      sprite.position.set((index - 1.5) * 0.18, 1.2 + index * 0.45, (Math.random() - 0.5) * 0.2);
      sprite.scale.set(2.2 + index * 0.25, 3.1 + index * 0.45, 1);
      group.add(sprite);
      plumes.push(sprite);
    }

    group.position.set(x, 0, z);
    scene.add(group);

    world.animated.push({
      update(time) {
        plumes.forEach((plume, plumeIndex) => {
          const sway = Math.sin(time * (0.9 + plumeIndex * 0.22) + x * 0.03 + z * 0.04);
          plume.position.x = (plumeIndex - 1.5) * 0.18 + sway * 0.22;
          plume.position.y = 1.25 + plumeIndex * 0.42 + Math.sin(time * 1.6 + plumeIndex) * 0.2;
          const pulse = 0.92 + Math.sin(time * 1.35 + plumeIndex * 0.8) * 0.12;
          plume.scale.set((2.2 + plumeIndex * 0.25) * pulse, (3.1 + plumeIndex * 0.45) * pulse, 1);
          plume.material.opacity = 0.08 + plumeIndex * 0.015 + Math.sin(time * 1.4 + plumeIndex) * 0.03;
        });
      },
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// CLAUDE.md §3: street lamp / curb / window band BatchedMesh.
// 동일 geometry + material을 공유하는 정적 소품들을 단일 BatchedMesh로 묶어
// 드로우콜을 대폭 절감. pole/arm/head(각 84 instance) + curb strip(~170) +
// window panel(수백) 모두 동일 패턴으로 처리.
// light/pool 등 애니메이션 개체는 개별 Mesh 유지.
// ─────────────────────────────────────────────────────────────────────────────

// 함수 프로퍼티 캐시 — module-level const는 buildDistrict() 실행 시점보다
// 늦게 초기화되어 TDZ 에러가 나므로, 호이스트되는 함수에 상태를 붙임.
function makeStaticBatch(key, geometry, material, name, maxInstances, { shadow = true, receive = true } = {}) {
  const vertexCount = geometry.attributes.position.count;
  const indexCount = geometry.index ? geometry.index.count : 0;
  const batch = new THREE.BatchedMesh(
    maxInstances,
    vertexCount * maxInstances,
    indexCount * maxInstances,
    material,
  );
  batch.name = name;
  batch.castShadow = QUALITY.shadows && shadow;
  batch.receiveShadow = receive;
  batch.frustumCulled = false;
  const geometryId = batch.addGeometry(geometry);
  scene.add(batch);
  return {
    mesh: batch,
    geometryId,
    geometry,
    material,
    instanceCount: 0,
    matrixScratch: new THREE.Matrix4(),
  };
}

function getStreetLampPoleBatch() {
  if (getStreetLampPoleBatch.state) return getStreetLampPoleBatch.state;
  const geometry = new THREE.CylinderGeometry(0.18, 0.24, 8, 10);
  const material = new THREE.MeshStandardMaterial({
    color: 0x313945,
    roughness: 0.72,
    metalness: 0.32,
  });
  getStreetLampPoleBatch.state = makeStaticBatch(
    "pole", geometry, material, "StreetLampPoleBatch", 200,
  );
  return getStreetLampPoleBatch.state;
}

function getStreetLampArmBatch() {
  if (getStreetLampArmBatch.state) return getStreetLampArmBatch.state;
  const geometry = new THREE.BoxGeometry(0.9, 0.18, 0.32);
  const material = new THREE.MeshStandardMaterial({ color: 0x394351, roughness: 0.68, metalness: 0.28 });
  getStreetLampArmBatch.state = makeStaticBatch(
    "arm", geometry, material, "StreetLampArmBatch", 200,
  );
  return getStreetLampArmBatch.state;
}

function getStreetLampHeadBatch() {
  if (getStreetLampHeadBatch.state) return getStreetLampHeadBatch.state;
  const geometry = new THREE.BoxGeometry(0.86, 0.28, 0.56);
  const material = new THREE.MeshStandardMaterial({
    color: 0xf3e4c5,
    emissive: 0xffc26a,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  getStreetLampHeadBatch.state = makeStaticBatch(
    "head", geometry, material, "StreetLampHeadBatch", 200,
  );
  return getStreetLampHeadBatch.state;
}

function getCurbStripBatch() {
  if (getCurbStripBatch.state) return getCurbStripBatch.state;
  // unit 박스 + matrix scale — 세그먼트 길이가 가변이라 geometry는 공유하고
  // 길이는 instance 별 matrix로 표현. BoxGeometry UV가 0~1이라 텍스처 타일링
  // 결과는 기존 개별 addBox와 동일하게 face 단위로 늘어남.
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  getCurbStripBatch.state = makeStaticBatch(
    "curb", geometry, materials.sidewalk, "CurbStripBatch", 256,
    { shadow: false },
  );
  return getCurbStripBatch.state;
}

function addCurbStripInstance(sx, sy, sz, x, y, z) {
  const state = getCurbStripBatch();
  const instanceId = state.mesh.addInstance(state.geometryId);
  state.matrixScratch.makeScale(sx, sy, sz);
  state.matrixScratch.setPosition(x, y, z);
  state.mesh.setMatrixAt(instanceId, state.matrixScratch);
  state.instanceCount += 1;
  // Register standable top surface so the player's feet ride up onto the curb.
  world.sidewalkRects.push({
    xmin: x - sx / 2, xmax: x + sx / 2,
    zmin: z - sz / 2, zmax: z + sz / 2,
    top: y + sy / 2,
  });
  return instanceId;
}

// Returns the highest standable surface at (x,z), 0 if only base ground is there.
// Linear scan over ~140 curb rects — negligible per-frame cost at this scale.
function sampleGroundHeight(x, z) {
  let top = 0;
  const rects = world.sidewalkRects;
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (x >= r.xmin && x <= r.xmax && z >= r.zmin && z <= r.zmax && r.top > top) {
      top = r.top;
    }
  }
  return top;
}

function getWindowPanelBatch() {
  if (getWindowPanelBatch.state) return getWindowPanelBatch.state;
  // Window panel은 원래 타워마다 neon 색/intensity가 달랐음.
  // BatchedMesh는 단일 material이라 MeshBasicMaterial + setColorAt으로
  // emissive 대신 per-instance 색을 주입. 밤 씬에서 창문은 자체 발광처럼
  // 보이므로 시각적 차이는 미미함. emissiveIntensity의 3단계 variance는
  // instance 색상에 그대로 녹여 재현.
  const geometry = new THREE.BoxGeometry(1.15, 1.55, 0.12);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  getWindowPanelBatch.state = makeStaticBatch(
    "window", geometry, material, "WindowPanelBatch", 4000,
    { shadow: false, receive: false },
  );
  getWindowPanelBatch.state.colorScratch = new THREE.Color();
  getWindowPanelBatch.state.baseColor = new THREE.Color(0xdff2ff);
  getWindowPanelBatch.state.neonScratch = new THREE.Color();
  return getWindowPanelBatch.state;
}

function addWindowPanelInstance(x, y, z, neonHex, intensity) {
  const state = getWindowPanelBatch();
  const instanceId = state.mesh.addInstance(state.geometryId);
  state.matrixScratch.identity();
  state.matrixScratch.setPosition(x, y, z);
  state.mesh.setMatrixAt(instanceId, state.matrixScratch);
  // base 디퓨즈(약 0.45) + neon * intensity * 2.2 — 원래 MeshStandardMaterial의
  // color + emissive * intensity 합성과 근접한 최종 톤.
  state.neonScratch.setHex(neonHex);
  state.colorScratch.copy(state.baseColor).multiplyScalar(0.45)
    .add(state.neonScratch.clone().multiplyScalar(intensity * 2.2));
  state.mesh.setColorAt(instanceId, state.colorScratch);
  state.instanceCount += 1;
  return instanceId;
}

// Bollard / bench / dumpster — group yaw + part local offset을 함께 담은
// 매트릭스로 BatchedMesh instance를 등록. 각 part마다 scale이 다르면 unit
// 박스 + per-instance scale로 단일 geometry를 공유한다.
// 함수 프로퍼티 캐시 — buildDistrict() 호출 시점 기준 TDZ 회피.
function getFurnitureScratch() {
  if (getFurnitureScratch.cache) return getFurnitureScratch.cache;
  getFurnitureScratch.cache = {
    translation: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    scale: new THREE.Vector3(),
    euler: new THREE.Euler(),
    matrix: new THREE.Matrix4(),
    groupMatrix: new THREE.Matrix4(),
    localMatrix: new THREE.Matrix4(),
  };
  return getFurnitureScratch.cache;
}

function addGroupedPartInstance(state, groupX, groupY, groupZ, groupYaw, local) {
  const instanceId = state.mesh.addInstance(state.geometryId);
  const {
    translation, quaternion, scale, euler, groupMatrix, localMatrix, matrix,
  } = getFurnitureScratch();

  translation.set(groupX, groupY, groupZ);
  euler.set(0, groupYaw, 0);
  quaternion.setFromEuler(euler);
  scale.set(1, 1, 1);
  groupMatrix.compose(translation, quaternion, scale);

  translation.set(local.x ?? 0, local.y ?? 0, local.z ?? 0);
  euler.set(local.rx ?? 0, local.ry ?? 0, local.rz ?? 0);
  quaternion.setFromEuler(euler);
  scale.set(local.sx ?? 1, local.sy ?? 1, local.sz ?? 1);
  localMatrix.compose(translation, quaternion, scale);

  matrix.multiplyMatrices(groupMatrix, localMatrix);
  state.mesh.setMatrixAt(instanceId, matrix);
  state.instanceCount += 1;
  return instanceId;
}

function getBollardBatch() {
  if (getBollardBatch.state) return getBollardBatch.state;
  const geometry = new THREE.CylinderGeometry(0.12, 0.16, 0.92, 10);
  const material = new THREE.MeshStandardMaterial({
    color: 0xb8c4cf, emissive: 0x1f2d38, emissiveIntensity: 0.28, roughness: 0.46, metalness: 0.4,
  });
  getBollardBatch.state = makeStaticBatch("bollard", geometry, material, "BollardBatch", 32);
  return getBollardBatch.state;
}

function getBenchSlatBatch() {
  if (getBenchSlatBatch.state) return getBenchSlatBatch.state;
  const geometry = new THREE.BoxGeometry(2.8, 0.12, 0.28);
  const material = getBenchWoodMaterial();
  getBenchSlatBatch.state = makeStaticBatch("bench-slat", geometry, material, "BenchSlatBatch", 64);
  return getBenchSlatBatch.state;
}

function getBenchSeatBatch() {
  if (getBenchSeatBatch.state) return getBenchSeatBatch.state;
  const geometry = new THREE.BoxGeometry(2.8, 0.14, 0.36);
  const material = getBenchWoodMaterial();
  getBenchSeatBatch.state = makeStaticBatch("bench-seat", geometry, material, "BenchSeatBatch", 32);
  return getBenchSeatBatch.state;
}

function getBenchLegBatch() {
  if (getBenchLegBatch.state) return getBenchLegBatch.state;
  const geometry = new THREE.BoxGeometry(0.14, 0.56, 0.14);
  const material = getBenchFrameMaterial();
  getBenchLegBatch.state = makeStaticBatch("bench-leg", geometry, material, "BenchLegBatch", 48);
  return getBenchLegBatch.state;
}

function getBenchWoodMaterial() {
  if (getBenchWoodMaterial.cached) return getBenchWoodMaterial.cached;
  getBenchWoodMaterial.cached = new THREE.MeshStandardMaterial({
    color: 0x7a5837, roughness: 0.84, metalness: 0.05,
  });
  return getBenchWoodMaterial.cached;
}

function getBenchFrameMaterial() {
  if (getBenchFrameMaterial.cached) return getBenchFrameMaterial.cached;
  getBenchFrameMaterial.cached = new THREE.MeshStandardMaterial({
    color: 0x2f3946, roughness: 0.72, metalness: 0.26,
  });
  return getBenchFrameMaterial.cached;
}

function getDumpsterBodyBatch() {
  if (getDumpsterBodyBatch.state) return getDumpsterBodyBatch.state;
  const geometry = new THREE.BoxGeometry(2.6, 1.35, 1.28);
  const material = new THREE.MeshStandardMaterial({ color: 0x26543f, roughness: 0.82, metalness: 0.14 });
  getDumpsterBodyBatch.state = makeStaticBatch("dumpster-body", geometry, material, "DumpsterBodyBatch", 32);
  return getDumpsterBodyBatch.state;
}

function getDumpsterLidBatch() {
  if (getDumpsterLidBatch.state) return getDumpsterLidBatch.state;
  const geometry = new THREE.BoxGeometry(2.7, 0.12, 1.38);
  const material = new THREE.MeshStandardMaterial({ color: 0x3e6d53, roughness: 0.76, metalness: 0.12 });
  getDumpsterLidBatch.state = makeStaticBatch("dumpster-lid", geometry, material, "DumpsterLidBatch", 32);
  return getDumpsterLidBatch.state;
}

function getDumpsterWheelBatch() {
  if (getDumpsterWheelBatch.state) return getDumpsterWheelBatch.state;
  const geometry = new THREE.CylinderGeometry(0.12, 0.12, 0.12, 12);
  const material = new THREE.MeshStandardMaterial({ color: 0x101316, roughness: 0.92 });
  getDumpsterWheelBatch.state = makeStaticBatch("dumpster-wheel", geometry, material, "DumpsterWheelBatch", 128);
  return getDumpsterWheelBatch.state;
}

function addBatchInstance(state, x, y, z) {
  const instanceId = state.mesh.addInstance(state.geometryId);
  state.matrixScratch.identity();
  state.matrixScratch.setPosition(x, y, z);
  state.mesh.setMatrixAt(instanceId, state.matrixScratch);
  state.instanceCount += 1;
  return instanceId;
}

function addStreetLamp(x, z) {
  // pole / arm / head 모두 동일 geometry+material을 공유하는 BatchedMesh instance.
  addBatchInstance(getStreetLampPoleBatch(), x, 4, z);
  addBatchInstance(getStreetLampArmBatch(), x + 0.42, 7.8, z);
  addBatchInstance(getStreetLampHeadBatch(), x + 0.45, 7.55, z);
  registerSharedCollider(x, z, 0.7, 0.7);

  const light = QUALITY.useLampLights ? new THREE.PointLight(0xffb365, 5.2, 24, 2) : null;
  if (light) {
    light.position.set(x + 0.45, 7.2, z);
    scene.add(light);
  }

  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(4.8, 20),
    new THREE.MeshBasicMaterial({
      color: 0xffc070,
      transparent: true,
      opacity: 0.13,
      toneMapped: false,
      depthWrite: false,
    }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(x + 0.45, 0.09, z);
  scene.add(pool);

  world.animated.push({
    update(time) {
      pool.material.opacity = 0.11 + Math.sin(time * 2.1 + x * 0.03 + z * 0.02) * 0.02;
      if (light) {
        light.intensity = 5 + Math.sin(time * 2.4 + x * 0.04) * 0.3;
      }
    },
  });

  registerVehicleCollider(x, z, 1.15, 1.15);
}

// Stats.js 드로우콜 패널 + 콘솔 before/after 로그 -----------------------------
function logStreetLampDrawCalls() {
  const entries = [
    ["lamp pole", getStreetLampPoleBatch.state],
    ["lamp arm", getStreetLampArmBatch.state],
    ["lamp head", getStreetLampHeadBatch.state],
    ["curb strip", getCurbStripBatch.state],
    ["window panel", getWindowPanelBatch.state],
    ["bollard", getBollardBatch.state],
    ["bench slat", getBenchSlatBatch.state],
    ["bench seat", getBenchSeatBatch.state],
    ["bench leg", getBenchLegBatch.state],
    ["dumpster body", getDumpsterBodyBatch.state],
    ["dumpster lid", getDumpsterLidBatch.state],
    ["dumpster wheel", getDumpsterWheelBatch.state],
  ];
  let totalBefore = 0;
  for (const [label, state] of entries) {
    if (!state) continue;
    const before = state.instanceCount;
    totalBefore += before;
    console.log(
      `[DrawCall] ${label} — before(개별 Mesh)=${before} calls, ` +
      `after(BatchedMesh)=1 call, saved=${before - 1} ` +
      `(${((1 - 1 / before) * 100).toFixed(1)}% 감소)`,
    );
  }
  const totalAfter = entries.filter(([, s]) => s).length;
  console.log(
    `[DrawCall] total static batches — before=${totalBefore}, after=${totalAfter}, ` +
    `saved=${totalBefore - totalAfter} (${((1 - totalAfter / totalBefore) * 100).toFixed(1)}% 감소)`,
  );
  console.log(
    `[DrawCall] renderer.info.render — calls=${renderer.info.render.calls}, ` +
    `triangles=${renderer.info.render.triangles}, frame=${renderer.info.render.frame}`,
  );
}

function createResponseGate({ x, z, rotation, label }) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  group.visible = false;

  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(13.5, 4.8),
    new THREE.MeshBasicMaterial({
      color: 0xff5f76,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.12;
  group.add(strip);

  [-3.4, 3.4].forEach((offsetX) => {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 2.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x37414d, roughness: 0.72, metalness: 0.24 }),
    );
    post.position.set(offsetX, 1.3, 0);
    post.castShadow = true;
    group.add(post);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.28, 0.46),
      new THREE.MeshStandardMaterial({
        color: 0x1b1114,
        emissive: 0xff6d84,
        emissiveIntensity: 1.1,
        roughness: 0.24,
      }),
    );
    head.position.set(offsetX, 2.42, 0);
    group.add(head);

    const flare = new THREE.PointLight(0xff6177, 0, 14, 2);
    flare.position.set(offsetX, 2.3, 0);
    group.add(flare);

    world.animated.push({
      update(time) {
        const active = gameState.mission === "escape";
        const pulse = 0.45 + Math.abs(Math.sin(time * 5.4 + offsetX * 0.4)) * 1.8;
        head.material.emissiveIntensity = active ? pulse : 0.18;
        flare.intensity = active ? pulse * 1.5 : 0;
      },
    });
  });

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 0.8),
    new THREE.MeshBasicMaterial({
      map: createSignTexture(label, 0xff788d),
      transparent: true,
      toneMapped: false,
    }),
  );
  sign.position.set(0, 2.6, 0.3);
  group.add(sign);

  return {
    group,
    strip,
    position: new THREE.Vector3(x, 0, z),
    radius: 9.5,
  };
}

function addBench(position, rotation) {
  // 3 slats + 1 seat + 2 legs → BatchedMesh instances. rotation.y와 local offset을
  // 매트릭스로 합성해서 group 없이도 같은 배치 결과.
  const slatBatch = getBenchSlatBatch();
  for (let index = 0; index < 3; index += 1) {
    addGroupedPartInstance(slatBatch, position.x, position.y, position.z, rotation, {
      y: 0.56 + index * 0.26,
      z: 0.18 - index * 0.16,
    });
  }
  addGroupedPartInstance(getBenchSeatBatch(), position.x, position.y, position.z, rotation, {
    y: 0.46,
  });
  const legBatch = getBenchLegBatch();
  [-1.1, 1.1].forEach((x) => {
    addGroupedPartInstance(legBatch, position.x, position.y, position.z, rotation, {
      x, y: 0.23,
    });
  });
  registerVehicleCollider(position.x, position.z, 3.2, 1.2, rotation);
}

function addDumpster(position, rotation) {
  addGroupedPartInstance(getDumpsterBodyBatch(), position.x, position.y, position.z, rotation, {});
  addGroupedPartInstance(getDumpsterLidBatch(), position.x, position.y, position.z, rotation, {
    y: 0.74, rz: 0.06,
  });
  const wheelBatch = getDumpsterWheelBatch();
  [-0.95, 0.95].forEach((x) => {
    [0.46, -0.46].forEach((z) => {
      addGroupedPartInstance(wheelBatch, position.x, position.y, position.z, rotation, {
        x, y: -0.58, z, rz: Math.PI / 2,
      });
    });
  });
  registerSharedCollider(position.x, position.z, 2.9, 1.6, rotation);
}

function addNeonKiosk(position, rotation, color, label) {
  const group = new THREE.Group();

  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.6, 2.3),
    new THREE.MeshStandardMaterial({ color: 0x12161f, roughness: 0.74, metalness: 0.12 }),
  );
  shell.position.y = 1.3;
  shell.castShadow = true;
  group.add(shell);

  const window = new THREE.Mesh(
    new THREE.BoxGeometry(2.5, 1.55, 0.08),
    new THREE.MeshStandardMaterial({
      color: 0xb8dbff,
      emissive: 0x15384c,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.4,
      roughness: 0.08,
    }),
  );
  window.position.set(0, 1.45, 1.18);
  group.add(window);

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 0.7),
    new THREE.MeshBasicMaterial({ map: createSignTexture(label, color), transparent: true, toneMapped: false }),
  );
  sign.position.set(0, 2.56, 1.21);
  group.add(sign);

  if (QUALITY.useKioskLights) {
    const light = new THREE.PointLight(color, 3.4, 16, 2);
    light.position.set(0, 2.2, 1.8);
    group.add(light);
  }

  group.position.copy(position);
  group.rotation.y = rotation;
  scene.add(group);
  registerSharedCollider(position.x, position.z, 3.3, 2.5, rotation);
}

function addTrafficSignals() {
  // Signals stand on the curb corners of the central intersection, arm overhanging the road.
  const poles = [
    { x: -14, z: -14, rot: 0.35, color: 0xff4f6c },
    { x: 14, z: -14, rot: -0.35, color: 0x5aff9c },
    { x: -14, z: 14, rot: Math.PI + 0.35, color: 0x5aff9c },
    { x: 14, z: 14, rot: Math.PI - 0.35, color: 0xffd45a },
  ];

  poles.forEach(({ x, z, rot, color }) => {
    const pole = new THREE.Group();
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.12, 6.8, 8),
      new THREE.MeshStandardMaterial({ color: 0x39424d, roughness: 0.72, metalness: 0.24 }),
    );
    mast.position.y = 3.4;
    pole.add(mast);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.12, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x414b57, roughness: 0.7, metalness: 0.22 }),
    );
    arm.position.set(0.84, 6.36, 0);
    pole.add(arm);

    const signal = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.92, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x171d24, roughness: 0.68, metalness: 0.12 }),
    );
    signal.position.set(1.55, 5.9, 0);
    pole.add(signal);

    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x0d1014, emissive: color, emissiveIntensity: 1.9 }),
    );
    lamp.position.set(1.55, 6.02, 0.19);
    pole.add(lamp);

    if (QUALITY.useSignalLights) {
      const glow = new THREE.PointLight(color, 1.1, 7, 2);
      glow.position.set(1.55, 6.02, 0.2);
      pole.add(glow);
    }

    pole.position.set(x, 0, z);
    pole.rotation.y = rot;
    scene.add(pole);
    registerSharedCollider(x, z, 0.9, 0.9);
  });
}

function addBollards() {
  // Bollards sit on the curb line just past the asphalt edge.
  const positions = [
    [-44, 58], [-40, 58], [-36, 58], [16, -58], [20, -58], [24, -58],
    [-58, -12], [-58, -8], [58, 10], [58, 14],
  ];
  const batch = getBollardBatch();
  positions.forEach(([x, z]) => {
    addBatchInstance(batch, x, 0.46, z);
    registerVehicleCollider(x, z, 0.55, 0.55);
  });
}

function addBusStop(position, rotation) {
  const stop = new THREE.Group();

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 2.2), materials.sidewalk);
  base.position.y = 0.08;
  stop.add(base);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.24, 2),
    new THREE.MeshStandardMaterial({ color: 0x151b25, roughness: 0.74, metalness: 0.18 }),
  );
  roof.position.y = 2.5;
  stop.add(roof);

  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0xa8d8ff,
    emissive: 0x17344b,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.35,
    roughness: 0.08,
  });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 1.9), glassMaterial);
  wall.position.set(-2.9, 1.3, 0);
  stop.add(wall);

  const back = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.1, 0.12), glassMaterial);
  back.position.set(0, 1.2, -0.94);
  stop.add(back);

  stop.position.copy(position);
  stop.rotation.y = rotation;
  scene.add(stop);
  registerVehicleCollider(position.x, position.z, 6.8, 2.4, rotation);
}

function createBackdropTowers() {
  // Positions placed well outside the road grid (road footprint extends to ±126 for the
  // outer ring) and avoiding the z=0 and x=0 central boulevards, which run edge-to-edge.
  const positions = [
    [-140, -140], [140, -140], [-140, 140], [140, 140],
    [-140, 68], [140, -68], [68, 140],
  ];
  positions.forEach(([x, z], index) => {
    const height = 26 + index * 8;
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(18, height, 18),
      new THREE.MeshStandardMaterial({ color: 0x0d131d, roughness: 0.94, metalness: 0.1 }),
    );
    tower.position.set(x, height * 0.5, z);
    scene.add(tower);
    registerSharedCollider(x, z, 18, 18);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 10, 10),
      new THREE.MeshStandardMaterial({
        color: 0x14070b,
        emissive: index % 2 === 0 ? 0xff664e : 0x6ac9ff,
        emissiveIntensity: 1.2,
        roughness: 0.18,
      }),
    );
    beacon.position.set(x, height + 1.2, z);
    scene.add(beacon);

    world.animated.push({
      update(time) {
        beacon.material.emissiveIntensity = 0.5 + Math.abs(Math.sin(time * (1.4 + index * 0.12))) * 1.4;
      },
    });
  });
}

function createSearchLights() {
  const rigs = [
    { x: -64, z: -62, color: 0xff79aa, speed: 0.34, offset: 0 },
    { x: 40, z: -60, color: 0x5fdcff, speed: -0.28, offset: 1.7 },
    { x: -12, z: 14, color: 0xc77bff, speed: 0.3, offset: 3.1 },
  ];

  rigs.forEach(({ x, z, color, speed, offset }) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 18, z);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 3.2, 32, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 15;
    beam.rotation.z = Math.PI * 0.12;
    pivot.add(beam);

    if (QUALITY.useSearchlightGlow) {
      const lamp = new THREE.PointLight(color, 1.8, 18, 2);
      lamp.position.set(0, 1.4, 0);
      pivot.add(lamp);
    }

    scene.add(pivot);

    world.animated.push({
      update(time) {
        pivot.rotation.y = Math.sin(time * speed + offset) * 1.2;
        beam.rotation.z = 0.24 + Math.sin(time * 0.42 + offset) * 0.06;
        beam.material.opacity = 0.08 + Math.abs(Math.sin(time * 0.7 + offset)) * 0.05;
      },
    });
  });
}

function addCrates(origin) {
  for (let index = 0; index < 6; index += 1) {
    const x = origin[0] + (index % 3) * 2.2;
    const z = origin[1] + Math.floor(index / 3) * 2.2;
    addBox([1.5, 1.5, 1.5], [x, 0.95, z], materials.crate, true);
  }
}

function createParkedCar(position, rotation, color) {
  const parked = createCar({
    label: "Parked",
    position,
    rotation,
    bodyColor: color,
    roofColor: 0xdbe1eb,
    trimColor: 0xf5f6f9,
    headlightColor: 0xf7e7d2,
    police: false,
    realHeadlights: false,
  });
  parked.group.scale.setScalar(0.92);
  parked.group.position.copy(position);
  parked.group.rotation.y = rotation;
  parked.collisionRadius = CAR_RADIUS * 0.9;
  scene.add(parked.group);
  civilianCars.push(parked);
  registerDriveZone(position.x, position.z, 7.6, 11.4, rotation);
  return parked;
}

function createTraffic() {
  // Loops run along actual road corners so traffic cars stay inside the drive-zone grid.
  // Loop 1 uses z=±70/±88 corners to avoid crowding the getaway spawn at (-28, ~48).
  const loops = [
    {
      waypoints: [
        new THREE.Vector3(-88, 0, -46),
        new THREE.Vector3(-88, 0, 46),
        new THREE.Vector3(-46, 0, 46),
        new THREE.Vector3(-46, 0, 88),
        new THREE.Vector3(46, 0, 88),
        new THREE.Vector3(46, 0, -46),
        new THREE.Vector3(88, 0, -46),
        new THREE.Vector3(88, 0, -88),
        new THREE.Vector3(-88, 0, -88),
      ],
      colors: [0x32d1ff, 0xb56dff, 0xffab3d],
      speed: 14.2,
    },
    {
      waypoints: [
        new THREE.Vector3(-88, 0, -88),
        new THREE.Vector3(88, 0, -88),
        new THREE.Vector3(88, 0, 88),
        new THREE.Vector3(-88, 0, 88),
      ],
      colors: [0xff6b71, 0x58eaa9, 0x6585ff, 0xffa451],
      speed: 15.2,
    },
    {
      waypoints: [
        new THREE.Vector3(-118, 0, -118),
        new THREE.Vector3(-118, 0, 118),
        new THREE.Vector3(118, 0, 118),
        new THREE.Vector3(118, 0, -118),
      ],
      colors: [0x5fb3ff, 0xff8f63, 0x7bffc9, 0xd184ff],
      speed: 16.4,
    },
  ];

  loops.slice(0, QUALITY.trafficLoopCount).forEach((loop, loopIndex) => {
    loop.colors.forEach((color, colorIndex) => {
      const waypointIndex = (loopIndex + colorIndex) % loop.waypoints.length;
      const start = loop.waypoints[waypointIndex];
      const next = loop.waypoints[(waypointIndex + 1) % loop.waypoints.length];
      const heading = Math.atan2(next.x - start.x, next.z - start.z);
      const trafficCar = createCar({
        label: `Traffic${loopIndex}${colorIndex}`,
        displayName: "Street Sedan",
        position: start.clone(),
        rotation: heading,
        bodyColor: color,
        roofColor: 0xd8e2f0,
        trimColor: 0xf6fbff,
        headlightColor: 0xf8e8ca,
        police: false,
        realHeadlights: false,
      });
      trafficCar.group.scale.setScalar(0.94);
      trafficCar.collisionRadius = CAR_RADIUS * 0.92;
      civilianCars.push(trafficCar);
      trafficCars.push({
        car: trafficCar,
        waypoints: loop.waypoints,
        targetIndex: (waypointIndex + 1) % loop.waypoints.length,
        spawnTargetIndex: (waypointIndex + 1) % loop.waypoints.length,
        cruiseSpeed: loop.speed - colorIndex * 0.9,
        avoidBias: (loopIndex + colorIndex) % 2 === 0 ? 1 : -1,
      });
      scene.add(trafficCar.group);
    });
  });
}

// Function-property cache — buildDistrict() runs before module-level const/let
// declarations below it, so we stash statics on the function itself (hoisted) to
// avoid TDZ errors. `var`/function-props are initialized at hoist time.
function getPedStatics() {
  if (getPedStatics.cache) return getPedStatics.cache;
  const nodes = [];
  const offsets = [14, 34, 58, 77, 99, 108];
  for (const a of offsets) {
    for (const b of offsets) {
      nodes.push(new THREE.Vector3(a, 0, b));
      nodes.push(new THREE.Vector3(-a, 0, b));
      nodes.push(new THREE.Vector3(a, 0, -b));
      nodes.push(new THREE.Vector3(-a, 0, -b));
    }
  }
  getPedStatics.cache = {
    nodes,
    palettes: [
      { jacketColor: 0x9e3f3f, pantsColor: 0x2a2a36, skinColor: 0xd6a68a, bootColor: 0x141821 },
      { jacketColor: 0x3f5f9e, pantsColor: 0x24242c, skinColor: 0xb98368, bootColor: 0x0f1117 },
      { jacketColor: 0x3f9e6b, pantsColor: 0x2e2e2e, skinColor: 0xdab090, bootColor: 0x1a1a1a },
      { jacketColor: 0x9e7a3f, pantsColor: 0x262025, skinColor: 0xa77a5f, bootColor: 0x14121a },
      { jacketColor: 0x7a3f9e, pantsColor: 0x2c242c, skinColor: 0xc19376, bootColor: 0x1a1422 },
      { jacketColor: 0xc4a44e, pantsColor: 0x302a1f, skinColor: 0xcb9575, bootColor: 0x1a1512 },
      { jacketColor: 0x4fa3c8, pantsColor: 0x1e262b, skinColor: 0xd6a68a, bootColor: 0x0f151a },
      { jacketColor: 0xc85074, pantsColor: 0x2a1f26, skinColor: 0xb98368, bootColor: 0x18121a },
      { jacketColor: 0x2e7d5a, pantsColor: 0x1a2220, skinColor: 0xc49778, bootColor: 0x0c1412 },
      { jacketColor: 0xb86b3e, pantsColor: 0x22201c, skinColor: 0xa97656, bootColor: 0x141210 },
    ],
  };
  return getPedStatics.cache;
}

// NPCs use Soldier.glb cloned via SkeletonUtils so every ped is a proper human
// rig with its own AnimationMixer. Count dropped from 42 → 16 because skinned
// mesh draws + per-ped mixer updates are an order of magnitude pricier than
// the prior InstancedMesh path. Variety comes from per-clone material tint,
// random scale (±8%), and walk clip timeScale jitter.
function createPedestrians() {
  const { nodes, palettes } = getPedStatics();
  const PED_COUNT = 16;
  const loader = new GLTFLoader();
  loader.load(
    "mixamo/Soldier.glb",
    (gltf) => {
      const clips = gltf.animations;
      const byName = Object.fromEntries(clips.map((c) => [c.name, c]));
      const walkClip = byName.Walk ?? byName.Walking ?? clips[1] ?? clips[0];
      for (let index = 0; index < PED_COUNT; index += 1) {
        const palette = palettes[index % palettes.length];
        const scale = 0.92 + Math.random() * 0.16;
        const spawnNode = nodes[Math.floor(Math.random() * nodes.length)];
        const model = SkeletonUtils.clone(gltf.scene);
        model.traverse((obj) => {
          if (obj.isMesh || obj.isSkinnedMesh) {
            obj.castShadow = true;
            obj.receiveShadow = false;
            obj.frustumCulled = false;
            // Clone material so per-ped color tint doesn't leak across clones.
            if (Array.isArray(obj.material)) {
              obj.material = obj.material.map((m, i) => {
                const cm = m.clone();
                cm.color = new THREE.Color(
                  i === 0 ? palette.jacketColor : palette.pantsColor,
                );
                return cm;
              });
            } else {
              obj.material = obj.material.clone();
              obj.material.color = new THREE.Color(palette.jacketColor);
            }
          }
        });
        model.rotation.y = Math.PI;  // Soldier faces -Z by default.
        model.scale.setScalar(1.0 * scale);
        const group = new THREE.Group();
        group.add(model);
        group.position.copy(spawnNode);
        scene.add(group);

        const mixer = new THREE.AnimationMixer(model);
        const walkAction = mixer.clipAction(walkClip);
        walkAction.timeScale = 0.9 + Math.random() * 0.4;
        walkAction.time = Math.random() * walkClip.duration;  // desync cycles
        walkAction.play();

        pedestrians.push({
          group,
          mixer,
          position: spawnNode.clone(),
          target: pickPedTarget(spawnNode),
          scale,
          yaw: 0,
          speed: 1.3 + Math.random() * 0.9,
          animTickAccum: Math.random() * 0.1,
        });
      }
    },
    undefined,
    (err) => { console.error("Pedestrian glb load failed", err); },
  );
}

function pickPedTarget(from) {
  // Choose a nearby node (same X or same Z axis) so peds prefer walking straight
  // along a sidewalk rather than teleport-cutting diagonally across blocks.
  const { nodes } = getPedStatics();
  const candidates = nodes.filter((node) => {
    if (node === from) return false;
    const dx = Math.abs(node.x - from.x);
    const dz = Math.abs(node.z - from.z);
    const aligned = dx < 0.1 || dz < 0.1;
    const close = Math.hypot(dx, dz) < 50;
    return aligned && close;
  });
  if (candidates.length === 0) {
    return nodes[Math.floor(Math.random() * nodes.length)].clone();
  }
  return candidates[Math.floor(Math.random() * candidates.length)].clone();
}

function updatePedestrians(dt) {
  // Soldier.glb clones each own a skinned rig + AnimationMixer. Per-frame:
  // advance waypoint motion, rotate group to face travel direction, sample
  // ground height for sidewalk step-up, then tick the mixer. Array is empty
  // until the glTF load callback pushes peds in; no-op on boot frames.
  for (const ped of pedestrians) {
    const toTargetX = ped.target.x - ped.position.x;
    const toTargetZ = ped.target.z - ped.position.z;
    const distance = Math.hypot(toTargetX, toTargetZ);
    if (distance < 0.9) {
      ped.target = pickPedTarget(ped.position);
      continue;
    }
    const invD = 1 / distance;
    const dirX = toTargetX * invD;
    const dirZ = toTargetZ * invD;
    ped.position.x += dirX * ped.speed * dt;
    ped.position.z += dirZ * ped.speed * dt;
    ped.yaw = Math.atan2(dirX, dirZ);

    const groundY = sampleGroundHeight(ped.position.x, ped.position.z);
    ped.group.position.set(ped.position.x, groundY, ped.position.z);
    ped.group.rotation.y = ped.yaw;
    ped.mixer.update(dt);
  }
}

function createPlayer() {
  // player.group stays at y=1.72 throughout this file (legacy convention from
  // the box humanoid whose center sat at waist). glTF Soldier has feet at y=0,
  // so we add a visualRoot child with y=-1.72 to cancel the offset and land
  // feet on the ground plane. Model is loaded async — state.mixer/actions are
  // null until the Soldier.glb GLTFLoader callback fires.
  const group = new THREE.Group();
  const visualRoot = new THREE.Group();
  // y = -(group y offset 1.72) + feet-lift so boots sit on ground.
  // Bump up a little from -1.72 to keep the Soldier from clipping into asphalt.
  visualRoot.position.y = -1.65;
  group.add(visualRoot);

  const state = {
    group,
    visualRoot,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    yaw: 0,
    cameraYaw: Math.PI * 0.84,
    cameraPitch: 0.34,
    jumpVelocity: 0,
    jumpOffset: 0,
    inCar: null,
    nearbyRide: null,
    walkPhase: 0,
    mixer: null,
    actions: null,
  };

  const loader = new GLTFLoader();
  loader.load(
    "mixamo/RobotExpressive.glb",
    (gltf) => {
      const model = gltf.scene;
      model.traverse((obj) => {
        if (obj.isMesh || obj.isSkinnedMesh) {
          obj.castShadow = true;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
        }
      });
      // RobotExpressive faces +Z (same as our yaw=0 convention), no flip needed.
      model.scale.setScalar(0.52);
      visualRoot.add(model);
      state.mixer = new THREE.AnimationMixer(model);
      const byName = Object.fromEntries(gltf.animations.map((clip) => [clip.name, clip]));
      const makeAction = (clip) => {
        const action = state.mixer.clipAction(clip);
        action.play();
        action.setEffectiveWeight(0);
        return action;
      };
      // RobotExpressive names anims "Walking"/"Running"; Soldier uses "Walk"/"Run".
      // Accept both so swapping models doesn't break the crossfade.
      const idleClip = byName.Idle ?? gltf.animations[0];
      const walkClip = byName.Walking ?? byName.Walk ?? idleClip;
      const runClip = byName.Running ?? byName.Run ?? walkClip;
      state.actions = {
        idle: makeAction(idleClip),
        walk: makeAction(walkClip),
        run: makeAction(runClip),
      };
      state.actions.idle.setEffectiveWeight(1);
    },
    undefined,
    (err) => { console.error("Player glb load failed", err); },
  );

  return state;
}

function createCar(options) {
  const group = new THREE.Group();
  const realHeadlights = options.realHeadlights ?? Boolean(options.police || options.objectiveMarker);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: options.bodyColor,
    roughness: 0.26,
    metalness: 0.48,
  });
  const trimMaterial = new THREE.MeshStandardMaterial({
    color: options.trimColor,
    roughness: 0.3,
    metalness: 0.3,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0xcbe7ff,
    emissive: 0x18364d,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.7,
    roughness: 0.06,
    metalness: 0.16,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.96, 6.6), bodyMaterial);
  body.position.y = 1.02;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.48, 2.1), bodyMaterial);
  hood.position.set(0, 1.25, 2.2);
  hood.rotation.x = -0.12;
  hood.castShadow = true;
  group.add(hood);

  const trunk = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.4, 1.8), bodyMaterial);
  trunk.position.set(0, 1.22, -2.25);
  trunk.rotation.x = 0.08;
  group.add(trunk);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.28, 1.02, 3.15), trimMaterial);
  cabin.position.set(0, 1.8, -0.08);
  cabin.castShadow = true;
  group.add(cabin);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.76, 0.12), glassMaterial);
  windshield.position.set(0, 1.8, 1.28);
  windshield.rotation.x = -0.58;
  group.add(windshield);

  const rearGlass = windshield.clone();
  rearGlass.position.z = -1.42;
  rearGlass.rotation.x = 0.5;
  group.add(rearGlass);

  const sideWindowGeometry = new THREE.BoxGeometry(0.12, 0.74, 1.52);
  const leftWindow = new THREE.Mesh(sideWindowGeometry, glassMaterial);
  leftWindow.position.set(-1.15, 1.78, -0.06);
  group.add(leftWindow);
  const rightWindow = leftWindow.clone();
  rightWindow.position.x *= -1;
  group.add(rightWindow);

  for (let index = 0; index < 4; index += 1) {
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 0.46, 18),
      new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.94 }),
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(index % 2 === 0 ? -1.84 : 1.84, 0.56, index < 2 ? 1.95 : -1.95);
    wheel.castShadow = true;
    group.add(wheel);
  }

  const bumperFront = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.32, 0.28), trimMaterial);
  bumperFront.position.set(0, 0.78, 3.25);
  group.add(bumperFront);

  const bumperRear = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.28, 0.28), trimMaterial);
  bumperRear.position.set(0, 0.76, -3.24);
  group.add(bumperRear);

  const headTrailMaterial = new THREE.MeshBasicMaterial({
    color: options.headlightColor,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    toneMapped: false,
  });
  const headTrailLeft = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 5.6), headTrailMaterial.clone());
  headTrailLeft.position.set(-0.94, 0.08, 5.72);
  headTrailLeft.rotation.x = -Math.PI / 2;
  group.add(headTrailLeft);
  const headTrailRight = headTrailLeft.clone();
  headTrailRight.material = headTrailMaterial.clone();
  headTrailRight.position.x = 0.94;
  group.add(headTrailRight);

  const tailTrailMaterial = new THREE.MeshBasicMaterial({
    color: 0xff5866,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    toneMapped: false,
  });
  const tailTrail = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.8), tailTrailMaterial);
  tailTrail.position.set(0, 0.07, -4.85);
  tailTrail.rotation.x = -Math.PI / 2;
  group.add(tailTrail);

  if (options.police) {
    const doorPanel = new THREE.Mesh(
      new THREE.BoxGeometry(3.34, 0.82, 2.55),
      new THREE.MeshStandardMaterial({ color: 0xecf0f5, roughness: 0.32, metalness: 0.22 }),
    );
    doorPanel.position.set(0, 1.12, -0.05);
    group.add(doorPanel);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.36, 0.18, 2.6),
      new THREE.MeshStandardMaterial({
        color: 0x4dd7ff,
        emissive: 0x093747,
        emissiveIntensity: 0.55,
        roughness: 0.22,
      }),
    );
    stripe.position.set(0, 1.42, -0.05);
    group.add(stripe);
  }

  const headlightLeft = createLightBox(options.headlightColor, new THREE.Vector3(-0.96, 0.98, 3.12), true);
  const headlightRight = createLightBox(options.headlightColor, new THREE.Vector3(0.96, 0.98, 3.12), true);
  const taillightLeft = createLightBox(0xff4f4f, new THREE.Vector3(-0.98, 0.98, -3.14), false);
  const taillightRight = createLightBox(0xff4f4f, new THREE.Vector3(0.98, 0.98, -3.14), false);
  group.add(headlightLeft.mesh, headlightRight.mesh, taillightLeft.mesh, taillightRight.mesh);

  const headGlowLeft = realHeadlights ? new THREE.PointLight(options.headlightColor, 1.15, 18, 2) : null;
  if (headGlowLeft) {
    headGlowLeft.position.copy(headlightLeft.mesh.position).add(new THREE.Vector3(0, 0, 1.1));
    group.add(headGlowLeft);
  }
  const headGlowRight = realHeadlights ? new THREE.PointLight(options.headlightColor, 1.15, 18, 2) : null;
  if (headGlowRight) {
    headGlowRight.position.copy(headlightRight.mesh.position).add(new THREE.Vector3(0, 0, 1.1));
    group.add(headGlowRight);
  }

  let policeLeft = null;
  let policeRight = null;
  let sirenLeft = null;
  let sirenRight = null;
  if (options.police) {
    policeLeft = createLightBox(0x4dd7ff, new THREE.Vector3(-0.42, 2.42, -0.1), true);
    policeRight = createLightBox(0xff4d7f, new THREE.Vector3(0.42, 2.42, -0.1), true);
    sirenLeft = new THREE.PointLight(0x4dd7ff, 0, 18, 2);
    sirenLeft.position.copy(policeLeft.mesh.position);
    sirenRight = new THREE.PointLight(0xff4d7f, 0, 18, 2);
    sirenRight.position.copy(policeRight.mesh.position);
    group.add(policeLeft.mesh, policeRight.mesh, sirenLeft, sirenRight);
  }

  group.position.copy(options.position);
  group.rotation.y = options.rotation;
  const objectiveMarker = options.objectiveMarker ? createObjectiveMarker() : null;
  if (objectiveMarker) {
    objectiveMarker.group.position.set(0, 7.1, 0);
    group.add(objectiveMarker.group);
  }
  const damageFx = createDamageFx();
  damageFx.group.position.set(0, 2.7, -0.2);
  group.add(damageFx.group);

  return {
    label: options.label,
    displayName: options.displayName ?? (options.police ? "Patrol Interceptor" : "Street Sedan"),
    group,
    body,
    cabin,
    position: options.position.clone(),
    rotation: options.rotation,
    speed: 0,
    headlightLeft,
    headlightRight,
    taillightLeft,
    taillightRight,
    headGlowLeft,
    headGlowRight,
    headTrailLeft,
    headTrailRight,
    tailTrail,
    policeLeft,
    policeRight,
    sirenLeft,
    sirenRight,
    objectiveMarker,
    damageFx,
    spawnPosition: options.position.clone(),
    spawnRotation: options.rotation,
    isPolice: Boolean(options.police),
    collisionRadius: options.collisionRadius ?? CAR_RADIUS,
    maxIntegrity: options.maxIntegrity ?? 100,
    integrity: options.maxIntegrity ?? 100,
    damageUntil: 0,
  };
}

function createLightBox(color, position, bright) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.18, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x111318,
      emissive: color,
      emissiveIntensity: bright ? 1.48 : 0.86,
      roughness: 0.18,
      metalness: 0.08,
    }),
  );
  mesh.position.copy(position);
  return { mesh };
}

function createObjectiveMarker() {
  const group = new THREE.Group();

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 1.5, 9.5, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffb15a,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  beam.position.y = 3.8;
  group.add(beam);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.4, 0.11, 14, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffb86e,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      color: 0xffd1a0,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  halo.scale.set(2.3, 2.3, 1);
  halo.position.y = 6.7;
  group.add(halo);

  return { group, beam, ring, halo };
}

function createInteractionMarker() {
  const group = new THREE.Group();

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.08, 12, 40),
    new THREE.MeshBasicMaterial({
      color: 0x7ae6ff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const chevron = new THREE.Mesh(
    new THREE.ConeGeometry(0.34, 0.7, 3),
    new THREE.MeshBasicMaterial({
      color: 0xdaf8ff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  chevron.position.y = 1.2;
  chevron.rotation.x = Math.PI;
  group.add(chevron);

  group.visible = false;
  return { group, ring, chevron };
}

function createDamageFx() {
  const group = new THREE.Group();
  group.visible = false;

  const plumes = [];
  for (let index = 0; index < 3; index += 1) {
    const plume = new THREE.Sprite(
      new THREE.SpriteMaterial({
        color: index === 0 ? 0xffa768 : 0x8fa4bf,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    plume.position.set((index - 1) * 0.18, 0.5 + index * 0.32, (Math.random() - 0.5) * 0.12);
    plume.scale.setScalar(0.8 + index * 0.22);
    group.add(plume);
    plumes.push(plume);
  }

  return { group, plumes };
}

function createDeliveryZone(position) {
  const group = new THREE.Group();

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(DELIVERY_RADIUS, 0.24, 20, 90),
    new THREE.MeshStandardMaterial({
      color: 0x75ff9a,
      emissive: 0x26c24e,
      emissiveIntensity: 1.15,
      roughness: 0.18,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const disk = new THREE.Mesh(
    new THREE.CylinderGeometry(DELIVERY_RADIUS * 0.9, DELIVERY_RADIUS * 0.9, 0.12, 40),
    new THREE.MeshStandardMaterial({
      color: 0x6fff9a,
      emissive: 0x1c8640,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.34,
      roughness: 0.28,
    }),
  );
  disk.position.y = 0.06;
  group.add(disk);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 3.2, 14, 28, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x7affb1,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  beam.position.y = 7;
  group.add(beam);

  group.position.copy(position);
  group.visible = false;

  world.animated.push({
    update(time) {
      if (!group.visible) {
        return;
      }
      ring.rotation.z = time * 0.75;
      disk.material.opacity = 0.28 + Math.sin(time * 3) * 0.06;
      beam.scale.setScalar(0.94 + Math.sin(time * 2.2) * 0.04);
    },
  });

  return { group, position, ring, disk, beam };
}

function disposeTextureCache() {
  textureCache.ground.forEach((texture) => texture.dispose());
  textureCache.ground.clear();
  textureCache.road.forEach((texture) => texture.dispose());
  textureCache.road.clear();
  if (textureCache.sidewalk) {
    textureCache.sidewalk.dispose();
    textureCache.sidewalk = null;
  }
  textureCache.sign.forEach((texture) => texture.dispose());
  textureCache.sign.clear();
}

function disposeMaterial(material) {
  if (!material) {
    return;
  }

  const disposeOne = (entry) => {
    if (!entry || !entry.isMaterial) {
      return;
    }

    Object.values(entry).forEach((value) => {
      if (value?.isTexture) {
        value.dispose();
      }
    });
    entry.dispose();
  };

  if (Array.isArray(material)) {
    material.forEach(disposeOne);
    return;
  }
  disposeOne(material);
}

function disposeSceneResources() {
  if (runtimeDisposed) {
    return;
  }
  runtimeDisposed = true;

  scene.traverse((object) => {
    if (object.geometry?.dispose) {
      object.geometry.dispose();
    }
    disposeMaterial(object.material);
  });

  composer.dispose?.();
  renderer.dispose();
  disposeTextureCache();
}

function setupInput() {
  if (typeof window.__nightDriftInputCleanup === "function") {
    window.__nightDriftInputCleanup();
  }

  const handleResize = () => onResize();
  const handleBlur = () => keys.clear();
  const handleStartClick = () => {
    startRun();
  };

  const handleKeyDown = (event) => {
    if (event.repeat) {
      return;
    }

    if (!gameState.started && event.code === "Enter") {
      startRun();
      return;
    }

    keys.add(event.code);

    if (event.code === "Space" && !player.inCar && player.jumpOffset <= 0.001) {
      player.jumpVelocity = 8.6;
    }

    if (event.code === "KeyE") {
      handleInteract();
    }

    if (event.code === "KeyR" && (gameState.mission === "success" || gameState.mission === "busted")) {
      resetMission();
    }
  };

  const handleKeyUp = (event) => {
    keys.delete(event.code);
  };

  const handleCanvasClick = async () => {
    if (!gameState.started) {
      startRun();
      return;
    }
    if (!document.pointerLockElement) {
      await canvas.requestPointerLock();
    }
  };

  const handlePointerLockChange = () => {
    gameState.pointerLocked = document.pointerLockElement === canvas;
  };

  const handleMouseMove = (event) => {
    if (!gameState.pointerLocked) {
      return;
    }
    applyLookDelta(event.movementX, event.movementY);
  };

  const handlePageHide = () => {
    disposeSceneResources();
    if (window.__nightDriftInputCleanup === cleanupInput) {
      cleanupInput();
    }
    if (window.__nightDriftTeardown === teardownRuntime) {
      delete window.__nightDriftTeardown;
    }
  };

  const cleanupInput = () => {
    window.removeEventListener("resize", handleResize);
    window.removeEventListener("blur", handleBlur);
    window.removeEventListener("pagehide", handlePageHide);
    ui.startButton.removeEventListener("click", handleStartClick);
    document.removeEventListener("keydown", handleKeyDown);
    document.removeEventListener("keyup", handleKeyUp);
    canvas.removeEventListener("click", handleCanvasClick);
    document.removeEventListener("pointerlockchange", handlePointerLockChange);
    document.removeEventListener("mousemove", handleMouseMove);
    if (window.__nightDriftInputCleanup === cleanupInput) {
      delete window.__nightDriftInputCleanup;
    }
  };

  const teardownRuntime = () => {
    cleanupInput();
    disposeSceneResources();
  };

  window.addEventListener("resize", handleResize);
  window.addEventListener("blur", handleBlur);
  window.addEventListener("pagehide", handlePageHide, { once: true });
  ui.startButton.addEventListener("click", handleStartClick);
  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);
  canvas.addEventListener("click", handleCanvasClick);
  document.addEventListener("pointerlockchange", handlePointerLockChange);
  document.addEventListener("mousemove", handleMouseMove);

  window.__nightDriftInputCleanup = cleanupInput;
  window.__nightDriftTeardown = teardownRuntime;
}

function startRun() {
  if (gameState.started) {
    return;
  }
  gameState.started = true;
  ui.startScreen.classList.add("is-hidden");
  showBanner(ACTIVE_MISSION.bannerIntro);
  ui.startHint.textContent = "Scene active. Click once if the camera is not already locked.";
  setTimeout(() => {
    if (!document.pointerLockElement) {
      canvas.requestPointerLock().catch(() => {});
    }
  }, 120);
}

function applyLookDelta(deltaX, deltaY) {
  player.cameraYaw -= deltaX * 0.0025;
  player.cameraPitch = THREE.MathUtils.clamp(player.cameraPitch - deltaY * 0.0021, -0.26, 0.92);
}

function updateMission(dt) {
  if (!gameState.started) {
    return;
  }
  gameState.bannerTimer = Math.max(0, gameState.bannerTimer - dt);

  if (gameState.mission === "find-car" && player.inCar === getawayCar) {
    gameState.mission = "escape";
    deliveryZone.group.visible = true;
    ui.objective.textContent = "Cops are moving. Keep the coupe alive and slide it into the green extraction ring.";
    showBanner("Objective Updated");
  }

  if (gameState.mission !== "escape") {
    gameState.heat = Math.max(0, gameState.heat - 26 * dt);
    return;
  }

  const chaseTarget = player.inCar === getawayCar ? getawayCar.position : player.position;
  let nearestPolice = Infinity;
  policeCars.forEach((car) => {
    nearestPolice = Math.min(nearestPolice, car.position.distanceTo(chaseTarget));
  });

  let gatePressure = 0;
  if (player.inCar === getawayCar) {
    world.responseGates.forEach((gate) => {
      const distance = getawayCar.position.distanceTo(gate.position);
      if (distance < gate.radius) {
        gatePressure = Math.max(gatePressure, 1 - distance / gate.radius);
      }
    });
  }

  if (nearestPolice < 21) {
    gameState.heat += (21 - nearestPolice) * 7.8 * dt;
  } else {
    gameState.heat -= 12.4 * dt;
  }
  if (gatePressure > 0) {
    gameState.heat += gatePressure * 18 * dt;
    if (gatePressure > 0.62) {
      gameState.promptText = "Patrol scanner is locking the coupe";
    }
  }
  gameState.heat = THREE.MathUtils.clamp(gameState.heat, 0, MAX_HEAT);

  if (player.inCar === getawayCar && getawayCar.position.distanceTo(deliveryZone.position) < DELIVERY_RADIUS - 0.9) {
    gameState.mission = "success";
    gameState.heat = 0;
    deliveryZone.group.visible = false;
    ui.objective.textContent = "Drop complete. Press R to reset and run the district again.";
    showBanner("Clean Exit");
  } else if (gameState.heat >= MAX_HEAT) {
    gameState.mission = "busted";
    deliveryZone.group.visible = false;
    ui.objective.textContent = "Too much heat. Press R to reset and take another shot.";
    showBanner("Busted");
    if (player.inCar) {
      exitCurrentCar();
    }
  }
}

function updatePlayer(dt) {
  gameState.promptText = "";
  player.nearbyRide = null;

  if (!gameState.started) {
    player.velocity.set(0, 0, 0);
    return;
  }

  player.jumpVelocity -= 24 * dt;
  player.jumpOffset = Math.max(0, player.jumpOffset + player.jumpVelocity * dt);
  if (player.jumpOffset === 0 && player.jumpVelocity < 0) {
    player.jumpVelocity = 0;
  }

  if (player.inCar) {
    player.group.visible = false;
    updateDrivenCar(player.inCar, dt);
    player.position.copy(player.inCar.position);
    return;
  }

  player.group.visible = true;

  const input = getMoveInput();
  const speed = keys.has("ShiftLeft") ? 18.5 : 10.6;
  const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const desired = forward.multiplyScalar(input.y).add(right.multiplyScalar(input.x));
  if (desired.lengthSq() > 1) {
    desired.normalize();
  }

  const targetVelocity = desired.multiplyScalar(speed);
  player.velocity.lerp(targetVelocity, 1 - Math.exp(-dt * 12));
  const candidate = player.position.clone().addScaledVector(player.velocity, dt);
  resolveCircleCollisions(candidate, PLAYER_RADIUS);
  player.position.copy(candidate);

  if (player.velocity.lengthSq() > 0.02) {
    player.yaw = Math.atan2(player.velocity.x, player.velocity.z);
  }

  const groundY = sampleGroundHeight(player.position.x, player.position.z);
  player.group.position.set(player.position.x, 1.72 + groundY + player.jumpOffset, player.position.z);
  player.group.rotation.y = player.yaw;

  // Walk cycle: crossfade idle↔walk↔run on the Soldier.glb AnimationMixer.
  // mixer/actions are null until the async glTF load completes — skip cleanly.
  // Blend thresholds (speed / 18.5 normalized): 0–0.3 idle→walk, 0.3–0.95 walk→run.
  // Locomotion clip timeScale matches ground speed so feet don't slide.
  const moveSpeed = Math.hypot(player.velocity.x, player.velocity.z);
  if (player.mixer && player.actions) {
    const norm = THREE.MathUtils.clamp(moveSpeed / 18.5, 0, 1);
    let wIdle; let wWalk; let wRun;
    if (norm < 0.3) {
      const t = norm / 0.3;
      wIdle = 1 - t;
      wWalk = t;
      wRun = 0;
    } else {
      const t = THREE.MathUtils.clamp((norm - 0.3) / 0.65, 0, 1);
      wIdle = 0;
      wWalk = 1 - t;
      wRun = t;
    }
    player.actions.idle.setEffectiveWeight(wIdle);
    player.actions.walk.setEffectiveWeight(wWalk);
    player.actions.run.setEffectiveWeight(wRun);
    player.actions.walk.timeScale = moveSpeed > 0.2
      ? THREE.MathUtils.clamp(moveSpeed / 3.6, 0.5, 1.6) : 1;
    player.actions.run.timeScale = moveSpeed > 0.2
      ? THREE.MathUtils.clamp(moveSpeed / 6.3, 0.6, 1.6) : 1;
    player.mixer.update(dt);
  }

  const nearbyCar = findInteractableCar();
  if (nearbyCar && gameState.mission !== "success") {
    player.nearbyRide = nearbyCar;
    gameState.promptText = nearbyCar === getawayCar ? ACTIVE_MISSION.hijackPromptTarget : ACTIVE_MISSION.hijackPromptFallback;
  }
}

function updateDrivenCar(car, dt) {
  const throttle = Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
  const steer = Number(keys.has("KeyA")) - Number(keys.has("KeyD"));
  const braking = keys.has("Space");
  const integrityRatio = THREE.MathUtils.clamp(car.integrity / car.maxIntegrity, 0.22, 1);

  const acceleration = (throttle >= 0 ? 25 : 15) * integrityRatio;
  car.speed += throttle * acceleration * dt;
  if (braking) {
    car.speed = THREE.MathUtils.damp(car.speed, 0, 6.2, dt);
  }

  car.speed = THREE.MathUtils.clamp(car.speed, -10 - integrityRatio * 2, 18 + integrityRatio * 14);
  // Signed speed so steering inverts naturally in reverse (like real cars — turning the
  // wheel right while backing up swings the rear of the car right from the driver's view).
  const steerSpeedFactor = THREE.MathUtils.clamp(car.speed / 9.5, -1, 1);
  car.rotation += steer * steerSpeedFactor * (1.35 + integrityRatio * 0.45) * dt;
  car.speed *= Math.exp(-dt * (braking ? 2.7 : 1.06));

  const forward = getVehicleForward(car.rotation);
  const candidate = car.position.clone().addScaledVector(forward, car.speed * dt);
  // Player is free to leave the road network — only solid colliders (buildings, other cars)
  // push them back. This removes the "invisible wall" when crossing onto sidewalks/plazas.
  const onRoad = isPointInDriveZone(car.position, CAR_RADIUS * 0.6);
  const correction = moveVehicleWithCollision(car, candidate, CAR_RADIUS, { constrainToRoad: false });
  // Off-road (sidewalks, plazas) applies a gentle traction drag so the road still feels fastest.
  if (!onRoad) {
    car.speed *= Math.exp(-dt * 1.35);
  }
  if (correction > 0.05 && Math.abs(car.speed) > 6) {
    car.speed *= 0.58;
    damageCar(car, correction * Math.abs(car.speed) * 0.82);
  }
}

function updatePolice(dt) {
  const chaseActive = gameState.mission === "escape";
  const chaseTarget = player.inCar === getawayCar ? getawayCar.position : player.position;

  for (const car of policeCars) {
    if (chaseActive) {
      const toTarget = chaseTarget.clone().sub(car.position);
      const desiredHeading = Math.atan2(toTarget.x, toTarget.z);
      const headingDelta = shortestAngle(car.rotation, desiredHeading);
      car.rotation += THREE.MathUtils.clamp(headingDelta, -1.25, 1.25) * dt * 1.5;
      car.speed = THREE.MathUtils.clamp(car.speed + 16.5 * dt, 0, 24);
    } else {
      car.speed = THREE.MathUtils.damp(car.speed, 0, 2.4, dt);
    }

    const forward = getVehicleForward(car.rotation);
    const candidate = car.position.clone().addScaledVector(forward, car.speed * dt);
    const correction = moveVehicleWithCollision(car, candidate, car.collisionRadius ?? CAR_RADIUS);
    if (correction > 0.04) {
      car.speed *= 0.6;
    }
  }
}

function updateTraffic(dt) {
  for (const traffic of trafficCars) {
    if (traffic.car === player.inCar) {
      continue;
    }
    let target = traffic.waypoints[traffic.targetIndex];
    let toTarget = target.clone().sub(traffic.car.position);
    if (toTarget.lengthSq() < 16) {
      traffic.targetIndex = (traffic.targetIndex + 1) % traffic.waypoints.length;
      target = traffic.waypoints[traffic.targetIndex];
      toTarget = target.clone().sub(traffic.car.position);
    }

    const avoidance = computeTrafficAvoidance(traffic);
    const desiredHeading = Math.atan2(toTarget.x, toTarget.z);
    const headingDelta = shortestAngle(traffic.car.rotation, desiredHeading);
    traffic.car.rotation += THREE.MathUtils.clamp(headingDelta + avoidance.steerBias * 0.72, -1.6, 1.6) * dt * 1.5;
    const playerDistance = player.inCar ? Infinity : traffic.car.position.distanceTo(player.position);
    const slowForHijack = !player.inCar && gameState.mission === "find-car" && playerDistance < 9.2;
    const nearPlayerFactor = slowForHijack
      ? THREE.MathUtils.clamp((playerDistance - 2.4) / 7.2, 0.58, 1)
      : 1;
    const targetSpeed = traffic.cruiseSpeed * nearPlayerFactor * avoidance.speedFactor;
    traffic.car.speed = THREE.MathUtils.damp(
      traffic.car.speed,
      targetSpeed,
      avoidance.speedFactor < 0.4 ? 4.8 : 2.8,
      dt,
    );

    const forward = getVehicleForward(traffic.car.rotation);
    const candidate = traffic.car.position.clone().addScaledVector(forward, traffic.car.speed * dt);
    const correction = moveVehicleWithCollision(traffic.car, candidate, traffic.car.collisionRadius ?? CAR_RADIUS);
    if (correction > 0.03) {
      traffic.car.speed *= 0.4;
      traffic.avoidBias *= -1;
    }
  }
}

function updateAnimatedWorld(elapsed) {
  world.animated.forEach((entry) => entry.update(elapsed));

  [...civilianCars, ...policeCars].forEach((car) => {
    car.headlightLeft.mesh.material.emissiveIntensity = 1.38;
    car.headlightRight.mesh.material.emissiveIntensity = 1.38;
    if (car.headGlowLeft) {
      car.headGlowLeft.intensity = 1.28;
    }
    if (car.headGlowRight) {
      car.headGlowRight.intensity = 1.28;
    }
    car.taillightLeft.mesh.material.emissiveIntensity = player.inCar === car && keys.has("Space") ? 2.4 : 1;
    car.taillightRight.mesh.material.emissiveIntensity = player.inCar === car && keys.has("Space") ? 2.4 : 1;
    const trailPulse = 0.78 + Math.sin(elapsed * 8.2 + car.position.x * 0.02) * 0.08;
    const speedFactor = Math.min(1, Math.abs(car.speed) / 24);
    car.headTrailLeft.material.opacity = (0.08 + speedFactor * 0.12) * trailPulse;
    car.headTrailRight.material.opacity = (0.08 + speedFactor * 0.12) * trailPulse;
    car.headTrailLeft.scale.y = 1 + speedFactor * 0.3;
    car.headTrailRight.scale.y = 1 + speedFactor * 0.3;
    car.tailTrail.material.opacity = player.inCar === car && keys.has("Space") ? 0.22 : 0.07 + speedFactor * 0.08;
    const damageFlash = car.damageUntil > gameState.elapsed ? 0.32 + Math.sin(elapsed * 34) * 0.14 : 0;
    car.body.material.emissive.setHex(0x84251f);
    car.body.material.emissiveIntensity = Math.max(0, damageFlash);
    const damageRatio = 1 - car.integrity / car.maxIntegrity;
    const smokeVisible = damageRatio > 0.38;
    car.damageFx.group.visible = smokeVisible;
    if (smokeVisible) {
      const fireLevel = THREE.MathUtils.clamp((damageRatio - 0.62) / 0.38, 0, 1);
      car.damageFx.plumes.forEach((plume, plumeIndex) => {
        const plumePulse = 0.82 + Math.sin(elapsed * (2.4 + plumeIndex * 0.6) + car.position.x * 0.08) * 0.18;
        plume.position.x = (plumeIndex - 1) * 0.18 + Math.sin(elapsed * 1.6 + plumeIndex) * 0.08;
        plume.position.y = 0.5 + plumeIndex * 0.38 + Math.sin(elapsed * 2 + plumeIndex) * 0.06;
        plume.material.opacity = plumeIndex === 0
          ? fireLevel * 0.56 * plumePulse
          : (0.12 + damageRatio * 0.36) * plumePulse;
        plume.material.color.setHex(plumeIndex === 0 ? 0xff9b63 : 0x95a9c0);
        plume.scale.setScalar((0.78 + plumeIndex * 0.28) * (0.88 + damageRatio * 0.5) * plumePulse);
      });
    }

    if (car.isPolice) {
      const phase = Math.sin(elapsed * 11);
      const leftIntensity = phase > 0 ? 2.4 : 0.18;
      const rightIntensity = phase < 0 ? 2.4 : 0.18;
      car.policeLeft.mesh.material.emissiveIntensity = leftIntensity;
      car.policeRight.mesh.material.emissiveIntensity = rightIntensity;
      car.sirenLeft.intensity = leftIntensity * 1.9;
      car.sirenRight.intensity = rightIntensity * 1.9;
      car.headTrailLeft.material.opacity += leftIntensity * 0.02;
      car.headTrailRight.material.opacity += rightIntensity * 0.02;
    }

    if (car.objectiveMarker) {
      const chasePulse = 0.78 + Math.sin(elapsed * 3.4) * 0.16;
      const visible = gameState.started && gameState.mission === "find-car" && !player.inCar;
      car.objectiveMarker.group.visible = visible;
      if (visible) {
        car.objectiveMarker.beam.material.opacity = 0.16 + chasePulse * 0.12;
        car.objectiveMarker.beam.scale.setScalar(0.92 + chasePulse * 0.16);
        car.objectiveMarker.ring.rotation.z = elapsed * 1.6;
        car.objectiveMarker.ring.scale.setScalar(0.88 + chasePulse * 0.18);
        car.objectiveMarker.halo.material.opacity = 0.72 + chasePulse * 0.22;
        car.objectiveMarker.halo.scale.setScalar(1.9 + chasePulse * 0.8);
      }
    }
  });

  const interactionVisible = Boolean(player.nearbyRide && !player.inCar && gameState.started && gameState.mission !== "success");
  interactionMarker.group.visible = interactionVisible;
  if (interactionVisible) {
    const pulse = 0.86 + Math.sin(elapsed * 5.2) * 0.14;
    interactionMarker.group.position.copy(player.nearbyRide.position).add(new THREE.Vector3(0, 3.1, 0));
    interactionMarker.ring.scale.setScalar(0.88 + pulse * 0.18);
    interactionMarker.ring.material.opacity = 0.46 + pulse * 0.22;
    interactionMarker.chevron.position.y = 1.04 + pulse * 0.26;
    interactionMarker.chevron.material.opacity = 0.7 + pulse * 0.2;
    interactionMarker.group.rotation.y = elapsed * 0.9;
  }

  if (player.inCar) {
    const speedFactor = Math.min(1, Math.abs(player.inCar.speed) / 24);
    ui.startScreen.style.setProperty("--pulse", `${0.2 + speedFactor * 0.2}`);
  }

  if (deliveryZone.group.visible) {
    const heatFactor = THREE.MathUtils.clamp(gameState.heat / MAX_HEAT, 0, 1);
    deliveryZone.beam.material.opacity = 0.18 + heatFactor * 0.16;
    deliveryZone.beam.scale.set(1 + heatFactor * 0.2, 1.02 + heatFactor * 0.28, 1 + heatFactor * 0.2);
    deliveryZone.disk.material.opacity = 0.3 + heatFactor * 0.12;
  }

  world.responseGates.forEach((gate, gateIndex) => {
    const active = gameState.mission === "escape";
    gate.group.visible = active;
    if (!active) {
      gate.strip.material.opacity = 0.06;
      return;
    }
    const distance = player.inCar === getawayCar ? getawayCar.position.distanceTo(gate.position) : Infinity;
    const proximity = THREE.MathUtils.clamp(1 - distance / gate.radius, 0, 1);
    const pulse = 0.16 + Math.abs(Math.sin(elapsed * (3.6 + gateIndex * 0.4))) * 0.08;
    gate.strip.material.opacity = pulse + proximity * 0.22;
  });
}

function updateCamera(dt, elapsed) {
  if (!gameState.started) {
    const orbit = elapsed * 0.1;
    const desired = new THREE.Vector3(Math.cos(orbit) * 44, 18 + Math.sin(elapsed * 0.25) * 1.8, Math.sin(orbit) * 34);
    camera.position.lerp(desired, 1 - Math.exp(-dt * 3.4));
    camera.lookAt(0, 11, -6);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 54, 1 - Math.exp(-dt * 2.5));
    camera.updateProjectionMatrix();
    return;
  }

  const focus = player.inCar ? player.inCar.position : player.position;
  const focusYOffset = player.inCar ? 0 : player.jumpOffset;
  const speedFactor = player.inCar ? Math.min(1, Math.abs(player.inCar.speed) / 24) : 0;
  const distance = player.inCar ? 11.8 + speedFactor * 3.8 : 7.8;
  const height = player.inCar ? 5.2 + speedFactor * 0.95 : 4.0;
  const shoulder = player.inCar ? 0.85 : 0;
  const chaseLead = player.inCar
    ? new THREE.Vector3(Math.sin(player.inCar.rotation), 0, Math.cos(player.inCar.rotation)).multiplyScalar(2.2 + speedFactor * 3.8)
    : new THREE.Vector3();

  const offset = new THREE.Vector3(
    Math.sin(player.cameraYaw) * Math.cos(player.cameraPitch),
    Math.sin(player.cameraPitch),
    Math.cos(player.cameraYaw) * Math.cos(player.cameraPitch),
  );
  const side = new THREE.Vector3(Math.cos(player.cameraYaw), 0, -Math.sin(player.cameraYaw));
  const desired = focus
    .clone()
    .add(chaseLead)
    .add(new THREE.Vector3(0, height + focusYOffset, 0))
    .addScaledVector(offset, -distance)
    .addScaledVector(side, shoulder);

  if (player.inCar) {
    const heatFactor = THREE.MathUtils.clamp(gameState.heat / MAX_HEAT, 0, 1);
    const drift = Math.sin(elapsed * (8 + speedFactor * 7)) * (0.08 + speedFactor * 0.14);
    const bob = Math.sin(elapsed * (11 + speedFactor * 8)) * (0.05 + heatFactor * 0.06);
    desired.x += side.x * drift;
    desired.z += side.z * drift;
    desired.y += bob;
  }

  desired.y = Math.max(desired.y, player.inCar ? 3.2 : 2.2);

  const cameraTarget = player.inCar ? adjustCameraForObstacles(focus, desired, 2.6) : desired;
  camera.position.lerp(cameraTarget, 1 - Math.exp(-dt * 8));
  camera.position.y = Math.max(camera.position.y, player.inCar ? 3.1 : 2.1);
  updateOccluders(focus, camera.position, player.inCar);
  camera.up.set(0, 1, 0);
  camera.lookAt(
    focus.x + chaseLead.x * 0.65,
    focus.y + (player.inCar ? 1.85 : 2.2 + focusYOffset),
    focus.z + chaseLead.z * 0.65,
  );
  camera.fov = THREE.MathUtils.lerp(camera.fov, player.inCar ? 60 + speedFactor * 7 : 64, 1 - Math.exp(-dt * 6));
  camera.updateProjectionMatrix();
}

function updateUi() {
  ui.heatFill.style.width = `${(gameState.heat / MAX_HEAT) * 100}%`;

  if (gameState.bannerTimer > 0) {
    ui.banner.textContent = gameState.bannerText;
    ui.banner.classList.remove("is-hidden");
  } else if (gameState.promptText) {
    ui.banner.textContent = gameState.promptText;
    ui.banner.classList.remove("is-hidden");
  } else {
    ui.banner.classList.add("is-hidden");
  }

  if (gameState.mission === "success") {
    ui.status.textContent = "Mission Clear";
  } else if (gameState.mission === "busted") {
    ui.status.textContent = "Busted";
  } else if (player.inCar) {
    ui.status.textContent = "Driving";
  } else {
    ui.status.textContent = "On Foot";
  }

  ui.controls.textContent = player.inCar
    ? "Drive: WASD | Brake: Space | Exit: E | Camera: Mouse | Reset: R"
    : "Move: WASD | Sprint: Shift | Jump: Space | Enter Car: E | Camera: Mouse | Reset: R";

  ui.stage.textContent = getMissionStageLabel();
  ui.district.textContent = player.inCar ? "South Borough Expanded Pursuit Grid" : "South Borough Expanded Backstreets";
  ui.wanted.textContent = getWantedLabel();
  ui.ride.textContent = player.inCar ? player.inCar.displayName : "On Foot";
  ui.speed.textContent = `${String(Math.round(getDisplayedSpeed())).padStart(3, "0")} KM/H`;
  const trackedRide = player.inCar ?? (gameState.mission === "escape" ? getawayCar : null);
  const integrityRatio = trackedRide ? trackedRide.integrity / trackedRide.maxIntegrity : 1;
  ui.integrityFill.style.width = `${Math.round(integrityRatio * 100)}%`;
  if (!trackedRide) {
    ui.integrityText.textContent = "NO RIDE";
  } else if (integrityRatio > 0.72) {
    ui.integrityText.textContent = "STABLE";
  } else if (integrityRatio > 0.44) {
    ui.integrityText.textContent = "BANGED UP";
  } else if (integrityRatio > 0.18) {
    ui.integrityText.textContent = "SMOKING";
  } else {
    ui.integrityText.textContent = "CRITICAL";
  }
  ui.dispatch.textContent = getDispatchText();

  const totalMinutes = 132 + Math.floor(gameState.elapsed * 1.6);
  const hours = String(Math.floor(totalMinutes / 60) % 24).padStart(2, "0");
  const minutes = String(totalMinutes % 60).padStart(2, "0");
  ui.clock.textContent = `${hours}:${minutes}`;
  ui.minimapStatus.textContent = player.inCar ? "Pursuit" : gameState.started ? "Live" : "Standby";
  updateObjectiveTracker();
  updateDangerOverlay();
  if (gameState.elapsed - lastMinimapDrawAt >= QUALITY.minimapInterval) {
    drawMinimap();
    lastMinimapDrawAt = gameState.elapsed;
  }
}

function handleInteract() {
  if (player.inCar) {
    exitCurrentCar();
    return;
  }

  const car = findInteractableCar();
  if (!car || gameState.mission === "success") {
    return;
  }

  player.inCar = car;
  player.velocity.set(0, 0, 0);
  player.jumpVelocity = 0;
  player.jumpOffset = 0;
  player.position.copy(car.position);
  player.cameraYaw = car.rotation;
  player.cameraPitch = 0.32;
  showBanner(car === getawayCar ? "Courier Coupe Stolen" : "Street Ride Jacked");
}

function exitCurrentCar() {
  if (!player.inCar) {
    return;
  }

  const car = player.inCar;
  const side = new THREE.Vector3(Math.cos(car.rotation), 0, -Math.sin(car.rotation));
  const exitPosition = car.position.clone().addScaledVector(side, 4.6);
  resolveCircleCollisions(exitPosition, PLAYER_RADIUS);
  player.position.copy(exitPosition);
  player.jumpVelocity = 0;
  player.jumpOffset = 0;
  player.inCar = null;
  player.group.position.set(exitPosition.x, 1.72 + sampleGroundHeight(exitPosition.x, exitPosition.z), exitPosition.z);
}

function resetMission() {
  keys.clear();
  gameState.mission = "find-car";
  gameState.heat = 0;
  gameState.promptText = "";
  gameState.bannerTimer = 0;
  deliveryZone.group.visible = false;

  player.position.copy(PLAYER_START_POSITION);
  player.velocity.set(0, 0, 0);
  player.yaw = 0;
  player.cameraYaw = Math.PI * 0.82;
  player.cameraPitch = 0.34;
  player.jumpVelocity = 0;
  player.jumpOffset = 0;
  player.inCar = null;
  player.group.visible = true;
  player.group.position.set(player.position.x, 1.72 + sampleGroundHeight(player.position.x, player.position.z), player.position.z);

  civilianCars.forEach(resetCar);
  policeCars.forEach(resetCar);
  trafficCars.forEach((traffic) => {
    traffic.targetIndex = traffic.spawnTargetIndex;
  });

  ui.objective.textContent = ACTIVE_MISSION.objective;
}

function resetCar(car) {
  car.position.copy(car.spawnPosition);
  car.rotation = car.spawnRotation;
  car.speed = 0;
  car.integrity = car.maxIntegrity;
  car.damageUntil = 0;
  car.damageFx.group.visible = false;
  syncCarTransforms(car);
}

function syncCarTransforms(car) {
  car.group.position.copy(car.position);
  car.group.rotation.y = car.rotation;
  car.body.rotation.x = THREE.MathUtils.clamp(-car.speed * 0.008, -0.08, 0.08);
  car.cabin.rotation.x = car.body.rotation.x * 0.7;
  car.group.position.y = 0.08;
}

function findInteractableCar() {
  let closest = null;
  let closestDistance = Infinity;
  civilianCars.forEach((car) => {
    if (car === player.inCar) {
      return;
    }
    const distance = player.position.distanceTo(car.position);
    if (distance < 7.4 && distance < closestDistance) {
      closest = car;
      closestDistance = distance;
    }
  });
  return closest;
}

function resolveCircleCollisions(position, radius) {
  resolveCircleCollisionsAgainst(position, radius, world.colliders);
}

function resolveCircleCollisionsAgainst(position, radius, colliders) {
  position.x = THREE.MathUtils.clamp(position.x, -WORLD_HALF, WORLD_HALF);
  position.z = THREE.MathUtils.clamp(position.z, -WORLD_HALF, WORLD_HALF);

  for (const box of colliders) {
    const nearestX = THREE.MathUtils.clamp(position.x, box.minX, box.maxX);
    const nearestZ = THREE.MathUtils.clamp(position.z, box.minZ, box.maxZ);
    const dx = position.x - nearestX;
    const dz = position.z - nearestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq >= radius * radius) {
      continue;
    }

    if (distSq === 0) {
      const pushX = Math.min(Math.abs(position.x - box.minX), Math.abs(position.x - box.maxX));
      const pushZ = Math.min(Math.abs(position.z - box.minZ), Math.abs(position.z - box.maxZ));
      if (pushX < pushZ) {
        position.x = position.x < (box.minX + box.maxX) * 0.5 ? box.minX - radius : box.maxX + radius;
      } else {
        position.z = position.z < (box.minZ + box.maxZ) * 0.5 ? box.minZ - radius : box.maxZ + radius;
      }
      continue;
    }

    const distance = Math.sqrt(distSq);
    const push = (radius - distance) / distance;
    position.x += dx * push;
    position.z += dz * push;
  }
}

function getVehicleForward(rotation) {
  return new THREE.Vector3(Math.sin(rotation), 0, Math.cos(rotation));
}

function getVehicleRight(rotation) {
  return new THREE.Vector3(Math.cos(rotation), 0, -Math.sin(rotation));
}

function resolveDynamicVehicleCollisions(car, candidate, radius) {
  let impact = 0;
  const fallbackNormal = getVehicleRight(car.rotation);

  const handleOtherCar = (other) => {
    if (other === car) {
      return;
    }

    const otherRadius = other.collisionRadius ?? CAR_RADIUS;
    const minDistance = radius + otherRadius - 0.08;
    const dx = candidate.x - other.position.x;
    const dz = candidate.z - other.position.z;
    const distSq = dx * dx + dz * dz;

    if (distSq >= minDistance * minDistance) {
      return;
    }

    let normalX = fallbackNormal.x;
    let normalZ = fallbackNormal.z;
    let distance = Math.sqrt(Math.max(distSq, 0.0001));
    if (distSq > 0.0001) {
      normalX = dx / distance;
      normalZ = dz / distance;
    } else {
      distance = 0;
    }

    const overlap = minDistance - distance;
    candidate.x += normalX * overlap;
    candidate.z += normalZ * overlap;
    impact = Math.max(impact, overlap);

    if (Math.abs(other.speed) > 0.2) {
      other.speed *= 0.84;
    }
    if (Math.abs(car.speed) > 0.2) {
      car.speed *= 0.88;
    }

    if (other === player.inCar && overlap > 0.14) {
      damageCar(other, overlap * Math.max(3.5, Math.abs(car.speed)) * 0.14);
    }
  };

  civilianCars.forEach(handleOtherCar);
  policeCars.forEach(handleOtherCar);
  return impact;
}

function sampleStaticObstacleAhead(position, forward, clearance, lookAhead) {
  let nearestHit = null;
  const samples = 6;

  for (const box of world.vehicleColliders) {
    let hitDistance = Infinity;
    for (let step = 1; step <= samples; step += 1) {
      const distance = (lookAhead * step) / samples;
      const sampleX = position.x + forward.x * distance;
      const sampleZ = position.z + forward.z * distance;
      if (
        sampleX > box.minX - clearance &&
        sampleX < box.maxX + clearance &&
        sampleZ > box.minZ - clearance &&
        sampleZ < box.maxZ + clearance
      ) {
        hitDistance = distance;
        break;
      }
    }

    if (!Number.isFinite(hitDistance)) {
      continue;
    }

    const centerX = (box.minX + box.maxX) * 0.5;
    const centerZ = (box.minZ + box.maxZ) * 0.5;
    if (!nearestHit || hitDistance < nearestHit.distance) {
      nearestHit = { distance: hitDistance, centerX, centerZ };
    }
  }

  return nearestHit;
}

function computeTrafficAvoidance(traffic) {
  const car = traffic.car;
  const forward = getVehicleForward(car.rotation);
  const right = getVehicleRight(car.rotation);
  const lookAhead = 16 + Math.max(0, car.speed) * 0.6;
  let steerBias = 0;
  let speedFactor = 1;

  const considerCar = (other) => {
    if (other === car) {
      return;
    }

    const offsetX = other.position.x - car.position.x;
    const offsetZ = other.position.z - car.position.z;
    const forwardDistance = offsetX * forward.x + offsetZ * forward.z;
    if (forwardDistance <= 0 || forwardDistance > lookAhead) {
      return;
    }

    const otherRadius = other.collisionRadius ?? CAR_RADIUS;
    const corridorHalfWidth = otherRadius + (car.collisionRadius ?? CAR_RADIUS) + 0.9;
    const lateral = offsetX * right.x + offsetZ * right.z;
    if (Math.abs(lateral) > corridorHalfWidth) {
      return;
    }

    const urgency = 1 - forwardDistance / lookAhead;
    const lateralWeight = 1 - Math.min(1, Math.abs(lateral) / corridorHalfWidth);
    const direction = Math.abs(lateral) > 0.35 ? -Math.sign(lateral) : traffic.avoidBias;
    steerBias += direction * urgency * (0.78 + lateralWeight * 0.5);

    const relativeSpeed = Math.max(0, car.speed - other.speed);
    const brakeWindow = relativeSpeed > 3.5 ? lookAhead * 0.5 : lookAhead * 0.64;
    speedFactor = Math.min(
      speedFactor,
      THREE.MathUtils.clamp((forwardDistance - 2.2) / Math.max(brakeWindow, 0.001), 0.05, 1),
    );
  };

  civilianCars.forEach(considerCar);
  policeCars.forEach(considerCar);

  const staticHit = sampleStaticObstacleAhead(car.position, forward, (car.collisionRadius ?? CAR_RADIUS) * 0.86, lookAhead * 0.82);
  if (staticHit) {
    const offsetX = staticHit.centerX - car.position.x;
    const offsetZ = staticHit.centerZ - car.position.z;
    const lateral = offsetX * right.x + offsetZ * right.z;
    const direction = Math.abs(lateral) > 0.4 ? -Math.sign(lateral) : traffic.avoidBias;
    const urgency = 1 - staticHit.distance / (lookAhead * 0.82);
    steerBias += direction * urgency * 0.88;
    speedFactor = Math.min(
      speedFactor,
      THREE.MathUtils.clamp((staticHit.distance - 1.6) / Math.max(lookAhead * 0.56, 0.001), 0.12, 1),
    );
  }

  return {
    steerBias: THREE.MathUtils.clamp(steerBias, -1.3, 1.3),
    speedFactor: THREE.MathUtils.clamp(speedFactor, 0.04, 1),
  };
}

function moveVehicleWithCollision(car, candidate, radius, { constrainToRoad = true } = {}) {
  const original = candidate.clone();
  if (constrainToRoad) {
    constrainVehicleToDriveZone(candidate, radius);
  }
  resolveCircleCollisionsAgainst(candidate, radius, world.vehicleColliders);
  resolveDynamicVehicleCollisions(car, candidate, radius);
  resolveCircleCollisionsAgainst(candidate, radius, world.vehicleColliders);
  if (constrainToRoad) {
    constrainVehicleToDriveZone(candidate, radius);
  }
  const limit = WORLD_HALF - radius;
  candidate.x = THREE.MathUtils.clamp(candidate.x, -limit, limit);
  candidate.z = THREE.MathUtils.clamp(candidate.z, -limit, limit);
  const correction = original.distanceTo(candidate);
  car.position.copy(candidate);
  syncCarTransforms(car);
  return correction;
}

function damageCar(car, amount) {
  if (amount <= 0) {
    return;
  }
  car.integrity = Math.max(0, car.integrity - amount);
  car.damageUntil = gameState.elapsed + 0.24;

  if (car === getawayCar && car.integrity <= 0 && gameState.mission !== "success" && gameState.mission !== "busted") {
    gameState.mission = "busted";
    gameState.heat = MAX_HEAT;
    deliveryZone.group.visible = false;
    ui.objective.textContent = "The courier coupe is wrecked. Press R to reset and try another route.";
    showBanner("Coupe Totaled");
    if (player.inCar) {
      exitCurrentCar();
    }
  }
}

function registerOccluder(mesh, x, z, width, depth) {
  world.occluders.push({
    mesh,
    minX: x - width * 0.5,
    maxX: x + width * 0.5,
    minZ: z - depth * 0.5,
    maxZ: z + depth * 0.5,
  });
}

function adjustCameraForObstacles(focus, desired, margin = 2) {
  const delta = desired.clone().sub(focus);
  const steps = 14;
  let safePoint = desired.clone();
  const minFollowT = THREE.MathUtils.clamp(5.8 / Math.max(delta.length(), 0.001), 0.34, 0.5);

  for (let step = 1; step <= steps; step += 1) {
    const point = focus.clone().addScaledVector(delta, step / steps);
    const hit = world.colliders.find(
      (box) =>
        point.x > box.minX - margin &&
        point.x < box.maxX + margin &&
        point.z > box.minZ - margin &&
        point.z < box.maxZ + margin,
    );

    if (!hit) {
      continue;
    }

    const fallbackT = Math.max(minFollowT, (step - 1.2) / steps);
    safePoint = focus.clone().addScaledVector(delta, fallbackT);
    safePoint.y = Math.max(safePoint.y, focus.y + 3.4);
    break;
  }

  return safePoint;
}

function updateOccluders(focus, cameraPosition, active) {
  world.occluders.forEach((occluder) => {
    const hit = active && sightLineTouchesBox(focus, cameraPosition, occluder, 0.9);
    const material = occluder.mesh.material;
    if (hit) {
      material.transparent = true;
      material.opacity = 0.24;
      material.depthWrite = false;
    } else {
      material.opacity = 1;
      material.transparent = false;
      material.depthWrite = true;
    }
  });
}

function sightLineTouchesBox(from, to, box, padding = 0) {
  const delta = to.clone().sub(from);
  const steps = 12;
  for (let step = 1; step <= steps; step += 1) {
    const point = from.clone().addScaledVector(delta, step / steps);
    if (
      point.x > box.minX - padding &&
      point.x < box.maxX + padding &&
      point.z > box.minZ - padding &&
      point.z < box.maxZ + padding
    ) {
      return true;
    }
  }
  return false;
}

function syncVehicleCollisionMap() {
  world.colliders.forEach((collider) => {
    if (!world.vehicleColliders.includes(collider)) {
      world.vehicleColliders.push(collider);
    }
  });
}

function addBox(size, position, material, solid = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = QUALITY.shadows && size[1] > 0.5;
  mesh.receiveShadow = true;
  scene.add(mesh);

  if (solid) {
    registerSharedCollider(position[0], position[2], size[0], size[2]);
  }
}

function colliderFromCenter(x, z, width, depth) {
  return {
    minX: x - width * 0.5,
    maxX: x + width * 0.5,
    minZ: z - depth * 0.5,
    maxZ: z + depth * 0.5,
  };
}

function rotateColliderSize(width, depth, rotation = 0) {
  const normalized = Math.abs(THREE.MathUtils.euclideanModulo(rotation, Math.PI) - Math.PI * 0.5);
  return normalized < 0.001 ? { width: depth, depth: width } : { width, depth };
}

function registerSharedCollider(x, z, width, depth, rotation = 0) {
  const size = rotateColliderSize(width, depth, rotation);
  const collider = colliderFromCenter(x, z, size.width, size.depth);
  world.colliders.push(collider);
  world.vehicleColliders.push(collider);
  return collider;
}

function registerVehicleCollider(x, z, width, depth, rotation = 0) {
  const size = rotateColliderSize(width, depth, rotation);
  const collider = colliderFromCenter(x, z, size.width, size.depth);
  world.vehicleColliders.push(collider);
  return collider;
}

function registerDriveZone(x, z, width, depth, rotation = 0) {
  const size = rotateColliderSize(width, depth, rotation);
  world.driveZones.push(colliderFromCenter(x, z, size.width, size.depth));
}

function constrainVehicleToDriveZone(position, radius) {
  if (world.driveZones.length === 0) {
    return 0;
  }

  let bestPoint = null;
  let bestDistanceSq = Infinity;
  for (const zone of world.driveZones) {
    const minX = zone.minX + radius;
    const maxX = zone.maxX - radius;
    const minZ = zone.minZ + radius;
    const maxZ = zone.maxZ - radius;

    if (minX > maxX || minZ > maxZ) {
      continue;
    }

    if (position.x >= minX && position.x <= maxX && position.z >= minZ && position.z <= maxZ) {
      return 0;
    }

    const clampedX = THREE.MathUtils.clamp(position.x, minX, maxX);
    const clampedZ = THREE.MathUtils.clamp(position.z, minZ, maxZ);
    const dx = position.x - clampedX;
    const dz = position.z - clampedZ;
    const distanceSq = dx * dx + dz * dz;

    if (distanceSq < bestDistanceSq) {
      bestDistanceSq = distanceSq;
      bestPoint = { x: clampedX, z: clampedZ };
    }
  }

  if (!bestPoint) {
    return 0;
  }

  position.x = bestPoint.x;
  position.z = bestPoint.z;
  return Math.sqrt(bestDistanceSq);
}

function isPointInDriveZone(position, radius = 0) {
  return world.driveZones.some(
    (zone) =>
      position.x >= zone.minX + radius &&
      position.x <= zone.maxX - radius &&
      position.z >= zone.minZ + radius &&
      position.z <= zone.maxZ - radius,
  );
}

function isPointInZoneRect(position, zone, radius = 0) {
  return (
    position.x >= zone.x - zone.width * 0.5 + radius &&
    position.x <= zone.x + zone.width * 0.5 - radius &&
    position.z >= zone.z - zone.depth * 0.5 + radius &&
    position.z <= zone.z + zone.depth * 0.5 - radius
  );
}

function getMoveInput() {
  return new THREE.Vector2(
    Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
    Number(keys.has("KeyW")) - Number(keys.has("KeyS")),
  );
}

function getMissionStageLabel() {
  const t = ACTIVE_MISSION.titles;
  if (!gameState.started) return t.briefing;
  if (gameState.mission === "success") return t.success;
  if (gameState.mission === "busted") return t.busted;
  if (gameState.mission === "escape") return t.escape;
  return t.findCar;
}

function getWantedLabel() {
  if (!gameState.started || gameState.heat < 4) {
    return "Clear";
  }
  const filled = Math.max(1, Math.min(5, Math.ceil(gameState.heat / 20)));
  return `LVL ${filled}/5`;
}

function getDisplayedSpeed() {
  if (player.inCar) {
    return Math.abs(player.inCar.speed) * 7.2;
  }
  return player.velocity.length() * 1.35;
}

function getDispatchText() {
  const d = ACTIVE_MISSION.dispatch;
  if (!gameState.started) return d.briefing;
  if (gameState.mission === "success") return d.success;
  if (gameState.mission === "busted") return d.busted;
  if (player.inCar) {
    if (gameState.heat > 68) return d.escapeHighHeat;
    if (gameState.heat > 28) return d.escapeMidHeat;
    return d.escapeLow;
  }
  return d.onFoot;
}

function updateObjectiveTracker() {
  if (!gameState.started) {
    ui.tracker.classList.add("is-hidden");
    return;
  }

  if (gameState.mission === "success") {
    ui.tracker.classList.add("is-hidden");
    return;
  }

  let label = "Target Coupe";
  let targetPosition = getawayCar.position;

  if (gameState.mission === "escape") {
    label = "Extraction Ring";
    targetPosition = deliveryZone.position;
  } else if (gameState.mission === "busted") {
    label = "Borough Locked";
    targetPosition = player.position;
  }

  const anchor = player.inCar ? player.inCar.position : player.position;
  const distance = anchor.distanceTo(targetPosition);
  ui.tracker.classList.remove("is-hidden");
  ui.trackerLabel.textContent = label;
  ui.trackerDistance.textContent = gameState.mission === "busted" ? "Reset Run" : `${Math.round(distance)}m`;
}

function updateDangerOverlay() {
  const heatFactor = THREE.MathUtils.clamp(gameState.heat / MAX_HEAT, 0, 1);
  const busted = gameState.mission === "busted";
  const visible = busted || (gameState.started && gameState.mission === "escape" && heatFactor > 0.18);

  if (!visible) {
    ui.dangerOverlay.classList.add("is-hidden");
    ui.dangerOverlay.style.opacity = "0";
    return;
  }

  ui.dangerOverlay.classList.remove("is-hidden");
  const opacity = busted ? 0.96 : 0.12 + heatFactor * 0.58;
  ui.dangerOverlay.style.opacity = String(opacity);

  if (busted) {
    ui.dangerLabel.textContent = "Lockdown Triggered";
    ui.dangerValue.textContent = "Busted";
    return;
  }

  if (heatFactor > 0.75) {
    ui.dangerLabel.textContent = "Kill Line Of Sight";
  } else if (heatFactor > 0.45) {
    ui.dangerLabel.textContent = "Patrol Net Closing";
  } else {
    ui.dangerLabel.textContent = "Patrol Pressure Rising";
  }
  ui.dangerValue.textContent = `Heat ${Math.round(heatFactor * 100)}%`;
}

function drawMinimap() {
  const ctx = minimapCtx;
  const canvas = ui.minimap;
  const width = canvas.width;
  const height = canvas.height;
  const centerX = width * 0.5;
  const centerY = height * 0.5;
  const scale = (width * 0.4) / WORLD_HALF;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#081120";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(92, 212, 255, 0.18)";
  ctx.lineWidth = 1;
  for (let offset = 22; offset < width; offset += 22) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset, height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, offset);
    ctx.lineTo(width, offset);
    ctx.stroke();
  }

  const worldToMap = (x, z) => ({
    x: centerX + x * scale,
    y: centerY + z * scale,
  });

  ctx.strokeStyle = "rgba(90, 110, 140, 0.96)";
  ctx.lineWidth = 18;
  const roads = [
    [[0, -WORLD_HALF], [0, WORLD_HALF]],
    [[-WORLD_HALF, 0], [WORLD_HALF, 0]],
    [[-46, -78], [-46, 78]],
    [[46, -78], [46, 78]],
    [[-78, -46], [78, -46]],
    [[-78, 46], [78, 46]],
    [[-88, -104], [-88, 104]],
    [[88, -104], [88, 104]],
    [[-104, -88], [104, -88]],
    [[-104, 88], [104, 88]],
    [[-118, -124], [-118, 124]],
    [[118, -124], [118, 124]],
    [[-124, -118], [124, -118]],
    [[-124, 118], [124, 118]],
  ];
  roads.forEach(([from, to]) => {
    const start = worldToMap(from[0], from[1]);
    const end = worldToMap(to[0], to[1]);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  });

  if (deliveryZone.group.visible) {
    const marker = worldToMap(deliveryZone.position.x, deliveryZone.position.z);
    ctx.strokeStyle = "rgba(103, 255, 161, 0.85)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, 11, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (gameState.mission === "escape") {
    world.responseGates.forEach((gate) => {
      const marker = worldToMap(gate.position.x, gate.position.z);
      ctx.fillStyle = "rgba(255, 103, 126, 0.84)";
      ctx.fillRect(marker.x - 4, marker.y - 4, 8, 8);
    });
  }

  const drawCarDot = (car, color, radius) => {
    const marker = worldToMap(car.position.x, car.position.z);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  trafficCars.forEach((entry) => drawCarDot(entry.car, "rgba(144, 181, 255, 0.78)", 3));
  policeCars.forEach((car) => drawCarDot(car, "rgba(255, 96, 126, 0.92)", 4.2));
  drawCarDot(getawayCar, "rgba(255, 171, 68, 0.94)", 4.8);

  const playerMarker = worldToMap(player.position.x, player.position.z);
  const markerHeading = player.inCar
    ? player.inCar.rotation
    : player.velocity.lengthSq() > 0.04
      ? player.yaw
      : player.cameraYaw;
  ctx.save();
  ctx.translate(playerMarker.x, playerMarker.y);
  ctx.rotate(Math.PI - markerHeading);
  ctx.fillStyle = "#f5fbff";
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(6, 8);
  ctx.lineTo(-6, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function installPlaytestBridge() {
  const readState = () => {
    const forward = new THREE.Vector3(
      Math.sin(player.cameraYaw) * Math.cos(player.cameraPitch),
      Math.sin(player.cameraPitch) * 0.72,
      Math.cos(player.cameraYaw) * Math.cos(player.cameraPitch),
    ).normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    return {
      mode: player.inCar ? "driving" : "on-foot",
      mission: gameState.mission,
      pointerLocked: gameState.pointerLocked,
      keys: Array.from(keys),
      promptText: gameState.promptText,
      player: {
        x: player.position.x,
        z: player.position.z,
        yaw: player.yaw,
        jumpOffset: player.jumpOffset,
      },
      camera: {
        yaw: player.cameraYaw,
        pitch: player.cameraPitch,
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        forward: { x: forward.x, y: forward.y, z: forward.z },
        right: { x: right.x, y: right.y, z: right.z },
      },
      getawayCar: {
        x: getawayCar.position.x,
        z: getawayCar.position.z,
        rotation: getawayCar.rotation,
        speed: getawayCar.speed,
        distance: player.position.distanceTo(getawayCar.position),
        onRoad: isPointInDriveZone(getawayCar.position, CAR_RADIUS),
        inStartPocket: isPointInZoneRect(getawayCar.position, GETAWAY_START_POCKET, CAR_RADIUS),
        inNorthBoulevard: isPointInZoneRect(getawayCar.position, NORTH_BOULEVARD_ZONE, CAR_RADIUS),
      },
      trafficSample: trafficCars.slice(0, 2).map((entry) => ({
        x: entry.car.position.x,
        z: entry.car.position.z,
        speed: entry.car.speed,
      })),
    };
  };

  const syncPlayerTransform = () => {
    player.velocity.set(0, 0, 0);
    player.jumpVelocity = 0;
    player.jumpOffset = 0;
    player.group.position.set(player.position.x, 1.72 + sampleGroundHeight(player.position.x, player.position.z), player.position.z);
  };

  const syncVehicleState = (car, x, z, rotation, speed = 0) => {
    car.position.set(x, 0, z);
    car.rotation = rotation;
    car.speed = speed;
    syncCarTransforms(car);
    if (player.inCar === car) {
      player.position.copy(car.position);
    }
  };

  const projectPoint = ({ x, y, z }) => {
    const projected = new THREE.Vector3(x, y, z).project(camera);
    return {
      x: projected.x,
      y: projected.y,
      z: projected.z,
      visible: projected.z >= -1 && projected.z <= 1,
    };
  };

  window.__nightDriftPlaytest = {
    getState: readState,
    projectPoint,
    renderNow() {
      renderFrame();
    },
    keyDown(code) {
      keys.add(code);
    },
    keyUp(code) {
      keys.delete(code);
    },
    reset() {
      resetMission();
    },
    look(deltaX, deltaY = 0) {
      applyLookDelta(deltaX, deltaY);
      stepFrame(0, testElapsed);
    },
    interact() {
      handleInteract();
      stepFrame(0, testElapsed);
    },
    teleportPlayer(x, z) {
      if (player.inCar) {
        exitCurrentCar();
      }
      player.position.set(x, 0, z);
      syncPlayerTransform();
      stepFrame(0, testElapsed);
    },
    moveNearGetawayCar() {
      if (player.inCar) {
        exitCurrentCar();
      }
      const forward = new THREE.Vector3(Math.sin(getawayCar.rotation), 0, Math.cos(getawayCar.rotation));
      const side = new THREE.Vector3(Math.cos(getawayCar.rotation), 0, -Math.sin(getawayCar.rotation));
      player.position
        .copy(getawayCar.position)
        .addScaledVector(side, 3.8)
        .addScaledVector(forward, -1.4);
      syncPlayerTransform();
    },
    moveNearTrafficCar(index = 0) {
      if (player.inCar) {
        exitCurrentCar();
      }
      const target = trafficCars[index]?.car;
      if (!target) {
        return;
      }
      const offset = new THREE.Vector3(3.4, 0, 1.2);
      player.position.copy(target.position).add(offset);
      syncPlayerTransform();
    },
    positionDrivenCar(x, z, rotation, speed = 0) {
      if (!player.inCar) {
        return;
      }
      syncVehicleState(player.inCar, x, z, rotation, speed);
      stepFrame(0, testElapsed);
    },
    positionTrafficCar(index, x, z, rotation, speed = 0, targetIndex = null) {
      const traffic = trafficCars[index];
      if (!traffic) {
        return;
      }
      syncVehicleState(traffic.car, x, z, rotation, speed);
      if (targetIndex !== null) {
        traffic.targetIndex = targetIndex;
      }
      stepFrame(0, testElapsed);
    },
    advance(seconds, step = 1 / 60) {
      const iterations = Math.max(1, Math.ceil(seconds / step));
      for (let index = 0; index < iterations; index += 1) {
        testElapsed += step;
        stepFrame(step, testElapsed);
      }
    },
  };
}

function showBanner(text) {
  gameState.bannerText = text;
  gameState.bannerTimer = 1.8;
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

function createMaterials() {
  return {
    offroad: new THREE.MeshStandardMaterial({
      color: 0x081115,
      roughness: 0.98,
      metalness: 0.02,
      map: createGroundTexture(),
    }),
    cityBase: new THREE.MeshStandardMaterial({
      color: 0x11191f,
      roughness: 0.94,
      metalness: 0.04,
      map: createGroundTexture(384, 0.05),
    }),
    asphalt: new THREE.MeshStandardMaterial({
      color: 0x25313d,
      emissive: 0x0a0f16,
      emissiveIntensity: 0.12,
      roughness: 0.82,
      metalness: 0.2,
      map: createRoadTexture(512, 0.24),
    }),
    sidewalk: new THREE.MeshStandardMaterial({
      color: 0xd9c594,
      roughness: 0.88,
      metalness: 0.02,
      map: createSidewalkTexture(),
    }),
    lane: new THREE.MeshStandardMaterial({
      color: 0xf2cb77,
      emissive: 0x312108,
      emissiveIntensity: 0.2,
      roughness: 0.26,
    }),
    crosswalk: new THREE.MeshStandardMaterial({
      color: 0xe8ebef,
      roughness: 0.32,
      metalness: 0.04,
    }),
    roadEdge: new THREE.MeshStandardMaterial({
      color: 0xb8ecff,
      emissive: 0x2e8fc4,
      emissiveIntensity: 0.95,
      roughness: 0.18,
      metalness: 0.08,
    }),
    median: new THREE.MeshStandardMaterial({
      color: 0x283429,
      roughness: 0.96,
    }),
    building: new THREE.MeshStandardMaterial({
      color: 0x151b27,
      roughness: 0.9,
      metalness: 0.12,
    }),
    planter: new THREE.MeshStandardMaterial({
      color: 0x22302e,
      roughness: 0.94,
    }),
    grass: new THREE.MeshStandardMaterial({
      color: 0x224f31,
      roughness: 0.98,
    }),
    parking: new THREE.MeshStandardMaterial({
      color: 0x2a3644,
      emissive: 0x0a0f16,
      emissiveIntensity: 0.08,
      roughness: 0.84,
      metalness: 0.16,
      map: createRoadTexture(512, 0.14),
    }),
    crate: new THREE.MeshStandardMaterial({
      color: 0x7e5b3d,
      roughness: 0.84,
      metalness: 0.04,
    }),
  };
}

function createGroundTexture(size = 512, gridOpacity = 0.08) {
  const cacheKey = `${size}:${gridOpacity}`;
  const cached = textureCache.ground.get(cacheKey);
  if (cached) {
    return cached;
  }

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0b1216";
  ctx.fillRect(0, 0, size, size);

  for (let index = 0; index < 950; index += 1) {
    const gray = 6 + Math.random() * 10;
    ctx.fillStyle = `rgba(${gray}, ${gray + 4}, ${gray + 6}, ${0.04 + Math.random() * 0.07})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 4 + Math.random() * 10, 4 + Math.random() * 10);
  }

  ctx.strokeStyle = `rgba(99, 163, 189, ${gridOpacity})`;
  ctx.lineWidth = 2;
  for (let index = 0; index <= size; index += size / 8) {
    ctx.beginPath();
    ctx.moveTo(index, 0);
    ctx.lineTo(index, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, index);
    ctx.lineTo(size, index);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 10);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  textureCache.ground.set(cacheKey, texture);
  return texture;
}

function createRoadTexture(size = 512, gloss = 0.24) {
  const cacheKey = `${size}:${gloss}`;
  const cached = textureCache.road.get(cacheKey);
  if (cached) {
    return cached;
  }

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#24303c";
  ctx.fillRect(0, 0, size, size);

  for (let index = 0; index < 1200; index += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const shade = 26 + Math.random() * 24;
    ctx.fillStyle = `rgba(${shade}, ${shade + 8}, ${shade + 14}, ${0.06 + Math.random() * 0.08})`;
    ctx.fillRect(x, y, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }

  for (let index = 0; index < 12; index += 1) {
    ctx.strokeStyle = `rgba(255,255,255,${0.035 + Math.random() * 0.04})`;
    ctx.lineWidth = 1 + Math.random() * 3;
    ctx.beginPath();
    ctx.moveTo(Math.random() * size, Math.random() * size);
    ctx.lineTo(Math.random() * size, Math.random() * size);
    ctx.stroke();
  }

  ctx.fillStyle = `rgba(255,255,255,${gloss})`;
  ctx.fillRect(0, size * 0.46, size, size * 0.08);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  textureCache.road.set(cacheKey, texture);
  return texture;
}

function createSidewalkTexture() {
  if (textureCache.sidewalk) {
    return textureCache.sidewalk;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  // Warm tan base so sidewalks read as obviously "not asphalt" next to the dark blue road.
  ctx.fillStyle = "#b8a37a";
  ctx.fillRect(0, 0, 256, 256);

  // Darker grout lines between tiles — high contrast so the tile grid is legible.
  ctx.strokeStyle = "rgba(40, 28, 14, 0.55)";
  ctx.lineWidth = 4;
  for (let index = 0; index <= 256; index += 32) {
    ctx.beginPath();
    ctx.moveTo(index, 0);
    ctx.lineTo(index, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, index);
    ctx.lineTo(256, index);
    ctx.stroke();
  }

  // Varied tile shading so each slab reads as a separate block.
  for (let gy = 0; gy < 8; gy += 1) {
    for (let gx = 0; gx < 8; gx += 1) {
      const jitter = (Math.random() - 0.5) * 22;
      const r = THREE.MathUtils.clamp(184 + jitter, 140, 220);
      const g = THREE.MathUtils.clamp(163 + jitter, 120, 196);
      const b = THREE.MathUtils.clamp(122 + jitter, 80, 160);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.55)`;
      ctx.fillRect(gx * 32 + 3, gy * 32 + 3, 26, 26);
    }
  }

  // Subtle speckle.
  for (let index = 0; index < 220; index += 1) {
    const gray = 180 + Math.random() * 30;
    ctx.fillStyle = `rgba(${gray}, ${gray - 18}, ${gray - 48}, 0.18)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  textureCache.sidewalk = texture;
  return texture;
}

function createSignTexture(label, color) {
  const colorHex = new THREE.Color(color).getHexString();
  const cacheKey = `${label}:${colorHex}`;
  const cached = textureCache.sign.get(cacheKey);
  if (cached) {
    return cached;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const hex = `#${colorHex}`;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "rgba(8, 10, 14, 0.05)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = hex;
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  ctx.shadowColor = hex;
  ctx.shadowBlur = 24;
  ctx.fillStyle = hex;
  ctx.font = "bold 132px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 6);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textureCache.sign.set(cacheKey, texture);
  return texture;
}

function shortestAngle(a, b) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function mulberry32(seed) {
  let t = seed;
  return () => {
    t += 0x6d2b79f5;
    let value = Math.imul(t ^ (t >>> 15), t | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
