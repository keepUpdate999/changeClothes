import { OrthographicCamera, SRGBColorSpace, WebGLRenderTarget } from 'three';

export function createLookPreviews(renderer, scene, height, count, showLook) {
  const size = { width: 144, height: 208 };
  const target = new WebGLRenderTarget(size.width, size.height);
  target.texture.colorSpace = SRGBColorSpace;
  const surface = document.createElement('canvas');
  surface.width = size.width;
  surface.height = size.height;
  const context = surface.getContext('2d');
  const pixels = new Uint8Array(size.width * size.height * 4);
  const image = context.createImageData(size.width, size.height);
  const previous = renderer.getRenderTarget();
  const camera = new OrthographicCamera(0, 0, 0, 0, .01, 6);

  function capture(center, halfHeight) {
    const halfWidth = halfHeight * size.width / size.height;
    Object.assign(camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight });
    camera.position.set(0, center, 3);
    camera.lookAt(0, center, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, size.width, size.height, pixels);
    const stride = size.width * 4;
    for (let y = 0; y < size.height; y++) {
      const source = (size.height - y - 1) * stride;
      image.data.set(pixels.subarray(source, source + stride), y * stride);
    }
    context.putImageData(image, 0, 0);
    return surface.toDataURL();
  }

  renderer.setRenderTarget(target);
  try {
    const looks = Array.from({ length: count }, (_, index) => {
      showLook(index);
      return capture(height * .50, height * .53);
    });
    return { looks, portrait: capture(height * .91, height * .12) };
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
  }
}
