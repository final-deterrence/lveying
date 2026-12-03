// Figure coordinates are measured from the floor. Positive x is the direction of travel.
const castHeads = {
  short: {
    front: 'M-2 -31 C3.7 -31.8 9.2 -28.9 10.2 -24.8 C10.45 -22.5 9.3 -20.8 9.9 -19.65 Q10.95 -18.62 10.37 -17.85 C10.55 -16.62 11.74 -14.98 12.77 -13.81 Q13.16 -13.16 12.46 -12.82 Q11.45 -12.66 10.64 -12.50 Q10.30 -12.05 10.42 -11.38 Q10.96 -10.88 10.34 -10.42 Q10.00 -10.16 10.24 -9.86 Q10.56 -9.45 9.86 -8.94 Q9.25 -8.56 9.58 -7.45 Q9.70 -6.28 8.08 -5.98 C6.02 -5.60 4.66 -5.36 3.55 -4.25 Q2.58 -2.92 4.05 .65 L6.15 3.92',
    back: 'M-2 -31 C-8.35 -31.25 -12.6 -27.8 -12.7 -21.25 Q-12.55 -18.70 -11.75 -16.40 L-10.65 -13.05 Q-10.20 -10.75 -8.85 -9.50 Q-7.25 -7.90 -7.58 -5.55 Q-7.95 -2.40 -10.45 2.5',
    neck: [2.35, -154.9], tilt: .104, nose: [12.77, -13.81]
  },
  long: {
    front: 'M-2.2 -30.8 C1.8 -31.1 5.7 -29.9 8.2 -27.7 Q9.45 -26.8 9.88 -24.6 Q9.62 -23.5 9.08 -22.55 C9.06 -21.1 9.48 -19.4 10.12 -18.1 Q10.22 -17.55 9.72 -16.85 C10.50 -15.35 11.55 -13.75 12.28 -12.45 Q12.56 -11.92 11.92 -11.52 Q11.10 -11.34 10.38 -11.18 Q10.22 -10.72 10.72 -10.12 Q10.88 -9.82 10.38 -9.52 Q10.02 -9.38 10.20 -9.06 Q10.52 -8.68 10.26 -8.32 Q10.02 -7.92 9.52 -7.62 Q9.96 -7.00 9.86 -6.08 Q9.68 -4.75 8.10 -4.48 C6.25 -4.25 4.72 -4.08 3.92 -3.35 Q3.28 -2.10 3.78 .75 L5.60 4.45',
    back: 'M-2.2 -30.8 C-6.4 -30.7 -9.9 -28.0 -11.1 -23.7 C-11.75 -20.9 -11.50 -17.7 -10.55 -15.0 C-10.00 -13.2 -9.55 -11.6 -9.40 -10.2 Q-8.75 -10.0 -8.20 -9.35 C-8.12 -6.9 -8.25 -3.6 -9.05 .4 Q-9.7 2.6 -11.2 4.6',
    neck: [1.05, -153.3], tilt: .028, nose: [12.35, -12.15]
  }
};

const turnSteps = 72;
function sampleEdge(outline) {
  const edge = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  edge.setAttribute('d', outline);
  const length = edge.getTotalLength();
  return Array.from({length: 145}, (_, i) => {
    const pt = edge.getPointAtLength(length * i / 144);
    return [pt.x, pt.y];
  });
}

// Turn through the back of the skull. Both sides keep their width at mid-turn.
const rearCheek = sampleEdge('M-1 -31.10 C4.41 -31.58 9.56 -29 11.86 -25.68 C14.00 -22.49 13.65 -18.06 12.46 -14.48 C11.76 -11.40 10.47 -9.67 8.49 -8.00 C6.50 -6.18 6.82 -3.41 7.91 -.41 L10.13 3.88');
for (const model of Object.values(castHeads)) {
  model.profile = sampleEdge(model.front);
  model.nape = sampleEdge(model.back);
  model.views = new Map();
}

function faceAt(model, index) {
  if (model.views.has(index)) return model.views.get(index);
  const yaw = 2 * index / turnSteps - 1, extent = Math.abs(yaw);
  const side = sign => {
    const profile = yaw * sign > 0, edge = profile ? model.profile : model.nape;
    return edge.map(([x, y], i) => {
      const [cx, cy] = rearCheek[i];
      return [sign * (cx + extent * ((profile ? x : -x) - cx)), cy + extent * (y - cy)];
    });
  };
  const outline = [...side(1), ...side(-1).reverse()], result = new Path2D();
  result.moveTo(...outline[0]);
  for (let i = 1; i < outline.length - 1; i++) {
    const [x, y] = outline[i], next = outline[i + 1];
    result.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
  }
  result.closePath();
  model.views.set(index, result);
  return result;
}

const fedoraViews = Array.from({length: turnSteps + 1}, (_, index) => {
  const yaw = index * 2 / turnSteps - 1, p = new Path2D();
  const brim = 18.5 + 2.05 * Math.abs(yaw), slope = 2.65 * yaw;
  p.moveTo(-brim,-24.0-slope);
  p.quadraticCurveTo(-brim-.91,-26.2-slope,-18.8,-25.42-slope);
  p.quadraticCurveTo(-16.80,-24.69-slope,-13.46,-25.32-slope*.64);
  p.bezierCurveTo(-12.50,-27.02-slope*.62,-11.30,-32.68-slope*.41,-9.52,-34.55-slope*.23);
  p.bezierCurveTo(-7.37,-36.01-slope*.20,-3.56,-34.48,.21+yaw*1.1,-34.83);
  p.bezierCurveTo(3.26+yaw*1.3,-35.12,6.88,-36.66,9.82,-35.71+slope*.31);
  p.quadraticCurveTo(12.14,-33.70+slope*.37,13.42,-26.12+slope*.76);
  p.bezierCurveTo(15.07,-25.35+slope*.74,19.54,-23.92+slope,brim+1.3,-22.22+slope);
  p.quadraticCurveTo(brim+2.66,-20.69+slope,brim+.04,-20.76+slope);
  p.bezierCurveTo(14.85,-20.82+slope,6.18,-21.57,0,-21.08);
  p.bezierCurveTo(-9.97,-20.84,-17.92,-20.99-slope,-brim,-24.0-slope);p.closePath();
  return p;
});

