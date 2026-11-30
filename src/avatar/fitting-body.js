import * as THREE from 'three';

const skinColor = new THREE.Color(.67, .429, .280);
const skinShade = skinColor.clone().multiplyScalar(.64);

// Rest-pose cross sections in meters, fitted to the supplied CharaKit body.
// Each row is height, half width, back depth and front depth.
export const torsoSections = [
  // Natural fashion curve: soft midriff, underbust hollow, clear bust peak.
  [.85,.136,-.068,.084], [.92,.138,-.086,.082], [.97,.132,-.090,.080],
  [1.03,.118,-.068,.078], [1.09,.100,-.044,.072], [1.15,.086,-.050,.074],
  [1.205,.090,-.056,.092], [1.25,.096,-.068,.102], [1.285,.100,-.078,.096],
  [1.32,.102,-.084,.072], [1.35,.100,-.080,.042], [1.375,.089,-.079,.028],
  [1.394,.060,-.070,.020], [1.414,.038,-.060,.018],
];

export function torsoSectionAt(height) {
  const last = torsoSections.length - 1;
  const upper = torsoSections.findIndex(section => section[0] >= height);
  if (upper === -1) return torsoSections[last];
  if (upper === 0) return torsoSections[0];
  const a = torsoSections[upper - 1];
  const b = torsoSections[upper];
  const blend = (height - a[0]) / (b[0] - a[0]);
  return a.map((value, index) => THREE.MathUtils.lerp(value, b[index], blend));
}

export function fitTorsoGeometry(source) {
  const geometry = source.clone();
  const positions = geometry.getAttribute('position');
  const adjusted = [];
  // Contain waist + full bust under the garment (bust used to stop at 1.28 and tear tops).
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    if (y < .89 || y >= 1.36 || Math.abs(x) > .16) continue;
    const hip = THREE.MathUtils.smoothstep(y, .88, .96) *
      (1 - THREE.MathUtils.smoothstep(y, 1.08, 1.16));
    const bust = THREE.MathUtils.smoothstep(y, 1.14, 1.20) *
      (1 - THREE.MathUtils.smoothstep(y, 1.30, 1.36));
    // Mild contain — keep skin under cloth without erasing the bust curve.
    const fit = THREE.MathUtils.lerp(.97, .86, Math.max(hip, bust));
    const [, width, back, front] = torsoSectionAt(y);
    const middle = (front + back) * .5;
    const radius = (front - back) * .5;
    const frontFit = fit * (1 - bust * .08);
    const length = Math.hypot(x / (width * fit), (z - middle) / (radius * frontFit));
    const edge = THREE.MathUtils.smoothstep(y, .89, .96) *
      (1 - THREE.MathUtils.smoothstep(y, 1.33, 1.36)) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), .12, .16));
    if (edge === 0) continue;
    let nx = x, nz = z;
    if (length > 1) {
      const scale = THREE.MathUtils.lerp(1, 1 / length, edge);
      nx = x * scale;
      nz = middle + (z - middle) * scale;
    }
    // Small clearance only — preserve the natural front peak.
    const frontLimit = front - .006 * bust;
    if (bust > 0 && nz > frontLimit) {
      nz = THREE.MathUtils.lerp(nz, frontLimit, edge * bust);
    }
    if (nx === x && nz === z) continue;
    positions.setXYZ(i, nx, y, nz);
    adjusted.push(i);
  }
  if (adjusted.length) {
    const normal = geometry.getAttribute('normal').clone();
    geometry.computeVertexNormals();
    const fittedNormal = geometry.getAttribute('normal');
    for (const index of adjusted) {
      normal.setXYZ(index, fittedNormal.getX(index), fittedNormal.getY(index), fittedNormal.getZ(index));
    }
    geometry.setAttribute('normal', normal);
  }
  return geometry;
}

function markTorsoCover(geometry, armBones) {
  const skinIndex = geometry.getAttribute('skinIndex');
  const skinWeight = geometry.getAttribute('skinWeight');
  if (!skinIndex || !skinWeight) return;
  const arms = new Set(armBones.filter(index => index >= 0));
  const cover = new Float32Array(skinIndex.count);
  for (let i = 0; i < skinIndex.count; i++) {
    let arm = 0;
    const indices = [skinIndex.getX(i), skinIndex.getY(i), skinIndex.getZ(i), skinIndex.getW(i)]
      .map(index => Math.round(index));
    const weights = [skinWeight.getX(i), skinWeight.getY(i), skinWeight.getZ(i), skinWeight.getW(i)];
    for (let k = 0; k < 4; k++) {
      if (arms.has(indices[k])) arm += weights[k];
    }
    // 1 = may hide under cloth; 0 = keep (arms).
    cover[i] = arm >= .35 ? 0 : 1;
  }
  geometry.setAttribute('fittingCover', new THREE.BufferAttribute(cover, 1));
}

