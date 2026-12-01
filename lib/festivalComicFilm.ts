// All source rectangles are in pixels of the supplied comic pages.
type Context = CanvasRenderingContext2D;
type Rect = [number, number, number, number];
type Point = [number, number];

export const filmWidth = 720;
export const filmHeight = 1280;
const paper = '#faf7ef';
const ink = '#1c2730';
const sky = '#cee7ee';
const lettering = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const full: Rect = [0, 0, filmWidth, filmHeight];

export const assetGroups = [
  ['page-1'], ['page-2', 'popper'], ['page-3'], ['page-4'],
  ['flock', 'bird', 'memory'], ['page-6'], ['farewell', 'shadows'],
] as const;
type Asset = typeof assetGroups[number][number];
export type Artwork = Partial<Record<Asset, HTMLImageElement>>;

export async function loadArt(names: readonly Asset[], art: Artwork) {
  await Promise.all(names.map(async name => {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Comic artwork unavailable: ' + name));
      image.src = '/festival-comic/' + name + '.webp';
    });
    art[name] = image;
  }));
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, fraction: number) => from + (to - from) * fraction;
function ease(time: number, start: number, end: number) {
  const fraction = clamp((time - start) / (end - start));
  return fraction * fraction * (3 - 2 * fraction);
}
function wash(ctx: Context, color: string, rect: Rect = full) {
  ctx.fillStyle = color;
  ctx.fillRect(...rect);
}
function shape(ctx: Context, points: Point[]) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
}

function camera(ctx: Context, image: HTMLImageElement, source: Rect, frame: Rect = full, {
  x = .5, y = .5, zoom = 1,
}: { x?: number; y?: number; zoom?: number } = {}) {
  const [left, top, width, height] = frame;
  const [sx, sy, sw, sh] = source;
  const scale = Math.max(width / sw, height / sh) * zoom;
  ctx.save();
  ctx.beginPath();
  ctx.rect(...frame);
  ctx.clip();
  ctx.translate(left + (width - sw * scale) * x - sx * scale, top + (height - sh * scale) * y - sy * scale);
  ctx.scale(scale, scale);
  ctx.drawImage(image, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.restore();
}

function print(ctx: Context, copy: readonly string[], x: number, y: number, size: number, color=ink) {
  ctx.fillStyle = color;
  ctx.font = '500 ' + size + 'px ' + lettering;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  copy.forEach((line, index) => ctx.fillText(line, x, y + (index - (copy.length - 1) / 2) * size * 1.34));
}

function dialogue(ctx: Context, time: number, from: number, box: Rect, copy: string[], {
  size = 39, until = Infinity, tilt = 0, note = false,
}: { size?: number; until?: number; tilt?: number; note?: boolean } = {}) {
  const fadeOut = Number.isFinite(until) ? 1 - ease(time, until - .18, until) : 1;
  const visibility = ease(time, from, from + .18) * fadeOut;
  if (visibility <= 0) return;
  const [x, y, w, h] = box;
  ctx.save();
  ctx.globalAlpha *= visibility;
  ctx.translate(x + w / 2, y + h / 2 + 8 * (1 - visibility));
  ctx.rotate(tilt);
  ctx.beginPath();
  if (note) ctx.rect(-w / 2, -h / 2, w, h);
  else ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fffcf5';
  ctx.shadowColor = '#17252a33';
  ctx.shadowOffsetY = 4;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = ink;
  ctx.stroke();
  print(ctx, copy, 0, 2, size);
  ctx.restore();
}

function rooftopReflection(ctx: Context, time: number) {
  const streak = mix(140, 958, ease(time, 0, .72));
  ctx.save();
  ctx.transform(1, 0, -.18, 1, 0, 0);
  const reflection = ctx.createLinearGradient(streak - 154, 0, streak + 184, 0);
  reflection.addColorStop(0, '#e9f8fd00');
  reflection.addColorStop(.52, '#e9f8fd32');
  reflection.addColorStop(.59, '#e9f8fd1c');
  reflection.addColorStop(1, '#e9f8fd00');
  ctx.fillStyle = reflection;
  ctx.fillRect(0, 0, filmWidth + filmHeight * .18, filmHeight);
  ctx.restore();
}

function rooftop(ctx: Context, art: Artwork, time: number) {
  const artPage = art['page-1']!;
  const closeup = ease(time, .69, 1.04);
  if (closeup < 1) {
    camera(ctx, artPage, [45, 687, 1005, 460], full, {x:.27});
    rooftopReflection(ctx, time);
  }
  if (closeup > 0) {
    const edge = mix(1398, -96, closeup);
    ctx.save();
    shape(ctx, [[0,edge+54],[720,edge-64],[720,1280],[0,1280]]);
    ctx.clip();
    camera(ctx, artPage, [220, 1404, 725, 605], full, {
      x: .49, y: .40, zoom: 1 + .026 * ease(time, 1.04, 2.20),
    });
    ctx.restore();
    if (closeup < 1) {
      shape(ctx, [[0,edge+44],[720,edge-74],[720,edge-62],[0,edge+56]]);
      ctx.fillStyle = paper;
      ctx.fill();
    }
  }
  dialogue(ctx, time, 1.02, [312, 1024, 362, 91], ['就是这里吗？'], {note:true, tilt:-.028});
}

function turn(ctx: Context, art: Artwork, time: number) {
  const pivot = ease(time, 1.63, 1.98);
  camera(ctx, art['page-2']!, [56, 86, 943, 403], full, {
    x: .21 + .05 * ease(time, 0, 1.64), y: .48, zoom: 1.015,
  });
  if (pivot > 0) {
    const edge = mix(900, -205, pivot);
    ctx.save();
    shape(ctx, [[edge+145,0],[720,0],[720,1280],[edge-125,1280]]);
    ctx.clip();
    wash(ctx, '#253742');
    ctx.save();
    shape(ctx, [[0,166],[720,97],[720,1065],[0,1141]]);
    ctx.clip();
    camera(ctx, art['page-2']!, [49,1068,979,416], [0,97,720,1045], { x:.42, y:.56, zoom:1.012 });
    ctx.restore();
    ctx.restore();
    if (pivot < 1) {
      shape(ctx, [[edge+145,0],[edge+160,0],[edge-110,1280],[edge-125,1280]]);
      ctx.fillStyle = paper;
      ctx.fill();
    }
  }
  dialogue(ctx, time, .09, [227, 998, 449, 162], ['把我叫到这儿来，', '人呢？'], {until:1.84,note:true,tilt:.03});
}

const ribbonColors = ['#e96a99','#719be3','#eab463','#acd5e5'];
function ribbon(ctx: Context, x: number, y: number, size: number, turns: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turns);
  ctx.scale(size, size);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-7,-24);
  ctx.bezierCurveTo(10,-11,8,7,-2,24);
  ctx.lineTo(8,23);
  ctx.bezierCurveTo(18,5,16,-13,2,-25);
  ctx.fill();
  ctx.restore();
}

