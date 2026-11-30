import * as THREE from 'three';
import { restoreFittingBody, torsoSectionAt } from './avatar/fitting-body.js';
import { createTrouserGeometry } from './avatar/fitted-trousers.js';
import { createGarmentShell, shellSides, sleeveOpening } from './avatar/garment-geometry.js';

export const outfits = [
  { name: '牛仔日常', category: '日常', items: ['tank', 'denim'] },
  { name: '燕麦休闲', category: '日常', items: ['oatTop', 'oatPants'] },
  { name: '飞行夹克', category: '街头', items: ['bomber', 'cargo'] },
  { name: '鼠尾草缎面', category: '派对', items: ['satin'] },
  { name: '奶油开衫', category: '日常', items: ['creamCardigan', 'pleats'] },
  { name: '浅紫运动', category: '运动', items: ['violetJacket', 'leggings'] },
  { name: '冰蓝睡衣', category: '睡衣', items: ['silkShirt', 'silkPants'] },
  { name: '黑色西装', category: '正式', items: ['blazer', 'tailoredPants'] },
];

export const garmentNames = {
  tank: '炭灰背心', denim: '水洗牛仔裙', oatTop: '半拉链卫衣', oatPants: '燕麦宽腿裤',
  bomber: '黑色飞行夹克', cargo: '卡其工装裤', satin: '鼠尾草缎面吊带裙',
  creamCardigan: '奶白开衫', pleats: '灰色褶裥裤', violetJacket: '浅紫运动夹克',
  leggings: '浅紫打底裤', silkShirt: '冰蓝睡衣上装', silkPants: '冰蓝睡裤',
  blazer: '黑色西装外套', tailoredPants: '黑色西裤',
};

