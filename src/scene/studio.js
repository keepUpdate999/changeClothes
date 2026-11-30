import * as THREE from 'three';

export function createStudio(scene) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 96;
  const context = surface.getContext('2d');
  const fade = context.createRadialGradient(48, 48, 0, 48, 48, 48);
  fade.addColorStop(0, 'rgba(27,25,32,.48)');
  fade.addColorStop(.45, 'rgba(27,25,32,.26)');
  fade.addColorStop(1, 'rgba(27,25,32,0)');
  context.fillStyle = fade;
  context.fillRect(0, 0, 96, 96);

  const map = new THREE.CanvasTexture(surface);
  map.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.66, .5),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.z = -.035;
  scene.add(shadow);
  return shadow;
}
