// 미션 정의는 순수 데이터만 둔다 (THREE.* import 금지). main.js에서 Vector3 등으로
// 변환해 사용. 새 미션을 추가하려면 같은 스키마로 객체를 하나 더 만들면 됨.
//
// 스키마:
//   id, name, bannerIntro, objective
//   hijackPromptTarget, hijackPromptFallback
//   getaway: { label, displayName, pocket:{x,z,width,depth}, rotation,
//              bodyColor, roofColor, trimColor, headlightColor }
//   delivery: { x, z }
//   policeCars: [{ label, x, z, rotation, bodyColor, roofColor, trimColor, headlightColor }]
//   responseGates: [{ x, z, rotation, label }]
//   titles: { briefing, findCar, escape, success, busted }
//   dispatch: { briefing, success, busted, escapeHighHeat, escapeMidHeat, escapeLow, onFoot }

export const neonCourier = {
  id: "neon-courier-heist",
  name: "Neon Courier Heist",
  bannerIntro: "Find the orange coupe and light up the district.",
  objective: "Cross the neon district, steal the orange coupe, and dump it in the green extraction ring.",
  hijackPromptTarget: "Press E to hijack the orange coupe",
  hijackPromptFallback: "Press E to take the nearby ride",

  getaway: {
    label: "Getaway",
    displayName: "Courier Coupe",
    pocket: { x: -28, z: 48.5, width: 14, depth: 11 },
    position: { x: -28, y: 0, z: 47.8 },
    rotation: Math.PI * 0.5,
    bodyColor: 0xff6b32,
    roofColor: 0x221418,
    trimColor: 0xffd8b4,
    headlightColor: 0xffe8c3,
  },

  delivery: { x: 82, y: 0, z: 72 },

  policeCars: [
    {
      label: "PoliceNorth",
      x: 34, z: -24, rotation: -0.68,
      bodyColor: 0x101827, roofColor: 0xf1f4f8, trimColor: 0x61d5ff, headlightColor: 0xe3f7ff,
    },
    {
      label: "PoliceWest",
      x: -48, z: -14, rotation: 0.6,
      bodyColor: 0x121a27, roofColor: 0xf1f4f8, trimColor: 0x61d5ff, headlightColor: 0xe3f7ff,
    },
  ],

  responseGates: [
    { x: -88, z: -12, rotation: Math.PI * 0.5, label: "WEST SCAN" },
    { x: 88, z: 18, rotation: Math.PI * 0.5, label: "EAST SCAN" },
    { x: -18, z: -88, rotation: 0, label: "NORTH GRID" },
    { x: 44, z: 88, rotation: 0, label: "SOUTH GRID" },
  ],

  titles: {
    briefing: "Briefing",
    findCar: "Locate The Coupe",
    escape: "Extraction Run",
    success: "Clean Exit",
    busted: "Lockdown",
  },

  dispatch: {
    briefing: "Dispatch: South Borough is quiet. Find the courier coupe before the patrol grid lights up.",
    success: "Dispatch: Package disappeared off-grid. Borough cameras lost the coupe near the river cut.",
    busted: "Dispatch: Lockdown complete. Patrols have sealed the borough and recovered the target.",
    escapeHighHeat: "Dispatch: All units converge on the courier coupe. Kill the line of sight and dive for extraction.",
    escapeMidHeat: "Dispatch: Patrols are triangulating the coupe. Stay moving and avoid the police cones.",
    escapeLow: "Dispatch: Courier coupe confirmed stolen. Slip through the district and head for the green ring.",
    onFoot: "Dispatch: Target coupe still parked in South Borough. Move fast before the avenue patrol rotates in.",
  },
};

export const ACTIVE_MISSION = neonCourier;