const textures = new Map();
const textureLoads = new Map();
const loader = new THREE.TextureLoader();
function fabric(id) {
  if (!textures.has(id)) {
    let texture;
    const ready = new Promise(resolve => {
      texture = loader.load('/wardrobe/' + id + '-fabric.webp', resolve, undefined, resolve);
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.set(id, texture);
    textureLoads.set(id, ready);
  }
  return textures.get(id);
}

function material(id, color = 0xffffff, map = fabric(id)) {
  const cloth = id === 'satin' && map
    ? new THREE.MeshPhysicalMaterial({
      color, map, roughness: .34, sheen: .42,
      sheenColor: new THREE.Color(0x9ca790), sheenRoughness: .6,
      specularIntensity: .64,
      side: THREE.DoubleSide, transparent: false, opacity: 1, depthWrite: true,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    })
    : new THREE.MeshStandardMaterial({
      color, map, roughness: id === 'satin' ? 0.43 : 0.78,
      metalness: 0,
      side: THREE.DoubleSide, transparent: false, opacity: 1, depthWrite: true,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    });
  // DoubleSide + default map: inside matches outside (no reverse-UV lining).
  return cloth;
}

function shell(sections, cloth, options) {
  return new THREE.Mesh(createGarmentShell(sections, options), cloth);
}

function sampleBodice(sections) {
  return sections.flatMap((section, i) => {
    const next = sections[i + 1];
    if (!next || next[0] < 1.23) return [section];
    return [section, ...[.25, .5, .75].map(weight =>
      section.map((value, column) => THREE.MathUtils.lerp(value, next[column], weight)))];
  });
}

// Tank ends under the clavicle; thin straps handle the shoulder line.
// Sit outside the body clamp ellipse so skin cannot speck through.
// Tank top ends lower for a deep U-scoop (lookbook charcoal rib tank).
const fittedTop = [1.112, 1.16, 1.22, 1.26, 1.288, 1.312].map(y => {
  const [, width, back, front] = torsoSectionAt(y);
  const skin = .006;
  return [y, width + skin, back - skin * .2, front + skin];
});
// A-line skirt: cover hip sections of the body, hem only slightly wider than thighs.
const denimSkirt = [1.11, 1.02, .94, .79, .62, .47].map((y, i) => {
  const [, width, back, front] = torsoSectionAt(Math.max(y, .90));
  const skin = .005;
  // Below the waist, ease out only a little for A-line — not a barrel.
  const flare = i * .006;
  return [y, width + skin + flare, back - skin * .2 - flare * .3, front + skin + flare * .4];
}).reverse();
const satinDress = [
  [.374,.158,-.092,.108], [.43,.154,-.094,.108], [.53,.148,-.094,.108],
  [.64,.142,-.092,.106], [.75,.134,-.088,.104], [.85,.126,-.084,.106],
  [.93,.120,-.082,.104], [.99,.116,-.084,.102], [1.037,.098,-.072,.104],
  [1.083,.084,-.054,.100], [1.131,.076,-.050,.098], [1.175,.078,-.052,.098],
  // Lower strap-line / cowl rim — lookbook sage slip sits below the clavicle.
  [1.224,.092,-.060,.094], [1.255,.098,-.068,.096], [1.285,.104,-.074,.090],
  [1.308,.102,-.072,.078],
].map(section => {
  const [y, width, back, front] = section;
  if (y < .85) return section;
  const [, bodyWidth, bodyBack, bodyFront] = torsoSectionAt(y);
  return [y, Math.max(width, bodyWidth), Math.min(back, bodyBack),
    Math.max(front, bodyFront)];
});

// neckline = front throat scoop (lookbook: open crew / zip-V / collar, not turtleneck).
const outerwear = {
  oatTop: { hem: 1.068, sleeveEase: 1.14, skin: .005, neckline: .055 },
  bomber: { hem: 1.09, sleeveEase: 1.16, skin: .0055, neckline: .028 },
  creamCardigan: { hem: 1.097, sleeveEase: 1.14, skin: .005, neckline: .048 },
  violetJacket: { hem: 1.106, sleeveEase: 1.12, skin: .005, neckline: .058 },
  silkShirt: { hem: 1.051, sleeveEase: 1.14, skin: .005, neckline: .040 },
  blazer: { hem: 1.077, sleeveEase: 1.14, skin: .0055, neckline: .050 },
};

// Cloth sits just outside the body clamp ellipse — never inside, or skin speckles through.
function bodyFitRing(y, skin) {
  const [, width, back, front] = torsoSectionAt(y);
  const neckShrink = THREE.MathUtils.smoothstep(y, 1.32, 1.36) * .006;
  // Mild deltoid ease — enough for sleeves to seal, not enough to spike the silhouette.
  const deltoid = .011 * THREE.MathUtils.smoothstep(y, 1.29, 1.34) *
    (1 - THREE.MathUtils.smoothstep(y, 1.35, 1.38));
  const half = Math.max(.026, width - neckShrink + deltoid) + skin;
  // Follow the reduced bust section with only skin clearance — no shelf ease.
  return [y, half, back - skin * .15, front + skin];
}

// Soft cap — follow the natural bust peak, only cut runaway verts.
function clampGarmentBust(geometry, skin = .006) {
  const positions = geometry.getAttribute('position');
  let changed = false;
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    const x = positions.getX(i);
    const z = positions.getZ(i);
    if (y < 1.14 || y > 1.34 || Math.abs(x) > .16) continue;
    const [, , , front] = torsoSectionAt(y);
    const limit = front + skin + .004;
    if (z <= limit) continue;
    positions.setZ(i, THREE.MathUtils.lerp(z, limit, .75));
    changed = true;
  }
  if (changed) geometry.computeVertexNormals();
}

function jacketSections({ hem, skin }) {
  // Exact sleeve-opening rows must appear once — Y must stay ascending.
  // Collar openness comes from neckline scoop, not a taller tube above the opening.
  const marks = [sleeveOpening.bottom, 1.326, 1.348, sleeveOpening.top];
  const rows = [];
  for (let y = hem; y < sleeveOpening.bottom - .004; y += .012) {
    rows.push(bodyFitRing(y, skin));
  }
  for (const y of marks) rows.push(bodyFitRing(y, skin));
  return rows;
}

// [cuff flare, leg ease, hip ease] — keep tiny so pants read fitted, not ballooned.
const trouserEase = {
  leggings: [0, .001, .003],
  tailoredPants: [.004, .003, .004],
  silkPants: [.005, .004, .004],
  oatPants: [.006, .005, .005],
  cargo: [.005, .004, .005],
  pleats: [.005, .004, .004],
};

function straps(group, upperBody, bodice, cloth, radius) {
  const rim = bodice.geometry.getAttribute('position');
  const rimStart = bodice.geometry.userData.neckStart;
  const ray = new THREE.Raycaster();
  group.updateWorldMatrix(true, false);

  for (const side of [-1, 1]) {
    const front = new THREE.Vector3().fromBufferAttribute(rim, rimStart + (side > 0 ? 5 : shellSides - 5));
    const back = new THREE.Vector3().fromBufferAttribute(rim, rimStart + shellSides / 2 - side * 5);
    front.y -= .005;
    back.y -= .005;
    front.z -= radius * .5;
    back.z += radius * .5;

    // Trace the wrap around the shoulder in the posed body's sagittal cross section.
    const pivot = new THREE.Vector3((front.x + back.x) * .5 + side * .003, 1.306, -.025);
    const points = [front];
    for (const degrees of [34, 59, 85, 111, 139, 152]) {
      const angle = THREE.MathUtils.degToRad(degrees);
      const radial = new THREE.Vector3(0, Math.sin(angle), Math.cos(angle));
      const start = group.localToWorld(pivot.clone().addScaledVector(radial, .26));
      const inward = radial.clone().negate().transformDirection(group.matrixWorld);
      ray.set(start, inward);
      const hit = upperBody && ray.intersectObject(upperBody, false)[0];
      const contact = hit ? group.worldToLocal(hit.point) : pivot.clone().addScaledVector(radial, .069);
      points.push(contact.addScaledVector(radial, radius + .002));
    }
    points.push(back);
    group.add(new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 36, radius, 8, false),
      cloth,
    ));
  }
}

