import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRMUtils } from '@pixiv/three-vrm';
import { loadAvatar } from './avatar/load-avatar.js';
import { prepareAvatarDisplay } from './avatar/display-detail.js';
import { framing } from './scene/camera-presets.js';
import { createStudio } from './scene/studio.js';
import { createLookPreviews } from './scene/look-preview.js';
import { garmentNames, outfits, poseFittingArms, prepareWardrobe } from './wardrobe.js';
import './style.css';

const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const buttons = ['full', 'mid', 'detail'].map(id => document.getElementById(id));
const defaultOutfit = 2;
try {
  start();
} catch {
  status.textContent = '无法启动 3D 预览。请检查浏览器的 WebGL 2 与硬件加速设置。';
}

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  stage.append(renderer.domElement);
  const scene = new THREE.Scene();
  createStudio(scene);
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0xb3a99b, 1.48));
  const key = new THREE.DirectionalLight(0xfff3e7, 1.48);
  key.position.set(-3, 4, 2);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe1ecff, .4);
  fill.position.set(2, 1.2, 4);
  scene.add(fill);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  camera.position.set(0, 1.2, 4);
  const controls = new OrbitControls(camera, renderer.domElement);
  window.__vell = { scene, camera, controls };
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 + 0.14;
  let avatar;
  let bounds;
  let shot = 'full';
  let transition;
  let request = 0;
  let wardrobe;
  let current = defaultOutfit;
  let sweep;
  let queued;
  const history = [];
  const future = [];
  const undo = document.querySelector('#undo');
  const redo = document.querySelector('#redo');
  const reset = document.querySelector('#reset');
  const save = document.querySelector('#save');
  const random = document.querySelector('#random');
  const favorite = document.querySelector('#favorite');
  const library = document.querySelector('#library');
  const cycleLight = document.querySelector('#cycle-light');
  const rename = document.querySelector('#rename');
  const shuffleLook = document.querySelector('#shuffle-look');
  const lighting = document.querySelector('#lighting');
  const strength = document.querySelector('#light-strength');
  const pieces = [...document.querySelectorAll('#pieces details')];
  const profileName = document.querySelector('#profile-name');
  const portrait = document.querySelector('#portrait');
  const quickTools = [...document.querySelectorAll('.quick-tools [data-tool]')];
  const studioNav = [...document.querySelectorAll('.studio-nav a')];
  const storageKey = 'costume-change:charakuru:look-v1';
  const lightColors = { daylight: 0xfff3e7, cool: 0xc9dfff, warm: 0xffbb83, violet: 0xc79bff };
  const lightOrder = Object.keys(lightColors);
  let category = '全部';
  let viewBias = 0;
  let makeupBoost = 0;
  const scan = document.querySelector('#scan');
  const lightPresets = [...lighting.options].map(option => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.light = option.value;
    button.setAttribute('aria-label', option.textContent);
    button.title = option.textContent;
    button.disabled = true;
    button.addEventListener('click', () => {
      lighting.value = option.value;
      applyLighting();
      status.textContent = option.textContent;
    });
    document.querySelector('#light-presets').append(button);
    return button;
  });

  function setShot(next, { bias = 0, tool, nav, animate = true } = {}) {
    shot = next;
    viewBias = bias;
    for (const control of buttons) control.setAttribute('aria-pressed', String(control.id === next));
    if (tool) {
      for (const item of quickTools) {
        if (item.dataset.tool === tool) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
      }
    }
    if (nav) {
      for (const item of studioNav) {
        if (item.getAttribute('href') === nav) item.setAttribute('aria-current', 'location');
        else item.removeAttribute('aria-current');
      }
    }
    frame(animate);
  }

  function openPiece(slot) {
    for (const piece of pieces) piece.open = piece.dataset.slot === slot;
    const target = pieces.find(piece => piece.dataset.slot === slot) || pieces[0];
    target.open = true;
    target.querySelector('summary').focus();
    document.querySelector('.closet-content')?.scrollTo({ top: target.offsetTop - 12, behavior: 'smooth' });
  }

  function focusWardrobe() {
    const active = cards.find(card => card.getAttribute('aria-pressed') === 'true' && !card.hidden) ||
      cards.find(card => !card.hidden);
    active?.focus();
    document.querySelector('.closet-content')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function randomizeLook() {
    const candidates = outfits.map((_, index) => index).filter(index => index !== current && !cards[index].hidden);
    if (!candidates.length) return;
    selectOutfit(candidates[Math.floor(Math.random() * candidates.length)]);
  }

  function persistLook(message) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        current, shot, lighting: lighting.value, strength: Number(strength.value),
      }));
      favorite.setAttribute('aria-pressed', 'true');
      status.textContent = message || ('已保存 · ' + outfits[current].name);
    } catch {
      status.textContent = '无法写入浏览器的本地存储';
    }
  }

  document.querySelector('.studio-nav').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute('href');
    if (href === '#profile-name') {
      makeupBoost = 0;
      setShot('full', { tool: 'details', nav: href });
      profileName.focus();
      status.textContent = avatar ? (avatar.meta.name || profileName.textContent) : '请先导入角色';
    } else if (href === '#mid') {
      makeupBoost = 0;
      setShot('mid', { tool: 'body', nav: href });
      status.textContent = '身材取景';
    } else if (href === '#wardrobe') {
      makeupBoost = 0;
      setShot('full', { tool: 'outfits', nav: href });
      focusWardrobe();
      status.textContent = wardrobe ? outfits[current].name : '衣橱';
    } else if (href === '#lighting') {
      makeupBoost = 0;
      setShot(shot, { tool: 'details', nav: href, animate: false });
      lighting.focus();
      status.textContent = lighting.selectedOptions[0]?.textContent || '灯光';
    } else if (href === '#pieces') {
      makeupBoost = 0;
      setShot('mid', { tool: 'accessories', nav: href });
      openPiece('accessory');
      status.textContent = '单品明细';
    }
  });

  document.querySelector('.quick-tools').addEventListener('click', event => {
    const tool = event.target.closest('[data-tool]');
    if (!tool || !avatar) return;
    const name = tool.dataset.tool;
    if (name === 'face') {
      makeupBoost = 0;
      setShot('detail', { tool: name, nav: '#profile-name' });
      status.textContent = '面部特写';
    } else if (name === 'hair') {
      makeupBoost = 0;
      setShot('detail', { bias: bounds.max.y * .035, tool: name, nav: '#profile-name' });
      status.textContent = '发型特写';
    } else if (name === 'makeup') {
      makeupBoost = 1;
      lighting.value = 'warm';
      applyLighting();
      setShot('detail', { bias: bounds.max.y * .01, tool: name, nav: '#lighting' });
      status.textContent = '妆容光线';
    } else if (name === 'body') {
      makeupBoost = 0;
      setShot('mid', { tool: name, nav: '#mid' });
      status.textContent = '身材取景';
    } else if (name === 'outfits') {
      makeupBoost = 0;
      setShot('full', { tool: name, nav: '#wardrobe' });
      focusWardrobe();
      status.textContent = wardrobe ? outfits[current].name : '套装';
    } else if (name === 'accessories') {
      makeupBoost = 0;
      setShot('mid', { tool: name, nav: '#pieces' });
      openPiece('accessory');
      status.textContent = '配饰';
    } else if (name === 'tattoos') {
      makeupBoost = 0;
      lighting.value = 'violet';
      applyLighting();
      setShot('mid', { tool: name, nav: '#pieces' });
      openPiece('top');
      status.textContent = '细节纹样光线';
    } else if (name === 'details') {
      makeupBoost = 0;
      setShot('full', { tool: name, nav: '#profile-name' });
      status.textContent = wardrobe
        ? `${outfits[current].name} · ${lighting.selectedOptions[0].textContent} · ${strength.value}%`
        : '角色详情';
      profileName.focus();
    }
  });
  const cards = outfits.map(({ name, items, category }, index) => {
    const button = document.createElement('button');
    button.className = 'outfit';
    button.dataset.category = category;
    button.disabled = true;
    button.setAttribute('aria-pressed', 'false');
    const images = document.createElement('span');
    images.className = 'outfit-images';
    for (const id of items) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = '/wardrobe/' + id + '.webp';
      images.append(img);
    }
    const caption = document.createElement('span');
    caption.textContent = name;
    button.append(images, caption);
    button.addEventListener('click', () => selectOutfit(index));
    return button;
  });
  const originalCardOrder = [0, 1, 4, 5, 6, 7, 3, 2];
  document.querySelector('#wardrobe').append(...originalCardOrder.map(index => cards[index]));
  const filters = document.querySelector('#filters');
  const filterLabels = {
    全部: 'All', 日常: 'Everyday', 运动: 'Athletic', 睡衣: 'Sleep',
    正式: 'Formal', 派对: 'Party', 街头: 'Street',
  };
  for (const name of Object.keys(filterLabels)) {
    const filter = document.createElement('button');
    filter.type = 'button';
    filter.textContent = filterLabels[name];
    filter.dataset.filter = name;
    filter.setAttribute('aria-pressed', String(name === category));
    filter.addEventListener('click', () => {
      category = name;
      for (const child of filters.children) child.setAttribute('aria-pressed', String(child === filter));
      for (const card of cards) card.hidden = name !== '全部' && card.dataset.category !== name;
      markOutfit();
    });
    filters.append(filter);
  }

  function selectOutfit(index, action = 'select') {
    if (!wardrobe || !outfits[index]) return;
    if (sweep) {
      queued = index;
    } else if (index !== current) {
      sweep = { index, action, start: performance.now() };
      markOutfit();
    }
  }

  function markOutfit() {
    cards.forEach((card, index) => {
      card.disabled = !wardrobe;
      card.setAttribute('aria-pressed', String(Boolean(wardrobe) && index === current));
    });
    lighting.disabled = !avatar;
    strength.disabled = !avatar;
    lightPresets.forEach(button => { button.disabled = !avatar; });
    cycleLight.disabled = !avatar;
    library.disabled = !wardrobe;
    favorite.disabled = !wardrobe || Boolean(sweep);
    shuffleLook.disabled = !wardrobe || Boolean(sweep) || !cards.some((card, index) => !card.hidden && index !== current);
    for (const tool of quickTools) tool.disabled = !avatar;
    document.querySelector('#look-count').textContent = cards.filter(card => !card.hidden).length + ' looks';
    undo.disabled = !wardrobe || Boolean(sweep) || !history.length;
    redo.disabled = !wardrobe || Boolean(sweep) || !future.length;
    reset.disabled = !wardrobe || Boolean(sweep) || current === defaultOutfit;
    save.disabled = !wardrobe || Boolean(sweep);
    random.disabled = shuffleLook.disabled;
    const items = wardrobe ? outfits[current].items : [];
    for (const piece of pieces) {
      const slot = piece.dataset.slot;
      const matching = items.filter((id, index) => (id === 'satin' ? 'dress' : index === 0 ? 'top' : 'bottom') === slot);
      piece.querySelector('summary span').textContent = matching.length ? String(matching.length) : '';
      const rows = matching.map(id => {
        const row = document.createElement('li');
        row.textContent = garmentNames[id];
        return row;
      });
      if (!rows.length) {
        const row = document.createElement('li');
        row.textContent = '当前搭配无此类单品';
        rows.push(row);
      }
      piece.querySelector('ul').replaceChildren(...rows);
    }
  }

  function updateLookImages(look) {
    const preview = createLookPreviews(renderer, scene, bounds.max.y, outfits.length, look.show);
    preview.looks.forEach((source, index) => {
      const image = document.createElement('img');
      image.alt = '';
      image.className = 'look-model';
      image.src = source;
      cards[index].querySelector('.outfit-images').replaceChildren(image);
    });
    portrait.src = preview.portrait;
    portrait.hidden = false;
    for (const button of lightPresets) {
      const sample = document.createElement('img');
      sample.src = preview.portrait;
      sample.alt = '';
      button.replaceChildren(sample);
    }
  }

  function applyLighting() {
    const realism = Number(strength.value) / 100;
    const base = new THREE.Color(lightColors[lighting.value]);
    if (makeupBoost > 0) base.lerp(new THREE.Color(0xffc09a), .38 * makeupBoost);
    key.color.copy(base);
    key.intensity = 1.48 * realism;
    fill.intensity = .28 + .42 * realism;
    fill.color.set(makeupBoost > 0 ? 0xffe0cc : 0xe1ecff);
    renderer.toneMappingExposure = .78 + .45 * realism;
    document.querySelector('#light-value').value = Math.round(realism * 100) + '%';
    for (const button of lightPresets) {
      button.setAttribute('aria-pressed', String(button.dataset.light === lighting.value));
    }
  }

  undo.addEventListener('click', () => selectOutfit(history.at(-1), 'undo'));
  redo.addEventListener('click', () => selectOutfit(future.at(-1), 'redo'));
  reset.addEventListener('click', () => selectOutfit(defaultOutfit));
  lighting.addEventListener('change', () => {
    makeupBoost = 0;
    applyLighting();
    status.textContent = lighting.selectedOptions[0]?.textContent || 'Filter';
  });
  strength.addEventListener('input', () => {
    applyLighting();
    status.textContent = 'Realism ' + strength.value + '%';
  });
  random.addEventListener('click', randomizeLook);
  shuffleLook.addEventListener('click', randomizeLook);
  rename.addEventListener('click', () => document.querySelector('#avatar').click());
  save.addEventListener('click', () => persistLook());
  favorite.addEventListener('click', () => {
    if (favorite.getAttribute('aria-pressed') === 'true') {
      favorite.setAttribute('aria-pressed', 'false');
      status.textContent = '已取消收藏标记';
      return;
    }
    persistLook('已收藏 · ' + outfits[current].name);
  });
  library.addEventListener('click', () => {
    makeupBoost = 0;
    setShot('full', { tool: 'outfits', nav: '#wardrobe' });
    focusWardrobe();
    status.textContent = '衣橱 · ' + cards.filter(card => !card.hidden).length + ' looks';
  });
  cycleLight.addEventListener('click', () => {
    makeupBoost = 0;
    const index = lightOrder.indexOf(lighting.value);
    lighting.value = lightOrder[(index + 1) % lightOrder.length];
    applyLighting();
    status.textContent = lighting.selectedOptions[0].textContent;
  });

  function frame(animate) {
    if (!bounds) return;
    const { targetY, distance } = framing(bounds.min.y, bounds.max.y, shot, camera.fov, camera.aspect);
    const lift = shot === 'full' && stage.clientWidth > 850 ? bounds.max.y * .064 : 0;
    const target = new THREE.Vector3(0, targetY - lift + viewBias, 0);
    const direction = camera.position.clone().sub(controls.target).normalize();
    const position = target.clone().addScaledVector(direction, distance * (shot === 'detail' && viewBias > 0 ? .92 : 1));
    transition = animate ? {
      from: camera.position.clone(), fromTarget: controls.target.clone(),
      position, target, start: performance.now(),
    } : undefined;
    controls.enabled = !transition;
    if (!transition) {
      camera.position.copy(position);
      controls.target.copy(target);
      controls.update();
    }
  }

  new ResizeObserver(() => {
    if (!stage.clientWidth || !stage.clientHeight) return;
    const area = stage.clientWidth * stage.clientHeight;
    const density = Math.min(2.5, Math.max(window.devicePixelRatio, 1.65), Math.sqrt(4_600_000 / area));
    if (renderer.getPixelRatio() !== density) renderer.setPixelRatio(density);
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
    frame(false);
  }).observe(stage);

  for (const button of buttons) {
    button.addEventListener('click', () => {
      makeupBoost = 0;
      applyLighting();
      const tool = button.id === 'detail' ? 'face' : button.id === 'mid' ? 'body' : 'outfits';
      const nav = button.id === 'detail' ? '#profile-name' : button.id === 'mid' ? '#mid' : '#wardrobe';
      setShot(button.id, { tool, nav });
      status.textContent = button.id === 'detail' ? 'Face' : button.id === 'mid' ? 'Body' : 'Full';
    });
  }

  document.querySelector('#avatar').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    await importAvatar(file, file.name);
  });

  async function importAvatar(file, name) {
    const id = ++request;
    status.textContent = '正在加载角色…';
    let next;
    try {
      next = await loadAvatar(file);
      if (id !== request) return;
      prepareAvatarDisplay(next, renderer.capabilities.getMaxAnisotropy());
      next.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(next.scene, true);
      const height = box.max.y - box.min.y;
      if (!Number.isFinite(height) || height <= 0) throw new Error('无法确定角色尺寸');
      const center = box.getCenter(new THREE.Vector3());
      const nextWardrobe = prepareWardrobe(next);
      next.scene.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
      if (avatar) {
        scene.remove(avatar.scene);
        VRMUtils.deepDispose(avatar.scene);
      }
      avatar = next;
      wardrobe = nextWardrobe;
      current = defaultOutfit;
      sweep = queued = undefined;
      history.length = 0;
      future.length = 0;
      shot = 'full';
      viewBias = 0;
      makeupBoost = 0;
      lighting.value = 'daylight';
      strength.value = '100';
      favorite.setAttribute('aria-pressed', 'false');
      if (wardrobe) {
        try {
          const saved = JSON.parse(localStorage.getItem(storageKey));
          if (Number.isInteger(saved?.current) && outfits[saved.current]) current = saved.current;
          if (buttons.some(button => button.id === saved?.shot)) shot = saved.shot;
          if (Object.hasOwn(lightColors, saved?.lighting)) lighting.value = saved.lighting;
          else if (saved?.cool === true) lighting.value = 'cool';
          if (Number.isFinite(saved?.strength)) strength.value = saved.strength;
        } catch {
          // An unavailable or invalid saved look should not prevent preview.
        }
        wardrobe.show(current);
      }
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.id === shot));
      applyLighting();
      scan.hidden = true;
      markOutfit();
      next = undefined;
      bounds = { min: { y: 0 }, max: { y: height } };
      scene.add(avatar.scene);
      profileName.textContent = avatar.meta.name || avatar.meta.title || name;
      portrait.hidden = true;
      controls.target.set(0, height * 0.5, 0);
      camera.position.set(0, height * 0.56, height * 2);
      frame(false);
      for (const button of buttons) button.disabled = false;
      status.textContent = wardrobe ? outfits[current].name : '暂无适配服装';
      if (wardrobe) {
        const look = wardrobe;
        look.ready.then(() => {
          if (wardrobe !== look || sweep || !avatar) return;
          try {
            avatar.update(0);
            updateLookImages(look);
          } catch (error) {
            console.warn('无法生成试穿缩略图', error);
          } finally {
            look.show(current);
          }
        });
      }
    } catch (error) {
      if (id === request) status.textContent = '导入失败。' + error.message;
    } finally {
      if (next) VRMUtils.deepDispose(next.scene);
    }
  }

  fetch('/local-avatar.vrm').then(async response => {
    if (!response.ok || !response.headers.get('content-type')?.includes('model/gltf-binary')) {
      if (!request) status.textContent = '请选择本地 VRM 开始预览';
      return;
    }
    if (request) return;
    status.textContent = '正在读取本地角色…';
    const file = await response.blob();
    if (!request) await importAvatar(file, 'avatar.vrm');
  }).catch(() => {
    if (!request) status.textContent = '请选择本地 VRM 开始预览';
  });

  let previous = performance.now();
  renderer.setAnimationLoop(now => {
    if (transition) {
      const progress = Math.min(1, (now - transition.start) / 350);
      const amount = progress * progress * (3 - 2 * progress);
      camera.position.lerpVectors(transition.from, transition.position, amount);
      controls.target.lerpVectors(transition.fromTarget, transition.target, amount);
      if (progress === 1) {
        transition = undefined;
        controls.enabled = true;
      }
    }
    controls.update();
    if (sweep) {
      const progress = THREE.MathUtils.clamp((now - sweep.start) / 420, 0, 1);
      const y = THREE.MathUtils.lerp(bounds.max.y, bounds.min.y, progress);
      wardrobe.show(current, sweep.index, y);
      const projected = new THREE.Vector3(0, y, 0.13).project(camera);
      scan.hidden = false;
      scan.style.top = (0.5 - projected.y * 0.5) * 100 + '%';
      if (progress === 1) {
        if (sweep.action === 'undo') {
          history.pop();
          future.push(current);
        } else {
          history.push(current);
          if (sweep.action === 'redo') future.pop();
          else future.length = 0;
        }
        current = sweep.index;
        sweep = undefined;
        wardrobe.show(current);
        markOutfit();
        status.textContent = outfits[current].name;
        scan.hidden = true;
        const next = queued;
        queued = undefined;
        if (next !== undefined) selectOutfit(next);
      }
    }
    avatar?.update(Math.max(0, Math.min(0.05, (now - previous) / 1000)));
    if (avatar && wardrobe) poseFittingArms(avatar);
    previous = now;
    renderer.render(scene, camera);
  });
}
