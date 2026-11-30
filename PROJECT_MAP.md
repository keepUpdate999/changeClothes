# 换装工作室项目地图

本地 Vite 工作台使用 Three.js 加载用户选择的 VRM。模型文件由浏览器读取。

| 入口 | 职责 |
| --- | --- |
| `启动换装工作室.cmd` | Windows 启动工作台并打开浏览器 |
| `index.html`、`src/main.js` | 文件导入、预览、交互与渲染循环 |
| `src/avatar/load-avatar.js` | 加载、识别 VRM，管理本地文件对象 URL |
| `src/avatar/display-detail.js` | 使用 VRM 内嵌贴图并配置实时材质采样 |
| `src/avatar/fitting-body.js` | 蒙皮躯干、原衣贴图复原、长袖覆盖区及扫线遮挡 |
| `src/avatar/garment-geometry.js` | 上衣与袖口的连续网格、薄收边和姿态下的肩部余量 |
| `src/avatar/fitted-trousers.js` | 按 CharaKit 导出底模的腿围、臀围生成连续裤装网格 |
| `src/scene/camera-presets.js` | 全身和中景取景计算 |
| `src/scene/look-preview.js` | 从当前角色生成头像和试穿缩略图 |
| `public/fitting-room.webp`、`src/scene/studio.js` | 固定摄影棚背景与 3D 角色脚底阴影 |
| `src/wardrobe.js`、`public/wardrobe/` | 模型适配服装、分类、裁切、服装图和纹理 |
| `public/avatar.vrm` | 默认 CharaKit 角色，克隆后即可直接预览 |
| `vite.config.js` | Vite 配置 |
| `tests/` | 取景及换装网格回归，通过 npm test 运行 |
| `docs/superpowers/plans/` | 参考视频、资产情况、后续实现和验收计划 |
| `generated/` | 历史商品图处理结果 |

启动后自动加载 `public/avatar.vrm`。衣橱按该版本的底模资产识别，吊带沿摆好姿势的肩部网格测量，其他模型仍可通过 VRM 文件选择器预览。

<!-- project-context-map:generated:start -->
## Machine-maintained structure snapshot

> Do not edit this section by hand. The project-context-map skill preserves all content outside these markers.

- Structural snapshot: `2026-11-30T09:17:56+00:00`
- Indexed files: `55`
- Inventory SHA-256: `126d6ac0409d58d2580c9997e7740d4608bef9d9eb28da46a4476f0447a15d58`
- Last reviewed drift: `1 added, 0 removed`

| Scope | Files | Directories |
| --- | ---: | ---: |
| `.` | 55 | 11 |

<!-- project-context-map:generated:end -->