export function noseAtRest(kind, pose) {
  const {neck, nose, tilt} = castHeads[kind];
  const visitor = kind==='long' && pose;
  const pitch = visitor ? pose.torsoPitch??0 : 0;
  const angle = visitor ? tilt+(pose.nod??0)-.72*pitch : tilt;
  const c=Math.cos(angle), s=Math.sin(angle);
  const x=neck[0]+nose[0]*c-nose[1]*s, y=neck[1]+nose[0]*s+nose[1]*c;
  if(!visitor)return [x,y];
  // The lens tracks the face after the same weight transfer used to draw the actor.
  const chestY=visitorHipHeight-.70*(pose.breath??0)+y;
  return [(pose.hips??0)+x*Math.cos(pitch)-chestY*Math.sin(pitch),
    visitorHipY(pose)+x*Math.sin(pitch)+chestY*Math.cos(pitch)];
}

const heelPivot = -5.7, toePivot = 11.8;
const shoe = new Path2D('M-5.3 -8.2 Q-6.15 -6.8 -6.12 -3.27 L-6.32 -.62 Q-5.17 .29 -2.26 .15 L-1.68 -.56 Q.2 -.38 3.92 .13 Q9.1 .45 12.38 -.66 Q13.48 -1.05 12.76 -2.04 Q11.3 -3.59 7.55 -3.88 Q5.26 -4.01 3.07 -6.7 L2.23 -8.55Z');
const visitorShoe = new Path2D('M-5.4 -8.4 Q-6.59 -7.70 -6.63 -4.07 L-6.66 -.82 Q-6.36 .06 -5.34 .10 L-1.83 .10 L-1.19 -.48 Q1.20 -.49 3.19 -.01 C5.66 .54 10.57 .41 13.02 -.62 Q14.02 -1.00 13.62 -2.20 Q13.11 -3.73 10.81 -3.86 C7.48 -4.12 5.86 -4.74 3.55 -7.70 L2.69 -9.02Z');

export function soleContact(foot, pitch=0) {
  const load = Math.min(1, Math.abs(pitch) / .16);
  const pressurePoint = pitch >= 0 ? toePivot : heelPivot;
  return foot[0] + 2 + (pressurePoint - 2) * load*load*(3-2*load);
}

function trouserLeg(g, hipX, hipY, foot, pitch, visitor, near, support=0, light=0) {
  const pivot = pitch >= 0 ? toePivot : heelPivot, c = Math.cos(pitch), s = Math.sin(pitch);
  const ankleX = foot[0] + pivot - pivot*c + 7.5*s, ankleY = foot[1] - pivot*s - 7.5*c;
  const dx = ankleX - hipX, dy = ankleY - hipY, reach = Math.max(1, Math.hypot(dx, dy));
  const thigh = visitor ? 44.8 : 46.4, shin = visitor ? 41.8 : 42.2;
  const along = Math.min(reach, (thigh*thigh - shin*shin + reach*reach)/(2*reach));
  const lifted = Math.min(1, -foot[1]/12);
  const bend = Math.sqrt(Math.max(0, thigh*thigh - along*along)) * (visitor ? .38+.44*lifted-.18*support : .46+.38*lifted);
  const kx = hipX + (dx*along + dy*bend)/reach, ky = hipY + (dy*along - dx*bend)/reach;
  const knee = visitor ? 6.25 : 6.55, hem = visitor ? 4.90 : 5.15;
  const p = new Path2D();
  if (visitor) {
    // Tailored straight-taper dress trousers with subtle knee drape and crisp shoe break.
    p.moveTo(hipX-8.2,hipY-3);
    p.bezierCurveTo(hipX-9.6,hipY+13,kx-knee-.9,ky-10,kx-knee,ky-.2);
    p.bezierCurveTo(kx-knee-.6,ky+11,ankleX-hem-.2,ankleY-9.5,ankleX-hem-.4,ankleY-2.6);
    p.lineTo(ankleX-hem+.1,ankleY+.4);p.quadraticCurveTo(ankleX+.7,ankleY+1.6,ankleX+hem+1.0,ankleY+1.0);
    p.quadraticCurveTo(ankleX+hem+1.1,ankleY-.6,ankleX+hem+.3,ankleY-2.8);
    p.bezierCurveTo(ankleX+hem-.1,ankleY-10.5,kx+knee-.1,ky+11,kx+knee+.1,ky+.8);
    p.bezierCurveTo(kx+knee+1.0,ky-8.5,hipX+8.5,hipY+11,hipX+7.8,hipY-3);
  } else {
    p.moveTo(hipX-8.0,hipY-1);
    p.bezierCurveTo(hipX-9.3,hipY+12,kx-knee-1.0,ky-8.3,kx-knee,ky+.6);
    p.bezierCurveTo(kx-knee-1.0,ky+13,ankleX-hem+.5,ankleY-7,ankleX-hem,ankleY-2.5);
    p.lineTo(ankleX-hem-.4,ankleY+.75);
    p.quadraticCurveTo(ankleX,ankleY+1.9,ankleX+hem+.35,ankleY+1.0);
    p.quadraticCurveTo(ankleX+hem+.9,ankleY-.25,ankleX+hem-.35,ankleY-2.7);
    p.bezierCurveTo(ankleX+hem-.05,ankleY-9,kx+knee+.2,ky+13,kx+knee,ky+.75);
    p.quadraticCurveTo(kx+knee+1.2,ky-6.2,hipX+7.8,hipY-1);
  }
  p.closePath(); g.fill(p);
  if (near && visitor) reflectedCloth(g,p,'#384647',.12*light);
  g.save(); g.translate(foot[0]+pivot,foot[1]); g.rotate(pitch); g.translate(-pivot,0);
  const flat = Math.max(0, 1 - Math.abs(pitch)/.18 + Math.min(0, foot[1]/10));
  g.scale(near ? 1 : 1-.20*flat, 1); g.fill(visitor ? visitorShoe : shoe); g.restore();
}