function burst(ctx: Context, time: number, origin: Point, count: number, spread: number) {
  if (time < 0 || time > 2.3) return;
  const [x, y] = origin;
  const launch = 1 - Math.exp(-time * 3.6);
  ctx.save();
  ctx.globalAlpha *= (1 - ease(time,1.3,2.3));
  for (let i=0; i<count; i++) {
    const angle = (i * 137.508 + 155) * Math.PI / 180;
    const distance = (153 + 42 * (i % 7)) * spread * launch;
    ribbon(ctx, x + Math.cos(angle) * distance - launch * 107,
      y + Math.sin(angle) * distance + time * time * 66, .55 + i % 4 * .24,
      angle + time * (i % 3 + 1), ribbonColors[i % ribbonColors.length]);
  }
  ctx.restore();
}

function popper(ctx: Context, art: Artwork, time: number) {
  const reach = 1 - Math.pow(1-clamp(time/.46),3);
  const snap = Math.sin(Math.PI * ease(time,.62,.93));
  wash(ctx, ink);
  const back = ctx.createLinearGradient(0, 130, 550, 1070);
  back.addColorStop(0, '#7aa6bc');
  back.addColorStop(.69, '#ddf1f3');
  back.addColorStop(1, '#d1e6e8');
  shape(ctx, [[0,230],[720,120],[720,1090],[0,1180]]);
  ctx.fillStyle = back;
  ctx.fill();
  shape(ctx, [[0,230],[155,207],[54,1155],[0,1180]]);
  ctx.fillStyle = '#101820';
  ctx.fill();
  ctx.save();
  ctx.translate(720 + (1-reach)*820 + snap*32, 665 + (1-reach)*90);
  ctx.rotate(-.165 + (1-reach)*.21 - snap*.052);
  ctx.drawImage(art.popper!, -930, -227, 986, 405);
  ctx.restore();
  burst(ctx, time - .68, [125, 563], 21, 1.44);
  dialogue(ctx,time,.57,[57,340,158,103],['biu!'],{size:55,tilt:-.145});
}

function surprise(ctx: Context, art: Artwork, time: number) {
  const source = art['page-3']!;
  const bounce = Math.exp(-time * 7) * Math.sin(time * 19);
  wash(ctx, sky);
  camera(ctx, source, [36,179,1010,450], [0,152 + bounce*26,720,815], {
    x: .52, y: .24, zoom: 1.01 + ease(time,.35,2.6)*.07,
  });
  shape(ctx, [[0,189],[720,103],[720,173],[0,256]]);
  ctx.fillStyle = sky;
  ctx.fill();
  shape(ctx, [[0,875],[720,779],[720,1280],[0,1280]]);
  ctx.fillStyle = paper;
  ctx.fill();
  burst(ctx, time + .27, [92, 490], 21, 1.65);
  dialogue(ctx,time,.02,[42,89,256,96],['Surprise!'],{tilt:-.08,size:43});
  dialogue(ctx,time,.31,[115,923,490,179],['一起去学生节','玩吧！'],{size:48,tilt:-.035});
}