// Display pose: arms hang naturally with soft elbows. Legs stay in bind pose —
// trousers are static shells, so hip/leg twists shred them and look like 立正 flesh gaps.
function setBone(humanoid, name, x, y, z) {
  const bone = humanoid.getNormalizedBoneNode(name);
  if (bone) bone.rotation.set(x, y, z);
}

export function poseFittingArms(avatar) {
  if (!avatar?.humanoid) return;
  const humanoid = avatar.humanoid;
  humanoid.autoUpdateHumanBones = true;

  // Soft upper-body ease only (no leg/hip twist — pants are not skinned).
  setBone(humanoid, 'spine', -.015, -.03, 0);
  // Keep chest nearly upright — forward pitch shelves the bust and tears tops.
  setBone(humanoid, 'chest', .008, -.015, 0);
  setBone(humanoid, 'head', .02, -.06, .02);

  // Natural hang: hands by mid-thigh, clear air from the torso, bent elbows.
  // Not glued (立正), not flared (A-pose).
  setBone(humanoid, 'leftUpperArm', .15, -.06, -1.32);
  setBone(humanoid, 'leftLowerArm', .4, 0, -.05);
  setBone(humanoid, 'leftHand', .06, .08, -.1);
  setBone(humanoid, 'rightUpperArm', .17, .05, 1.28);
  setBone(humanoid, 'rightLowerArm', .36, 0, .04);
  setBone(humanoid, 'rightHand', .06, -.08, .1);

  humanoid.update();
  avatar.scene?.updateMatrixWorld?.(true);
}

function armJoints(avatar, group, side) {
  const prefix = side > 0 ? 'left' : 'right';
  return ['UpperArm', 'LowerArm', 'Hand'].map(name => {
    const bone = avatar.humanoid.getRawBoneNode(prefix + name);
    return group.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
  });
}