function overcoat(g, wind, light=0) {
  const p = new Path2D();
  // Tailored long noir wool overcoat: clean upturned collar, structured shoulder, waist taper and natural hem slope.
  p.moveTo(-10.5,-157.5);
  p.quadraticCurveTo(-4.2,-156.0,2.8,-155.4);
  p.lineTo(9.4,-156.5);
  p.lineTo(10.5,-151.8);
  p.quadraticCurveTo(14.2,-149.2,16.8,-144.6);
  p.quadraticCurveTo(18.0,-140.2,17.2,-130.8);
  p.bezierCurveTo(16.4,-121.0,15.3,-111.5,14.8,-102.5);
  p.bezierCurveTo(15.0,-88.5,16.0,-70.0,17.0+wind*.25,-50.8);
  p.quadraticCurveTo(9.8,-49.4,1.2,-48.8);
  p.quadraticCurveTo(-9.5,-48.2,-19.4-wind*1.0,-47.8);
  p.bezierCurveTo(-18.2-wind*.42,-65.5,-16.5,-84.0,-15.5,-103.0);
  p.bezierCurveTo(-15.0,-114.5,-16.6,-127.0,-17.6,-138.2);
  p.quadraticCurveTo(-18.2,-145.2,-14.8,-149.8);
  p.quadraticCurveTo(-12.4,-152.5,-10.5,-157.5);
  p.closePath();
  g.fill(p);
  if (light > 0) {
    // Subtle directional sheen along the wool drape (clipped inside, no hard wireframe outline).
    const sheen = new Path2D();
    sheen.moveTo(-17.4,-138.0);
    sheen.bezierCurveTo(-16.4,-126.5,-14.9,-114.0,-15.3,-102.8);
    sheen.bezierCurveTo(-16.3,-84.0,-17.8,-66.0,-19.0-wind*.95,-48.2);
    sheen.lineTo(-14.2-wind*.65,-48.4);
    sheen.bezierCurveTo(-13.4,-66.0,-12.2,-84.0,-11.5,-102.8);
    sheen.bezierCurveTo(-11.2,-114.0,-12.6,-126.5,-13.4,-138.0);
    sheen.closePath();
    g.save(); g.clip(p); reflectedCloth(g,sheen,'#3d4f50',.16*light); g.restore();
  }
  return p;
}

// Tailored stand-collar jacket: seamless back collar, poised chest, athletic waist taper, crisp hem above dress trousers.
const visitorJacket = new Path2D(
  'M-9.2 -152.6 L-4.5 -151.6 Q.4 -150.4 6.4 -149.4 L7.4 -148.0 '
  +'Q10.8 -146.2 13.4 -141.6 Q14.8 -138.2 14.5 -131.5 '
  +'C14.3 -123.5 13.6 -113.0 13.0 -103.5 L13.1 -90.2 Q12.9 -88.2 11.4 -88.0 '
  +'Q4.6 -87.4 -2.2 -87.6 Q-9.4 -87.8 -13.8 -89.0 '
  +'L-13.8 -92.5 C-13.6 -100.5 -13.3 -108.5 -14.6 -118.5 '
  +'C-16.0 -129.0 -16.8 -138.8 -15.2 -145.2 Q-13.2 -149.2 -9.2 -152.6 Z');
const waistSeat = new Path2D('M-10.4 -8.2 Q0 -10.5 10.2 -8.2 L11.2 1.8 Q9.6 8.8 4.4 11.4 L1.6 12.6 Q-3.2 10.4 -8.4 9.2 Q-12.2 6.2 -11.8 1.4Z');
const visitorFacing = new Path2D('M-8.8 -152.0 L-4.4 -151.0 Q.5 -149.8 6.4 -148.8 L10.6 -145.4 L9.8 -144.3 L5.8 -147.6 Q.3 -148.8 -4.6 -150.0 L-8.8 -151.0 Z');
const visitorPocket = new Path2D('M-1.8 -95.2 Q2.6 -98.4 7.0 -102.0 L7.6 -101.3 Q3.2 -97.4 -1.2 -94.2Z');
const pocketOpening = new Path2D('M-75 -205 H76 V-145 L7.0 -102.0 Q2.6 -98.4 -1.8 -95.2 L-75 -56Z');
const foldedLapel = new Path2D('M-9.2 -156.4 L-5.2 -155.0 L-6.4 -149.0 L-3.4 -149.6 L-.2 -134.8 L-5.0 -148.4 L-8.0 -147.8 L-6.8 -154.0Z M-11.8 -98.2 Q-7.2 -97.0 -2.0 -96.6 L-2.2 -95.7 Q-7.3 -96.0 -12.0 -97.2Z');
const relaxedHand = new Path2D('M-2.17 -1.12 Q-2.40 .78 -2.70 2.07 Q-3.08 3.55 -2.56 5.07 L-1.06 8.19 Q-.65 8.94 .12 8.63 Q.84 8.75 1.26 8.00 L2.32 5.93 Q2.81 4.95 2.56 3.60 L2.30 2.73 Q3.40 3.26 3.85 2.55 Q4.05 2.09 3.27 1.25 L2.29 -.17 L1.86 -1.48Z');

