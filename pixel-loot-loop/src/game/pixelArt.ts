import Phaser from "phaser";

type Palette = Record<string, string>;

function drawTexture(
  scene: Phaser.Scene,
  key: string,
  palette: Palette,
  rows: string[],
  pixelSize = 1
) {
  if (scene.textures.exists(key)) {
    return;
  }

  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const texture = scene.textures.createCanvas(
    key,
    width * pixelSize,
    height * pixelSize
  );

  if (!texture) {
    throw new Error(`Failed to create texture: ${key}`);
  }

  const ctx = texture.getContext();

  ctx.clearRect(0, 0, texture.width, texture.height);
  ctx.imageSmoothingEnabled = false;

  rows.forEach((row, y) => {
    row.split("").forEach((token, x) => {
      const fill = palette[token];

      if (!fill) {
        return;
      }

      ctx.fillStyle = fill;
      ctx.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize);
    });
  });

  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

export function createPixelTextures(scene: Phaser.Scene) {
  drawTexture(
    scene,
    "ground",
    {
      a: "#102d22",
      b: "#184331",
      c: "#215843",
      d: "#2a6a4d",
      e: "#193827"
    },
    [
      "aaabaaaacaaabaaa",
      "abbbbaaccabbbbaa",
      "abbcbbaaaabbcbba",
      "abbbbbaaaabbbbab",
      "aaacaadeaaacaada",
      "abbcbbbbaabbcbba",
      "abbbbaaaabbbbbaa",
      "acaaabbaaacaaaba",
      "aaabaaaacaaabaaa",
      "abbbbaaecabbbbaa",
      "abbccbbaaabbcbba",
      "abbbbbaaaabbbbab",
      "aaacaadeaaacaada",
      "abbcbbbbaabbcbba",
      "abbbbaaaabbbbbaa",
      "acaaabbaaacaaaba"
    ]
  );

  drawTexture(
    scene,
    "campfire",
    {
      l: "#7d4726",
      m: "#9b6135",
      f: "#ff8f55",
      g: "#ffc861",
      h: "#ffe7b8",
      r: "#322a22",
      s: "#47382a"
    },
    [
      "................",
      ".......hh.......",
      "......hggf......",
      ".....hggfff.....",
      "......fgff......",
      "......sffr......",
      ".....sllmrr.....",
      "....slllmrrr....",
      "...ssllmmlrrr...",
      "...rrrrrrrrrr...",
      "..rrrrrrrrrrrr..",
      "...rrrrrrrrrr...",
      "................",
      "................",
      "................",
      "................"
    ]
  );

  drawTexture(
    scene,
    "player",
    {
      c: "#2a2c33",
      d: "#47616b",
      e: "#6cbcc9",
      f: "#d9fbff",
      g: "#ffca87",
      h: "#7f4f39",
      i: "#f67d7d"
    },
    [
      "....cccc....",
      "...cggggc...",
      "...cgffgc...",
      "..cggggggc..",
      "..cdeeedec..",
      "..cdeffedc..",
      "..cdiiii dc..".replace(" ", ""),
      "...chhhhc...",
      "...ch..hc...",
      "..cc....cc..",
      "..c......c..",
      "............"
    ]
  );

  drawTexture(
    scene,
    "slime",
    {
      a: "#19392d",
      b: "#2f7b55",
      c: "#58d88a",
      d: "#d2ffea"
    },
    [
      "............",
      "...bbbbbb...",
      "..bbccccbb..",
      ".bbccccccbb.",
      ".bbcd..dcbb.",
      ".bccccccccb.",
      ".bbccccccbb.",
      "..bbccccbb..",
      "..b......b..",
      ".bb......bb.",
      "............",
      "............"
    ]
  );

  drawTexture(
    scene,
    "skitter",
    {
      a: "#24171d",
      b: "#6d3043",
      c: "#ff7589",
      d: "#ffd5db"
    },
    [
      "............",
      "....bbbb....",
      "...bcccb....",
      "..bccdccb...",
      ".bccddddcb..",
      ".bccddddcb..",
      "..bccdccb...",
      "...bcccb....",
      "..b..bb..b..",
      ".b........b.",
      "............",
      "............"
    ]
  );

  drawTexture(
    scene,
    "brute",
    {
      a: "#241414",
      b: "#4f2222",
      c: "#8d3d2a",
      d: "#ff8f55",
      e: "#ffd88a",
      f: "#fff2cb"
    },
    [
      "................",
      ".....bbbbbb.....",
      "...bbccccccbb...",
      "..bbccddddccbb..",
      ".bbccdeffedccbb.",
      ".bccddeeedddccb.",
      ".bccdeffffedccb.",
      ".bccdeffffedccb.",
      ".bbccdeeeedccbb.",
      "..bbccddddccbb..",
      "...bbccccccbb...",
      "...b..bbbb..b...",
      "..b..........b..",
      "..b..b....b..b..",
      "................",
      "................"
    ]
  );

  drawTexture(
    scene,
    "spitter",
    {
      a: "#1d2241",
      b: "#3950a6",
      c: "#68a4ff",
      d: "#b8e2ff",
      e: "#eaf7ff"
    },
    [
      "............",
      "...bbbbbb...",
      "..bbccccbb..",
      ".bbccddccbb.",
      ".bccdeedccb.",
      ".bccdddddcb.",
      ".bccdddddcb.",
      ".bbccddccbb.",
      "..bbb..bbb..",
      "..b......b..",
      "............",
      "............"
    ]
  );

  drawTexture(
    scene,
    "fiend",
    {
      a: "#331218",
      b: "#7e1f2d",
      c: "#cf405d",
      d: "#ff92a5"
    },
    [
      "............",
      "...bbbbbb...",
      "..bbccccbb..",
      ".bbccddccbb.",
      ".bccdddddcc.",
      ".bccdddddcc.",
      ".bccdddddcc.",
      ".bbccddccbb.",
      "..bb.bbbb...",
      ".b..b..b..b.",
      "............",
      "............"
    ]
  );

  drawTexture(
    scene,
    "warden",
    {
      a: "#23262f",
      b: "#4d5667",
      c: "#8e9bb1",
      d: "#dfe7f4",
      e: "#ffd88a"
    },
    [
      "................",
      ".....bbbbbb.....",
      "...bbccccccbb...",
      "..bbccddddccbb..",
      ".bbccddeeddccbb.",
      ".bccddd..dddccb.",
      ".bccdde..eddccb.",
      ".bccddd..dddccb.",
      ".bbccddddddccbb.",
      "..bbccccccccbb..",
      "...bbcc..ccbb...",
      "...bbcc..ccbb...",
      "..bb.b....b.bb..",
      "..b..........b..",
      "................",
      "................"
    ]
  );

  drawTexture(
    scene,
    "reaper",
    {
      a: "#1e1435",
      b: "#543181",
      c: "#9364d5",
      d: "#d3b6ff",
      e: "#f7ecff"
    },
    [
      "............",
      "...bbbbbb...",
      "..bbccccbb..",
      ".bbccddccbb.",
      ".bccdeedccb.",
      ".bccdddcccb.",
      ".bccdeedccb.",
      ".bbccddccbb.",
      "...bccccc...",
      "..b..bb..b..",
      ".b........b.",
      "............"
    ]
  );

  drawTexture(
    scene,
    "spit",
    {
      a: "#6bb7ff",
      b: "#dff4ff"
    },
    [
      ".a..",
      "ab..",
      ".ba.",
      "..a."
    ]
  );

  drawTexture(
    scene,
    "crystal-1",
    {
      a: "#59a4f8",
      b: "#9fe9ff",
      c: "#e6fcff"
    },
    [
      "....b...",
      "...bac..",
      "..baabc.",
      ".baaaac.",
      "..baabc.",
      "...bac..",
      "....b...",
      "........"
    ]
  );

  drawTexture(
    scene,
    "crystal-2",
    {
      a: "#3bcf99",
      b: "#8cffc7",
      c: "#effff7"
    },
    [
      "....b...",
      "...bac..",
      "..baabc.",
      ".baaaac.",
      ".baaaac.",
      "..baabc.",
      "...bac..",
      "....b..."
    ]
  );

  drawTexture(
    scene,
    "crystal-3",
    {
      a: "#ffae4e",
      b: "#ffe073",
      c: "#fff6cf"
    },
    [
      "....b...",
      "...bac..",
      "..baabc.",
      ".baaacc.",
      ".baaacc.",
      "..baabc.",
      "...bac..",
      "....b..."
    ]
  );

  drawTexture(
    scene,
    "spark",
    {
      a: "#fff5d6"
    },
    [
      "aa",
      "aa"
    ]
  );
}
