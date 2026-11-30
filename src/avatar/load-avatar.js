import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

export async function loadAvatar(file) {
  const url = URL.createObjectURL(file);
  try {
    const loader = new GLTFLoader();
    loader.register(parser => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(url);
    const avatar = gltf.userData.vrm;
    if (!avatar) {
      VRMUtils.deepDispose(gltf.scene);
      throw new Error('文件未包含可用的 VRM 角色');
    }
    if (avatar.meta.metaVersion === '0') VRMUtils.rotateVRM0(avatar);
    return avatar;
  } finally {
    URL.revokeObjectURL(url);
  }
}