function sleeve(g, sx, sy, ex, ey, wx, wy, cap, cuff) {
  const upper = Math.hypot(ex-sx,ey-sy), lower = Math.hypot(wx-ex,wy-ey);
  const ux = (ey-sy)/upper, uy = (sx-ex)/upper, vx = (wy-ey)/lower, vy = (ex-wx)/lower;
  const mx = (ux+vx)*.5, my = (uy+vy)*.5, elbow = cap*.83;
  const p = new Path2D();
  p.moveTo(sx-ux*cap,sy-uy*cap);
  p.quadraticCurveTo((sx+ex)*.5-ux*cap,(sy+ey)*.5-uy*cap,ex-mx*elbow,ey-my*elbow);
  p.quadraticCurveTo((ex+wx)*.5-vx*(cuff+.65),(ey+wy)*.5-vy*(cuff+.65),wx-vx*cuff,wy-vy*cuff);
  p.lineTo(wx+vx*cuff,wy+vy*cuff);
  p.quadraticCurveTo((ex+wx)*.5+vx*(cuff+1.1),(ey+wy)*.5+vy*(cuff+1.1),ex+mx*(elbow+.65),ey+my*(elbow+.65));
  p.quadraticCurveTo(ex+ux*(elbow+.9),ey-5+uy*elbow,sx+ux*cap,sy+uy*cap);
  p.quadraticCurveTo(sx,sy-cap*1.31,sx-ux*cap,sy-uy*cap); p.closePath(); g.fill(p);
  return p;
}

function reflectedCloth(g, path, shade, light) {
  if (light <= 0) return;
  g.save();g.globalAlpha *= light;g.fillStyle=shade;g.fill(path);g.restore();
}

function visitorArm(g, near, pose, light) {
  const direction = near ? 1 : -1;
  const phase = direction*(pose.swing ?? 0), trail = direction*(pose.armTrail ?? pose.swing ?? 0);
  const pocket = near ? (pose.pocket ?? 0) : 0, turn = pose.turn ?? 1;
  const sx = (near ? -5.0-1.6*turn : 2.8+1.2*turn) + 1.15*phase;
  const sy = (near ? -142.2+.6*pocket : -141.0) + .40*phase;
  const relaxed = pose.restWeight ?? 0;
  const hangUpper = (near ? -.07 : -.04) + .24*phase;
  const hangLower = (near ? .22 : .13-.07*relaxed) + .29*trail + .08*Math.max(0,phase);
  const upper = hangUpper+(-.18-hangUpper)*pocket;
  const lower = hangLower+(.72-hangLower)*pocket;
  const ax=Math.sin(upper), ay=Math.cos(upper), bx=Math.sin(lower), by=Math.cos(lower);
  const ex=sx+25.5*ax, ey=sy+25.5*ay, wx=ex+23.0*bx, wy=ey+23.0*by;
  const nx=(ay+by)*.5, ny=-(ax+bx)*.5, cuff=near?3.85:3.45, cap=near?5.8:4.9;
  const p=new Path2D();
  p.moveTo(sx-cap*ay,sy+cap*ax-.4);
  p.bezierCurveTo(sx-(cap+1.4)*ay+5*ax,sy+(cap+1.4)*ax+5*ay,ex-5.4*ay-6.5*ax,ey+5.4*ax-6.5*ay,
    ex-5.2*nx-.6*ax,ey-5.2*ny-.6*ay);
  p.quadraticCurveTo(ex-5.4*nx+2.2*bx,ey-5.4*ny+2.2*by,ex-5.0*by+5.0*bx,ey+5.0*bx+5.0*by);
  p.quadraticCurveTo(wx-4.6*by-5.5*bx,wy+4.6*bx-5.5*by,wx-cuff*by-.5*bx,wy+cuff*bx-.5*by);
  p.lineTo(wx-(cuff-.4)*by+.6*bx,wy+(cuff-.4)*bx+.6*by);
  p.quadraticCurveTo(wx+.25*bx,wy+.25*by,wx+cuff*by+.25*bx,wy-cuff*bx+.25*by);
  p.quadraticCurveTo(wx+(cuff+1.2)*by-7.5*bx,wy-(cuff+1.2)*bx-7.5*by,ex+4.8*nx+2.0*bx,ey+4.8*ny+2.0*by);
  p.quadraticCurveTo(ex+5.2*ay,ey-5.2*ax-3.4,sx+(cap-.3)*ay+4.0*ax,sy-(cap-.3)*ax+4.0*ay);
  p.bezierCurveTo(sx+cap*ay,sy-4.2,sx-3.0*ay,sy-(near?5.8:4.9),sx-cap*ay,sy+cap*ax-.4);
  p.closePath();
  g.save();
  if(pocket>0){
    const clearance=36*(1-pocket);
    g.translate(0,clearance);g.clip(pocketOpening);g.translate(0,-clearance);
  }
  g.translate(wx,wy);g.rotate(-lower);g.fill(relaxedHand);
  reflectedCloth(g,relaxedHand,'#5a655c',light*(near?.18:.08));g.restore();
  g.fill(p);
  if (near && light>0) {
    const fold=new Path2D();
    fold.moveTo(sx-4.8*ay+6*ax,sy+4.8*ax+6*ay);
    fold.quadraticCurveTo(ex-5.8*ay-6*ax,ey+5.8*ax-6*ay,ex-4.8*nx,ey-4.8*ny);
    fold.quadraticCurveTo(ex-4.6*by+6*bx,ey+4.6*bx+6*by,wx-3.3*by,wy+3.3*bx);
    fold.quadraticCurveTo(ex-2.8*by+5*bx,ey+2.8*bx+5*by,ex-3.0*nx,ey-3.0*ny);
    fold.quadraticCurveTo(ex-4.3*ay-7*ax,ey+4.3*ax-7*ay,sx-4.8*ay+6*ax,sy+4.8*ax+6*ay);
    g.save();g.clip(p);reflectedCloth(g,fold,'#445453',light*.20);g.restore();
  }
}