function banter(ctx: Context, art: Artwork, time: number) {
  const source = art['page-3']!;
  const motion = Math.sin(Math.PI * ease(time,.49,.86));
  const reveal = ease(time, 1.16, 1.59);
  const edge = mix(938, 490, reveal);
  wash(ctx, sky);
  camera(ctx, source, [238,1154,770,443], [0,124*(1-reveal),720,edge+138-124*(1-reveal)], {
    x: .55 + .034*motion, y: .39, zoom: 1 + .045*motion,
  });
  ctx.save();
  shape(ctx,[[0,edge+111],[720,edge-40],[720,1280],[0,1280]]);
  ctx.clip();
  camera(ctx,source,[320,1672,469,492],[0,edge-40,720,1320-edge],{
    x:.50, y:.47, zoom:1+.038*reveal,
  });
  ctx.restore();
  shape(ctx,[[0,edge+109],[720,edge-42],[720,edge-29],[0,edge+122]]);
  ctx.fillStyle=paper;
  ctx.fill();
  dialogue(ctx,time,.06,[40,139,450,111],['跟你说过了，不去。'],{until:1.43,tilt:-.065});
  dialogue(ctx,time,.57,[526,822,153,93],['哎哟！'],{until:1.37,tilt:.125,size:35});
  dialogue(ctx,time,1.47,[22,edge+67,413,156],['这周的 ddl','都交了！'],{size:37,tilt:-.035});
  dialogue(ctx,time,2.17,[343,1052,350,106],['……还有科研啊。'],{size:36});
}

function remember(ctx: Context, art: Artwork, time: number) {
  const source = art['page-4']!;
  if (time < 1.18) {
    camera(ctx, source,[38,81,535,596],full,{x:.49+.036*ease(time,0,1.16), y:.19, zoom:1.01});
    dialogue(ctx,time,.02,[36,960,432,128],['没事我就走了……'],{size:38,tilt:-.03});
    return;
  }
  const lift = ease(time, 2.02, 3.03);
  const edge = mix(1175, 672, lift);
  camera(ctx, source,[328,1041,719,507],[0,0,720,edge+105],{x:.15,y:.40,zoom:1.012});
  ctx.save();
  shape(ctx,[[0,edge+96],[720,edge-37],[720,1280],[0,1280]]);
  ctx.clip();
  camera(ctx,source,[171,1705,780,421],[0,edge-37,720,1317-edge],{x:.37,y:.51,zoom:1+.09*lift});
  ctx.restore();
  shape(ctx,[[0,edge+83],[720,edge-50],[720,edge-36],[0,edge+97]]);
  ctx.fillStyle = paper;
  ctx.fill();
  dialogue(ctx,time,1.31,[35,edge-170,425,155],['还记得我们第一次','来北京的时候，'],{size:36,tilt:-.033});
}

function concert(ctx: Context, art: Artwork, time: number) {
  wash(ctx, '#fff');
  const lift = ease(time,.22,1.52);
  ctx.save();
  ctx.translate(-42 + lift*28, 83 - lift*218);
  ctx.rotate(-.055 + lift*.073);
  ctx.drawImage(art.flock!,0,0,530,740);
  ctx.restore();
  const travel = ease(time,0,2.55);
  ctx.save();
  ctx.translate(50+travel*590,536-travel*535);
  ctx.rotate(-.4 + travel*.49);
  ctx.scale(1.44-travel*.56, .87+.25*Math.cos(time*9));
  ctx.drawImage(art.bird!, -55,-29,151,69);
  ctx.restore();
  const memory = ease(time,.36,1.54);
  ctx.save();
  ctx.translate(4-27*memory, 570-174*memory);
  ctx.scale(.685,.685);
  ctx.globalAlpha *= ease(time,.28,.91);
  ctx.drawImage(art.memory!,0,0);
  ctx.globalAlpha *= ease(time,1.03,1.24);
  print(ctx,['你说过，还要看','许多许多次呢！','你忘了吗？'],231,785,50);
  ctx.restore();
  dialogue(ctx,time,.17,[361,107,326,159],['去看的那场','演唱会吗？'],{size:37,tilt:.028});
}

