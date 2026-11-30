import { LinearFilter, LinearMipmapLinearFilter } from 'three';

export function prepareAvatarDisplay(avatar, maxAnisotropy) {
  const materials = new Set();
  const textures = new Set();
  avatar.scene.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [node.material].flat()) {
      if (!material) continue;
      materials.add(material);
      for (const map of [material.map, material.shadeMultiplyTexture, material.normalMap]) {
        if (map?.isTexture) textures.add(map);
      }
    }
  });

  for (const texture of textures) {
    if (texture.isCompressedTexture || !texture.image) continue;
    texture.generateMipmaps = true;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = Math.min(maxAnisotropy, 8);
    texture.needsUpdate = true;
  }

  for (const material of materials) {
    if (!material.isMToonMaterial) continue;
    material.shadingToonyFactor = Math.min(material.shadingToonyFactor, .56);
    material.giEqualizationFactor = Math.min(material.giEqualizationFactor, .68);
  }
}