const standingBack = [-17.4,0], standingFront = [5.2,0];
const visitorHipHeight=92.8;
function visitorHipY(pose){
  return -visitorHipHeight-2.15*(pose.restWeight??0)-(pose.rise??0)+.75*(pose.settle??0);
}
export function drawFigure(g,kind,x,footY,scale,facing,pose,t,ink,clothLight=0) {
  const visitor = kind === 'long', model = castHeads[kind];
  const turn = pose.turn ?? 1, swing = pose.swing ?? 0;
  const a = pose.a ?? standingBack, b = pose.b ?? standingFront;
  const hips = pose.hips ?? 0, breath = pose.breath ?? 0;
  const hipHeight = visitor ? visitorHipHeight : 94, weight = visitor ? (pose.restWeight ?? 0) : 0;
  const hipY = visitor ? visitorHipY(pose) : -94-(pose.rise??0)+1.65*(pose.settle??0);
  const pitch = visitor ? (pose.torsoPitch ?? 0) : .70*(pose.shoulder ?? 0);
  g.save(); g.translate(x,footY); g.scale(facing*scale,scale); g.fillStyle=ink;
  trouserLeg(g,hips-(visitor?4.4:5.8),hipY+.15+1.15*weight,a,pose.aPitch ?? 0,visitor,false);
  if (visitor) {
    g.save();g.translate(hips,hipY);g.fill(waistSeat);g.restore();
  }
  trouserLeg(g,hips+(visitor?3.25:5.6),hipY-.5-.55*weight,b,pose.bPitch ?? 0,visitor,true,weight,clothLight);
  g.translate(hips,hipY);
  if (!visitor) g.transform(1-.045*(pose.weight ?? 0),0,-.012+.72*(pose.lean ?? 0),1,0,0);
  g.rotate(pitch); g.translate(0,hipHeight-.70*breath);
  g.save(); g.scale(visitor ? .87+.13*turn : .90+.08*Math.sin(turn*Math.PI),1);
  if (visitor) {
    visitorArm(g,false,pose,clothLight); g.fill(visitorJacket);
    reflectedCloth(g,visitorFacing,'#465654',.28*clothLight);
    reflectedCloth(g,visitorPocket,'#455350',.30*clothLight);
    visitorArm(g,true,pose,clothLight);
  } else {
    sleeve(g,4.0,-141.5,7.8+3.2*swing,-116,9.5+4.4*swing,-96,5.0,3.5);
    overcoat(g,(pose.hem ?? 0)*.76,clothLight);
    reflectedCloth(g,foldedLapel,'#3e4f4f',.32*clothLight);
    const nearArm = sleeve(g,-7.8,-141.5,-13.6-3.2*swing,-114.5,-1.2-4.4*swing,-96.2,6.0,4.0);
    if (clothLight > 0) {
      const crease = new Path2D();
      crease.moveTo(-12.5,-136.5);
      crease.quadraticCurveTo(-18.6-3.2*swing,-116.5,-17.8-3.2*swing,-114.0);
      crease.quadraticCurveTo(-12.2-3.6*swing,-105.0,-4.5-4.4*swing,-95.5);
      crease.lineTo(-1.8-4.4*swing,-97.2);
      crease.quadraticCurveTo(-9.6-3.6*swing,-106.5,-14.6-3.2*swing,-114.5);
      crease.quadraticCurveTo(-15.0-3.2*swing,-117.0,-9.8,-136.5);
      crease.closePath();
      g.save(); g.clip(nearArm); reflectedCloth(g,crease,'#445554',.22*clothLight); g.restore();
    }
  }
  g.restore();
  const yaw = visitor ? .53+.47*(pose.glance ?? turn) : .98*(2*(pose.glance ?? 1)-1);
  const index = Math.round((1+Math.max(-1,Math.min(1,yaw)))*turnSteps/2);
  g.translate(...model.neck);
  const tilt = visitor ? (pose.nod ?? 0)-.72*pitch : .85*(pose.nod ?? 0)+.037*(1-turn);
  g.rotate(model.tilt+tilt);
  g.fill(faceAt(model,index));
  if (!visitor) g.fill(fedoraViews[index]);
  g.restore();
}