function invitation(ctx: Context, art: Artwork, time: number) {
  const source = art['page-6']!;
  const lower = ease(time,2.65,3.40);
  const edge = mix(1271,708,lower);
  camera(ctx, source,[358,674,520,724],[0,0,720,edge+88],{x:.48,y:.37,zoom:1.015+.052*ease(time,0,3.3)});
  ctx.save();
  shape(ctx,[[0,edge+84],[720,edge-48],[720,1280],[0,1280]]);
  ctx.clip();
  wash(ctx, sky);
  camera(ctx, source,[227,1806,809,343],[0,edge+11,720,565],{x:.38,y:.58,zoom:1+.016*lower});
  ctx.restore();
  shape(ctx,[[0,edge+69],[720,edge-63],[720,edge-47],[0,edge+85]]);
  ctx.fillStyle=paper;
  ctx.fill();
  burst(ctx,time+.14,[407,254],18,1.51);
  burst(ctx,time-2.94,[676,709],10,.94);
  dialogue(ctx,time,.08,[35,905,470,161],['陪我，不，陪自己','再去一次吧！'],{size:42,until:1.93,tilt:-.055});
  dialogue(ctx,time,1.78,[148,edge-226,538,169],['学习和科研就算一晚上','不做也没关系的！'],{size:39,until:3.99,tilt:.025});
  dialogue(ctx,time,3.58,[34,1058,207,101],['来吧……'],{size:42,tilt:-.042});
}

function together(ctx: Context, art: Artwork, time: number) {
  wash(ctx, '#fff');
  const farewell = ease(time,1.48,2.53);
  const exit = ease(time,2.30,3.15);
  ctx.save();
  ctx.translate(mix(-91,-29,farewell)+exit*71,mix(641,381,farewell)-exit*60);
  ctx.rotate(-.047 + farewell*.06);
  ctx.drawImage(art.shadows!,0,0,846-61*farewell,928-46*farewell);
  ctx.restore();

  ctx.save();
  const pageY = 122 - 114 * farewell;
  ctx.globalAlpha *= 1-ease(time,1.88,2.63);
  ctx.translate(0,pageY);
  ctx.scale(720/1116,720/1116);
  ctx.drawImage(art.farewell!,0,0);
  print(ctx,['而且…还有','抽奖券哦！'],273,184,48);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha *= ease(time,.67,.84);
  print(ctx,['…走吧走吧！'],561-49*farewell,pageY+331,40);
  ctx.restore();
}

type Cut = 'straight' | 'party' | 'eye' | 'ribbon' | 'shadow';
type Shot = { start: number; page: number; paint: (ctx: Context, art: Artwork, time: number) => void; cut?: Cut };
const shots: Shot[] = [
  {start:0, page:0, paint:rooftop},
  {start:2.20, page:1, paint:turn, cut:'straight'},
  {start:4.66, page:1, paint:popper, cut:'straight'},
  {start:5.88, page:2, paint:surprise, cut:'party'},
  {start:8.26, page:2, paint:banter, cut:'straight'},
  {start:11.72, page:3, paint:remember, cut:'straight'},
  {start:15.08, page:4, paint:concert, cut:'eye'},
  {start:18.83, page:5, paint:invitation, cut:'ribbon'},
  {start:23.53, page:6, paint:together, cut:'shadow'},
];
export const filmDuration = 26.68;
function shotAt(time: number) {
  let index = 0;
  while (index+1<shots.length && time>=shots[index+1].start) index++;
  return index;
}
export function pageAt(time: number) {
  return shots[shotAt(time)].page;
}

function maskCut(ctx: Context, cut: Cut, fraction: number) {
  ctx.beginPath();
  if (cut === 'eye' || cut === 'party') {
    const [x,y] = cut === 'eye' ? [304,990] : [129,563];
    ctx.ellipse(x,y,1+1780*fraction,1+1670*fraction,-.28,0,Math.PI*2);
  } else {
    const slant = cut === 'ribbon' ? 320 : 180;
    const edge = mix(-slant,720+slant,fraction);
    shape(ctx, [[-1,0],[edge+slant,0],[edge-slant,1280],[-1,1280]]);
  }
  ctx.clip();
}

export function paintFilm(ctx: Context, art: Artwork, time: number) {
  const index = shotAt(time);
  const shot = shots[index];
  const local = time - shot.start;
  ctx.save();
  ctx.setTransform(ctx.canvas.width/filmWidth,0,0,ctx.canvas.height/filmHeight,0,0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  wash(ctx,paper);
  const cutTime = .48;
  if (index && shot.cut && shot.cut !== 'straight' && local < cutTime) {
    const outgoing = shots[index-1];
    outgoing.paint(ctx,art,shot.start-outgoing.start+local*.5);
    maskCut(ctx,shot.cut,ease(local,0,cutTime));
    wash(ctx,paper);
  }
  shot.paint(ctx,art,local);
  ctx.restore();
}