function restoreSkinMaterial(material, jacketCoverage) {
  if (!material.isMToonMaterial) return;
  const compile = material.onBeforeCompile.bind(material);
  const programKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => programKey() + ':fitting-body-skin' +
    (jacketCoverage ? ':pants-cover-v2' : '');
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.vertexShader = 'varying vec3 fittingRestPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nfittingRestPosition = position;',
    );
    shader.fragmentShader = 'varying vec3 fittingRestPosition;\n' + shader.fragmentShader
      .replace('vec4 diffuseColor = vec4( litFactor, opacity );',
        'vec4 diffuseColor = vec4( litFactor, opacity );\nfloat originalFabric = 0.0;')
      .replace('diffuseColor *= sampledDiffuseColor;', `
        float height = fittingRestPosition.y;
        float distanceFromCenter = abs(fittingRestPosition.x);
        // Paint over original bra/strap texture on shoulders and upper chest.
        float bodyRegion = (1.0 - smoothstep(.150, .220, distanceFromCenter)) *
            smoothstep(.33, .49, height) * (1.0 - smoothstep(1.370, 1.450, height));
        float greenPigment = smoothstep(.65, .93, sampledDiffuseColor.g / max(.001, sampledDiffuseColor.r)) *
            (1.0 - smoothstep(.68, .95, sampledDiffuseColor.b / max(.001, sampledDiffuseColor.g)));
        float yellowStrap = smoothstep(.45, .80, sampledDiffuseColor.r / max(.001, sampledDiffuseColor.b)) *
            smoothstep(.45, .85, sampledDiffuseColor.g / max(.001, sampledDiffuseColor.b));
        float darkStrap = (1.0 - smoothstep(.36, .70, sampledDiffuseColor.r + sampledDiffuseColor.g + sampledDiffuseColor.b)) *
            smoothstep(1.24, 1.275, height) * (1.0 - smoothstep(1.38, 1.44, height));
        float rebuiltSkin = smoothstep(.34, .49, height) * (1.0 - smoothstep(1.280, 1.410, height));
        originalFabric = max(max(max(greenPigment, yellowStrap), darkStrap) * bodyRegion, rebuiltSkin *
            (1.0 - smoothstep(.148, .210, distanceFromCenter)));
        float skinLight = mix(.92, 1.053, smoothstep(-.06, .12, fittingRestPosition.z));
        diffuseColor *= sampledDiffuseColor;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.67, .429, .280) * skinLight, originalFabric);
      `)
      .replace('material.shadeColor *= texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb;', `
        vec3 faceShadeSample = texture2D(shadeMultiplyTexture, shadeMultiplyTextureUv).rgb;
        material.shadeColor = mix(material.shadeColor * faceShadeSample,
            vec3(.429, .275, .179), originalFabric);
      `);
    if (jacketCoverage) {
      shader.uniforms.fittingJacket = { value: jacketCoverage.range };
      shader.uniforms.fittingWrists = { value: jacketCoverage.wrists };
      shader.uniforms.fittingPants = { value: jacketCoverage.pants };
      shader.vertexShader = 'attribute float fittingCover;\nvarying float fittingWorldHeight;\nvarying float fittingCoverFlag;\n' +
        shader.vertexShader.replace(
          '#include <skinning_vertex>',
          `#include <skinning_vertex>
fittingWorldHeight = (modelMatrix * vec4(transformed, 1.0)).y;
fittingCoverFlag = fittingCover;`,
        );
      // Pants/skirt only — never discard torso under jackets. Hollow necklines / midriff
      // gaps came from wiping the whole body above jacketHem.
      // fittingCoverFlag is 0 on arm verts so hanging arms survive the hip X band.
      shader.fragmentShader = 'varying float fittingWorldHeight;\nvarying float fittingCoverFlag;\nuniform vec3 fittingJacket;\nuniform vec2 fittingWrists;\nuniform vec2 fittingPants;\n' +
        shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          float pantLow = fittingPants.x;
          float pantHigh = fittingPants.y;
          float side = abs(fittingRestPosition.x);
          bool torsoSkin = fittingCoverFlag > .5;
          if (torsoSkin && pantHigh > pantLow &&
              fittingRestPosition.y > pantLow && fittingRestPosition.y < pantHigh &&
              side < .155) discard;
        `);
    }
  };
}

export function createTorsoGeometry() {
  const sides = 48;
  const positions = [];
  const indices = [];
  // Fill from waist into the open-collar zone so looking down a neckline shows real flesh.
  const rows = torsoSections.filter(([y]) => y >= .97 && y <= 1.375);
  function addPoint(x, y, z) {
    positions.push(x, y, z);
  }
  for (const [y, width, back, front] of rows) {
    // Light inset — readable as a body under cloth, not a hollow tube.
    const hipInset = .008 * THREE.MathUtils.smoothstep(y, .85, .95) *
      (1 - THREE.MathUtils.smoothstep(y, 1.08, 1.16));
    const bustInset = THREE.MathUtils.lerp(.004, .008, THREE.MathUtils.smoothstep(y, 1.20, 1.32));
    const inset = Math.max(hipInset, bustInset);
    for (let side = 0; side < sides; side++) {
      const angle = side * Math.PI * 2 / sides;
      addPoint(Math.max(.02, width - inset * .45) * Math.sin(angle), y, (front + back) * .5 +
        Math.max(.018, (front - back) * .5 - inset) * Math.cos(angle));
    }
  }
  for (let row = 0; row < rows.length - 1; row++) {
    for (let side = 0; side < sides; side++) {
      const a = row * sides + side;
      const b = row * sides + (side + 1) % sides;
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  const lowerCenter = positions.length / 3;
  addPoint(0, rows[0][0], 0);
  const upperCenter = positions.length / 3;
  addPoint(0, rows.at(-1)[0], 0);
  const upperStart = (rows.length - 1) * sides;
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides;
    indices.push(lowerCenter, next, side, upperCenter, upperStart + side, upperStart + next);
  }
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    .setIndex(indices);
}

export function restoreFittingBody(avatar, body) {
  const meshes = [];
  body.traverse(mesh => {
    if (mesh.isSkinnedMesh && mesh.material.name !== 'Material_accessories') meshes.push(mesh);
  });
  if (!meshes.length) return;
  const { skeleton } = meshes[0];
  const boneIndex = name => {
    const node = avatar.humanoid.getRawBoneNode(name) || avatar.humanoid.getBoneNode(name);
    if (!node) return -1;
    let index = skeleton.bones.indexOf(node);
    if (index >= 0) return index;
    // Some VRM skins reference a different bone object than getRawBoneNode.
    const needle = node.name?.toLowerCase() || '';
    return skeleton.bones.findIndex(bone => bone === node ||
      bone.name === node.name ||
      (needle && bone.name?.toLowerCase().includes(name.toLowerCase())));
  };
  const armList = [
    boneIndex('leftUpperArm'), boneIndex('leftLowerArm'), boneIndex('leftHand'),
    boneIndex('rightUpperArm'), boneIndex('rightLowerArm'), boneIndex('rightHand'),
  ];
  const materials = new Set();
  for (const mesh of meshes) {
    mesh.geometry = fitTorsoGeometry(mesh.geometry);
    markTorsoCover(mesh.geometry, armList);
    materials.add(mesh.material);
  }
  const wrist = side => Math.abs(avatar.scene.worldToLocal(
    avatar.humanoid.getRawBoneNode(side + 'Hand').getWorldPosition(new THREE.Vector3()),
  ).x) - .014;
  const jacketCoverage = {
    range: new THREE.Vector3(2, 2, 0),
    wrists: new THREE.Vector2(wrist('left'), wrist('right')),
    // [low, high] cover band; high <= low disables pant/skirt discard.
    pants: new THREE.Vector2(2, 1),
  };
  // Every body material gets coverage discard — pants must hide thighs too.
  for (const material of materials) {
    restoreSkinMaterial(material, jacketCoverage);
  }

  // Parent a solid fill to hips — skinned FittingTorso collapsed under VRM bind matrices
  // and left open collars looking into an empty tube.
  const hipsBone = avatar.humanoid.getRawBoneNode('hips') || avatar.humanoid.getBoneNode('hips');
  if (!hipsBone) return jacketCoverage;
  avatar.scene.updateMatrixWorld(true);
  hipsBone.updateWorldMatrix(true, false);
  const geometry = createTorsoGeometry();
  geometry.applyMatrix4(new THREE.Matrix4().copy(hipsBone.matrixWorld).invert());
  geometry.computeVertexNormals();
  // Match face skin shading; never attach pant/jacket discard — fill must stay under cloth.
  const sourceMaterial = meshes[0].material;
  const material = sourceMaterial.isMToonMaterial ? sourceMaterial.clone() :
    new THREE.MeshStandardMaterial({ color: skinColor, roughness: .86, side: THREE.DoubleSide });
  if (material.isMToonMaterial) {
    material.map = null;
    material.shadeMultiplyTexture = null;
    material.color.copy(skinColor);
    material.shadeColorFactor.copy(skinShade);
    material.side = THREE.DoubleSide;
  }
  const torso = new THREE.Mesh(geometry, material);
  torso.name = 'FittingTorso';
  torso.frustumCulled = false;
  hipsBone.add(torso);
  return jacketCoverage;
}