// Feet and head marks use the same floor coordinates as the art. The camera can
// move from a full figure to its profile without exchanging either drawing.
export const rooftopLookoutPose = { a: [-16, -1.2], b: [9, 0] };
const lookoutHead = { x: 1.5, y: -154.8, tilt: .032 };
function placedNose({ x, y, tilt }, [nx, ny], height = 1) {
  return [x + nx * Math.cos(tilt) - ny * Math.sin(tilt),
    (y + nx * Math.sin(tilt) + ny * Math.cos(tilt)) * height];
}
export const rooftopLookoutNose = placedNose(lookoutHead, castHeads.short.nose);
const lookoutFace = faceAt(castHeads.short, 69);
const lookoutHat = new Path2D(
  'M-18.6 -25.9 Q-16.95 -25.225 -14.79375 -25.16875 C-13.56 -25.136 -13.19 -25.55 -12.88 -26.6 '
  + 'L-11.2 -32.2 Q-10.3 -35 -7.8 -35.1 '
  + 'C-5.9 -35.3 -2.2 -33.9 .3 -34.2 C3.4 -34.6 5.8 -35.4 8.2 -34.6 '
  + 'Q10.6 -33.8 12.2 -26.6 C14.6 -25.4 18.4 -24.1 20 -22.8 Q21.2 -21.6 19.4 -21.6 '
  + 'C12.3 -21.4 3.1 -23.4 -4.7 -23.2 Q-9.2 -23.14 -11.3 -22.42 Q-11.86 -21.02 -11.78 -18.38 '
  + 'C-12.45 -19.07 -12.6 -20.37 -12.72 -21.51 C-12.83 -22.55 -13.04 -23.11 -13.875 -23.175 '
  + 'C-16.425 -23.375 -18.3 -23.85 -19 -24.8 Q-19.9 -25.9 -18.6 -25.9Z'
);
const lookoutHatBand = new Path2D('M-12 -28 Q.2 -28.1 11.7 -26.9 L12.6 -25.3 Q-.7 -26.9 -12.7 -26Z');
const lookoutCoat = new Path2D(
  'M-11.2 -157.8 Q-7.9 -157.5 -3.6 -154.1 L4.6 -151.8 L8.1 -154.8 L10 -151.1 '
  + 'C15.6 -149.6 20.6 -147.9 21.3 -143.6 C22.3 -136.3 19.2 -125.4 17.6 -116.4 '
  + 'Q15.6 -106.7 16.7 -96.3 C17.8 -82.4 19.3 -66.7 21.9 -54.9 '
  + 'Q16 -52.3 6 -51.8 L2 -53 L.2 -59.4 L-.9 -51.1 Q-11 -49.2 -26.7 -52.2 '
  + 'C-24.4 -65.9 -20.8 -83.7 -19.8 -95.2 Q-18.6 -106.7 -21 -119.2 '
  + 'L-23.8 -136.8 Q-25.3 -145.6 -20.5 -148.8 Q-17.8 -150.5 -12 -152.8Z'
);
const lookoutLapel = new Path2D(
  'M-10.9 -157.3 Q-5.8 -152.7 .7 -150.6 L5.3 -147.5 L3.1 -146 '
  + 'L5.3 -143.9 Q4.6 -138 1.9 -132.5 L2.4 -143 Q-.3 -146.3 -5.8 -148.5Z'
);
const lookoutPocket = new Path2D('M-17.2 -97.7 L-5.6 -104.1 L-5.1 -103 L-16.7 -96.3Z');
const lookoutVent = new Path2D('M-14.9 -90.3 Q-15.2 -74 -21.1 -53.4 L-15.1 -52.4 Q-13.8 -66.9 -14.9 -90.3Z');
const lookoutCoatFront = new Path2D('M2 -132.4 Q2.4 -114.8 .4 -96.5 L-.8 -63.2 L.2 -59.4 L1.1 -95.2 Q3.1 -118.4 2 -132.4Z');
const lookoutPocketSleeve = new Path2D(
  'M-19.8 -148.9 Q-24.2 -148.5 -25.7 -142.6 C-27.1 -135.4 -30 -128 -32.2 -121.3 '
  + 'Q-34.1 -115.3 -31.4 -112.8 C-26.9 -108 -21.2 -102.7 -15.9 -98.4 '
  + 'L-9.6 -101.7 Q-16.8 -110.1 -23.2 -117.6 C-19.1 -125.3 -14.6 -133.2 -13.8 -139.6 '
  + 'Q-13.1 -146.3 -19.8 -148.9Z'
);
const lookoutHangingSleeve = new Path2D(
  'M12.3 -147.1 Q20.5 -149.3 23.3 -141.7 C25.5 -135.7 27.1 -125.8 28.1 -118.9 '
  + 'Q29.3 -114.7 28.4 -111.2 L26.4 -91.1 Q23.6 -90.1 19.8 -91.5 '
  + 'L20.9 -108.9 Q21.5 -112.8 19.2 -116.3 L12.5 -133Z'
);
const lookoutHand = new Path2D(
  'M21.52 -92.15 L25.28 -92.15 C25.01 -90.56 24.93 -89.6 25.25 -88.2 '
  + 'C25.72 -86.72 25.52 -85.05 24.96 -83.28 Q24.46 -81.61 23.96 -81.6 '
  + 'Q23.66 -81.6 23.59 -82.05 C23.14 -81.08 22.63 -80.09 22.11 -79.93 '
  + 'Q21.56 -79.74 21.33 -80.25 C20.99 -80.85 21.32 -82.17 21.55 -83.52 '
  + 'Q21.8 -84.98 21.56 -85.06 Q21.32 -85.13 20.91 -84.34 Q20.37 -83.52 19.92 -84.13 '
  + 'C19.41 -84.78 19.97 -86.34 20.55 -87.63 Q21.42 -89.34 21.52 -92.15Z'
);
const lookoutRearLeg = new Path2D(
  'M-13.5 -89.2 L3.2 -88.5 C2.2 -71.4 -2.3 -53.6 -7.3 -42.3 '
  + 'C-10.3 -31.4 -12.7 -20 -10.6 -10.7 L-9.7 -8.6 Q-15.3 -6.7 -22.6 -8.6 '
  + 'L-23.4 -11.1 C-22.3 -24 -21.1 -36.1 -18.2 -47.3 Q-15.2 -67.9 -13.5 -89.2Z'
);
const lookoutFrontLeg = new Path2D(
  'M-1.2 -90.5 L15.5 -90.8 C16.7 -77.4 15 -62.7 13.5 -47.9 '
  + 'C13.9 -35.9 13.3 -20.3 15.1 -11.3 L16.7 -8.4 Q13.7 -6.4 2.8 -6.9 '
  + 'L1.9 -9.4 L3.2 -12.4 C3.5 -26.2 .4 -35.8 -.2 -47.8 Q-1.6 -72.5 -1.2 -90.5Z'
);