export function prepareWardrobe(avatar) {
  const original = avatar.scene.getObjectByName('Spring_01_skirt');
  const body = avatar.scene.getObjectByName('Body');
  const bodyAsset = 'assets/6be00c35-2c25-4d86-b191-019bf4cf37ed/body.fbx';
  if (!original || body?.userData.assetPath !== bodyAsset || original.userData.assetPath !== bodyAsset) {
    return null;
  }
  const group = new THREE.Group();
  avatar.scene.add(group);
  const jacketCoverage = restoreFittingBody(avatar, body);
  // Pose once, then sample live joints for every outerwear sleeve.
  poseFittingArms(avatar);
  let upperBody;
  body.traverse(mesh => {
    if (mesh.isSkinnedMesh && mesh.material.name === 'Material_upper_body') upperBody = mesh;
  });
  const looks = outfits.map(({ items }) => {
    const look = new THREE.Group();
    group.add(look);
    for (const id of items) {
      const cloth = material(id);
      if (id === 'tank' || id === 'satin') {
        const dress = id === 'satin';
        const bodice = shell(sampleBodice(dress ? satinDress : fittedTop), cloth, {
          // Satin cowl + tank U-scoop — match lookbook depth, not a high boat neck.
          neckline: dress ? .062 : .048, folds: dress ? .0012 : .0007, drape: dress,
          ease: dress ? .0035 : .0025, thickness: .0024, flatten: .90, armhole: dress ? .051 : .056,
          backEase: dress ? 0 : .016,
        });
        // Skip shoulder-skin follow on the bust band — it shelves and tears tops.
        clampGarmentBust(bodice.geometry, .008);
        look.add(bodice);
        straps(look, upperBody, bodice, material(id, dress ? 0x8c9e84 : 0x2a2c30, null),
          dress ? .0032 : .0038);
      } else if (id === 'denim') {
        look.add(shell(denimSkirt, cloth, { ease: .0025, thickness: .0022, folds: .0006, flatten: 1.15 }));
      } else if (id in outerwear) {
        const style = outerwear[id];
        const arms = [-1, 1].map(side => ({ side, joints: armJoints(avatar, look, side), ease: style.sleeveEase }));
        const jacket = shell(jacketSections(style), cloth, {
          u: [.12,.88], neckline: style.neckline, ease: .0022, thickness: .0022, folds: .00015,
          flatten: .96, arms,
        });
        // Soft clamp only — keep the natural bust curve, cut runaway verts.
        clampGarmentBust(jacket.geometry, style.skin);
        look.add(jacket);
        if (id === 'bomber') {
          const ribbing = material(id, 0x272628, null);
          const hem = style.hem;
          look.add(shell([
            bodyFitRing(hem - .01, .006),
            bodyFitRing(hem, .007),
            bodyFitRing(hem + .012, .007),
          ], ribbing, { folds: .0005, ease: 0, thickness: 0, flatten: 1.3 }));
        }
      } else {
        const pants = new THREE.Mesh(createTrouserGeometry(trouserEase[id]), cloth);
        look.add(pants);
      }
    }
    const hasPants = items.some(id => id in trouserEase);
    const hasSkirt = items.includes('denim');
    const hasDress = items.includes('satin');
    // Cover band [low, high]: hide skin under cloth; show calves below skirt/feet below pants.
    // high <= low disables the band (must not use high=2 — that erased the whole body).
    let pantLow = 2, pantHigh = 1;
    // pantHigh must sit under the visible waistband — too high eats the midriff gap
    // on cropped jackets.
    if (hasPants) { pantLow = .16; pantHigh = 1.105; }
    else if (hasSkirt) { pantLow = .50; pantHigh = 1.10; }
    else if (hasDress) { pantLow = .12; pantHigh = 1.255; }
    return { look, materials: new Set(look.children.map(part => part.material)),
      jacketHem: outerwear[items[0]] ? outerwear[items[0]].hem + .012 : 2,
      pantLow, pantHigh };
  });
  original.visible = false;
  avatar.scene.traverse(node => {
    if (node.material?.name === 'Material_accessories') node.visible = false;
  });
  const above = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const below = new THREE.Plane(new THREE.Vector3(0, -1, 0));
  function show(current, incoming = -1, height = 0) {
    above.constant = -height;
    below.constant = height;
    const cur = looks[current];
    const next = looks[incoming < 0 ? current : incoming];
    jacketCoverage?.range.set(cur.jacketHem, next.jacketHem, height);
    // X = low for current, Y = high for current — single look uses both ends of Vector2.
    // During sweep, prefer the more covering band of the two looks.
    jacketCoverage?.pants.set(
      Math.min(cur.pantLow, next.pantLow),
      Math.max(cur.pantHigh, next.pantHigh));
    looks.forEach(({ look, materials }, index) => {
      look.visible = index === current || index === incoming;
      for (const cloth of materials) {
        cloth.clippingPlanes = incoming < 0 ? null : index === incoming ? [above] : [below];
      }
    });
  }
  show(0);
  return { show, ready: Promise.all([...textureLoads.values()]) };
}