export function drawRooftopLookout(g, x, footY, scale, facing, ink, light = 0) {
  g.save();
  g.translate(x, footY);
  g.scale(scale * facing, scale);
  g.fillStyle = ink;
  for (const [foot, leg, shoeWidth] of [[rooftopLookoutPose.a, lookoutRearLeg, .79], [rooftopLookoutPose.b, lookoutFrontLeg, 1]]) {
    g.save();
    g.translate(...foot);
    g.scale(shoeWidth, 1);
    g.fill(shoe);
    g.restore();
    g.fill(leg);
  }
  reflectedCloth(g, lookoutFrontLeg, '#445554', .15 * light);

  g.fill(lookoutHand);
  reflectedCloth(g, lookoutHand, '#7e8980', .21 * light);
  g.fill(lookoutHangingSleeve);
  reflectedCloth(g, lookoutHangingSleeve, '#465453', .28 * light);
  g.fill(lookoutCoat);
  if (light > 0) {
    const cloth = g.createLinearGradient(-23, -143, 22, -112);
    cloth.addColorStop(0, '#9caa9b40');
    cloth.addColorStop(.52, '#75867d24');
    cloth.addColorStop(1, '#8f97830a');
    reflectedCloth(g, lookoutCoat, cloth, light);
    reflectedCloth(g, lookoutVent, '#849586', .13 * light);
    reflectedCloth(g, lookoutLapel, '#8b9a8b', .22 * light);
    reflectedCloth(g, lookoutCoatFront, '#0a151a', .33 * light);
  }
  g.fill(lookoutPocketSleeve);
  reflectedCloth(g, lookoutPocketSleeve, '#647674', .22 * light);
  reflectedCloth(g, lookoutPocket, '#78847a', .18 * light);

  g.translate(lookoutHead.x, lookoutHead.y);
  g.rotate(lookoutHead.tilt);
  g.fill(lookoutFace);
  g.fill(lookoutHat);
  reflectedCloth(g, lookoutHatBand, '#687a73', .19 * light);
  g.restore();
}

// The B04 rooftop guest holds the same stance in the reflection, wide shot and close-up.
export const rooftopGuestPose = { a: [-18, -.8], b: [17, 0], height: 1.012 };
const rooftopGuestHead = { x: 1.9468, y: -152.4, tilt: .05 };
export const rooftopGuestNose = placedNose(rooftopGuestHead, castHeads.long.nose, rooftopGuestPose.height);
const rooftopGuestFace = faceAt(castHeads.long, 65);
const rooftopGuestHair = new Path2D(
  'M-15 -15 Q-17 -20 -15 -27 Q-14 -32 -8 -34 Q-5 -37 .5 -36 Q-.5 -35 -1 -34 Q6 -37 10 -32 '
  + 'Q13 -30 15.3 -25 Q12.7 -26.5 11.3 -27 Q12.4 -24 10 -21.7 Q9.7 -24 7.8 -25 Q7 -22 5 -21 '
  + 'Q5.7 -25 3 -27 Q-1 -22 -6.9 -19 Q-7.7 -15 -4.7 -11.4 Q-8.3 -12 -9.5 -9.5 '
  + 'Q-10.8 -10.1 -11.7 -12.2 Q-13.7 -11 -15.7 -12.7 L-13.3 -14.5Z'
);
const rooftopGuestJacket = new Path2D(
  'M-5.15 -154.3 Q-6.95 -151.3 -10.95 -149.9 C-15.22 -148.4 -18.55 -147.13 -20.22 -144.34 '
  + 'C-21.77 -141.75 -21.54 -137.4 -20.66 -134.06 C-18.57 -126.14 -15.11 -119.8 -15.11 -113 '
  + 'C-15.11 -102 -16.41 -84 -17.61 -69.94 '
  + 'Q-12.61 -68.9 -1 -70.35 Q16.65 -71.5 20.65 -73.9 C20.05 -83 16.39 -102 16.39 -113.2 '
  + 'C16.89 -125 22.79 -135 22.19 -141.95 Q21.19 -148 8.45 -150.9 L6.25 -155.4 Q1.25 -152.5 -5.15 -154.3Z'
);
const rooftopGuestLapel = new Path2D(
  'M-4.05 -155.9 L-7.15 -146 Q-.75 -139 1.58 -130 L4.58 -118 Q4.58 -134 -1.25 -145Z'
);
const rooftopGuestOpening = new Path2D(
  'M5.25 -153.9 Q14.58 -140 10.58 -127 L7.58 -76 L13.58 -76.4 Q12.58 -112 11.58 -127 L8.25 -144Z'
);
const rooftopGuestLegMask = new Path2D('M-16.25 -95 H18.25 Q17.25 -82 45 -63 V8 H-45 V-63 Q-15.25 -82 -16.25 -95Z');
const rooftopGuestLegs = [
  {
    foot: rooftopGuestPose.b, pitch: .016, shoeWidth: 1,
    shape: new Path2D(
      'M-3.29 -90.8 C-4.39 -77.4 2.05 -58 3.75 -46 C3.35 -33 10.8 -19.79 9.35 -10.49 '
      + 'L9.8 -7.44 Q16.42 -5.79 25.2 -7.09 L24.9 -9.19 L23.4 -11.79 '
      + 'C23.9 -20.79 20.26 -35 19.76 -45.4 C20.46 -54 19.41 -76.4 17.81 -90.4Z'
    ),
  },
  {
    foot: rooftopGuestPose.a, pitch: 0, shoeWidth: 1.05,
    shape: new Path2D(
      'M-16.51 -90.8 C-17.61 -77.4 -23.45 -58.32 -21.75 -46.32 C-22.15 -33.32 -25.25 -20.4 -26.7 -11.1 '
      + 'L-26.25 -8.05 Q-18.7 -6.4 -9 -7.7 L-9.3 -9.8 L-10.8 -12.4 '
      + 'C-10.3 -21.4 -3.85 -35.32 -4.35 -45.72 C-3.65 -54.32 6.19 -76.4 4.59 -90.4Z'
    ),
  },
];
const rooftopGuestLegFold = new Path2D('M.39 -84.4 Q-9.55 -42.32 -14.3 -15.4 L-16.8 -13.5 Q-11.55 -46.32 .39 -84.4Z');
const rooftopGuestStance = {
  legShear: 0,
  far: { shoulder: [17.5841, -142.3937], elbow: [20.3841, -115.0937], wrist: [3.8, -100], palm: .78 },
  near: { shoulder: [-15.1841, -140.4063], elbow: [-13.5841, -112.5063], wrist: [5.9, -98], palm: .81 },
};
const streetGuestStance = {
  // Shear below the hip so the forward shoe sits under the jacket and the other stays back.
  legShear: -.13,
  far: { ...rooftopGuestStance.far, elbow: [31.2, -118.5], wrist: [17.1, -98.8] },
  near: { ...rooftopGuestStance.near, elbow: [-24.3, -115.6], wrist: [-21.8, -91.8] },
};

function paintGuestArm(g, { shoulder, elbow, wrist, palm }, near, light) {
  g.save();
  g.translate(...wrist);
  g.rotate(-Math.atan2(wrist[0] - elbow[0], wrist[1] - elbow[1]));
  g.scale(near ? -.94 : -.88, palm);
  g.fill(relaxedHand);
  reflectedCloth(g, relaxedHand, '#79857a', light * (near ? .28 : .20));
  g.restore();

  const cap = near ? 5.9 : 5.9 * .86;
  const outline = sleeve(g, ...shoulder, ...elbow, ...wrist, cap, near ? 3.8 : 3.4);
  if (light <= 0) return;
  const [x, y] = shoulder;
  const wash = g.createLinearGradient(x - cap - 3, y, x + cap + 10, y + 15);
  wash.addColorStop(0, near ? '#a4b1a53b' : '#919d8727');
  wash.addColorStop(.58, '#82918b1e');
  wash.addColorStop(1, '#87978a00');
  reflectedCloth(g, outline, wash, light);

  const forearm = g.createLinearGradient(...elbow, ...wrist);
  forearm.addColorStop(0, '#71827b0b');
  forearm.addColorStop(.67, '#8a998e24');
  forearm.addColorStop(1, '#90a1950c');
  reflectedCloth(g, outline, forearm, light);
}

function drawGuest(g, x, footY, scale, facing, ink, light, stance) {
  g.save();
  g.translate(x, footY);
  g.scale(scale * facing, scale * rooftopGuestPose.height);
  g.fillStyle = ink;

  g.save();
  if (stance.legShear) g.transform(1, 0, stance.legShear, 1, 90 * stance.legShear, 0);
  g.clip(rooftopGuestLegMask);
  for (const { foot, pitch, shoeWidth, shape } of rooftopGuestLegs) {
    g.save();
    g.translate(foot[0] + toePivot, foot[1]);
    g.rotate(pitch);
    g.translate(-toePivot, 0);
    g.scale(shoeWidth, 1.02);
    g.fill(visitorShoe);
    g.restore();
    g.fill(shape);
  }
  reflectedCloth(g, rooftopGuestLegFold, '#606f6d', .13 * light);
  g.restore();

  paintGuestArm(g, stance.far, false, light);
  g.fill(rooftopGuestJacket);
  if (light > 0) {
    const wool = g.createLinearGradient(-23.9, -154, 30.1, -98);
    wool.addColorStop(0, '#aab8a64e');
    wool.addColorStop(.53, '#899c8d2c');
    wool.addColorStop(1, '#81938a05');
    reflectedCloth(g, rooftopGuestJacket, wool, light);

    g.save();
    g.clip(rooftopGuestJacket);
    const lapel = g.createLinearGradient(-5.75, -145, 15.58, -118);
    lapel.addColorStop(0, '#8e9c8c46');
    lapel.addColorStop(1, '#7f8d8013');
    reflectedCloth(g, rooftopGuestLapel, lapel, light);
    reflectedCloth(g, rooftopGuestOpening, '#0b161c70', light);
    g.restore();
  }

  g.save();
  g.translate(rooftopGuestHead.x, rooftopGuestHead.y);
  g.rotate(rooftopGuestHead.tilt);
  g.fill(rooftopGuestFace);
  g.fill(rooftopGuestHair);
  if (light > 0) {
    const hairLight = g.createLinearGradient(0, -36, 3, -12);
    hairLight.addColorStop(0, '#a0aca551');
    hairLight.addColorStop(.5, '#8c9a8a18');
    hairLight.addColorStop(1, '#8e9c9300');
    reflectedCloth(g, rooftopGuestHair, hairLight, 1.18 * light);
  }
  g.restore();

  paintGuestArm(g, stance.far, false, light);
  paintGuestArm(g, stance.near, true, light);
  g.restore();
}

export function drawRooftopGuest(g, x, footY, scale, facing, ink, light = 0) {
  drawGuest(g, x, footY, scale, facing, ink, light, rooftopGuestStance);
}

export function drawStreetGuest(g, x, footY, scale, facing, ink, light = 0) {
  drawGuest(g, x, footY, scale, facing, ink, light, streetGuestStance);
}
