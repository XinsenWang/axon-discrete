(function() {
  'use strict';

  // =========================================================================
  // 0. 容器适配层：Chrome 61 能力检测、安全存储、相册导出与 WebGL 预算控制
  // =========================================================================
  (function initViewportAndFlexGap() {
    function updateAppHeight() {
      var h = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 0;
      if (h > 0) document.documentElement.style.setProperty('--app-height', h + 'px');
    }
    updateAppHeight();
    window.addEventListener('resize', updateAppHeight);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', updateAppHeight);
    }
    try {
      var flex = document.createElement('div');
      flex.style.position = 'absolute';
      flex.style.visibility = 'hidden';
      flex.style.display = 'flex';
      flex.style.flexDirection = 'column';
      flex.style.rowGap = '1px';
      flex.appendChild(document.createElement('div'));
      flex.appendChild(document.createElement('div'));
      document.body.appendChild(flex);
      var supported = flex.scrollHeight === 1;
      if (flex.parentNode) flex.parentNode.removeChild(flex);
      if (supported) document.documentElement.classList.add('supports-flex-gap');
    } catch (e) {}
  })();

  var STORAGE_MIN_CLIENT_VERSION = 9460;
  function readBuildVersion(launchOptions) {
    var env = launchOptions && launchOptions.miniToolEnv;
    return Number(env && env.buildVersion) || 0;
  }
  function isClientVersionAtLeast(buildVersion, minClientVersion) {
    return Math.floor((Number(buildVersion) || 0) / 1000) >= minClientVersion;
  }
  async function getXhsBuildVersion() {
    var xhs = window.xhs;
    var syncVer = readBuildVersion(xhs && xhs.launchOptions);
    if (syncVer) return syncVer;
    var mt = xhs && xhs.miniTool;
    if (!mt || typeof mt.getLaunchOptions !== 'function') return 0;
    try {
      return readBuildVersion(await mt.getLaunchOptions());
    } catch (e) {
      return 0;
    }
  }
  async function xhsStorageSet(key, data) {
    var serialized;
    try { serialized = JSON.stringify(data); } catch (e) { return false; }
    if (typeof serialized !== 'string') return false;
    var mt = window.xhs && window.xhs.miniTool;
    var buildVer = await getXhsBuildVersion();
    if (!isClientVersionAtLeast(buildVer, STORAGE_MIN_CLIENT_VERSION) || !mt || typeof mt.setStorage !== 'function') {
      return false;
    }
    try {
      var res = await mt.setStorage({ key: key, data: serialized });
      return !!(res && res.errMsg === 'setStorage:ok');
    } catch (e) {
      return false;
    }
  }
  async function xhsStorageGet(key) {
    var mt = window.xhs && window.xhs.miniTool;
    var buildVer = await getXhsBuildVersion();
    if (!isClientVersionAtLeast(buildVer, STORAGE_MIN_CLIENT_VERSION) || !mt || typeof mt.getStorage !== 'function') {
      return null;
    }
    try {
      var res = await mt.getStorage({ key: key });
      if (!res || res.data == null) return null;
      return JSON.parse(res.data);
    } catch (e) {
      return null;
    }
  }

  function setStartupStatus(msg, isReady) {
    var overlay = document.getElementById('startup-status-overlay');
    var txt = document.getElementById('startup-status-text');
    if (txt && msg) txt.textContent = msg;
    if (overlay) {
      if (isReady) overlay.classList.add('ready');
      else overlay.classList.remove('ready');
    }
  }

  var _lastExportDataUrl = null;
  function openImagePreviewModal(title, hint, dataUrl, showRetryBtn) {
    _lastExportDataUrl = dataUrl;
    var modal = document.getElementById('image-preview-modal');
    var titleEl = document.getElementById('img-preview-title');
    var hintEl = document.getElementById('img-preview-hint');
    var imgEl = document.getElementById('img-preview-el');
    var retryBtn = document.getElementById('btn-retry-save-album');
    if (titleEl) titleEl.textContent = title || '2K 出图预览';
    if (hintEl) hintEl.textContent = hint || '';
    if (imgEl && dataUrl) imgEl.src = dataUrl;
    if (retryBtn) {
      if (showRetryBtn) retryBtn.classList.remove('hidden');
      else retryBtn.classList.add('hidden');
    }
    if (modal) modal.classList.remove('hidden');
  }
  function closeImagePreviewModal() {
    var modal = document.getElementById('image-preview-modal');
    if (modal) modal.classList.add('hidden');
  }

  async function saveCanvasImageToAlbum(canvas, titleLabel) {
    var dataUrl = canvas.toDataURL('image/png');
    var mt = window.xhs && window.xhs.miniTool;
    if (mt && typeof mt.saveImageToPhotosAlbum === 'function') {
      try {
        var filePath = dataUrl;
        if (typeof mt.writeTempFile === 'function') {
          var tmp = await mt.writeTempFile({ data: dataUrl });
          if (tmp && tmp.filePath) filePath = tmp.filePath;
        }
        await mt.saveImageToPhotosAlbum({ filePath: filePath });
        showToast('已保存至系统相册：' + titleLabel);
        return;
      } catch (err) {
        var errText = (err && err.errMsg) ? err.errMsg : '请检查相册授权';
        showToast('相册保存失败：' + errText);
        openImagePreviewModal(titleLabel, '相册保存未完成（' + errText + '），可在下方预览或重试保存。', dataUrl, true);
        return;
      }
    }
    openImagePreviewModal(titleLabel, '当前环境未注入小红书相册保存接口，已生成 2K 图像预览。请在小红书真机或创服平台模拟器中体验一键保存至相册。', dataUrl, false);
  }

  function openJsonExportModal(filename, obj) {
    var modal = document.getElementById('json-transfer-modal');
    var titleEl = document.getElementById('json-modal-title');
    var hintEl = document.getElementById('json-modal-hint');
    var area = document.getElementById('json-modal-textarea');
    var confirmBtn = document.getElementById('btn-confirm-json-import');
    if (titleEl) titleEl.textContent = '导出数据 · ' + filename;
    if (hintEl) hintEl.textContent = '容器不支持直接下载文件，请长按或全选下方 JSON 文本手动复制保存。';
    if (area) {
      area.readOnly = true;
      area.value = JSON.stringify(obj, null, 2);
    }
    if (confirmBtn) confirmBtn.classList.add('hidden');
    if (modal) modal.classList.remove('hidden');
  }

  function openJsonImportModal() {
    var modal = document.getElementById('json-transfer-modal');
    var titleEl = document.getElementById('json-modal-title');
    var hintEl = document.getElementById('json-modal-hint');
    var area = document.getElementById('json-modal-textarea');
    var confirmBtn = document.getElementById('btn-confirm-json-import');
    if (titleEl) titleEl.textContent = '导入模块 JSON';
    if (hintEl) hintEl.textContent = '请粘贴导出的模块或模块库 JSON 文本，点击「确认导入」载入工作区。';
    if (area) {
      area.readOnly = false;
      area.value = '';
    }
    if (confirmBtn) confirmBtn.classList.remove('hidden');
    if (modal) modal.classList.remove('hidden');
  }

  function closeJsonTransferModal() {
    var modal = document.getElementById('json-transfer-modal');
    if (modal) modal.classList.add('hidden');
  }


  // =========================================================================
  // 1. 常量与全中文映射
  // =========================================================================
  const TONES = {
    white:    { label: '纯白图纸色', fill: 0xFFFFFF, edge: 0x0D0D0D },
    light:    { label: '语境浅灰',   fill: 0xEAEAEA, edge: 0x1A1A1A },
    mid:      { label: '结构中灰',   fill: 0xB8B8B8, edge: 0x0D0D0D },
    graphite: { label: '石墨深灰',   fill: 0x3A3A3A, edge: 0x0D0D0D },
    ink:      { label: '墨水纯黑',   fill: 0x111111, edge: 0x555555 }
  };

  
  // 建筑出版级配色方案（用于按构件/按模块/按系统随机上色）
  const PALETTES = {
    mono:       { label: '经典黑白墨线',     colors: [0xFFFFFF, 0xEAEAEA, 0xB8B8B8, 0x3A3A3A, 0x111111] },
    vermilion:  { label: '极简黑白·朱红点缀', colors: [0xD93829, 0x1A1A1A, 0xF4F4F4, 0x7A7A7A, 0xB8291E] },
    bauhaus:    { label: '包豪斯三原色',     colors: [0xC83E2B, 0xE0A82E, 0x24558A, 0x1A1A1A, 0xF0EDE6] },
    morandi:    { label: '莫兰迪建筑灰',     colors: [0x8E9AAF, 0xCBC0D3, 0xB5838D, 0xD4A373, 0x6B705C] },
    corbusier:  { label: '柯布西耶彩绘',     colors: [0xB64926, 0x2E5A88, 0xD9A441, 0x4A6B5D, 0xE8E2D5] },
    terracotta: { label: '工业赤陶与钢蓝',   colors: [0xB85D3B, 0x3A5A78, 0xD6C7B2, 0x2C3539, 0x8C6D46] },
    forest:     { label: '林间生态青翠',     colors: [0x3D6B52, 0x7C9885, 0xC9B79C, 0x2B3A35, 0xA3B18A] }
  };

  const CITY_STYLES = {
    curtain_grid: '幕墙网格立面',
    ribbon:       '水平条窗立面',
    colonnade:    '底层柱廊商业',
    stepped_roof: '退台屋顶建筑',
    sawtooth:     '工业锯齿屋顶',
    minimal:      '极简素体灰线'
  };

  const PORT_TAGS = [
    { value: 'LINK_END', label: '连廊端' }, { value: 'PAVILION_SIDE', label: '展亭侧' },
    { value: 'TRUSS_TOP', label: '塔架顶' }, { value: 'TRUSS_BASE', label: '塔架底' },
    { value: 'GROUND_ANCHOR', label: '接地锚点' }, { value: 'CANTILEVER', label: '悬挑端' },
    { value: 'CUSTOM', label: '通用接口' }
  ];

  const LAYER_LABELS = { L1: '一层·高空', L2: '二层·交通', L3: '三层·体量', L4: '四层·配景' };
  const LAYER_EXPLODE_WEIGHT = { L1: 3.0, L2: 2.0, L3: 1.0, L4: 0.35 };

  const TYPE_LABELS = {
    box: '立方体', cylinder: '圆柱', arc: '弧连廊', louver: '百叶格栅',
    truss: '空间桁架', ramp: '坡道楼梯', canopy: '折板屋顶', lwall: 'L形转角墙',
    portal: '门式钢架', arch: '拱门拱廊', cone: '锥顶棱锥', torus: '环形天桥', spiral: '螺旋楼梯'
  };

  const VOL_SHAPE_LABELS = {
    box: '矩形体块', tower: '高塔体量', cylinder: '圆柱体量', corridor: '线状连廊',
    stepped: '阶梯退台', courtyard: '中庭合院', cantilever: '错动悬挑', twisted: '扭转收分塔', skybar: '架空巨构梁'
  };

  const ORIENT_OPTIONS = [
    { value: 'fixed_0', label: '固定 0°' }, { value: 'fixed_90', label: '固定 90°' },
    { value: 'fixed_180', label: '固定 180°' }, { value: 'fixed_270', label: '固定 270°' },
    { value: 'random_90', label: '水平随机四向' }, { value: 'radial_out', label: '背离中心朝外' },
    { value: 'align_axis', label: '沿形体长轴对齐' }
  ];

  function getPortTagLabel(v) { const f = PORT_TAGS.find(t => t.value === v); return f ? f.label : v; }
  const STORAGE_KEY = 'axon_discrete_library_v4';

  // =========================================================================
  // 2. 应用状态
  // =========================================================================
  let uidCounter = 1;
  function genId(p) { return p + '_' + (uidCounter++) + '_' + Math.random().toString(36).slice(2, 6); }
  function round3(n) { return Math.round(n * 1000) / 1000; }

  const state = {
    workspace: 'board',
    boardSubMode: 'main',
    wireframeOnly: false,
    showBoardCallouts: true,
    showScenery: true,
    projectTitle: '世纪广场 · 离散空中聚落',
    siteName: '世纪广场核心区',
    drawingCode: 'C15',
    layerVisibility: { L1: true, L2: true, L3: true, L4: true, L5: true },
    lang: 'zh',
    colorConfig: { palette: 'mono', mode: 'off', ratio: 0.35, seed: 42 },
    cityBlocks: [],
    selectedCityId: null,
    cityDetailLevel: 0.9,
    perspCamVariant: 0, // 默认直接展示升级后的空间组合界面，一键切回模块工坊
    gizmoMode: 'translate',
    mode: 'select',
    composeMode: 'select',
    snap: 0.5,
    showLabels: true,
    showGrid: true,
    viewMode: 'axon',

    selectedType: null,
    selectedId: null,
    moduleMeta: { code: 'L3-PAVILION_01', name: '密肋格栅展亭', layer: 'L3', sliceX: true, sliceY: false, sliceZ: false },
    primitives: [],
    ports: [],
    library: [],
    undoStack: [],
    redoStack: [],
    snapTest: { active: false, libId: null, targetPortId: null, sourcePortId: null, extraRotDeg: 0 },

    volumes: [],
    selectedVolumeId: null,
    explodeRatio: 0,
    showVolumes: true,
    showCity: true,
    generatedInstances: [], // { id, volId, layer, modCode, group, baseY, center, radius }
    highlightMode: 'none',  // 'none' | 'isolated' | 'deadcirc'
    topoReport: {
      allConnected: true, components: 1, isolatedIds: new Set(), allRatio: 100,
      circConnected: true, circTotal: 0, deadCircIds: new Set(), circRatio: 100
    }
  };

  // =========================================================================
  // 3. THREE.JS 场景、双相机与图层组
  // =========================================================================
  const container = document.getElementById('viewport-container');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xFFFFFF);

  var webglState = {
    tier: 'default', // 'default' (DPR<=1.5, <=2M px) | 'low' (DPR=1, <=1M px)
    contextLost: false,
    paused: false,
    rafId: 0,
    slowFrameStreak: 0
  };

  if (typeof THREE === 'undefined') {
    setStartupStatus('三维引擎加载失败，请退出后重新打开小工具。', false);
    return;
  }

  var renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'default' });
  } catch (err) {
    setStartupStatus('当前设备 WebGL 上下文创建失败，无法启动 3D 轴测视口。请尝试重启应用或释放设备内存后重试。', false);
    return;
  }

  function applyWebGLBudgetSize(w, h) {
    var safeW = Math.max(1, w || 1);
    var safeH = Math.max(1, h || 1);
    var maxDpr = webglState.tier === 'low' ? 1 : 1.5;
    var maxPixels = webglState.tier === 'low' ? 1000000 : 2000000;
    var dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    var px = safeW * dpr * safeH * dpr;
    if (px > maxPixels) {
      dpr = Math.max(0.5, Math.sqrt(maxPixels / (safeW * safeH)));
    }
    renderer.setPixelRatio(dpr);
    renderer.setSize(safeW, safeH, false);
    renderer.domElement.style.width = safeW + 'px';
    renderer.domElement.style.height = safeH + 'px';
  }

  applyWebGLBudgetSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  container.appendChild(renderer.domElement);

  renderer.domElement.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    webglState.contextLost = true;
    setStartupStatus('3D 渲染上下文已暂停（显存回收），正在等待系统恢复；若长时间未恢复请重新打开。', false);
  }, false);

  renderer.domElement.addEventListener('webglcontextrestored', function () {
    webglState.contextLost = false;
    setStartupStatus('', true);
    applyWebGLBudgetSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.needsUpdate = true;
    requestRender(4);
  }, false);

  let aspect = container.clientWidth / Math.max(1, container.clientHeight);
  const orthoCam = new THREE.OrthographicCamera(-18 * aspect, 18 * aspect, 18, -18, -500, 1200);
  const perspCam = new THREE.PerspectiveCamera(40, aspect, 0.1, 1200);
  let activeCamera = orthoCam;

  scene.add(new THREE.AmbientLight(0xFFFFFF, 0.80));
  const dir1 = new THREE.DirectionalLight(0xFFFFFF, 0.34);
  dir1.position.set(34, 52, 26);
  dir1.castShadow = true;
  dir1.shadow.mapSize.width = 512;
  dir1.shadow.mapSize.height = 512;
  dir1.shadow.camera.near = 5;
  dir1.shadow.camera.far = 160;
  dir1.shadow.camera.left = -46; dir1.shadow.camera.right = 46;
  dir1.shadow.camera.top = 46; dir1.shadow.camera.bottom = -46;
  dir1.shadow.bias = -0.0004;
  scene.add(dir1);
  const dir2 = new THREE.DirectionalLight(0xFFFFFF, 0.14); dir2.position.set(-26, 18, -28); scene.add(dir2);

  // 出版级建筑日照投影接收面（纯白纸面叠加清爽 13% 建筑灰影，还原参考图3光影质感）
  const shadowGround = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.ShadowMaterial({ opacity: 0.13 })
  );
  shadowGround.rotation.x = -Math.PI / 2;
  shadowGround.position.y = 0.003;
  shadowGround.receiveShadow = true;
  scene.add(shadowGround);

  const gridGroup = new THREE.Group();
  const forgeRootGroup = new THREE.Group(); forgeRootGroup.visible = false;
  const primitivesGroup = new THREE.Group(), portsGroup = new THREE.Group(), helpersGroup = new THREE.Group(), snapPreviewGroup = new THREE.Group();
  forgeRootGroup.add(primitivesGroup, portsGroup, helpersGroup, snapPreviewGroup);

  const composeRootGroup = new THREE.Group();
  const cityContextGroup = new THREE.Group(), volumesGroup = new THREE.Group(), generatedGroup = new THREE.Group();
  const explodeLinesGroup = new THREE.Group(), drawPreviewGroup = new THREE.Group(), topoHighlightGroup = new THREE.Group(), sceneryGroup = new THREE.Group();
  composeRootGroup.add(cityContextGroup, sceneryGroup, volumesGroup, generatedGroup, explodeLinesGroup, drawPreviewGroup, topoHighlightGroup);

  const gizmoGroup = new THREE.Group();
  scene.add(gridGroup, forgeRootGroup, composeRootGroup, gizmoGroup);

  function buildCPlaneGrid() {
    while (gridGroup.children.length) gridGroup.remove(gridGroup.children[0]);
    const size = 45;
    const minV = [], majV = [];
    for (let i = -size; i <= size; i += 1.5) {
      const t = Math.abs(i % 6) < 0.01 ? majV : minV;
      t.push(-size, 0, i, size, 0, i, i, 0, -size, i, 0, size);
    }
    const gMin = new THREE.BufferGeometry(); gMin.setAttribute('position', new THREE.Float32BufferAttribute(minV, 3));
    gridGroup.add(new THREE.LineSegments(gMin, new THREE.LineBasicMaterial({ color: 0xF2F2F2 })));
    const gMaj = new THREE.BufferGeometry(); gMaj.setAttribute('position', new THREE.Float32BufferAttribute(majV, 3));
    gridGroup.add(new THREE.LineSegments(gMaj, new THREE.LineBasicMaterial({ color: 0xDCDCDC })));
    gridGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-size, 0.005, 0), new THREE.Vector3(size, 0.005, 0)]), new THREE.LineBasicMaterial({ color: 0xA8A8A8 })));
    gridGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.005, -size), new THREE.Vector3(0, 0.005, size)]), new THREE.LineBasicMaterial({ color: 0xA8A8A8 })));
  }
  buildCPlaneGrid();

  function createCityBlockPreset(presetKey) {
    const mk = (name, x, z, w, h, d, ry, style, windowDensity, hasParapet, hasPenthouse, shade) => ({
      id: genId('city'), name, x, y: h / 2, z, w, h, d, ry: ry || 0,
      style: style || 'curtain_grid', windowDensity: windowDensity || 1.0,
      hasParapet: hasParapet !== false, hasPenthouse: !!hasPenthouse, shade: shade || 'light'
    });
    if (presetKey === 'empty') return [];
    if (presetKey === 'grid') {
      const arr = [];
      const coords = [[-32,-26],[-14,-28],[6,-28],[26,-26],[-34,-6],[32,-6],[-34,14],[32,14],[-26,30],[-6,32],[14,32],[30,28]];
      const styles = ['curtain_grid','ribbon','colonnade','stepped_roof'];
      coords.forEach(([x, z], i) => arr.push(mk(`棋盘楼块 ${i+1}`, x, z, 11 + (i%3)*2, 10 + (i%4)*4, 10 + (i%2)*3, 0, styles[i%styles.length], 1.1, true, i%2===0, 'light')));
      return arr;
    }
    if (presetKey === 'waterfront') {
      return [
        mk('北岸商业长楼', -16, -26, 22, 11, 9, 0, 'colonnade', 1.1, true, true, 'light'),
        mk('北岸塔楼群', 14, -26, 14, 18, 10, 0, 'curtain_grid', 1.3, true, true, 'light'),
        mk('西岸美术馆', -30, -2, 11, 9, 18, 0, 'sawtooth', 1.0, true, false, 'light'),
        mk('东岸阶梯办公', 30, -4, 12, 14, 16, 0, 'stepped_roof', 1.0, true, true, 'light'),
        mk('西南滨水亭楼', -26, 20, 12, 7, 9, 8, 'ribbon', 0.9, true, false, 'light')
      ];
    }
    if (presetKey === 'courtyard') {
      return [
        mk('北院民居甲', -18, -24, 14, 6.5, 8, 0, 'ribbon', 0.9, true, false, 'light'),
        mk('北院民居乙', 2, -25, 13, 7, 8, 0, 'sawtooth', 0.8, true, false, 'light'),
        mk('北院角楼', 20, -23, 10, 8.5, 9, 0, 'stepped_roof', 0.9, true, true, 'light'),
        mk('西厢街屋', -27, -4, 9, 6, 16, 0, 'colonnade', 1.0, true, false, 'light'),
        mk('东厢街屋', 27, -2, 9, 6.5, 16, 0, 'ribbon', 0.9, true, false, 'light'),
        mk('南侧牌坊街屋', -14, 24, 15, 6, 8, 0, 'colonnade', 0.9, true, false, 'light'),
        mk('东南书院楼', 16, 24, 13, 7.5, 9, 0, 'stepped_roof', 0.8, true, false, 'light')
      ];
    }
    // 默认：世纪广场围合街区（参考图1城市肌理）
    return [
      mk('西侧幕墙画廊楼', -26, -6, 12, 13, 22, 0, 'curtain_grid', 1.4, true, true, 'light'),
      mk('西北退台综合体', -24, -24, 14, 16, 11, 0, 'stepped_roof', 1.2, true, true, 'light'),
      mk('北侧商业长廊楼', -4, -26, 18, 12, 10, 0, 'colonnade', 1.2, true, true, 'light'),
      mk('东北角办公塔楼', 18, -25, 13, 17, 11, 0, 'curtain_grid', 1.3, true, true, 'light'),
      mk('东侧条窗写字楼', 28, -8, 11, 14, 16, 0, 'ribbon', 1.1, true, true, 'light'),
      mk('东南工业艺廊', 26, 13, 12, 10, 14, 0, 'sawtooth', 1.0, true, false, 'light'),
      mk('西南广场裙楼', -26, 16, 11, 9, 13, 0, 'colonnade', 1.1, true, false, 'light'),
      mk('南侧低层街屋甲', -10, 28, 14, 7.5, 9, 0, 'ribbon', 0.9, true, false, 'light'),
      mk('南侧低层街屋乙', 12, 28, 13, 8.5, 9, 0, 'stepped_roof', 0.9, true, true, 'light'),
      mk('外围远景北楼', -14, -39, 16, 15, 10, 0, 'minimal', 0.8, true, false, 'pale'),
      mk('外围远景东楼', 39, 4, 10, 13, 18, 0, 'minimal', 0.8, true, false, 'pale')
    ];
  }

  function buildDetailedCityBuilding(blk, isSelected) {
    const grp = new THREE.Group();
    grp.userData = { cityId: blk.id, isCityBlock: true };
    const w = Math.max(1, blk.w), h = Math.max(1, blk.h), d = Math.max(1, blk.d);
    const fillHex = blk.shade === 'pale' ? 0xFAFAFA : (blk.shade === 'mid' ? 0xEFEFEF : 0xFFFFFF);
    const edgeHex = isSelected ? 0x0D0D0D : (blk.shade === 'pale' ? 0xDEDEDE : 0xB8B8B8);
    const detailHex = isSelected ? 0x333333 : 0xD2D2D2;

    const fillMat = new THREE.MeshLambertMaterial({ color: fillHex, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    const edgeMat = new THREE.LineBasicMaterial({ color: edgeHex });
    const detMat = new THREE.LineBasicMaterial({ color: detailHex });

    const bodyGeo = new THREE.BoxGeometry(w, h, d);
    const body = new THREE.Mesh(bodyGeo, fillMat);
    body.castShadow = true; body.receiveShadow = true;
    body.userData = { cityId: blk.id };
    body.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo, 18), edgeMat));
    grp.add(body);

    // 屋顶女儿墙线框
    if (blk.hasParapet) {
      const pGeo = new THREE.BoxGeometry(w + 0.14, 0.35, d + 0.14);
      const pm = new THREE.Mesh(pGeo, fillMat);
      pm.position.set(0, h / 2 + 0.18, 0);
      pm.userData = { cityId: blk.id };
      pm.add(new THREE.LineSegments(new THREE.EdgesGeometry(pGeo, 18), edgeMat));
      grp.add(pm);
    }

    // 屋顶设备间 / 采光天窗
    if (blk.hasPenthouse && w > 4 && d > 4) {
      const pw = w * 0.42, ph = Math.min(3.2, h * 0.24), pd = d * 0.42;
      const phGeo = new THREE.BoxGeometry(pw, ph, pd);
      const phm = new THREE.Mesh(phGeo, fillMat);
      phm.position.set(-w * 0.12, h / 2 + ph / 2 + 0.25, -d * 0.1);
      phm.userData = { cityId: blk.id };
      phm.add(new THREE.LineSegments(new THREE.EdgesGeometry(phGeo, 18), edgeMat));
      grp.add(phm);
    }

    // 退台屋顶附加层
    if (blk.style === 'stepped_roof' && h > 4) {
      const sw = w * 0.68, sh = h * 0.26, sd = d * 0.68;
      const sg = new THREE.BoxGeometry(sw, sh, sd);
      const sm = new THREE.Mesh(sg, fillMat);
      sm.position.set(0, h / 2 + sh / 2, 0);
      sm.userData = { cityId: blk.id };
      sm.add(new THREE.LineSegments(new THREE.EdgesGeometry(sg, 18), edgeMat));
      grp.add(sm);
    }

    // 工业锯齿屋顶
    if (blk.style === 'sawtooth' && w > 3) {
      const teeth = Math.max(2, Math.min(6, Math.round(w / 3.2)));
      const tw = w / teeth;
      for (let i = 0; i < teeth; i++) {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0); shape.lineTo(tw, 0); shape.lineTo(tw * 0.18, 1.8); shape.closePath();
        const eg = new THREE.ExtrudeGeometry(shape, { depth: d * 0.96, bevelEnabled: false });
        eg.translate(-w / 2 + i * tw, h / 2, -d * 0.48);
        const tm = new THREE.Mesh(eg, fillMat);
        tm.userData = { cityId: blk.id };
        tm.add(new THREE.LineSegments(new THREE.EdgesGeometry(eg, 18), edgeMat));
        grp.add(tm);
      }
    }

    // 立面细部线条（根据 state.cityDetailLevel 与立面风格）
    const detFactor = state.cityDetailLevel * (blk.windowDensity || 1.0);
    if (blk.style !== 'minimal' && detFactor > 0.15) {
      const verts = [];
      const flH = Math.max(1.8, 3.2 / Math.max(0.5, detFactor));
      const bay = Math.max(1.2, 2.4 / Math.max(0.5, detFactor));
      const eps = 0.03;
      const startY = blk.style === 'colonnade' ? -h / 2 + 3.2 : -h / 2 + 0.8;

      // 水平楼层线 / 条窗带
      for (let yy = startY; yy < h / 2 - 0.5; yy += flH) {
        verts.push(-w/2, yy, d/2+eps, w/2, yy, d/2+eps);
        verts.push(-w/2, yy, -d/2-eps, w/2, yy, -d/2-eps);
        verts.push(w/2+eps, yy, -d/2, w/2+eps, yy, d/2);
        verts.push(-w/2-eps, yy, -d/2, -w/2-eps, yy, d/2);
        if (blk.style === 'ribbon' && yy + 0.9 < h / 2 - 0.4) {
          const y2 = yy + 0.85;
          verts.push(-w/2, y2, d/2+eps, w/2, y2, d/2+eps);
          verts.push(-w/2, y2, -d/2-eps, w/2, y2, -d/2-eps);
          verts.push(w/2+eps, y2, -d/2, w/2+eps, y2, d/2);
          verts.push(-w/2-eps, y2, -d/2, -w/2-eps, y2, d/2);
        }
      }
      // 竖向幕墙龙骨或底层柱廊
      if (blk.style === 'curtain_grid' || blk.style === 'colonnade' || blk.style === 'stepped_roof' || blk.style === 'sawtooth') {
        const yBot = -h / 2;
        const yTop = blk.style === 'colonnade' ? Math.min(h / 2, -h / 2 + 3.2) : h / 2;
        for (let xx = -w / 2 + bay; xx < w / 2 - 0.3; xx += bay) {
          verts.push(xx, yBot, d/2+eps, xx, yTop, d/2+eps);
          verts.push(xx, yBot, -d/2-eps, xx, yTop, -d/2-eps);
        }
        for (let zz = -d / 2 + bay; zz < d / 2 - 0.3; zz += bay) {
          verts.push(w/2+eps, yBot, zz, w/2+eps, yTop, zz);
          verts.push(-w/2-eps, yBot, zz, -w/2-eps, yTop, zz);
        }
      }
      if (verts.length) {
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        grp.add(new THREE.LineSegments(lg, detMat));
      }
    }

    grp.position.set(blk.x, blk.y, blk.z);
    grp.rotation.y = THREE.MathUtils.degToRad(blk.ry || 0);
    return grp;
  }

  function buildCityContext() { requestRender(2);
    while (cityContextGroup.children.length) cityContextGroup.remove(cityContextGroup.children[0]);
    if (!state.cityBlocks.length) return;

    // 基地铺装与道路边界线（参考图1地面肌理）
    const pVerts = [];
    for (let x = -22; x <= 22; x += 4) pVerts.push(x, 0.015, -20, x, 0.015, 20);
    for (let z = -20; z <= 20; z += 4) pVerts.push(-22, 0.015, z, 22, 0.015, z);
    // 广场外框线
    pVerts.push(-22, 0.02, -20, 22, 0.02, -20, 22, 0.02, -20, 22, 0.02, 20, 22, 0.02, 20, -22, 0.02, 20, -22, 0.02, 20, -22, 0.02, -20);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pVerts, 3));
    cityContextGroup.add(new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: 0xE2E2E2 })));

    state.cityBlocks.forEach(blk => {
      const isSel = state.composeMode === 'city' && blk.id === state.selectedCityId;
      cityContextGroup.add(buildDetailedCityBuilding(blk, isSel));
    });
    cityContextGroup.visible = state.showCity && state.layerVisibility.L5; renderer.shadowMap.needsUpdate = true;
  }

  // Layer IV 自动配景层：精致建筑钢笔乔木、线性长凳、花池与剪影尺度小人（还原参考图1与图3）
  function buildArchitecturalTree(x, z, scale = 1.0, seed = 1) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    const trunkMat = new THREE.LineBasicMaterial({ color: 0x1A1A1A });
    const twigMat = new THREE.LineBasicMaterial({ color: 0x6E6E6E });
    const leafMat = new THREE.LineBasicMaterial({ color: 0x9C9C9C });
    const h = 4.2 * scale;
    const tPts = [0, 0, 0, 0, h * 0.42, 0];
    const wPts = [];
    // 多级分叉树枝（建筑手绘钢笔风格，摒弃粗糙几何球）
    const mainBranches = 5;
    for (let i = 0; i < mainBranches; i++) {
      const a = (i / mainBranches) * Math.PI * 2 + r() * 0.5;
      const by0 = h * (0.34 + r() * 0.14);
      const bx1 = Math.cos(a) * (0.85 + r() * 0.55) * scale;
      const by1 = h * (0.68 + r() * 0.22);
      const bz1 = Math.sin(a) * (0.85 + r() * 0.55) * scale;
      tPts.push(0, by0, 0, bx1, by1, bz1);
      for (let j = 0; j < 4; j++) {
        const a2 = a + (r() - 0.5) * 1.4;
        const bx2 = bx1 + Math.cos(a2) * (0.45 + r() * 0.55) * scale;
        const by2 = by1 + (0.25 + r() * 0.65) * scale;
        const bz2 = bz1 + Math.sin(a2) * (0.45 + r() * 0.55) * scale;
        wPts.push(bx1, by1, bz1, bx2, by2, bz2);
        // 细密叶丛短线条
        for (let k = 0; k < 3; k++) {
          const lx = bx2 + (r() - 0.5) * 0.45 * scale;
          const ly = by2 + (r() - 0.5) * 0.35 * scale;
          const lz = bz2 + (r() - 0.5) * 0.45 * scale;
          wPts.push(bx2, by2, bz2, lx, ly, lz);
        }
      }
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tPts, 3));
    g.add(new THREE.LineSegments(tg, trunkMat));
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wPts, 3));
    g.add(new THREE.LineSegments(wg, twigMat));

    // 树池边框
    const pit = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.1 * scale, 0.18, 1.1 * scale)), leafMat);
    pit.position.y = 0.09;
    g.add(pit);
    g.position.set(x, 0, z);
    return g;
  }

  function buildArchBench(x, z, ry = 0) {
    const g = new THREE.Group();
    const seat = createArchMesh(new THREE.BoxGeometry(2.2, 0.12, 0.55), 'white');
    seat.position.set(0, 0.46, 0);
    const leg1 = createArchMesh(new THREE.BoxGeometry(0.12, 0.42, 0.48), 'ink');
    leg1.position.set(-0.85, 0.21, 0);
    const leg2 = createArchMesh(new THREE.BoxGeometry(0.12, 0.42, 0.48), 'ink');
    leg2.position.set(0.85, 0.21, 0);
    g.add(seat, leg1, leg2);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    return g;
  }

  function buildScaleHuman(x, y, z) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x0D0D0D });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.72, 6), mat);
    torso.position.y = 1.06; torso.castShadow = true;
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.72, 5), mat);
    legL.position.set(-0.06, 0.36, 0); legL.castShadow = true;
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.72, 5), mat);
    legR.position.set(0.06, 0.36, 0); legR.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 7, 7), mat);
    head.position.y = 1.56; head.castShadow = true;
    g.add(torso, legL, legR, head);
    g.position.set(x, y, z);
    return g;
  }

  function buildSceneryLayer() {
    while (sceneryGroup.children.length) sceneryGroup.remove(sceneryGroup.children[0]);
    if (!state.showScenery) { sceneryGroup.visible = false; return; }
    const rand = mulberry32(90210);
    // 广场乔木群
    const treeSpots = [
      [-15, 11], [-11, 15], [12, 13], [16, 7], [-16, -12], [15, -13], [3, 16], [-5, -15], [10, 4], [-13, 2]
    ];
    treeSpots.forEach(([tx, tz], i) => {
      sceneryGroup.add(buildArchitecturalTree(tx + (rand()-0.5)*1.5, tz + (rand()-0.5)*1.5, 0.85 + rand()*0.4, 100 + i * 37));
    });
    // 广场线性长凳
    [[-6, 11, 0], [5, 11.5, 0.2], [-10, 5, Math.PI/2], [10.5, 6.5, -Math.PI/2], [0, -11.5, 0]].forEach(([bx, bz, bry]) => {
      sceneryGroup.add(buildArchBench(bx, bz, bry));
    });
    // 地面尺度小人（三三两两聚落感）
    for (let i = 0; i < 34; i++) {
      const px = (rand() - 0.5) * 34;
      const pz = (rand() - 0.5) * 30;
      sceneryGroup.add(buildScaleHuman(px, 0, pz));
    }
    // 高架连廊上的尺度小人
    state.generatedInstances.forEach((inst, idx) => {
      if (inst.layer === 'L2' && idx % 2 === 0) {
        sceneryGroup.add(buildScaleHuman(inst.group.position.x, (inst.baseY || 0) + 0.42, inst.group.position.z));
      }
    });
    sceneryGroup.visible = state.showScenery && state.layerVisibility.L4;
  }

    state.cityBlocks = createCityBlockPreset('century');
  buildCityContext();

  const camState = { target: new THREE.Vector3(0, 4.5, 0), theta: Math.PI / 4, phi: 0.615, distance: 42, orthoZoom: 19 };

  function updateCamera() { requestRender(2);
    const x = camState.target.x + camState.distance * Math.cos(camState.phi) * Math.sin(camState.theta);
    const y = camState.target.y + camState.distance * Math.sin(camState.phi);
    const z = camState.target.z + camState.distance * Math.cos(camState.phi) * Math.cos(camState.theta);
    orthoCam.position.set(x, y, z); orthoCam.lookAt(camState.target);
    orthoCam.left = -camState.orthoZoom * aspect; orthoCam.right = camState.orthoZoom * aspect;
    orthoCam.top = camState.orthoZoom; orthoCam.bottom = -camState.orthoZoom;
    orthoCam.updateProjectionMatrix();
    perspCam.position.set(x, y, z); perspCam.lookAt(camState.target);
    perspCam.aspect = aspect; perspCam.updateProjectionMatrix();
    updateGizmoScale();
  }

  function setViewPreset(mode) {
    state.viewMode = mode;
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === mode));
    const labels = { axon: '正交轴测', persp: '透视视角', top: '顶视平面', front: '正立面', right: '侧立面' };
    document.getElementById('view-label').textContent = labels[mode] || '正交轴测';
    const bz = state.workspace === 'forge' ? 7.5 : (state.workspace === 'board' ? 24.5 : 19);
    if (mode === 'persp') { activeCamera = perspCam; camState.theta = Math.PI / 4; camState.phi = 0.52; camState.distance = state.workspace === 'forge' ? 16 : 46; }
    else if (mode === 'axon') { activeCamera = orthoCam; camState.theta = Math.PI / 4; camState.phi = 0.615; camState.orthoZoom = bz; }
    else if (mode === 'top') { activeCamera = orthoCam; camState.theta = 0; camState.phi = Math.PI / 2 - 0.001; camState.orthoZoom = bz + 2; }
    else if (mode === 'front') { activeCamera = orthoCam; camState.theta = 0; camState.phi = 0.001; camState.orthoZoom = bz; }
    else if (mode === 'right') { activeCamera = orthoCam; camState.theta = Math.PI / 2; camState.phi = 0.001; camState.orthoZoom = bz; }
    updateCamera();
  }

  // =========================================================================
  // 4. 3D 交互式坐标轴操纵器 (移动 / 旋转 / 缩放)
  // =========================================================================
  const GIZMO_COLORS = { x: 0xC0392B, y: 0x27AE60, z: 0x2980B9 };
  let gizmoHitMeshes = [];

  function getGizmoTargetObject() {
    if (state.workspace === 'board') return null;
    if (state.workspace === 'forge') {
      if (state.selectedType === 'primitive') return { kind: 'primitive', obj: state.primitives.find(p => p.id === state.selectedId) };
      if (state.selectedType === 'port') return { kind: 'port', obj: state.ports.find(p => p.id === state.selectedId) };
    } else if (state.composeMode === 'city' && state.selectedCityId) {
      return { kind: 'city', obj: state.cityBlocks.find(b => b.id === state.selectedCityId) };
    } else if (state.selectedVolumeId) {
      return { kind: 'volume', obj: state.volumes.find(v => v.id === state.selectedVolumeId) };
    }
    return null;
  }

  function updateGizmoScale() {
    if (!gizmoGroup.visible) return;
    const s = activeCamera === orthoCam ? (camState.orthoZoom * 0.2) : (camState.distance * 0.085);
    gizmoGroup.scale.setScalar(Math.max(0.45, s));
  }

  function rebuildGizmo() {
    while (gizmoGroup.children.length) gizmoGroup.remove(gizmoGroup.children[0]);
    gizmoHitMeshes = [];
    const target = getGizmoTargetObject();
    if (!target || !target.obj) { gizmoGroup.visible = false; return; }
    gizmoGroup.visible = true;
    const pos = target.kind === 'port' ? new THREE.Vector3(...target.obj.pos) : new THREE.Vector3(target.obj.x, target.obj.y, target.obj.z);
    gizmoGroup.position.copy(pos);

    const mode = target.kind === 'port' ? 'translate' : state.gizmoMode;
    const axes = [
      { key: 'x', dir: new THREE.Vector3(1, 0, 0), color: GIZMO_COLORS.x },
      { key: 'y', dir: new THREE.Vector3(0, 1, 0), color: GIZMO_COLORS.y },
      { key: 'z', dir: new THREE.Vector3(0, 0, 1), color: GIZMO_COLORS.z }
    ];

    if (mode === 'translate' || mode === 'scale') {
      const len = 1.65;
      axes.forEach(({ key, dir, color }) => {
        const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.92 });
        const shaft = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0), dir.clone().multiplyScalar(len)]), new THREE.LineBasicMaterial({ color, depthTest: false }));
        shaft.renderOrder = 999; gizmoGroup.add(shaft);
        const tip = new THREE.Mesh(mode === 'translate' ? new THREE.ConeGeometry(0.11, 0.34, 12) : new THREE.BoxGeometry(0.2, 0.2, 0.2), mat);
        tip.position.copy(dir).multiplyScalar(len); tip.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir); tip.renderOrder = 999; gizmoGroup.add(tip);
        const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, len + 0.4, 8), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.copy(dir).multiplyScalar(len * 0.55); hit.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir);
        hit.userData = { gizmoAxis: key, gizmoMode: mode }; gizmoGroup.add(hit); gizmoHitMeshes.push(hit);
      });
    } else {
      const radius = 1.5;
      axes.forEach(({ key, dir, color }) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.035, 8, 48), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }));
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), dir); ring.renderOrder = 999; gizmoGroup.add(ring);
        const hit = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.18, 8, 32), new THREE.MeshBasicMaterial({ visible: false }));
        hit.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), dir); hit.userData = { gizmoAxis: key, gizmoMode: 'rotate' };
        gizmoGroup.add(hit); gizmoHitMeshes.push(hit);
      });
    }
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), new THREE.MeshBasicMaterial({ color: 0x0D0D0D, depthTest: false }));
    dot.renderOrder = 999; gizmoGroup.add(dot);
    updateGizmoScale();
  }

  // =========================================================================
  // 5. 13类参数化几何体生成器（无参数上限限制）
  // =========================================================================
  let _colorContext = { active: false, seed: 1, layer: 'L3', instIdx: 0, partCounter: 0 };

  function resolvePartColor(toneKey) {
    const tone = TONES[toneKey] || TONES.white;
    if (state.wireframeOnly) return { fill: 0xFFFFFF, edge: 0x0D0D0D };
    const cfg = state.colorConfig;
    if (!cfg || cfg.mode === 'off' || cfg.palette === 'mono') return tone;
    const pal = PALETTES[cfg.palette] || PALETTES.vermilion;
    if (!pal || !pal.colors.length) return tone;

    if (cfg.mode === 'layer') {
      const layerMap = { L1: 0, L2: 1, L3: 2, L4: 3, L5: 4 };
      const c = pal.colors[(layerMap[_colorContext.layer] || 0) % pal.colors.length];
      return { fill: c, edge: 0x0D0D0D };
    }
    // 确定性伪随机，保证切换视图/爆炸时颜色稳定，点“换色”即全局重摇
    const hSeed = cfg.mode === 'module'
      ? ((cfg.seed * 7919) ^ (_colorContext.instIdx * 104729))
      : ((cfg.seed * 7919) ^ (_colorContext.instIdx * 104729) ^ ((_colorContext.partCounter++) * 3571));
    const r1 = mulberry32(Math.abs(hSeed) + 1)();
    if (r1 > (cfg.ratio != null ? cfg.ratio : 0.35)) return tone;
    const r2 = mulberry32(Math.abs(hSeed) + 97)();
    const fillHex = pal.colors[Math.floor(r2 * pal.colors.length)];
    // 根据亮度自动选择深墨或浅灰描边，确保高级出版级反差
    const rr = (fillHex >> 16) & 255, gg = (fillHex >> 8) & 255, bb = fillHex & 255;
    const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
    return { fill: fillHex, edge: lum < 55 ? 0x5A5A5A : 0x0D0D0D };
  }

  function createArchMesh(geometry, toneKey, isGhost = false) {
    const tone = isGhost ? { fill: 0xF5F5F5, edge: 0x0D0D0D } : resolvePartColor(toneKey);
    const mat = new THREE.MeshLambertMaterial({
      color: tone.fill,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      transparent: isGhost, opacity: isGhost ? 0.55 : 1.0, side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = !isGhost; mesh.receiveShadow = !isGhost;
    const edgesGeo = new THREE.EdgesGeometry(geometry, 18);
    const edgeMat = isGhost
      ? new THREE.LineDashedMaterial({ color: 0x0D0D0D, dashSize: 0.16, gapSize: 0.1 })
      : new THREE.LineBasicMaterial({ color: tone.edge });
    const lines = new THREE.LineSegments(edgesGeo, edgeMat);
    if (isGhost) lines.computeLineDistances();
    mesh.add(lines);
    return mesh;
  }

  function buildPrimitiveGroup(prim, isGhost = false, overrideTone = null) {
    const group = new THREE.Group();
    group.userData = { primId: prim.id, isPrimitive: true };
    if (prim.hidden && !isGhost) group.visible = false;
    const tone = overrideTone || prim.tone || 'white';

    if (prim.type === 'box') {
      const w = Math.max(0.05, prim.w), h = Math.max(0.05, prim.h), d = Math.max(0.05, prim.d);
      if (prim.hollow && w > 0.3 && h > 0.3) {
        const t = Math.min(Math.max(0.04, prim.wallT || 0.25), w * 0.45, h * 0.45);
        [{ gw: w, gh: t, gd: d, x: 0, y: (h - t)/2 }, { gw: w, gh: t, gd: d, x: 0, y: -(h - t)/2 },
         { gw: t, gh: h - 2*t, gd: d, x: -(w - t)/2, y: 0 }, { gw: t, gh: h - 2*t, gd: d, x: (w - t)/2, y: 0 }].forEach(pt => {
          const m = createArchMesh(new THREE.BoxGeometry(pt.gw, pt.gh, pt.gd), tone, isGhost);
          m.position.set(pt.x, pt.y, 0); m.userData.primId = prim.id; group.add(m);
        });
      } else {
        const m = createArchMesh(new THREE.BoxGeometry(w, h, d), tone, isGhost); m.userData.primId = prim.id; group.add(m);
      }
    } else if (prim.type === 'cylinder') {
      const m = createArchMesh(new THREE.CylinderGeometry(Math.max(0.02, prim.rTop||0.35), Math.max(0.02, prim.rBot||0.35), Math.max(0.05, prim.h||3.6), Math.max(3, Math.round(prim.segments||16))), tone, isGhost);
      m.userData.primId = prim.id; group.add(m);
    } else if (prim.type === 'cone') {
      const m = createArchMesh(new THREE.ConeGeometry(Math.max(0.05, prim.radius||1.8), Math.max(0.05, prim.h||2.4), Math.max(3, Math.round(prim.segments||4))), tone, isGhost);
      m.userData.primId = prim.id; group.add(m);
    } else if (prim.type === 'torus') {
      const geo = new THREE.TorusGeometry(Math.max(0.1, prim.radius||2.4), Math.max(0.04, prim.tube||0.35), 10, Math.max(6, Math.round(prim.segments||24)));
      geo.rotateX(Math.PI / 2); const m = createArchMesh(geo, tone, isGhost); m.userData.primId = prim.id; group.add(m);
    } else if (prim.type === 'arc') {
      const rOut = Math.max(0.2, prim.radius||3.0), thick = Math.max(0.05, Math.min(rOut - 0.05, prim.thickness||1.2));
      const ang = THREE.MathUtils.degToRad(Math.max(5, Math.min(358, prim.angle||90))), h = Math.max(0.05, prim.height||0.4);
      const shape = new THREE.Shape(); shape.absarc(0,0,rOut,0,ang,false); shape.absarc(0,0,rOut-thick,ang,0,true); shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: Math.max(6, Math.round(prim.segments||16)) });
      geo.rotateX(-Math.PI/2); geo.translate(0,-h/2,0); const m = createArchMesh(geo, tone, isGhost); m.userData.primId = prim.id; group.add(m);
    } else if (prim.type === 'arch') {
      const w = Math.max(0.5, prim.w||3.6), h = Math.max(0.6, prim.h||3.6), d = Math.max(0.05, prim.d||0.4);
      const archR = Math.min(w * 0.38, h * 0.45), sy = Math.max(0.1, h - archR - 0.35);
      const shape = new THREE.Shape(); shape.moveTo(-w/2,0); shape.lineTo(-archR,0); shape.lineTo(-archR,sy);
      shape.absarc(0,sy,archR,Math.PI,0,true); shape.lineTo(archR,0); shape.lineTo(w/2,0); shape.lineTo(w/2,h); shape.lineTo(-w/2,h); shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 16 });
      geo.translate(0,-h/2,-d/2); const m = createArchMesh(geo, tone, isGhost); m.userData.primId = prim.id; group.add(m);
    } else if (prim.type === 'louver') {
      const w = Math.max(0.2, prim.w||4.5), h = Math.max(0.2, prim.h||3.0), d = Math.max(0.04, prim.d||0.22);
      const count = Math.max(1, Math.round(prim.count||14)), orient = prim.orientation||'vertical', bAng = THREE.MathUtils.degToRad(prim.bladeAngle||0), ft = 0.08;
      if (prim.hasFrame !== false) {
        [{ gw:w, gh:ft, x:0, y:(h-ft)/2 }, { gw:w, gh:ft, x:0, y:-(h-ft)/2 }, { gw:ft, gh:h-2*ft, x:-(w-ft)/2, y:0 }, { gw:ft, gh:h-2*ft, x:(w-ft)/2, y:0 }].forEach(pt => {
          const m = createArchMesh(new THREE.BoxGeometry(pt.gw, Math.max(0.02, pt.gh), d), overrideTone || 'ink', isGhost);
          m.position.set(pt.x, pt.y, 0); m.userData.primId = prim.id; group.add(m);
        });
      }
      const inW = Math.max(0.1, w - (prim.hasFrame !== false ? ft*2 : 0)), inH = Math.max(0.1, h - (prim.hasFrame !== false ? ft*2 : 0));
      const safeCount = Math.min(count, 160);
      if (orient === 'vertical') {
        const step = inW / (safeCount + 1), slatGeo = new THREE.BoxGeometry(0.04, inH, d * 0.9);
        for (let i = 1; i <= safeCount; i++) { const m = createArchMesh(slatGeo, tone, isGhost); m.position.set(-inW/2 + i*step, 0, 0); m.rotation.y = bAng; m.userData.primId = prim.id; group.add(m); }
      } else {
        const step = inH / (safeCount + 1), slatGeo = new THREE.BoxGeometry(inW, 0.04, d * 0.9);
        for (let i = 1; i <= safeCount; i++) { const m = createArchMesh(slatGeo, tone, isGhost); m.position.set(0, -inH/2 + i*step, 0); m.rotation.x = bAng; m.userData.primId = prim.id; group.add(m); }
      }
    } else if (prim.type === 'truss') {
      const w = Math.max(0.2, prim.w||3.0), h = Math.max(0.2, prim.h||6.0), d = Math.max(0.2, prim.d||3.0);
      const bays = Math.max(1, Math.min(40, Math.round(prim.bays||3))), r = Math.max(0.02, prim.memberRadius||0.07);
      const addStrut = (p1, p2) => {
        const dir = new THREE.Vector3().subVectors(p2, p1), len = dir.length(); if (len < 0.001) return;
        const m = createArchMesh(new THREE.BoxGeometry(r, len, r), tone, isGhost);
        m.position.copy(p1).add(p2).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir.normalize()); m.userData.primId = prim.id; group.add(m);
      };
      const hw = w/2, hh = h/2, hd = d/2, corners = [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]];
      corners.forEach(([cx,cz]) => addStrut(new THREE.Vector3(cx,-hh,cz), new THREE.Vector3(cx,hh,cz)));
      for (let b = 0; b <= bays; b++) {
        const y = -hh + (h/bays)*b;
        for (let c = 0; c < 4; c++) { const [x1,z1]=corners[c], [x2,z2]=corners[(c+1)%4]; addStrut(new THREE.Vector3(x1,y,z1), new THREE.Vector3(x2,y,z2)); }
        if (b < bays) {
          const yN = -hh + (h/bays)*(b+1);
          for (let c = 0; c < 4; c++) { const [x1,z1]=corners[c], [x2,z2]=corners[(c+1)%4]; addStrut(new THREE.Vector3(x1,y,z1), new THREE.Vector3(x2,yN,z2)); addStrut(new THREE.Vector3(x2,y,z2), new THREE.Vector3(x1,yN,z1)); }
        }
      }
    } else if (prim.type === 'ramp') {
      const w = Math.max(0.2, prim.w||1.8), h = Math.max(0.1, prim.h||1.5), d = Math.max(0.2, prim.d||3.6);
      const style = prim.style||'ramp', steps = Math.max(2, Math.min(80, Math.round(prim.steps||8)));
      if (style === 'ramp') {
        const shape = new THREE.Shape(); shape.moveTo(-d/2,-h/2); shape.lineTo(d/2,-h/2); shape.lineTo(d/2,h/2); shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }); geo.translate(0,0,-w/2); geo.rotateY(Math.PI/2);
        const m = createArchMesh(geo, tone, isGhost); m.userData.primId = prim.id; group.add(m);
      } else {
        const sH = h/steps, sD = d/steps;
        for (let i = 0; i < steps; i++) { const cH = sH*(i+1); const m = createArchMesh(new THREE.BoxGeometry(w, cH, sD), tone, isGhost); m.position.set(0, -h/2+cH/2, -d/2+sD*(i+0.5)); m.userData.primId = prim.id; group.add(m); }
      }
    } else if (prim.type === 'canopy') {
      const w = Math.max(0.2, prim.w||4.8), d = Math.max(0.2, prim.d||3.6), rH = Math.max(0.1, prim.ridgeH||1.2), t = Math.max(0.03, prim.thick||0.16);
      const shape = new THREE.Shape(); shape.moveTo(-w/2,0); shape.lineTo(0,rH); shape.lineTo(w/2,0); shape.lineTo(w/2,-t); shape.lineTo(0,rH-t); shape.lineTo(-w/2,-t); shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }); geo.translate(0,-rH/2,-d/2);
      const m = createArchMesh(geo, tone, isGhost); m.userData.primId = prim.id; group.add(m);
    } else if (prim.type === 'lwall') {
      const lx = Math.max(0.2, prim.lenX||3.0), lz = Math.max(0.2, prim.lenZ||3.0), h = Math.max(0.1, prim.h||3.0), t = Math.max(0.04, Math.min(lx*0.45, lz*0.45, prim.wallT||0.25));
      const shape = new THREE.Shape(); shape.moveTo(0,0); shape.lineTo(lx,0); shape.lineTo(lx,t); shape.lineTo(t,t); shape.lineTo(t,lz); shape.lineTo(0,lz); shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }); geo.rotateX(-Math.PI/2); geo.translate(-lx/2,-h/2,lz/2);
      const m = createArchMesh(geo, tone, isGhost); m.userData.primId = prim.id; group.add(m);
    } else if (prim.type === 'portal') {
      const span = Math.max(0.4, prim.w||4.0), h = Math.max(0.4, prim.h||3.6), d = Math.max(0.06, prim.d||0.28), sec = Math.max(0.04, prim.wallT||0.24);
      const frames = Math.max(1, Math.min(30, Math.round(prim.frames||2))), sp = Math.max(0.2, prim.spacing||2.4), totZ = (frames-1)*sp;
      for (let i = 0; i < frames; i++) {
        const zO = -totZ/2 + i*sp;
        [[-span/2+sec/2],[span/2-sec/2]].forEach(([cx]) => { const c = createArchMesh(new THREE.BoxGeometry(sec,h,d), tone, isGhost); c.position.set(cx,0,zO); c.userData.primId = prim.id; group.add(c); });
        const b = createArchMesh(new THREE.BoxGeometry(span,sec,d), tone, isGhost); b.position.set(0,h/2-sec/2,zO); b.userData.primId = prim.id; group.add(b);
      }
      if (frames > 1) [-span/2+sec/2, span/2-sec/2].forEach(lx => { const tie = createArchMesh(new THREE.BoxGeometry(sec*0.7,sec*0.7,totZ+d), tone, isGhost); tie.position.set(lx,h/2-sec/2,0); tie.userData.primId = prim.id; group.add(tie); });
    } else if (prim.type === 'spiral') {
      const r = Math.max(0.3, prim.radius||1.6), h = Math.max(0.5, prim.h||4.2), steps = Math.max(4, Math.min(120, Math.round(prim.steps||16))), turns = Math.max(0.25, prim.turns||1.0);
      const pole = createArchMesh(new THREE.CylinderGeometry(0.14,0.14,h,10), overrideTone||'ink', isGhost); pole.userData.primId = prim.id; group.add(pole);
      for (let i = 0; i < steps; i++) {
        const t = i/steps, ang = t*Math.PI*2*turns, y = -h/2 + t*h + 0.08;
        const tr = createArchMesh(new THREE.BoxGeometry(r,0.1,0.42), tone, isGhost);
        tr.position.set(Math.cos(ang)*r*0.5, y, Math.sin(ang)*r*0.5); tr.rotation.y = -ang; tr.userData.primId = prim.id; group.add(tr);
      }
    }

    group.position.set(prim.x, prim.y, prim.z);
    group.rotation.set(THREE.MathUtils.degToRad(prim.rx||0), THREE.MathUtils.degToRad(prim.ry||0), THREE.MathUtils.degToRad(prim.rz||0));
    return group;
  }

  // =========================================================================
  // 6. 接口图元 & SE(3) 对齐
  // =========================================================================
  function buildPortGlyph(port, isSelected = false, isPreview = false) {
    const g = new THREE.Group(); g.userData = { portId: port.id, isPort: true };
    const p = new THREE.Vector3(...port.pos), n = new THREE.Vector3(...port.normal).normalize(), u = new THREE.Vector3(...port.up).normalize();
    const ink = isPreview ? 0x666666 : 0x0D0D0D;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(isSelected ? 0.12 : 0.09, 10, 10), new THREE.MeshBasicMaterial({ color: isSelected ? 0xFFFFFF : ink })); dot.userData.portId = port.id; g.add(dot);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, isSelected ? 0.24 : 0.21, 20), new THREE.MeshBasicMaterial({ color: ink, side: THREE.DoubleSide })); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), n); ring.userData.portId = port.id; g.add(ring);
    const len = isSelected ? 0.85 : 0.65;
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0), n.clone().multiplyScalar(len)]), new THREE.LineBasicMaterial({ color: ink })));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 8), new THREE.MeshBasicMaterial({ color: ink })); cone.position.copy(n).multiplyScalar(len); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), n); cone.userData.portId = port.id; g.add(cone);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0), u.clone().multiplyScalar(0.42)]), new THREE.LineBasicMaterial({ color: 0x666666 })));
    g.position.copy(p); return g;
  }

  function computeSE3Alignment(tP, sP, extraRot = 0) {
    const pA = new THREE.Vector3(...tP.pos), nA = new THREE.Vector3(...tP.normal).normalize(), uA = new THREE.Vector3(...tP.up).normalize();
    const uAR = uA.clone().applyAxisAngle(nA, THREE.MathUtils.degToRad(extraRot)).normalize(), nT = nA.clone().negate();
    const xT = new THREE.Vector3().crossVectors(uAR, nT).normalize(), uT = new THREE.Vector3().crossVectors(nT, xT).normalize();
    const pB = new THREE.Vector3(...sP.pos), nB = new THREE.Vector3(...sP.normal).normalize(), uB = new THREE.Vector3(...sP.up).normalize();
    const xB = new THREE.Vector3().crossVectors(uB, nB).normalize(), uBO = new THREE.Vector3().crossVectors(nB, xB).normalize();
    const R = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().makeBasis(xT, uT, nT), new THREE.Matrix4().makeBasis(xB, uBO, nB).transpose());
    return { position: new THREE.Vector3().subVectors(pA, pB.clone().applyMatrix4(R)), quaternion: new THREE.Quaternion().setFromRotationMatrix(R) };
  }

  // =========================================================================
  // 7. 建筑竞赛体块预设、体块变形修改器与离散生成引擎
  // =========================================================================
  function mulberry32(seed) {
    let a = seed | 0;
    return function() { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function createDefaultModuleConfigs(presetType) {
    const map = {};
    state.library.forEach((mod, idx) => {
      let enabled = false;
      if (presetType === 'tower' || presetType === 'twisted') enabled = mod.layer === 'L1' || mod.code.includes('TOWER') || mod.code.includes('DECK');
      else if (presetType === 'corridor' || presetType === 'skybar') enabled = mod.layer === 'L2' || mod.code.includes('LINK') || mod.code.includes('BRIDGE');
      else enabled = (mod.layer === 'L3' || mod.layer === 'L2' || idx < 2);
      map[mod.id] = {
        enabled, weight: mod.layer === 'L3' ? 1.5 : 1.0,
        orientMode: (presetType === 'corridor' || presetType === 'skybar') ? 'align_axis' : 'random_90',
        extraRot: 0, scale: 1.0, toneOverride: 'auto', elastic: !!(mod.slice && (mod.slice.x || mod.slice.y || mod.slice.z))
      };
    });
    return map;
  }

  function createVolumeObject(shape, x, y, z, w, h, d, customName = null, extraOpts = {}) {
    const idx = state.volumes.length + 1;
    const base = {
      id: genId('vol'),
      name: customName || `形体${String(idx).padStart(2, '0')} · ${VOL_SHAPE_LABELS[shape] || '自定义'}`,
      shape,
      x: round3(x), y: round3(y), z: round3(z),
      rx: 0, ry: 0, rz: 0,
      w: round3(w), h: round3(h), d: round3(d),
      visible: true,
      // 新增体块变形编辑参数（均无上限）
      twistDeg: shape === 'twisted' ? 45 : 0,
      taper: shape === 'twisted' ? 0.65 : 1.0,
      shearX: shape === 'cantilever' ? 4.0 : 0,
      shearZ: 0,
      voidRatio: shape === 'courtyard' ? 0.5 : 0,
      // 离散参数
      algorithm: (shape === 'corridor' || shape === 'courtyard') ? 'perimeter' : 'wasp',
      maxCount: (shape === 'tower' || shape === 'twisted') ? 10 : 16,
      density: 0.78,
      gridStep: 3.0,
      centripetal: 0.3,
      verticality: (shape === 'tower' || shape === 'twisted') ? 0.8 : 0.2,
      collisionCheck: true,
      autoSupport: true,
      seed: 100 + idx * 41,
      moduleConfigs: createDefaultModuleConfigs(shape)
    };
    return Object.assign(base, extraOpts);
  }

  function syncVolumeModuleConfigs(vol) {
    state.library.forEach(mod => {
      if (!vol.moduleConfigs[mod.id]) {
        vol.moduleConfigs[mod.id] = { enabled: false, weight: 1.0, orientMode: 'random_90', extraRot: 0, scale: 1.0, toneOverride: 'auto', elastic: false };
      }
    });
  }

  // 根据形体变形参数（扭转/收分/错动/中庭挖空）构建可视化多段包络线框
  function buildVolumeWireframe(vol, isSelected) {
    const g = new THREE.Group();
    g.userData = { volId: vol.id, isVolume: true };
    if (!vol.visible || !state.showVolumes) { g.visible = false; return g; }

    const slices = (vol.twistDeg || vol.shearX || vol.shearZ || Math.abs((vol.taper||1) - 1) > 0.02 || vol.shape === 'stepped') ? 4 : 1;
    const sliceH = Math.max(0.2, vol.h / slices);

    for (let s = 0; s < slices; s++) {
      const t = slices === 1 ? 0.5 : s / (slices - 1);
      let sc = 1.0 + ((vol.taper || 1.0) - 1.0) * t;
      if (vol.shape === 'stepped') sc *= (1.0 - t * 0.42);
      sc = Math.max(0.15, sc);

      const sw = Math.max(0.3, vol.w * sc), sd = Math.max(0.3, vol.d * sc);
      const geo = vol.shape === 'cylinder' ? new THREE.CylinderGeometry(sw/2, sw/2, sliceH, 20) : new THREE.BoxGeometry(sw, sliceH, sd);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: isSelected ? 0x0D0D0D : 0x8C8C8C,
        transparent: true, opacity: isSelected ? 0.075 : 0.03, depthWrite: false, side: THREE.DoubleSide
      }));
      mesh.userData.volId = vol.id;
      const ly = -vol.h / 2 + sliceH * (s + 0.5);
      mesh.position.set((vol.shearX || 0) * (t - 0.5), ly, (vol.shearZ || 0) * (t - 0.5));
      mesh.rotation.y = THREE.MathUtils.degToRad((vol.twistDeg || 0) * t);

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 15),
        isSelected ? new THREE.LineBasicMaterial({ color: 0x0D0D0D }) : new THREE.LineDashedMaterial({ color: 0x666666, dashSize: 0.35, gapSize: 0.25 })
      );
      if (!isSelected) edges.computeLineDistances();
      mesh.add(edges);
      g.add(mesh);
    }

    // 若开启中庭挖空，绘制内部虚线天井框
    if ((vol.voidRatio || 0) > 0.05) {
      const vw = Math.max(0.4, vol.w * vol.voidRatio), vd = Math.max(0.4, vol.d * vol.voidRatio);
      const vGeo = new THREE.BoxGeometry(vw, vol.h + 0.2, vd);
      const vEdges = new THREE.LineSegments(new THREE.EdgesGeometry(vGeo, 15), new THREE.LineDashedMaterial({ color: 0x999999, dashSize: 0.2, gapSize: 0.2 }));
      vEdges.computeLineDistances();
      g.add(vEdges);
    }

    g.position.set(vol.x, vol.y, vol.z);
    g.rotation.set(THREE.MathUtils.degToRad(vol.rx||0), THREE.MathUtils.degToRad(vol.ry||0), THREE.MathUtils.degToRad(vol.rz||0));
    return g;
  }

  function pointInsideVolumeLocal(vol, lx, ly, lz) {
    const t = Math.max(0, Math.min(1, (ly + vol.h / 2) / Math.max(0.1, vol.h)));
    const sx = (vol.shearX || 0) * (t - 0.5), sz = (vol.shearZ || 0) * (t - 0.5);
    const twistRad = -THREE.MathUtils.degToRad((vol.twistDeg || 0) * t);
    const dx = lx - sx, dz = lz - sz;
    const rx = dx * Math.cos(twistRad) - dz * Math.sin(twistRad);
    const rz = dx * Math.sin(twistRad) + dz * Math.cos(twistRad);

    let sc = Math.max(0.15, 1.0 + ((vol.taper || 1.0) - 1.0) * t);
    if (vol.shape === 'stepped') sc *= (1.0 - t * 0.42);
    const hw = (vol.w / 2) * sc, hd = (vol.d / 2) * sc;

    // 中庭挖空排除
    if ((vol.voidRatio || 0) > 0.05) {
      if (Math.abs(rx) < hw * vol.voidRatio && Math.abs(rz) < hd * vol.voidRatio) return false;
    }
    if (vol.shape === 'cylinder') return Math.hypot(rx, rz) <= hw + 0.05;
    return Math.abs(rx) <= hw + 0.05 && Math.abs(rz) <= hd + 0.05;
  }

  let _instColorSeq = 1;
  function buildModuleInstanceGroup(mod, cfg) {
    const inst = new THREE.Group();
    const override = cfg.toneOverride && cfg.toneOverride !== 'auto' ? cfg.toneOverride : null;
    _colorContext = { active: true, seed: state.colorConfig.seed, layer: mod.layer || 'L3', instIdx: _instColorSeq++, partCounter: 1 };
    mod.primitives.forEach(pr => inst.add(buildPrimitiveGroup(pr, false, override)));
    inst.scale.setScalar(Math.max(0.1, cfg.scale || 1.0));
    return inst;
  }

  function computeModuleYaw(cfg, vol, lx, lz, rand) {
    let base = 0;
    if (cfg.orientMode === 'fixed_90') base = 90;
    else if (cfg.orientMode === 'fixed_180') base = 180;
    else if (cfg.orientMode === 'fixed_270') base = 270;
    else if (cfg.orientMode === 'random_90') base = Math.floor(rand() * 4) * 90;
    else if (cfg.orientMode === 'radial_out') base = THREE.MathUtils.radToDeg(Math.atan2(lx, lz));
    else if (cfg.orientMode === 'align_axis') base = vol.w >= vol.d ? 0 : 90;
    return base + (cfg.extraRot || 0);
  }

  function generateVolumeDiscrete(vol) {
    syncVolumeModuleConfigs(vol);
    const activeEntries = state.library.map(mod => ({ mod, cfg: vol.moduleConfigs[mod.id] })).filter(e => e.cfg && e.cfg.enabled && e.mod.primitives.length > 0);
    if (!activeEntries.length) return [];

    const rand = mulberry32(vol.seed || 101);
    const step = Math.max(0.5, vol.gridStep || 3.0);
    const volQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(vol.rx||0), THREE.MathUtils.degToRad(vol.ry||0), THREE.MathUtils.degToRad(vol.rz||0)));
    const volPos = new THREE.Vector3(vol.x, vol.y, vol.z);

    // 防止超大无上限尺寸导致浏览器卡死：自适应采样步长
    const spanX = Math.max(vol.w, vol.w * (vol.taper || 1)) + Math.abs(vol.shearX || 0);
    const spanZ = Math.max(vol.d, vol.d * (vol.taper || 1)) + Math.abs(vol.shearZ || 0);
    let nx = Math.max(1, Math.floor(spanX / step));
    let ny = Math.max(1, Math.floor(vol.h / step));
    let nz = Math.max(1, Math.floor(spanZ / step));
    const totalCells = nx * ny * nz;
    if (totalCells > 2400) {
      const f = Math.cbrt(2400 / totalCells);
      nx = Math.max(1, Math.floor(nx * f)); ny = Math.max(1, Math.floor(ny * f)); nz = Math.max(1, Math.floor(nz * f));
    }

    const candidates = [];
    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let iz = 0; iz < nz; iz++) {
          const lx = -spanX / 2 + (ix + 0.5) * (spanX / nx);
          const ly = -vol.h / 2 + iy * (vol.h / ny);
          const lz = -spanZ / 2 + (iz + 0.5) * (spanZ / nz);
          if (!pointInsideVolumeLocal(vol, lx, ly, lz)) continue;
          const isEdge = (ix === 0 || ix === nx - 1 || iz === 0 || iz === nz - 1);
          if (vol.algorithm === 'perimeter' && !isEdge && nx > 2 && nz > 2) continue;

          const radialNorm = Math.hypot(lx / Math.max(1, spanX / 2), lz / Math.max(1, spanZ / 2));
          const heightNorm = (ly + vol.h / 2) / Math.max(1, vol.h);
          const score = (vol.centripetal || 0) * (1 - radialNorm) + (vol.verticality || 0) * heightNorm + (rand() - 0.5) * 0.4;
          candidates.push({ lx, ly, lz, score });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const desired = Math.min(400, Math.max(1, Math.round(vol.maxCount || 14)));
    const targetCount = Math.min(desired, Math.max(1, Math.round(candidates.length * Math.max(0.05, Math.min(1, vol.density || 0.75)))));
    const totalW = activeEntries.reduce((s, e) => s + Math.max(0.05, e.cfg.weight || 1), 0);
    const pick = () => { let r = rand() * totalW; for (const e of activeEntries) { r -= Math.max(0.05, e.cfg.weight || 1); if (r <= 0) return e; } return activeEntries[0]; };

    const placed = [], occ = [];
    for (let i = 0; i < candidates.length && placed.length < targetCount; i++) {
      const c = candidates[i];
      const worldPt = new THREE.Vector3(c.lx, c.ly, c.lz).applyQuaternion(volQuat).add(volPos);
      if (worldPt.y < 0) worldPt.y = 0;
      if (vol.collisionCheck && occ.some(p => p.distanceTo(worldPt) < step * 0.62)) continue;

      const { mod, cfg } = pick();
      const inst = buildModuleInstanceGroup(mod, cfg);
      const yaw = computeModuleYaw(cfg, vol, c.lx, c.lz, rand);
      const t = Math.max(0, Math.min(1, (c.ly + vol.h / 2) / Math.max(0.1, vol.h)));
      const twistY = (vol.twistDeg || 0) * t;
      const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, THREE.MathUtils.degToRad(yaw + twistY), 0));
      inst.position.copy(worldPt);
      inst.quaternion.copy(volQuat).multiply(lq);

      const box = new THREE.Box3().setFromObject(inst);
      const center = box.getCenter(new THREE.Vector3());
      const sz = box.getSize(new THREE.Vector3());

      placed.push({
        id: genId('inst'), volId: vol.id, layer: mod.layer || 'L3', modCode: mod.code,
        group: inst, baseY: worldPt.y, center, radius: Math.max(1.5, sz.length() * 0.5)
      });
      occ.push(worldPt.clone());

      if (vol.autoSupport && worldPt.y > 2.2 && rand() < 0.35) {
        const colH = worldPt.y;
        const col = buildPrimitiveGroup({ id: genId('sup'), type: 'truss', x: 0, y: colH/2, z: 0, rx:0, ry:0, rz:0, w:0.7, h:colH, d:0.7, bays: Math.max(1, Math.round(colH/2.5)), memberRadius: 0.045, tone: 'ink' }, false);
        col.position.set(worldPt.x, 0, worldPt.z);
        placed.push({
          id: genId('inst'), volId: vol.id, layer: 'L1', modCode: 'AUTO_SUPPORT',
          group: col, baseY: 0, center: new THREE.Vector3(worldPt.x, colH/2, worldPt.z), radius: Math.max(1.2, colH * 0.52)
        });
      }
    }
    return placed;
  }

  // =========================================================================
  // 8. 双图论拓扑校验：全模块连通检测 + 交通模块联通检测 + 自动缝合架桥
  // =========================================================================
  function runTopologyChecks() {
    const items = state.generatedInstances;
    const n = items.length;
    if (n === 0) {
      state.topoReport = { allConnected: true, components: 0, isolatedIds: new Set(), allRatio: 0, circConnected: true, circTotal: 0, deadCircIds: new Set(), circRatio: 0 };
      renderTopoUI();
      renderTopoHighlights();
      return;
    }

    // 邻接判断：两个模块包围球/中心距离 <= r1 + r2 + 容差
    const tol = 2.0;
    const adj = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dist = items[i].center.distanceTo(items[j].center);
        if (dist <= items[i].radius + items[j].radius + tol) {
          adj[i].push(j); adj[j].push(i);
        }
      }
    }

    // 1. 全模块连通分量 BFS
    const visited = new Array(n).fill(false);
    const comps = [];
    for (let i = 0; i < n; i++) {
      if (visited[i]) continue;
      const comp = [], q = [i]; visited[i] = true;
      while (q.length) {
        const u = q.shift(); comp.push(u);
        for (const v of adj[u]) if (!visited[v]) { visited[v] = true; q.push(v); }
      }
      comps.push(comp);
    }
    comps.sort((a, b) => b.length - a.length);
    const mainComp = comps[0] || [];
    const isolatedIds = new Set();
    for (let k = 1; k < comps.length; k++) comps[k].forEach(idx => isolatedIds.add(items[idx].id));

    // 2. 交通模块联通性检测（Layer II 连廊 + Layer I 垂直交通塔核）
    const circIndices = [];
    items.forEach((it, idx) => { if (it.layer === 'L2' || it.layer === 'L1') circIndices.push(idx); });
    const circSet = new Set(circIndices);
    const deadCircIds = new Set();
    let circConnected = true;
    let circRatio = 100;

    if (circIndices.length > 0) {
      // 从贴近地面的交通/塔架节点出发 BFS（若都悬空则取最低节点为源）
      let seeds = circIndices.filter(idx => items[idx].baseY <= 1.8);
      if (seeds.length === 0) {
        seeds = [circIndices.reduce((best, idx) => items[idx].baseY < items[best].baseY ? idx : best, circIndices[0])];
      }
      const cVis = new Set(seeds);
      const q = [...seeds];
      while (q.length) {
        const u = q.shift();
        for (const v of adj[u]) {
          if (circSet.has(v) && !cVis.has(v)) { cVis.add(v); q.push(v); }
        }
      }
      circIndices.forEach(idx => { if (!cVis.has(idx)) deadCircIds.add(items[idx].id); });
      circConnected = deadCircIds.size === 0;
      circRatio = Math.round((cVis.size / circIndices.length) * 100);
    }

    state.topoReport = {
      allConnected: comps.length <= 1,
      components: comps.length,
      isolatedIds,
      allRatio: Math.round((mainComp.length / n) * 100),
      circConnected,
      circTotal: circIndices.length,
      deadCircIds,
      circRatio
    };
    renderTopoUI();
    renderTopoHighlights();
  }

  function renderTopoUI() {
    const r = state.topoReport;
    const allBox = document.getElementById('topo-all-box');
    const allSt = document.getElementById('topo-all-status');
    const allDt = document.getElementById('topo-all-detail');
    if (state.generatedInstances.length === 0) {
      allSt.textContent = '—'; allDt.textContent = '暂无生成模块'; allBox.classList.remove('hatch-warn');
    } else if (r.allConnected) {
      allSt.textContent = '✓ 全部相连'; allDt.textContent = `1 个完整连通体 · 连通率 100%`; allBox.classList.remove('hatch-warn');
    } else {
      allSt.textContent = `⚠ ${r.isolatedIds.size} 处孤立`;
      allDt.textContent = `共 ${r.components} 个独立区块 · 主体连通率 ${r.allRatio}%`;
      allBox.classList.add('hatch-warn');
    }

    const cBox = document.getElementById('topo-circ-box');
    const cSt = document.getElementById('topo-circ-status');
    const cDt = document.getElementById('topo-circ-detail');
    if (r.circTotal === 0) {
      cSt.textContent = '无交通件'; cDt.textContent = '当前未包含一层/二层交通模块'; cBox.classList.remove('hatch-warn');
    } else if (r.circConnected) {
      cSt.textContent = '✓ 全部贯通'; cDt.textContent = `${r.circTotal} 个交通节点全部可达 (100%)`; cBox.classList.remove('hatch-warn');
    } else {
      cSt.textContent = `⚠ ${r.deadCircIds.size} 段未通`;
      cDt.textContent = `交通贯通率 ${r.circRatio}% · 存在断头或悬空交通段`;
      cBox.classList.add('hatch-warn');
    }
  }

  function renderTopoHighlights() {
    while (topoHighlightGroup.children.length) topoHighlightGroup.remove(topoHighlightGroup.children[0]);
    if (state.highlightMode === 'none') return;
    const targetSet = state.highlightMode === 'isolated' ? state.topoReport.isolatedIds : state.topoReport.deadCircIds;
    state.generatedInstances.forEach(item => {
      if (!targetSet.has(item.id)) return;
      const box = new THREE.Box3().setFromObject(item.group);
      const helper = new THREE.Box3Helper(box, 0x0D0D0D);
      topoHighlightGroup.add(helper);
      // 顶部醒目竖向警示标线
      const top = new THREE.Vector3(item.center.x, box.max.y, item.center.z);
      const flag = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([top, top.clone().add(new THREE.Vector3(0, 3.5, 0))]),
        new THREE.LineDashedMaterial({ color: 0x0D0D0D, dashSize: 0.25, gapSize: 0.15 })
      );
      flag.computeLineDistances();
      topoHighlightGroup.add(flag);
    });
  }

  // 自动缝合孤立模块 / 自动架桥贯通交通
  function autoStitchGraph(onlyCirculation = false) {
    const items = state.generatedInstances;
    if (items.length < 2) return showToast('模块数量不足，无需缝合');

    const targetIds = onlyCirculation ? state.topoReport.deadCircIds : state.topoReport.isolatedIds;
    if (targetIds.size === 0) return showToast(onlyCirculation ? '所有交通模块已全部贯通！' : '所有模块已全部相连！');

    const connectedPool = items.filter(it => !targetIds.has(it.id) && (!onlyCirculation || it.layer === 'L1' || it.layer === 'L2'));
    const disconnectedPool = items.filter(it => targetIds.has(it.id));
    if (!connectedPool.length) return showToast('未找到可接入的主干模块');

    let added = 0;
    disconnectedPool.forEach(iso => {
      // 找最近的主干节点
      let nearest = connectedPool[0], minDist = Infinity;
      connectedPool.forEach(c => { const d = iso.center.distanceTo(c.center); if (d < minDist) { minDist = d; nearest = c; } });

      const p1 = iso.center.clone(), p2 = nearest.center.clone();
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      const dir = p2.clone().sub(p1);
      const len = Math.max(0.8, dir.length());

      // 生成纯黑建筑连廊 / 钢构斜桥将其缝合
      const bridgeGrp = new THREE.Group();
      const deck = createArchMesh(new THREE.BoxGeometry(1.4, 0.32, len), 'ink', false);
      const railL = createArchMesh(new THREE.BoxGeometry(0.08, 0.85, len), 'white', false); railL.position.set(-0.66, 0.52, 0);
      const railR = createArchMesh(new THREE.BoxGeometry(0.08, 0.85, len), 'white', false); railR.position.set(0.66, 0.52, 0);
      bridgeGrp.add(deck, railL, railR);
      bridgeGrp.position.copy(mid);
      bridgeGrp.lookAt(p2);

      generatedGroup.add(bridgeGrp);
      const newItem = {
        id: genId('stitch'), volId: iso.volId, layer: 'L2', modCode: 'AUTO_BRIDGE',
        group: bridgeGrp, baseY: mid.y, center: mid.clone(), radius: len * 0.55
      };
      state.generatedInstances.push(newItem);
      connectedPool.push(iso, newItem);
      added++;
    });

    state.highlightMode = 'none';
    renderer.shadowMap.needsUpdate = true; applyExplodeTransform();
    updateComposeStats();
    runTopologyChecks();
    showToast(`已自动架设 ${added} 条黑色连廊完成拓扑缝合！`);
  }

  // =========================================================================
  // 9. 多形体快捷链接（直线连廊 / 折线天桥 / 蔓延扩散有机链接）
  // =========================================================================
  function linkTwoVolumes(volA, volB, style, level) {
    if (!volA || !volB || volA.id === volB.id) return showToast('请选择两个不同的建筑形体');
    const getY = (v) => level === 'ground' ? 1.8 : level === 'top' ? Math.max(2.5, v.y + v.h / 2 - 1.5) : Math.max(2.2, v.y);
    const yA = getY(volA), yB = getY(volB), yMid = (yA + yB) / 2;

    if (style === 'corridor') {
      const dx = volB.x - volA.x, dz = volB.z - volA.z;
      const dist = Math.max(3.5, Math.hypot(dx, dz));
      const yawDeg = -THREE.MathUtils.radToDeg(Math.atan2(dz, dx));
      const v = createVolumeObject('corridor', (volA.x + volB.x)/2, yMid, (volA.z + volB.z)/2, dist, 3.6, 3.6, `连廊 · ${volA.name.slice(0,4)}↔${volB.name.slice(0,4)}`, {
        ry: round3(yawDeg), gridStep: 3.0, maxCount: Math.max(2, Math.round(dist / 2.8)), density: 0.95
      });
      state.volumes.push(v);
      selectVolume(v.id);
      regenerateSingleVolume(v.id);
      showToast('已生成直线高架连廊形体');
    } else if (style === 'zigzag') {
      const cornerX = volB.x, cornerZ = volA.z;
      const w1 = Math.max(3.5, Math.abs(cornerX - volA.x));
      const d2 = Math.max(3.5, Math.abs(volB.z - cornerZ));
      const v1 = createVolumeObject('corridor', (volA.x + cornerX)/2, yMid, cornerZ, w1, 3.6, 3.6, `折线连廊A · 水平段`, { maxCount: Math.max(2, Math.round(w1 / 2.8)), density: 0.95 });
      const v2 = createVolumeObject('corridor', cornerX, yMid, (cornerZ + volB.z)/2, 3.6, 3.6, d2, `折线连廊B · 垂直段`, { maxCount: Math.max(2, Math.round(d2 / 2.8)), density: 0.95 });
      state.volumes.push(v1, v2);
      selectVolume(v1.id);
      regenerateAllVolumes();
      showToast('已生成折线空中天桥双段形体');
    } else if (style === 'sprawl') {
      // 蔓延扩散式有机链接：沿主轴起伏蔓延 + 两侧有机扩散分支
      const dx = volB.x - volA.x, dz = volB.z - volA.z;
      const dist = Math.max(4, Math.hypot(dx, dz));
      const steps = Math.max(3, Math.min(7, Math.round(dist / 4.2)));
      const perpX = -dz / dist, perpZ = dx / dist;

      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const wave = Math.sin(t * Math.PI * 2) * 2.2;
        const cx = volA.x + dx * t + perpX * wave;
        const cz = volA.z + dz * t + perpZ * wave;
        const cy = Math.max(2.0, yMid * (1 - Math.abs(t - 0.5) * 0.5));
        const spVol = createVolumeObject('stepped', cx, cy, cz, 5.5 + (i % 2) * 2, cy * 1.6, 5.5, `蔓延扩散节点 #${i}`, {
          gridStep: 2.5, maxCount: 6, density: 0.85, centripetal: -0.4, verticality: -0.3
        });
        state.volumes.push(spVol);

        // 侧向蔓延触须分支
        if (i % 2 === 1) {
          const sign = i % 4 === 1 ? 1 : -1;
          const bx = cx + perpX * sign * 5.2, bz = cz + perpZ * sign * 5.2;
          const brVol = createVolumeObject('box', bx, 2.2, bz, 5.0, 4.4, 4.5, `扩散触须 #${i}`, {
            gridStep: 2.5, maxCount: 4, density: 0.8, centripetal: -0.6, verticality: -0.5
          });
          state.volumes.push(brVol);
        }
      }
      regenerateAllVolumes();
      rebuildComposeVolumes();
      showToast('已生成蔓延扩散式有机链接群落！');
    }
  }

  // =========================================================================
  // 10. 建筑竞赛多形体总图预设 (6套)
  // =========================================================================
  function loadCompetitionPreset(key) {
    state.volumes = [];
    if (key === 'century_square') {
      state.projectTitle = state.lang === 'en' ? 'CENTURY SQUARE // URBAN AGGREGATION' : '世纪广场 · 离散空中聚落';
      state.siteName = state.lang === 'en' ? 'CENTURY SQUARE CORE' : '世纪广场核心区';
      state.drawingCode = 'C15';
      state.cityBlocks = createCityBlockPreset('century');
      buildCityContext();
      // 3 座细钢构桁架主塔 + 连续高架黑色折线/弧形连廊网络 + 2 组核心格栅展亭与工坊框架
      const v1 = createVolumeObject('tower', -11, 11.5, -8, 4.8, 23, 4.8, '西侧桁架主塔', {
        params: { maxCount: 14, fillDensity: 0.92, step: 2.8, verticalBias: 1.0, seed: 151 }
      });
      const v2 = createVolumeObject('tower', 12, 10, -7, 4.8, 20, 4.8, '东侧观景塔架', {
        params: { maxCount: 12, fillDensity: 0.92, step: 2.8, verticalBias: 1.0, seed: 152 }
      });
      const v3 = createVolumeObject('tower', 1, 8.5, -13, 4.5, 17, 4.5, '北侧垂直交通核', {
        params: { maxCount: 10, fillDensity: 0.90, step: 2.8, verticalBias: 1.0, seed: 156 }
      });
      const v4 = createVolumeObject('skybar', 0.5, 9.2, -7.5, 25, 3.4, 3.8, '高空主干连廊天桥', {
        params: { maxCount: 10, fillDensity: 0.88, step: 2.4, seed: 153 }
      });
      const v5 = createVolumeObject('box', -2.5, 3.8, 2.5, 11.5, 7.6, 8.5, '中央密肋格栅展亭', {
        params: { maxCount: 14, fillDensity: 0.84, step: 2.7, seed: 154 }
      });
      const v6 = createVolumeObject('box', 8.5, 3.2, 4.0, 7.5, 6.4, 7.5, '东侧开放式工坊框', {
        params: { maxCount: 10, fillDensity: 0.80, step: 2.7, seed: 157 }
      });
      const v7 = createVolumeObject('corridor', 4.5, 3.4, 8.2, 17, 3.4, 3.8, '南侧入口坡道连桥', {
        ry: -22, params: { maxCount: 10, fillDensity: 0.88, step: 2.4, seed: 155 }
      });
      const v8 = createVolumeObject('corridor', -8.5, 5.8, -1.5, 14, 3.4, 3.6, '西翼折线空中步道', {
        ry: 68, params: { maxCount: 10, fillDensity: 0.88, step: 2.4, seed: 158 }
      });
      state.volumes.push(v1, v2, v3, v4, v5, v6, v7, v8);
      syncBoardHeaderInputs();
      showToast(state.lang === 'en' ? 'Loaded showcase: CENTURY SQUARE (C15)' : '已载入展示项目：世纪广场 · 离散空中聚落 (C15)');
    } else if (key === 'big_twins') {
      // BIG 前海棱镜双塔 + 空中连桥
      const t1 = createVolumeObject('twisted', -8, 10, 0, 7, 20, 7, '棱镜西塔 (斜倾收分)', { taper: 0.62, shearX: 2.5, twistDeg: 15, maxCount: 16, gridStep: 3.0 });
      const t2 = createVolumeObject('twisted', 8, 8.5, 2, 7, 17, 7, '棱镜东塔 (斜倾收分)', { taper: 0.68, shearX: -2.5, twistDeg: -15, maxCount: 14, gridStep: 3.0 });
      const br = createVolumeObject('corridor', 0, 9.5, 1, 16, 3.6, 4.0, '高空生态连桥', { maxCount: 8, density: 0.95, gridStep: 2.8 });
      state.volumes.push(t1, t2, br);
    } else if (key === 'waf_terrace') {
      // WAF 2026 年度建筑 Prestige University：阶梯井退台广场
      const base = createVolumeObject('stepped', 0, 5, 0, 22, 10, 18, '阶梯梯田主体', { voidRatio: 0.35, maxCount: 28, density: 0.85, gridStep: 3.2, verticality: -0.4 });
      const plaza = createVolumeObject('corridor', 0, 1.8, 11, 16, 3.6, 4.5, '入口台阶连廊', { maxCount: 6, density: 0.9 });
      state.volumes.push(base, plaza);
    } else if (key === 'sanaa_stack') {
      // SANAA / OMA New Museum 错位悬挑叠盒
      const b1 = createVolumeObject('box', 0, 3, 0, 11, 6, 9, '底层主展厅盒', { maxCount: 12, gridStep: 3.0 });
      const b2 = createVolumeObject('cantilever', 2.5, 9, -1.5, 10, 6, 8, '中层错位悬挑盒', { shearX: 2.0, maxCount: 10, gridStep: 3.0 });
      const b3 = createVolumeObject('cantilever', -2.0, 15, 1.0, 8, 6, 7, '顶层观景叠盒', { shearX: -1.5, maxCount: 8, gridStep: 3.0 });
      state.volumes.push(b1, b2, b3);
    } else if (key === 'courtyard_urban') {
      // 立体中庭合院聚落
      const ring = createVolumeObject('courtyard', 0, 5, 0, 20, 10, 20, '立体合院主环', { voidRatio: 0.52, maxCount: 28, density: 0.9, gridStep: 3.2 });
      const core = createVolumeObject('tower', 0, 7, 0, 5, 14, 5, '中庭垂直交通核', { maxCount: 8, gridStep: 3.0 });
      const link = createVolumeObject('corridor', 0, 5.5, 5, 4, 3.6, 10, '跨院空中连廊', { maxCount: 5, density: 0.95 });
      state.volumes.push(ring, core, link);
    } else if (key === 'mvrdv_village') {
      // MVRDV 垂直山丘村落 + 蔓延扩散
      const v1 = createVolumeObject('stepped', -6, 6, -3, 12, 12, 11, '西侧山丘村落', { maxCount: 18, gridStep: 3.0 });
      const v2 = createVolumeObject('stepped', 8, 4.5, 4, 10, 9, 10, '东侧阶梯聚落', { maxCount: 14, gridStep: 3.0 });
      state.volumes.push(v1, v2);
      linkTwoVolumes(v1, v2, 'sprawl', 'mid');
    } else if (key === 'oma_skybar') {
      // OMA 双核架空巨构横梁
      const c1 = createVolumeObject('tower', -9, 7, 0, 5.5, 14, 5.5, '西侧垂直核心筒', { maxCount: 10, gridStep: 3.0 });
      const c2 = createVolumeObject('tower', 9, 7, 0, 5.5, 14, 5.5, '东侧垂直核心筒', { maxCount: 10, gridStep: 3.0 });
      const bar = createVolumeObject('skybar', 0, 12, 0, 24, 5, 6.5, '高空大跨悬浮巨构', { maxCount: 18, density: 0.9, gridStep: 3.0 });
      state.volumes.push(c1, c2, bar);
    }

    state.selectedVolumeId = state.volumes[0] ? state.volumes[0].id : null;
    state.highlightMode = 'none';
    regenerateAllVolumes();
    rebuildComposeVolumes();
    showToast('已载入建筑竞赛体块预设！');
  }

  function regenerateAllVolumes() {
    while (generatedGroup.children.length) generatedGroup.remove(generatedGroup.children[0]);
    state.generatedInstances = [];
    _instColorSeq = 1;
    state.volumes.forEach(vol => {
      generateVolumeDiscrete(vol).forEach(item => { generatedGroup.add(item.group); state.generatedInstances.push(item); });
    });
    buildSceneryLayer();
    renderer.shadowMap.needsUpdate = true; applyExplodeTransform();
    updateComposeStats();
    runTopologyChecks();
    updateBoardMetricsAndGrammar();
    scheduleBoardViewsRefresh();
  }

  function regenerateSingleVolume(volId) {
    state.generatedInstances = state.generatedInstances.filter(it => {
      if (it.volId === volId) { generatedGroup.remove(it.group); return false; }
      return true;
    });
    const vol = state.volumes.find(v => v.id === volId);
    if (vol) generateVolumeDiscrete(vol).forEach(item => { generatedGroup.add(item.group); state.generatedInstances.push(item); });
    buildSceneryLayer();
    renderer.shadowMap.needsUpdate = true; applyExplodeTransform();
    updateComposeStats();
    runTopologyChecks();
    updateBoardMetricsAndGrammar();
    scheduleBoardViewsRefresh();
  }

  function applyExplodeTransform() { requestRender(2);
    while (explodeLinesGroup.children.length) explodeLinesGroup.remove(explodeLinesGroup.children[0]);
    const r = state.explodeRatio, maxLift = 14.0;
    state.generatedInstances.forEach(it => {
      const vis = state.layerVisibility[it.layer] !== false;
      it.group.visible = vis;
      const offY = r * maxLift * ((LAYER_EXPLODE_WEIGHT[it.layer] || 1.0) * 0.45);
      it.group.position.y = it.baseY + offY;
      if (vis && r > 0.03 && offY > 0.3) {
        const x = it.group.position.x, z = it.group.position.z;
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, it.baseY, z), new THREE.Vector3(x, it.baseY + offY, z)]), new THREE.LineDashedMaterial({ color: 0xAAAAAA, dashSize: 0.25, gapSize: 0.25 }));
        l.computeLineDistances(); explodeLinesGroup.add(l);
      }
    });
    cityContextGroup.visible = state.showCity && state.layerVisibility.L5; renderer.shadowMap.needsUpdate = true;
    sceneryGroup.visible = state.showScenery && state.layerVisibility.L4;
    sceneryGroup.position.y = -3.5 * r;
    cityContextGroup.position.y = -5.5 * r;
    if (state.highlightMode !== 'none') renderTopoHighlights();
    scheduleBoardViewsRefresh();
  }

  // =========================================================================
  // 11. 场景刷新与 UI 渲染
  // =========================================================================
  let hoverPortPreview = null;

  function rebuildForgeScene() { requestRender(2);
    while (primitivesGroup.children.length) primitivesGroup.remove(primitivesGroup.children[0]);
    while (portsGroup.children.length) portsGroup.remove(portsGroup.children[0]);
    while (helpersGroup.children.length) helpersGroup.remove(helpersGroup.children[0]);
    state.primitives.forEach(p => {
      const grp = buildPrimitiveGroup(p, false); primitivesGroup.add(grp);
      if (!p.hidden && state.selectedType === 'primitive' && state.selectedId === p.id) helpersGroup.add(new THREE.Box3Helper(new THREE.Box3().setFromObject(grp), 0x0D0D0D));
    });
    state.ports.forEach(pt => portsGroup.add(buildPortGlyph(pt, state.selectedType === 'port' && state.selectedId === pt.id, false)));
    rebuildSnapPreview(); rebuildGizmo();
    document.getElementById('stat-parts').textContent = state.primitives.length;
    document.getElementById('stat-ports').textContent = state.ports.length;
    renderOutliner(); renderForgeInspector(); renderModulePortsSummary();
    if (state.workspace === 'forge') document.getElementById('editing-module-badge').textContent = `模块工坊 · ${state.moduleMeta.name}`;
  }

  function rebuildComposeVolumes() { requestRender(2);
    while (volumesGroup.children.length) volumesGroup.remove(volumesGroup.children[0]);
    cityContextGroup.visible = state.showCity;
    state.volumes.forEach(v => volumesGroup.add(buildVolumeWireframe(v, v.id === state.selectedVolumeId)));
    rebuildGizmo(); updateComposeStats(); renderVolumeList(); renderLinkSelectors(); renderComposeInspector();
    if (state.workspace === 'compose') document.getElementById('editing-module-badge').textContent = `空间组合 · ${state.volumes.length} 个建筑形体`;
  }

  function updateComposeStats() {
    document.getElementById('stat-vols').textContent = state.volumes.length;
    document.getElementById('stat-gen').textContent = state.generatedInstances.length;
  }

  function renderLinkSelectors() {
    const sA = document.getElementById('link-vol-a'), sB = document.getElementById('link-vol-b');
    const prevA = sA.value, prevB = sB.value;
    const opts = state.volumes.map(v => `<option value="${v.id}">${escapeHtml(v.name)}</option>`).join('');
    sA.innerHTML = opts || '<option value="">无形体</option>';
    sB.innerHTML = opts || '<option value="">无形体</option>';
    if (state.volumes.some(v => v.id === prevA)) sA.value = prevA;
    if (state.volumes.some(v => v.id === prevB)) sB.value = prevB;
    else if (state.volumes.length >= 2) sB.value = state.volumes[1].id;
  }

  function renderVolumeList() {
    const el = document.getElementById('volume-list');
    if (!state.volumes.length) { el.innerHTML = '<div class="text-[10px] text-[#8C8C8C] py-3 text-center">暂无形体</div>'; return; }
    el.innerHTML = state.volumes.map(v => {
      const isSel = v.id === state.selectedVolumeId;
      return `<div class="p-1.5 border cursor-pointer ${isSel ? 'border-[#0D0D0D] bg-[#0D0D0D] text-white' : 'border-[#DCDCDC] hover:border-[#0D0D0D] bg-white'}" data-vol-item="${v.id}">
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="font-semibold truncate">${escapeHtml(v.name)}</span>
          <span class="shrink-0 ${isSel ? 'text-[#DCDCDC]' : 'text-[#8C8C8C]'}">${v.w.toFixed(0)}×${v.h.toFixed(0)}×${v.d.toFixed(0)}</span>
        </div>
      </div>`;
    }).join('');
    el.querySelectorAll('[data-vol-item]').forEach(n => n.addEventListener('click', () => selectVolume(n.dataset.volItem)));
  }

  // 无上限数值行组件（number 输入框不设 max，输入超范围自动扩展滑块上限）
  function numRow(label, field, value, min, sliderMax, step, attr = 'data-pfield') {
    const effMax = Math.max(sliderMax, Number(value) || sliderMax);
    return `<div class="space-y-0.5">
      <div class="flex items-center justify-between">
        <span class="text-[10px] text-[#555555]">${label}</span>
        <input type="number" ${attr}="${field}" value="${value}" step="${step}" class="swiss-input w-20 text-right font-mono-tech py-0">
      </div>
      <input type="range" ${attr}="${field}" value="${value}" min="${min}" max="${effMax}" step="${step}">
    </div>`;
  }

  function renderComposeInspector() {
    const box = document.getElementById('compose-inspector');
    const el = box;
    const titleEl = document.getElementById('right-compose-title');
    if (state.composeMode === 'city') {
      if (titleEl) titleEl.textContent = '街区建筑体块与立面细部编辑';
      const blk = state.cityBlocks.find(b => b.id === state.selectedCityId);
      if (!blk) {
        el.innerHTML = `<div class="py-6 text-center text-[#8C8C8C] border border-dashed border-[#DCDCDC] p-4 space-y-2">
          <div class="text-[11px] font-semibold text-[#333333]">街区自由设计模式</div>
          <div class="text-[11px] leading-relaxed">在 3D 视口中点击任意周边街区楼体，即可用坐标轴自由拖拽移动/旋转/缩放，或定制立面网格与屋顶细节。</div>
          <button id="ci-add-blk" class="swiss-btn-ink swiss-btn px-3 py-1 text-[10px]">＋ 新增一栋街区建筑</button>
        </div>
        <div class="space-y-1">
          <div class="text-[10px] font-semibold text-[#555555]">当前街区楼体 (${state.cityBlocks.length} 栋)</div>
          ${state.cityBlocks.map(b => `<div class="flex items-center justify-between px-2 py-1 border border-[#DCDCDC] text-[10px] cursor-pointer hover:border-[#0D0D0D]" data-pick-city="${b.id}"><span>${escapeHtml(b.name)}</span><span class="font-mono-tech text-[#8C8C8C]">${Math.round(b.w)}×${Math.round(b.h)}×${Math.round(b.d)}</span></div>`).join('')}
        </div>`;
        var _elCiAdd = el.querySelector('#ci-add-blk'); if (_elCiAdd) _elCiAdd.addEventListener('click', addNewCityBlock);
        el.querySelectorAll('[data-pick-city]').forEach(n => n.addEventListener('click', () => { state.selectedCityId = n.dataset.pickCity; buildCityContext(); rebuildGizmo(); renderComposeInspector(); }));
        return;
      }
      el.innerHTML = `
        <div class="space-y-2 pb-3 border-b border-[#DCDCDC]">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold">选中街区楼体 (无上限)</span>
            <button id="ci-exit-city" class="text-[10px] underline text-[#555555]">返回形体编辑</button>
          </div>
          <input id="cb-name" type="text" value="${escapeHtml(blk.name)}" class="swiss-input w-full font-semibold">
          <div class="grid grid-cols-3 gap-1">
            <button id="cb-copy" class="swiss-btn py-1 text-[10px]">复制楼体</button>
            <button id="cb-rot90" class="swiss-btn py-1 text-[10px]">转90°</button>
            <button id="cb-del" class="swiss-btn py-1 text-[10px]">删除楼体</button>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            <div><span class="text-[9px] text-[#8C8C8C]">宽 W(米)</span><input data-cb="w" type="number" step="1" min="1" value="${blk.w}" class="swiss-input w-full font-mono-tech"></div>
            <div><span class="text-[9px] text-[#8C8C8C]">高 H(米)</span><input data-cb="h" type="number" step="1" min="1" value="${blk.h}" class="swiss-input w-full font-mono-tech"></div>
            <div><span class="text-[9px] text-[#8C8C8C]">深 D(米)</span><input data-cb="d" type="number" step="1" min="1" value="${blk.d}" class="swiss-input w-full font-mono-tech"></div>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            <div><span class="text-[9px] text-[#C0392B]">X</span><input data-cb="x" type="number" step="1" value="${round3(blk.x)}" class="swiss-input w-full font-mono-tech"></div>
            <div><span class="text-[9px] text-[#2980B9]">Z</span><input data-cb="z" type="number" step="1" value="${round3(blk.z)}" class="swiss-input w-full font-mono-tech"></div>
            <div><span class="text-[9px] text-[#555555]">旋转°</span><input data-cb="ry" type="number" step="5" value="${round3(blk.ry||0)}" class="swiss-input w-full font-mono-tech"></div>
          </div>
        </div>
        <div class="space-y-2 pb-3 border-b border-[#DCDCDC]">
          <div class="text-[11px] font-bold">立面建筑细部设计</div>
          <div>
            <label class="text-[10px] text-[#666666] block mb-0.5">立面与屋顶风格</label>
            <select id="cb-style" class="swiss-input w-full">
              ${Object.entries(CITY_STYLES).map(([k,v]) => `<option value="${k}" ${blk.style===k?'selected':''}>${v}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="text-[10px] text-[#666666] block mb-0.5">立面窗格 / 柱网密度</label>
            <input id="cb-wdens" type="number" step="0.1" min="0.2" value="${blk.windowDensity||1.0}" class="swiss-input w-full font-mono-tech">
          </div>
          <div>
            <label class="text-[10px] text-[#666666] block mb-0.5">图纸灰阶层次</label>
            <select id="cb-shade" class="swiss-input w-full">
              <option value="light" ${blk.shade==='light'?'selected':''}>标准纯白灰线</option>
              <option value="mid" ${blk.shade==='mid'?'selected':''}>中景浅灰体块</option>
              <option value="pale" ${blk.shade==='pale'?'selected':''}>远景极淡灰线</option>
            </select>
          </div>
          <div class="flex items-center justify-between text-[10px] pt-1">
            <label class="flex items-center gap-1 cursor-pointer"><input id="cb-parapet" type="checkbox" ${blk.hasParapet?'checked':''} class="accent-[#0D0D0D]">屋顶女儿墙</label>
            <label class="flex items-center gap-1 cursor-pointer"><input id="cb-pent" type="checkbox" ${blk.hasPenthouse?'checked':''} class="accent-[#0D0D0D]">屋顶设备间</label>
          </div>
        </div>
        <div class="space-y-1">
          <div class="text-[10px] font-semibold text-[#555555]">全部街区楼体 (${state.cityBlocks.length} 栋)</div>
          ${state.cityBlocks.map(b => `<div class="flex items-center justify-between px-2 py-1 border text-[10px] cursor-pointer ${b.id===blk.id?'border-[#0D0D0D] bg-[#0D0D0D] text-white':'border-[#DCDCDC] hover:border-[#0D0D0D]'}" data-pick-city="${b.id}"><span>${escapeHtml(b.name)}</span><span class="font-mono-tech text-[9px] opacity-80">${CITY_STYLES[b.style]||''}</span></div>`).join('')}
        </div>`;

      var _elCiExit = el.querySelector('#ci-exit-city'); if (_elCiExit) _elCiExit.addEventListener('click', () => setComposeMode('select'));
      var _elCbName = el.querySelector('#cb-name'); if (_elCbName) _elCbName.addEventListener('change', e => { blk.name = e.target.value; renderComposeInspector(); });
      el.querySelectorAll('[data-cb]').forEach(inp => inp.addEventListener('change', () => {
        const k = inp.dataset.cb; blk[k] = parseFloat(inp.value) || 0;
        if (k === 'h') blk.y = Math.max(0.5, blk.h / 2);
        buildCityContext(); rebuildGizmo(); scheduleBoardViewsRefresh();
      }));
      var _elCbStyle = el.querySelector('#cb-style'); if (_elCbStyle) _elCbStyle.addEventListener('change', e => { blk.style = e.target.value; buildCityContext(); scheduleBoardViewsRefresh(); });
      var _elCbWdens = el.querySelector('#cb-wdens'); if (_elCbWdens) _elCbWdens.addEventListener('change', e => { blk.windowDensity = Math.max(0.2, parseFloat(e.target.value)||1); buildCityContext(); scheduleBoardViewsRefresh(); });
      var _elCbShade = el.querySelector('#cb-shade'); if (_elCbShade) _elCbShade.addEventListener('change', e => { blk.shade = e.target.value; buildCityContext(); scheduleBoardViewsRefresh(); });
      var _elCbParapet = el.querySelector('#cb-parapet'); if (_elCbParapet) _elCbParapet.addEventListener('change', e => { blk.hasParapet = e.target.checked; buildCityContext(); scheduleBoardViewsRefresh(); });
      var _elCbPent = el.querySelector('#cb-pent'); if (_elCbPent) _elCbPent.addEventListener('change', e => { blk.hasPenthouse = e.target.checked; buildCityContext(); scheduleBoardViewsRefresh(); });
      var _elCbCopy = el.querySelector('#cb-copy'); if (_elCbCopy) _elCbCopy.addEventListener('click', () => {
        const c = JSON.parse(JSON.stringify(blk)); c.id = genId('city'); c.name = blk.name + ' 副本'; c.x += 6;
        state.cityBlocks.push(c); state.selectedCityId = c.id; buildCityContext(); rebuildGizmo(); renderComposeInspector();
      });
      var _elCbRot = el.querySelector('#cb-rot90'); if (_elCbRot) _elCbRot.addEventListener('click', () => { blk.ry = ((blk.ry||0) + 90) % 360; buildCityContext(); rebuildGizmo(); renderComposeInspector(); });
      var _elCbDel = el.querySelector('#cb-del'); if (_elCbDel) _elCbDel.addEventListener('click', () => {
        state.cityBlocks = state.cityBlocks.filter(x => x.id !== blk.id);
        state.selectedCityId = (state.cityBlocks[0] && state.cityBlocks[0].id) || null;
        buildCityContext(); rebuildGizmo(); renderComposeInspector(); scheduleBoardViewsRefresh();
      });
      el.querySelectorAll('[data-pick-city]').forEach(n => n.addEventListener('click', () => { state.selectedCityId = n.dataset.pickCity; buildCityContext(); rebuildGizmo(); renderComposeInspector(); }));
      return;
    }
    if (titleEl) titleEl.textContent = '形体编辑与离散参数设置';
    const vol = state.volumes.find(v => v.id === state.selectedVolumeId);
    if (!vol) {
      box.innerHTML = '<div class="py-8 text-center text-[#8C8C8C] border border-dashed border-[#DCDCDC] p-4 text-[11px]">点击任意建筑形体即可编辑变形参数、离散规则及各模块独立配置。</div>';
      return;
    }
    syncVolumeModuleConfigs(vol);

    const modCards = state.library.map(mod => {
      const cfg = vol.moduleConfigs[mod.id];
      const oOpts = ORIENT_OPTIONS.map(o => `<option value="${o.value}" ${cfg.orientMode===o.value?'selected':''}>${o.label}</option>`).join('');
      const tOpts = `<option value="auto" ${cfg.toneOverride==='auto'?'selected':''}>保持原色阶</option>` + Object.entries(TONES).map(([k,t]) => `<option value="${k}" ${cfg.toneOverride===k?'selected':''}>${t.label}</option>`).join('');
      return `
        <div class="border ${cfg.enabled ? 'border-[#0D0D0D] bg-white' : 'border-[#E5E5E5] bg-[#FAFAFA]'} p-2 space-y-1.5">
          <div class="flex items-center justify-between gap-1">
            <label class="flex items-center gap-1.5 cursor-pointer min-w-0">
              <input type="checkbox" data-mcfg-id="${mod.id}" data-mcfg-key="enabled" ${cfg.enabled?'checked':''} class="accent-[#0D0D0D]">
              <span class="text-[11px] font-semibold truncate">${escapeHtml(mod.name)}</span>
            </label>
            <span class="text-[9px] px-1 bg-[#0D0D0D] text-white shrink-0">${LAYER_LABELS[mod.layer]||mod.layer}</span>
          </div>
          ${cfg.enabled ? `
            <div class="pt-1.5 border-t border-[#ECECEC] space-y-1.5 text-[10px]">
              <div class="flex items-center justify-between gap-1.5"><span class="text-[#555555]">模块方向</span><select data-mcfg-id="${mod.id}" data-mcfg-key="orientMode" class="swiss-input flex-1 py-0.5 text-[10px]">${oOpts}</select></div>
              <div class="grid grid-cols-3 gap-1">
                <div><span class="block text-[9px] text-[#8C8C8C]">权重</span><input type="number" step="0.2" data-mcfg-id="${mod.id}" data-mcfg-key="weight" value="${cfg.weight}" class="swiss-input w-full font-mono-tech py-0.5"></div>
                <div><span class="block text-[9px] text-[#8C8C8C]">缩放倍</span><input type="number" step="0.1" data-mcfg-id="${mod.id}" data-mcfg-key="scale" value="${cfg.scale}" class="swiss-input w-full font-mono-tech py-0.5"></div>
                <div><span class="block text-[9px] text-[#8C8C8C]">偏转°</span><input type="number" step="15" data-mcfg-id="${mod.id}" data-mcfg-key="extraRot" value="${cfg.extraRot}" class="swiss-input w-full font-mono-tech py-0.5"></div>
              </div>
              <div class="flex items-center justify-between gap-1.5"><span class="text-[#555555]">覆写色阶</span><select data-mcfg-id="${mod.id}" data-mcfg-key="toneOverride" class="swiss-input flex-1 py-0.5 text-[10px]">${tOpts}</select></div>
            </div>` : ''}
        </div>`;
    }).join('');

    box.innerHTML = `
      <!-- 一、形体尺寸、姿态与快捷编辑模式 -->
      <div class="space-y-2 pb-3 border-b border-[#DCDCDC]">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-bold">一、形体编辑与尺寸 (无上限)</span>
          <button id="btn-regen-this-vol" class="swiss-btn-ink swiss-btn py-0.5 px-2 text-[10px]">生成此形体</button>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <input type="text" data-vfield="name" value="${escapeHtml(vol.name)}" class="swiss-input w-full font-semibold">
          <select data-vfield="shape" class="swiss-input w-full">
            ${Object.entries(VOL_SHAPE_LABELS).map(([k,l]) => `<option value="${k}" ${vol.shape===k?'selected':''}>${l}</option>`).join('')}
          </select>
        </div>
        <!-- 形体编辑操作栏 -->
        <div class="grid grid-cols-3 gap-1">
          <button id="vop-dup" class="swiss-btn py-1 text-[10px]">复制形体</button>
          <button id="vop-split-y" class="swiss-btn py-1 text-[10px]">上下切分</button>
          <button id="vop-split-x" class="swiss-btn py-1 text-[10px]">左右切分</button>
          <button id="vop-mir-x" class="swiss-btn py-1 text-[10px]">左右镜像</button>
          <button id="vop-ground" class="swiss-btn py-1 text-[10px]">底面贴地</button>
          <button id="vop-del" class="swiss-btn py-1 text-[10px]">删除形体</button>
        </div>
        <div class="grid grid-cols-3 gap-1">
          <div><span class="text-[9px] text-[#8C8C8C]">宽 W(米)</span><input type="number" step="1" data-vfield="w" value="${vol.w}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#8C8C8C]">高 H(米)</span><input type="number" step="1" data-vfield="h" value="${vol.h}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#8C8C8C]">深 D(米)</span><input type="number" step="1" data-vfield="d" value="${vol.d}" class="swiss-input w-full font-mono-tech"></div>
        </div>
        <div class="grid grid-cols-4 gap-1">
          <div><span class="text-[9px] text-[#C0392B]">X</span><input type="number" step="0.5" data-vfield="x" value="${vol.x}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#27AE60]">Y</span><input type="number" step="0.5" data-vfield="y" value="${vol.y}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#2980B9]">Z</span><input type="number" step="0.5" data-vfield="z" value="${vol.z}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#8C8C8C]">旋转°</span><input type="number" step="15" data-vfield="ry" value="${vol.ry||0}" class="swiss-input w-full font-mono-tech"></div>
        </div>
      </div>

      <!-- 二、竞赛级体块变形修改器 -->
      <div class="space-y-2 pb-3 border-b border-[#DCDCDC]">
        <div class="text-[11px] font-bold">二、体块形态变形编辑</div>
        ${numRow('扭转角度 (°)', 'twistDeg', vol.twistDeg||0, -180, 180, 5, 'data-vfield')}
        ${numRow('顶部收分系数 (<1收分 / >1悬挑)', 'taper', vol.taper||1, 0.2, 2.0, 0.05, 'data-vfield')}
        ${numRow('X 方向层间错动/倾斜 (米)', 'shearX', vol.shearX||0, -20, 20, 0.5, 'data-vfield')}
        ${numRow('Z 方向层间错动/倾斜 (米)', 'shearZ', vol.shearZ||0, -20, 20, 0.5, 'data-vfield')}
        ${numRow('中庭天井挖空率 (0~0.85)', 'voidRatio', vol.voidRatio||0, 0, 0.85, 0.05, 'data-vfield')}
      </div>

      <!-- 三、离散组合参数 -->
      <div class="space-y-2 pb-3 border-b border-[#DCDCDC]">
        <div class="text-[11px] font-bold">三、离散组合参数 (无上限)</div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] text-[#555555]">离散排布算法</span>
          <select data-vfield="algorithm" class="swiss-input">
            <option value="wasp" ${vol.algorithm==='wasp'?'selected':''}>场域权重离散聚合</option>
            <option value="voxel" ${vol.algorithm==='voxel'?'selected':''}>三维模数体素填充</option>
            <option value="perimeter" ${vol.algorithm==='perimeter'?'selected':''}>外轮廓环绕排布</option>
          </select>
        </div>
        ${numRow('最大生成模块数', 'maxCount', vol.maxCount, 1, 100, 1, 'data-vfield')}
        ${numRow('空间填充密度', 'density', vol.density, 0.05, 1.0, 0.05, 'data-vfield')}
        ${numRow('离散模数步长 (米)', 'gridStep', vol.gridStep, 1.0, 12.0, 0.5, 'data-vfield')}
        ${numRow('向心引力场 w1', 'centripetal', vol.centripetal, -2.0, 2.0, 0.1, 'data-vfield')}
        ${numRow('纵向生长倾向 w2', 'verticality', vol.verticality, -2.0, 2.0, 0.1, 'data-vfield')}
        <div class="flex items-center justify-between pt-1 text-[10px]">
          <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" data-vfield="collisionCheck" ${vol.collisionCheck?'checked':''} class="accent-[#0D0D0D]">防穿模</label>
          <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" data-vfield="autoSupport" ${vol.autoSupport?'checked':''} class="accent-[#0D0D0D]">悬挑自动落柱</label>
          <button id="btn-rand-seed" class="swiss-btn py-0.5 px-2 text-[10px]">换种子 (${vol.seed})</button>
        </div>
      </div>

      <!-- 四、选用模块与各模块独立参数 -->
      <div class="space-y-2">
        <div class="flex items-center justify-between"><span class="text-[11px] font-bold">四、选用模块与各模块参数</span><span class="text-[10px] text-[#8C8C8C]">${state.library.length} 个可用</span></div>
        <div class="space-y-1.5">${modCards}</div>
      </div>
    `;

    // 绑定形体快捷编辑操作
    box.querySelector('#btn-regen-this-vol').addEventListener('click', () => { regenerateSingleVolume(vol.id); showToast(`已重新生成「${vol.name}」`); });
    box.querySelector('#btn-rand-seed').addEventListener('click', () => { vol.seed = Math.floor(Math.random()*9000)+100; regenerateSingleVolume(vol.id); renderComposeInspector(); });
    box.querySelector('#vop-dup').addEventListener('click', () => {
      const cp = JSON.parse(JSON.stringify(vol)); cp.id = genId('vol'); cp.name += ' 副本'; cp.x = round3(cp.x + vol.w * 0.7);
      state.volumes.push(cp); selectVolume(cp.id); regenerateSingleVolume(cp.id); showToast('已复制形体');
    });
    box.querySelector('#vop-split-y').addEventListener('click', () => {
      const halfH = Math.max(1.5, round3(vol.h / 2));
      const topV = JSON.parse(JSON.stringify(vol)); topV.id = genId('vol'); topV.name = vol.name + ' (上段)';
      vol.h = halfH; vol.y = round3(vol.y - halfH / 2);
      topV.h = halfH; topV.y = round3(vol.y + halfH);
      state.volumes.push(topV); regenerateAllVolumes(); rebuildComposeVolumes(); showToast('已上下切分为两段独立形体');
    });
    box.querySelector('#vop-split-x').addEventListener('click', () => {
      const halfW = Math.max(1.5, round3(vol.w / 2));
      const rightV = JSON.parse(JSON.stringify(vol)); rightV.id = genId('vol'); rightV.name = vol.name + ' (右段)';
      vol.w = halfW; vol.x = round3(vol.x - halfW / 2);
      rightV.w = halfW; rightV.x = round3(vol.x + halfW);
      state.volumes.push(rightV); regenerateAllVolumes(); rebuildComposeVolumes(); showToast('已左右切分为两个独立形体');
    });
    box.querySelector('#vop-mir-x').addEventListener('click', () => {
      const cp = JSON.parse(JSON.stringify(vol)); cp.id = genId('vol'); cp.name += ' 镜像'; cp.x = round3(-vol.x); cp.shearX = -(vol.shearX||0);
      state.volumes.push(cp); selectVolume(cp.id); regenerateSingleVolume(cp.id); showToast('已左右镜像生成形体');
    });
    box.querySelector('#vop-ground').addEventListener('click', () => {
      vol.y = round3(vol.h / 2); rebuildComposeVolumes(); regenerateSingleVolume(vol.id); showToast('形体底面已贴齐地面');
    });
    box.querySelector('#vop-del').addEventListener('click', () => {
      state.volumes = state.volumes.filter(x => x.id !== vol.id);
      state.selectedVolumeId = state.volumes[0] ? state.volumes[0].id : null;
      regenerateAllVolumes(); rebuildComposeVolumes(); showToast('已删除形体');
    });

    box.querySelectorAll('[data-vfield]').forEach(inp => {
      const ev = inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input';
      inp.addEventListener(ev, () => {
        const f = inp.dataset.vfield;
        if (inp.type === 'checkbox') vol[f] = inp.checked;
        else if (inp.type === 'number' || inp.type === 'range') {
          const v = parseFloat(inp.value); if (isNaN(v)) return;
          vol[f] = (f === 'w' || f === 'h' || f === 'd' || f === 'gridStep') ? Math.max(0.5, v) : v;
          box.querySelectorAll(`[data-vfield="${f}"]`).forEach(o => {
            if (o !== inp) {
              if (o.type === 'range' && v > parseFloat(o.max)) o.max = v;
              if (o.type === 'range' && v < parseFloat(o.min)) o.min = v;
              o.value = vol[f];
            }
          });
        } else vol[f] = inp.value;
        rebuildComposeVolumes();
        regenerateSingleVolume(vol.id);
      });
    });

    box.querySelectorAll('[data-mcfg-id]').forEach(inp => {
      const ev = inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input';
      inp.addEventListener(ev, () => {
        const cfg = vol.moduleConfigs[inp.dataset.mcfgId]; if (!cfg) return;
        const key = inp.dataset.mcfgKey;
        if (inp.type === 'checkbox') { cfg[key] = inp.checked; renderComposeInspector(); }
        else if (inp.type === 'number') { const v = parseFloat(inp.value); if (!isNaN(v)) cfg[key] = v; }
        else cfg[key] = inp.value;
        regenerateSingleVolume(vol.id);
      });
    });
  }

  // =========================================================================
  // 12. 鼠标交互（3D坐标轴拖拽 / 拉框绘制形体 / 贴点加接口 / 旋转平移）
  // =========================================================================
  const raycaster = new THREE.Raycaster(), mouseNDC = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0,1,0), 0);
  let isDragging = false, dragButton = -1, dragMoved = false, lastPointer = { x:0, y:0 };
  let activeGizmoDrag = null, activeDrawVol = null;

  function getPointerNDC(cx, cy) {
    const r = renderer.domElement.getBoundingClientRect();
    mouseNDC.x = ((cx - r.left) / r.width) * 2 - 1;
    mouseNDC.y = -((cy - r.top) / r.height) * 2 + 1;
  }
  function snapVal(v) { return state.snap <= 0 ? Math.round(v*100)/100 : Math.round(v/state.snap)*state.snap; }
  function computeOrthogonalUp(n) { const u = Math.abs(n.y)<0.9?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,-1); return new THREE.Vector3().crossVectors(n, new THREE.Vector3().crossVectors(u, n).normalize()).normalize(); }
  function raycastGround() { raycaster.setFromCamera(mouseNDC, activeCamera); const pt = new THREE.Vector3(); return raycaster.ray.intersectPlane(groundPlane, pt) ? pt : null; }
  function raycastGizmo() { if (!gizmoGroup.visible || !gizmoHitMeshes.length) return null; raycaster.setFromCamera(mouseNDC, activeCamera); const h = raycaster.intersectObjects(gizmoHitMeshes, false); return h.length ? h[0] : null; }
  function raycastGroupMeshes(grp, key) { raycaster.setFromCamera(mouseNDC, activeCamera); const ms = []; grp.traverse(o => { if (o.isMesh && o.userData[key] && o.parent && o.parent.visible) ms.push(o); }); const h = raycaster.intersectObjects(ms, false); return h.length ? h[0] : null; }

  renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
  renderer.domElement.addEventListener('pointerdown', (e) => {
    getPointerNDC(e.clientX, e.clientY); isDragging = true; dragButton = e.button; dragMoved = false; lastPointer = { x: e.clientX, y: e.clientY };
    renderer.domElement.setPointerCapture(e.pointerId);
    if (e.button === 0) {
      const gHit = raycastGizmo();
      if (gHit) {
        const target = getGizmoTargetObject();
        if (target && target.obj) {
          const axisKey = gHit.object.userData.gizmoAxis, mode = gHit.object.userData.gizmoMode;
          const axisVec = axisKey==='x'?new THREE.Vector3(1,0,0):axisKey==='y'?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,1);
          const camDir = new THREE.Vector3(); activeCamera.getWorldDirection(camDir);
          let pN = new THREE.Vector3().crossVectors(axisVec, new THREE.Vector3().crossVectors(camDir, axisVec)).normalize();
          if (pN.lengthSq() < 0.001) pN.copy(camDir);
          const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(pN, gizmoGroup.position.clone());
          const startHit = new THREE.Vector3(); raycaster.ray.intersectPlane(dragPlane, startHit);
          if (state.workspace === 'forge') pushUndo();
          activeGizmoDrag = { axisKey, axisVec, mode, target, dragPlane, startHit, startClientX: e.clientX, startClientY: e.clientY, origObj: JSON.parse(JSON.stringify(target.obj)) };
          return;
        }
      }
      if (state.workspace === 'compose' && state.composeMode.startsWith('draw_')) {
        const gPt = raycastGround();
        if (gPt) {
          const sh = state.composeMode==='draw_cyl'?'cylinder':state.composeMode==='draw_corridor'?'corridor':'box';
          const sp = new THREE.Vector3(snapVal(gPt.x), 0, snapVal(gPt.z));
          activeDrawVol = { shape: sh, startPt: sp, curPt: sp.clone() };
          return;
        }
      }
    }
  });

  renderer.domElement.addEventListener('pointermove', (e) => {
    getPointerNDC(e.clientX, e.clientY);
    const gPt = raycastGround();
    if (gPt) document.getElementById('cursor-coords').textContent = `X: ${snapVal(gPt.x).toFixed(2)}  Y: 0.00  Z: ${snapVal(gPt.z).toFixed(2)}`;

    if (activeGizmoDrag) {
      dragMoved = true; const d = activeGizmoDrag;
      const badge = document.getElementById('gizmo-delta-badge'); badge.classList.remove('hidden');
      if (d.mode === 'translate') {
        raycaster.setFromCamera(mouseNDC, activeCamera); const cH = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(d.dragPlane, cH)) {
          const raw = cH.clone().sub(d.startHit).dot(d.axisVec);
          const del = state.snap > 0 ? Math.round(raw/state.snap)*state.snap : round3(raw);
          if (d.target.kind === 'port') d.target.obj.pos[d.axisKey==='x'?0:d.axisKey==='y'?1:2] = round3(d.origObj.pos[d.axisKey==='x'?0:d.axisKey==='y'?1:2] + del);
          else d.target.obj[d.axisKey] = round3(d.origObj[d.axisKey] + del);
          badge.textContent = `移动 Δ${d.axisKey.toUpperCase()}: ${del>=0?'+':''}${del.toFixed(2)}米`;
          if (state.workspace === 'forge') rebuildForgeScene(); else if (d.target.kind === 'city') { d.target.obj.y = Math.max(0.5, d.target.obj.h / 2); buildCityContext(); rebuildGizmo(); renderComposeInspector(); } else rebuildComposeVolumes();
        }
      } else if (d.mode === 'rotate') {
        const deg = Math.round(((e.clientX - d.startClientX) - (e.clientY - d.startClientY)) * 0.7 / 15) * 15;
        const rf = 'r' + d.axisKey; d.target.obj[rf] = ((d.origObj[rf]||0) + deg) % 360;
        badge.textContent = `旋转 Δ${rf.toUpperCase()}: ${deg>=0?'+':''}${deg}°`;
        if (state.workspace === 'forge') rebuildForgeScene(); else if (d.target.kind === 'city') { d.target.obj.y = Math.max(0.5, d.target.obj.h / 2); buildCityContext(); rebuildGizmo(); renderComposeInspector(); } else rebuildComposeVolumes();
      } else if (d.mode === 'scale') {
        raycaster.setFromCamera(mouseNDC, activeCamera); const cH = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(d.dragPlane, cH)) {
          const raw = cH.clone().sub(d.startHit).dot(d.axisVec), del = state.snap > 0 ? Math.round(raw/state.snap)*state.snap : round3(raw);
          const df = d.axisKey==='x'?'w':d.axisKey==='y'?'h':'d';
          if (d.target.obj[df] !== undefined) { d.target.obj[df] = Math.max(0.5, round3(d.origObj[df] + del*2)); badge.textContent = `尺寸 ${df.toUpperCase()}: ${d.target.obj[df].toFixed(2)}米`; }
          if (state.workspace === 'forge') rebuildForgeScene(); else if (d.target.kind === 'city') { d.target.obj.y = Math.max(0.5, d.target.obj.h / 2); buildCityContext(); rebuildGizmo(); renderComposeInspector(); } else rebuildComposeVolumes();
        }
      }
      return;
    }

    if (activeDrawVol && gPt) {
      dragMoved = true; activeDrawVol.curPt.set(snapVal(gPt.x), 0, snapVal(gPt.z));
      while (drawPreviewGroup.children.length) drawPreviewGroup.remove(drawPreviewGroup.children[0]);
      const w = Math.max(2, Math.abs(activeDrawVol.curPt.x - activeDrawVol.startPt.x)), d = Math.max(2, Math.abs(activeDrawVol.curPt.z - activeDrawVol.startPt.z));
      const h = activeDrawVol.shape === 'corridor' ? 3.6 : 7.0;
      const geo = activeDrawVol.shape === 'cylinder' ? new THREE.CylinderGeometry(w/2,w/2,h,20) : new THREE.BoxGeometry(w,h,d);
      const pv = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 15), new THREE.LineBasicMaterial({ color: 0x0D0D0D }));
      pv.position.set((activeDrawVol.startPt.x+activeDrawVol.curPt.x)/2, h/2, (activeDrawVol.startPt.z+activeDrawVol.curPt.z)/2);
      drawPreviewGroup.add(pv); return;
    }

    if (isDragging) {
      const dx = e.clientX - lastPointer.x, dy = e.clientY - lastPointer.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragMoved = true;
      const isPan = dragButton === 1 || (dragButton === 2 && e.shiftKey) || (dragButton === 0 && e.shiftKey);
      const isOrbit = dragButton === 2 || (dragButton === 0 && dragMoved && state.mode !== 'port');
      if (isPan) {
        const ps = activeCamera === orthoCam ? (camState.orthoZoom * 2 / container.clientHeight) : (camState.distance * 0.0014);
        const fwd = new THREE.Vector3(); activeCamera.getWorldDirection(fwd);
        const rt = new THREE.Vector3().crossVectors(fwd, activeCamera.up).normalize(), up = new THREE.Vector3().crossVectors(rt, fwd).normalize();
        camState.target.addScaledVector(rt, -dx * ps); camState.target.addScaledVector(up, dy * ps); updateCamera();
      } else if (isOrbit) {
        camState.theta -= dx * 0.007; camState.phi = Math.max(-Math.PI/2+0.02, Math.min(Math.PI/2-0.02, camState.phi + dy*0.007)); updateCamera();
      }
      lastPointer = { x: e.clientX, y: e.clientY }; return;
    }

    if (state.workspace === 'forge' && state.mode === 'port') {
      if (hoverPortPreview) { helpersGroup.remove(hoverPortPreview); hoverPortPreview = null; }
      const hit = raycastGroupMeshes(primitivesGroup, 'primId');
      if (hit && hit.face) {
        const nW = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize(), pos = hit.point.clone();
        if (state.snap > 0) { const sn = new THREE.Vector3(snapVal(pos.x), snapVal(pos.y), snapVal(pos.z)); const dl = sn.sub(pos); pos.add(dl.sub(nW.clone().multiplyScalar(dl.dot(nW)))); }
        const up = computeOrthogonalUp(nW);
        hoverPortPreview = buildPortGlyph({ id: 'prev', pos:[pos.x,pos.y,pos.z], normal:[nW.x,nW.y,nW.z], up:[up.x,up.y,up.z] }, false, true);
        helpersGroup.add(hoverPortPreview);
      }
    }
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!isDragging) return; isDragging = false; renderer.domElement.releasePointerCapture(e.pointerId);
    if (activeGizmoDrag) {
      document.getElementById('gizmo-delta-badge').classList.add('hidden');
      const vId = activeGizmoDrag.target.kind === 'volume' ? activeGizmoDrag.target.obj.id : null;
      activeGizmoDrag = null;
      if (vId) regenerateSingleVolume(vId);
      return;
    }
    if (activeDrawVol) {
      while (drawPreviewGroup.children.length) drawPreviewGroup.remove(drawPreviewGroup.children[0]);
      const w = Math.max(3, Math.abs(activeDrawVol.curPt.x - activeDrawVol.startPt.x)), d = Math.max(3, Math.abs(activeDrawVol.curPt.z - activeDrawVol.startPt.z));
      const h = activeDrawVol.shape === 'corridor' ? 3.6 : 7.0;
      const nv = createVolumeObject(activeDrawVol.shape, (activeDrawVol.startPt.x+activeDrawVol.curPt.x)/2, h/2, (activeDrawVol.startPt.z+activeDrawVol.curPt.z)/2, w, h, d);
      state.volumes.push(nv); activeDrawVol = null; setComposeMode('select'); selectVolume(nv.id); regenerateSingleVolume(nv.id); showToast(`已绘制新形体：${nv.name}`);
      return;
    }
    if (dragMoved || dragButton !== 0) return;
    getPointerNDC(e.clientX, e.clientY);

    if (state.workspace === 'forge') {
      if (state.mode === 'port') {
        const hit = raycastGroupMeshes(primitivesGroup, 'primId');
        if (hit && hit.face) {
          const nW = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize(), pos = hit.point.clone();
          if (state.snap > 0) { const sn = new THREE.Vector3(snapVal(pos.x), snapVal(pos.y), snapVal(pos.z)); const dl = sn.sub(pos); pos.add(dl.sub(nW.clone().multiplyScalar(dl.dot(nW)))); }
          const up = computeOrthogonalUp(nW), tag = document.getElementById('stamp-tag-select').value;
          pushUndo(); const np = { id: genId('port'), pos:[round3(pos.x),round3(pos.y),round3(pos.z)], normal:[round3(nW.x),round3(nW.y),round3(nW.z)], up:[round3(up.x),round3(up.y),round3(up.z)], tag, elastic: false };
          state.ports.push(np); if (hoverPortPreview) { helpersGroup.remove(hoverPortPreview); hoverPortPreview = null; }
          selectForgeItem('port', np.id); showToast(`已添加连接接口 · ${getPortTagLabel(tag)}`);
        }
        return;
      }
      const pH = raycastGroupMeshes(portsGroup, 'portId'); if (pH) { selectForgeItem('port', pH.object.userData.portId); return; }
      const mH = raycastGroupMeshes(primitivesGroup, 'primId'); if (mH) { selectForgeItem('primitive', mH.object.userData.primId); return; }
      selectForgeItem(null, null);
    } else if (state.workspace === 'compose') {
      if (state.composeMode === 'city') {
        const cH = raycastGroupMeshes(cityContextGroup, 'cityId');
        state.selectedCityId = cH ? cH.object.userData.cityId : null;
        buildCityContext(); rebuildGizmo(); renderComposeInspector();
      } else {
        const vH = raycastGroupMeshes(volumesGroup, 'volId');
        selectVolume(vH ? vH.object.userData.volId : null);
      }
    }
  });

  renderer.domElement.addEventListener('wheel', (e) => {
    e.preventDefault(); const f = e.deltaY > 0 ? 1.1 : 0.9;
    camState.orthoZoom = Math.max(1.5, camState.orthoZoom * f);
    camState.distance = Math.max(3, camState.distance * f);
    updateCamera();
  }, { passive: false });

  // =========================================================================
  // 13. 标签覆盖层、模块工坊完整功能与内置模板
  // =========================================================================
  const leaderSvg = document.getElementById('leader-svg'), badgeLayer = document.getElementById('badge-layer');
  function updateOverlayLabels() {
    if (!state.showLabels) { leaderSvg.innerHTML = ''; badgeLayer.innerHTML = ''; return; }
    const w = container.clientWidth, h = container.clientHeight; let svgHtml = ''; const keep = new Set();
    if (state.workspace === 'forge') {
      state.ports.forEach((pt, idx) => {
        keep.add(pt.id);
        const p3 = new THREE.Vector3(...pt.pos), n3 = new THREE.Vector3(...pt.normal).normalize(), t3 = p3.clone().addScaledVector(n3, 0.72);
        const pA = p3.clone().project(activeCamera), pT = t3.clone().project(activeCamera);
        const ax = (pA.x*0.5+0.5)*w, tx = (pT.x*0.5+0.5)*w, ty = (-pT.y*0.5+0.5)*h, lx = tx + (tx>=ax?24:-24), ly = ty - 18;
        const isSel = state.selectedType === 'port' && state.selectedId === pt.id;
        svgHtml += `<polyline points="${tx.toFixed(1)},${ty.toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)}" fill="none" stroke="#0D0D0D" stroke-width="${isSel?1.5:0.8}" /><circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="2" fill="#0D0D0D" />`;
        let b = badgeLayer.querySelector(`[data-badge-id="${pt.id}"]`);
        if (!b) { b = document.createElement('div'); b.dataset.badgeId = pt.id; b.addEventListener('click', (e) => { e.stopPropagation(); selectForgeItem('port', pt.id); }); badgeLayer.appendChild(b); }
        b.className = 'port-badge' + (isSel ? ' selected' : ''); b.textContent = `接口${String(idx+1).padStart(2,'0')} · ${getPortTagLabel(pt.tag)}`;
        b.style.left = lx.toFixed(1)+'px'; b.style.top = ly.toFixed(1)+'px';
      });
    } else if (state.workspace === 'board') {
      if (state.showBoardCallouts) {
        const isEn = state.lang === 'en';
        const layerMeta = isEn ? [
          { key: 'L1', title: 'L1 // AIR SYSTEMS', sub: 'STEEL TRUSS TOWERS', side: 'right', ySlot: 0.16 },
          { key: 'L2', title: 'L2 // GROUND LINKS', sub: 'ELEVATED RAMPS & BRIDGES', side: 'right', ySlot: 0.37 },
          { key: 'L3', title: 'L3 // BUILDINGS + DEVICES', sub: 'LOUVERED PAVILION CUBES', side: 'left',  ySlot: 0.48 },
          { key: 'L4', title: 'L4 // FURNITURE & DETAILS', sub: 'BENCHES / TREES / SCALE', side: 'left',  ySlot: 0.74 },
          { key: 'L5', title: 'L5 // SHARED GROUND', sub: 'URBAN FABRIC & PLAZA', side: 'right', ySlot: 0.82 }
        ] : [
          { key: 'L1', title: 'L1 // 高空垂直系统', sub: '钢构桁架塔与垂直核', side: 'right', ySlot: 0.16 },
          { key: 'L2', title: 'L2 // 线性交通系统', sub: '高架黑色连廊与坡道', side: 'right', ySlot: 0.37 },
          { key: 'L3', title: 'L3 // 核心体量与装置', sub: '格栅展亭与功能方盒', side: 'left',  ySlot: 0.48 },
          { key: 'L4', title: 'L4 // 微节点与配景', sub: '座椅 / 乔木 / 尺度人', side: 'left',  ySlot: 0.74 },
          { key: 'L5', title: 'L5 // 共享基地与街区', sub: '细部街区肌理与广场', side: 'right', ySlot: 0.82 }
        ];
        const byLayer = { L1: [], L2: [], L3: [], L4: [] };
        state.generatedInstances.forEach(inst => { if (byLayer[inst.layer]) byLayer[inst.layer].push(inst); });
        layerMeta.forEach(lm => {
          if (!state.layerVisibility[lm.key]) return;
          let anchor3D = null;
          if (lm.key === 'L5') anchor3D = new THREE.Vector3(14, Math.max(0, -5.5 * state.explodeRatio), 14);
          else if (lm.key === 'L4' && !byLayer.L4.length) anchor3D = new THREE.Vector3(-9, Math.max(0, -3.5 * state.explodeRatio), 11);
          else if (byLayer[lm.key] && byLayer[lm.key].length) {
            const pick = byLayer[lm.key][Math.floor(byLayer[lm.key].length * 0.5)];
            anchor3D = pick.group.position.clone().add(new THREE.Vector3(0, 1.4, 0));
          }
          if (!anchor3D) return;
          const pr = anchor3D.clone().project(activeCamera);
          const spx = (pr.x * 0.5 + 0.5) * w, spy = (-pr.y * 0.5 + 0.5) * h;
          if (!isFinite(spx) || !isFinite(spy) || w < 20 || h < 20 || pr.z > 1 || spx < 10 || spx > w - 10 || spy < 10 || spy > h - 10) return;

          const cid = 'board_' + lm.key;
          keep.add(cid);
          const tx = lm.side === 'right' ? Math.min(w - 152, Math.max(spx + 48, w * 0.72)) : Math.max(12, Math.min(spx - 158, w * 0.03));
          const ty = Math.max(48, Math.min(h - 46, h * lm.ySlot));
          const lx = lm.side === 'right' ? tx : tx + 132;
          const ly = ty + 14;
          const elbowX = lm.side === 'right' ? lx - 16 : lx + 16;
          svgHtml += `<polyline points="${spx.toFixed(1)},${spy.toFixed(1)} ${elbowX.toFixed(1)},${ly.toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)}" fill="none" stroke="#0D0D0D" stroke-width="0.9"/><circle cx="${spx.toFixed(1)}" cy="${spy.toFixed(1)}" r="2.4" fill="#0D0D0D"/>`;

          let b = badgeLayer.querySelector(`[data-badge-id="${cid}"]`);
          if (!b) {
            b = document.createElement('div'); b.dataset.badgeId = cid; b.className = 'board-callout-tag';
            b.innerHTML = `<div class="font-bold">${lm.title}</div><div class="text-[8px] text-[#555555]">${lm.sub}</div>`;
            badgeLayer.appendChild(b);
          }
          b.style.left = tx.toFixed(1) + 'px'; b.style.top = ty.toFixed(1) + 'px';
        });
      }
    } else if (state.composeMode === 'city') {
      state.cityBlocks.forEach(blk => {
        keep.add(blk.id);
        const p = new THREE.Vector3(blk.x, blk.h + 1.0, blk.z).project(activeCamera);
        const sx = (p.x*0.5+0.5)*w, sy = (-p.y*0.5+0.5)*h, isSel = blk.id === state.selectedCityId;
        let b = badgeLayer.querySelector(`[data-badge-id="${blk.id}"]`);
        if (!b) { b = document.createElement('div'); b.dataset.badgeId = blk.id; b.addEventListener('click', (e) => { e.stopPropagation(); state.selectedCityId = blk.id; buildCityContext(); rebuildGizmo(); renderComposeInspector(); }); badgeLayer.appendChild(b); }
        b.className = 'city-badge' + (isSel ? ' selected' : ''); b.textContent = blk.name;
        b.style.left = sx.toFixed(1)+'px'; b.style.top = sy.toFixed(1)+'px';
      });
    } else if (state.showVolumes) {
      state.volumes.forEach(vol => {
        if (!vol.visible) return; keep.add(vol.id);
        const p = new THREE.Vector3(vol.x, vol.y + vol.h/2 + 0.8, vol.z).project(activeCamera);
        const sx = (p.x*0.5+0.5)*w, sy = (-p.y*0.5+0.5)*h, isSel = vol.id === state.selectedVolumeId;
        let b = badgeLayer.querySelector(`[data-badge-id="${vol.id}"]`);
        if (!b) { b = document.createElement('div'); b.dataset.badgeId = vol.id; b.addEventListener('click', (e) => { e.stopPropagation(); selectVolume(vol.id); }); badgeLayer.appendChild(b); }
        b.className = 'vol-badge' + (isSel ? ' selected' : ''); b.textContent = vol.name;
        b.style.left = sx.toFixed(1)+'px'; b.style.top = sy.toFixed(1)+'px';
      });
    }
    badgeLayer.querySelectorAll('[data-badge-id]').forEach(el => { if (!keep.has(el.dataset.badgeId)) el.remove(); });
    leaderSvg.innerHTML = svgHtml;
  }

  function snapshotForge() { return JSON.stringify({ primitives: state.primitives, ports: state.ports, moduleMeta: state.moduleMeta }); }
  function pushUndo() { state.undoStack.push(snapshotForge()); if (state.undoStack.length > 40) state.undoStack.shift(); state.redoStack = []; }
  function undo() { if (!state.undoStack.length) return showToast('无撤销记录'); state.redoStack.push(snapshotForge()); const p = JSON.parse(state.undoStack.pop()); state.primitives=p.primitives; state.ports=p.ports; state.moduleMeta=p.moduleMeta; syncMetaInputs(); selectForgeItem(null,null); }
  function redo() { if (!state.redoStack.length) return showToast('无重做记录'); state.undoStack.push(snapshotForge()); const n = JSON.parse(state.redoStack.pop()); state.primitives=n.primitives; state.ports=n.ports; state.moduleMeta=n.moduleMeta; syncMetaInputs(); selectForgeItem(null,null); }
  function selectForgeItem(t, id) { state.selectedType = t; state.selectedId = id; if (t) switchRightTab('inspector'); rebuildForgeScene(); }
  function getSelectedPrim() { return state.selectedType === 'primitive' ? state.primitives.find(p => p.id === state.selectedId) : null; }
  function deleteSelectedForge() { if (!state.selectedId) return; pushUndo(); if (state.selectedType==='primitive') state.primitives=state.primitives.filter(p=>p.id!==state.selectedId); else state.ports=state.ports.filter(p=>p.id!==state.selectedId); selectForgeItem(null,null); }

  function addPrimitive(type) {
    pushUndo();
    const defs = {
      box:{ name:'立方体', type:'box', x:0,y:1.5,z:0,rx:0,ry:0,rz:0,w:3,h:3,d:3,hollow:false,wallT:0.25,tone:'white' },
      cylinder:{ name:'圆柱', type:'cylinder', x:0,y:1.8,z:0,rx:0,ry:0,rz:0,rTop:0.35,rBot:0.35,h:3.6,segments:16,tone:'ink' },
      arc:{ name:'弧连廊', type:'arc', x:0,y:0.25,z:0,rx:0,ry:0,rz:0,radius:3.5,angle:90,height:0.4,thickness:1.4,segments:18,tone:'ink' },
      louver:{ name:'百叶格栅', type:'louver', x:0,y:1.8,z:1.5,rx:0,ry:0,rz:0,w:4.5,h:3,d:0.22,count:14,orientation:'vertical',bladeAngle:0,hasFrame:true,tone:'white' },
      truss:{ name:'空间桁架', type:'truss', x:0,y:3,z:0,rx:0,ry:0,rz:0,w:3,h:6,d:3,bays:3,memberRadius:0.07,tone:'ink' },
      ramp:{ name:'坡道楼梯', type:'ramp', x:0,y:0.75,z:0,rx:0,ry:0,rz:0,w:1.8,h:1.5,d:3.6,style:'stairs',steps:8,tone:'ink' },
      canopy:{ name:'折板坡屋顶', type:'canopy', x:0,y:3.8,z:0,rx:0,ry:0,rz:0,w:4.8,d:3.6,ridgeH:1.2,thick:0.16,tone:'white' },
      lwall:{ name:'L形转角墙', type:'lwall', x:0,y:1.5,z:0,rx:0,ry:0,rz:0,lenX:3,lenZ:3,h:3,wallT:0.25,tone:'light' },
      portal:{ name:'门式钢架', type:'portal', x:0,y:1.8,z:0,rx:0,ry:0,rz:0,w:4,h:3.6,d:0.25,wallT:0.22,frames:2,spacing:2.4,tone:'ink' },
      arch:{ name:'拱门拱廊', type:'arch', x:0,y:1.8,z:0,rx:0,ry:0,rz:0,w:3.6,h:3.6,d:0.45,tone:'white' },
      cone:{ name:'锥顶棱锥', type:'cone', x:0,y:4.2,z:0,rx:0,ry:0,rz:0,radius:2,h:2.2,segments:4,tone:'white' },
      torus:{ name:'环形天桥', type:'torus', x:0,y:2.5,z:0,rx:0,ry:0,rz:0,radius:2.6,tube:0.35,segments:24,tone:'ink' },
      spiral:{ name:'螺旋楼梯', type:'spiral', x:0,y:2.1,z:0,rx:0,ry:0,rz:0,radius:1.6,h:4.2,steps:16,turns:1,tone:'white' }
    };
    const item = Object.assign({ id: genId(type) }, defs[type]);
    state.primitives.push(item); setForgeMode('select'); selectForgeItem('primitive', item.id); showToast(`已添加：${item.name}`);
  }

  function renderOutliner() {
    const el = document.getElementById('outliner-list'); let html = '';
    if (!state.primitives.length && !state.ports.length) { el.innerHTML = '<div class="text-[10px] text-[#8C8C8C] py-3 text-center">画布为空</div>'; return; }
    state.primitives.forEach((p, i) => {
      const isSel = state.selectedType==='primitive' && state.selectedId===p.id;
      html += `<div class="flex items-center justify-between px-2 py-1 border cursor-pointer text-[10px] ${isSel?'border-[#0D0D0D] bg-[#0D0D0D] text-white':'border-[#ECECEC]'}" data-sel-prim="${p.id}">
        <span class="truncate ${p.hidden?'line-through opacity-50':''}">${i+1}. ${escapeHtml(p.name)}</span>
        <button class="text-[9px] px-1" data-toggle-vis="${p.id}">${p.hidden?'隐':'显'}</button>
      </div>`;
    });
    state.ports.forEach((pt, i) => {
      const isSel = state.selectedType==='port' && state.selectedId===pt.id;
      html += `<div class="flex items-center justify-between px-2 py-1 border cursor-pointer text-[10px] ${isSel?'border-[#0D0D0D] bg-[#0D0D0D] text-white':'border-[#ECECEC]'}" data-sel-port="${pt.id}"><span>● 接口${i+1} · ${getPortTagLabel(pt.tag)}</span></div>`;
    });
    el.innerHTML = html;
    el.querySelectorAll('[data-sel-prim]').forEach(n => n.addEventListener('click', () => selectForgeItem('primitive', n.dataset.selPrim)));
    el.querySelectorAll('[data-toggle-vis]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); const t=state.primitives.find(x=>x.id===b.dataset.toggleVis); if(t){t.hidden=!t.hidden; rebuildForgeScene();} }));
    el.querySelectorAll('[data-sel-port]').forEach(n => n.addEventListener('click', () => selectForgeItem('port', n.dataset.selPort)));
  }

  function renderForgeInspector() {
    const eE = document.getElementById('inspector-empty'), pE = document.getElementById('inspector-primitive'), ptE = document.getElementById('inspector-port');
    eE.classList.add('hidden'); pE.classList.add('hidden'); ptE.classList.add('hidden');
    if (state.selectedType === 'primitive') {
      const p = getSelectedPrim(); if (!p) { eE.classList.remove('hidden'); return; }
      pE.classList.remove('hidden');
      let tf = '';
      if (p.type==='box') tf = numRow('宽度','w',p.w,0.1,30,0.25)+numRow('高度','h',p.h,0.1,30,0.25)+numRow('进深','d',p.d,0.1,30,0.25)+`<label class="flex items-center justify-between pt-1"><span class="text-[11px]">镂空洞口框</span><input type="checkbox" data-pfield="hollow" ${p.hollow?'checked':''} class="accent-[#0D0D0D]"></label>`;
      else if (p.type==='cylinder') tf = numRow('顶半径','rTop',p.rTop,0.05,10,0.05)+numRow('底半径','rBot',p.rBot,0.05,10,0.05)+numRow('高度','h',p.h,0.2,30,0.2)+numRow('边数','segments',p.segments,3,36,1);
      else if (p.type==='cone') tf = numRow('半径','radius',p.radius,0.2,12,0.1)+numRow('高度','h',p.h,0.2,20,0.2)+numRow('棱数','segments',p.segments,3,32,1);
      else if (p.type==='torus') tf = numRow('环半径','radius',p.radius,0.5,15,0.2)+numRow('管径','tube',p.tube,0.08,3,0.05);
      else if (p.type==='arc') tf = numRow('外半径','radius',p.radius,0.5,20,0.25)+numRow('角度°','angle',p.angle,10,355,15)+numRow('宽度','thickness',p.thickness,0.2,8,0.1)+numRow('高度','height',p.height,0.1,15,0.1);
      else if (p.type==='arch') tf = numRow('宽度','w',p.w,1,20,0.25)+numRow('高度','h',p.h,1,20,0.25)+numRow('厚度','d',p.d,0.1,5,0.05);
      else if (p.type==='louver') tf = numRow('宽度','w',p.w,0.4,24,0.25)+numRow('高度','h',p.h,0.4,24,0.25)+numRow('片数','count',p.count,2,60,1)+numRow('倾角°','bladeAngle',p.bladeAngle||0,-60,60,5);
      else if (p.type==='truss') tf = numRow('宽度','w',p.w,0.4,20,0.25)+numRow('高度','h',p.h,0.4,40,0.25)+numRow('进深','d',p.d,0.4,20,0.25)+numRow('节间数','bays',p.bays,1,16,1);
      else if (p.type==='ramp') tf = numRow('宽度','w',p.w,0.4,12,0.1)+numRow('爬高','h',p.h,0.2,15,0.1)+numRow('长度','d',p.d,0.5,24,0.2)+numRow('踏步数','steps',p.steps||8,2,40,1);
      else if (p.type==='canopy') tf = numRow('跨度','w',p.w,0.5,24,0.25)+numRow('长度','d',p.d,0.5,24,0.25)+numRow('起坡高','ridgeH',p.ridgeH,0.2,10,0.1);
      else if (p.type==='lwall') tf = numRow('X翼长','lenX',p.lenX,0.5,20,0.25)+numRow('Z翼长','lenZ',p.lenZ,0.5,20,0.25)+numRow('高度','h',p.h,0.2,20,0.25);
      else if (p.type==='portal') tf = numRow('跨度','w',p.w,0.8,24,0.25)+numRow('净高','h',p.h,0.8,24,0.25)+numRow('榀数','frames',p.frames,1,12,1)+numRow('间距','spacing',p.spacing,0.5,10,0.2);
      else if (p.type==='spiral') tf = numRow('半径','radius',p.radius,0.5,10,0.1)+numRow('总高','h',p.h,1,30,0.2)+numRow('踏步数','steps',p.steps,6,60,1)+numRow('圈数','turns',p.turns,0.5,6,0.25);

      const toneBtns = Object.entries(TONES).map(([k,t]) => `<button data-tone="${k}" class="h-6 border ${p.tone===k?'border-[#0D0D0D] ring-1 ring-[#0D0D0D]':'border-[#DCDCDC]'}" style="background:#${t.fill.toString(16).padStart(6,'0')}"></button>`).join('');
      pE.innerHTML = `
        <div class="flex items-center justify-between pb-2 border-b border-[#DCDCDC]"><span class="font-bold">构件 · ${TYPE_LABELS[p.type]||p.type}</span><button id="insp-del-prim" class="text-[10px] underline text-[#8C8C8C]">删除</button></div>
        <input type="text" data-pfield="name" value="${escapeHtml(p.name)}" class="swiss-input w-full">
        <div class="grid grid-cols-3 gap-1">
          <div><span class="text-[9px] text-[#C0392B]">X</span><input type="number" step="0.25" data-pfield="x" value="${p.x}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#27AE60]">Y</span><input type="number" step="0.25" data-pfield="y" value="${p.y}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#2980B9]">Z</span><input type="number" step="0.25" data-pfield="z" value="${p.z}" class="swiss-input w-full font-mono-tech"></div>
        </div>
        <div class="grid grid-cols-3 gap-1">
          <div><span class="text-[9px] text-[#C0392B]">RX</span><input type="number" step="15" data-pfield="rx" value="${p.rx||0}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#27AE60]">RY</span><input type="number" step="15" data-pfield="ry" value="${p.ry||0}" class="swiss-input w-full font-mono-tech"></div>
          <div><span class="text-[9px] text-[#2980B9]">RZ</span><input type="number" step="15" data-pfield="rz" value="${p.rz||0}" class="swiss-input w-full font-mono-tech"></div>
        </div>
        <div class="pt-2 border-t border-[#ECECEC] space-y-2">${tf}</div>
        <div class="pt-2 border-t border-[#ECECEC]"><div class="text-[10px] text-[#8C8C8C] mb-1">单色色阶</div><div class="grid grid-cols-5 gap-1.5">${toneBtns}</div></div>`;
      pE.querySelector('#insp-del-prim').addEventListener('click', deleteSelectedForge);
      pE.querySelectorAll('[data-pfield]').forEach(inp => {
        const ev = inp.type==='checkbox'||inp.tagName==='SELECT'?'change':'input';
        inp.addEventListener(ev, () => {
          const f = inp.dataset.pfield;
          if (inp.type==='checkbox') { p[f] = inp.checked; rebuildForgeScene(); }
          else if (inp.type==='number'||inp.type==='range') {
            const v = parseFloat(inp.value); if (isNaN(v)) return; p[f] = v;
            pE.querySelectorAll(`[data-pfield="${f}"]`).forEach(o => { if (o!==inp) { if (o.type==='range' && v>parseFloat(o.max)) o.max=v; o.value=v; } });
            rebuildForgeScene();
          } else { p[f] = inp.value; rebuildForgeScene(); }
        });
      });
      pE.querySelectorAll('[data-tone]').forEach(b => b.addEventListener('click', () => { pushUndo(); p.tone = b.dataset.tone; rebuildForgeScene(); }));
    } else if (state.selectedType === 'port') {
      const idx = state.ports.findIndex(x => x.id === state.selectedId), pt = state.ports[idx];
      if (!pt) { eE.classList.remove('hidden'); return; }
      ptE.classList.remove('hidden');
      ptE.innerHTML = `
        <div class="flex items-center justify-between pb-2 border-b border-[#DCDCDC]"><span class="font-bold">接口${idx+1}</span><button id="insp-del-port" class="text-[10px] underline">删除</button></div>
        <select id="port-tag-edit" class="swiss-input w-full">${PORT_TAGS.map(t=>`<option value="${t.value}" ${pt.tag===t.value?'selected':''}>${t.label}</option>`).join('')}</select>
        <div class="grid grid-cols-3 gap-1">
          <input type="number" step="0.25" data-ptpos="0" value="${pt.pos[0]}" class="swiss-input w-full font-mono-tech">
          <input type="number" step="0.25" data-ptpos="1" value="${pt.pos[1]}" class="swiss-input w-full font-mono-tech">
          <input type="number" step="0.25" data-ptpos="2" value="${pt.pos[2]}" class="swiss-input w-full font-mono-tech">
        </div>
        <div class="grid grid-cols-2 gap-1.5"><button id="btn-port-rot-u" class="swiss-btn py-1.5 text-[10px]">旋转上向 +90°</button><button id="btn-port-flip-n" class="swiss-btn py-1.5 text-[10px]">翻转法线</button></div>`;
      ptE.querySelector('#insp-del-port').addEventListener('click', deleteSelectedForge);
      ptE.querySelector('#port-tag-edit').addEventListener('change', (e) => { pushUndo(); pt.tag = e.target.value; rebuildForgeScene(); });
      ptE.querySelectorAll('[data-ptpos]').forEach(i => i.addEventListener('input', () => { const v=parseFloat(i.value); if(!isNaN(v)){pt.pos[parseInt(i.dataset.ptpos,10)]=v; rebuildForgeScene();} }));
      ptE.querySelector('#btn-port-rot-u').addEventListener('click', () => { pushUndo(); const n=new THREE.Vector3(...pt.normal).normalize(), u=new THREE.Vector3(...pt.up).normalize().applyAxisAngle(n,Math.PI/2).normalize(); pt.up=[round3(u.x),round3(u.y),round3(u.z)]; rebuildForgeScene(); });
      ptE.querySelector('#btn-port-flip-n').addEventListener('click', () => { pushUndo(); pt.normal=pt.normal.map(v=>round3(-v)); rebuildForgeScene(); });
    } else eE.classList.remove('hidden');
  }

  function renderModulePortsSummary() {
    document.getElementById('mod-port-count').textContent = state.ports.length;
    document.getElementById('mod-ports-summary').innerHTML = state.ports.length
      ? state.ports.map((p,i)=>`<div class="flex justify-between px-2 py-1 border border-[#ECECEC] text-[10px]"><span>接口${i+1} · ${getPortTagLabel(p.tag)}</span><span class="font-mono-tech text-[#8C8C8C]">${p.pos[0].toFixed(1)},${p.pos[1].toFixed(1)},${p.pos[2].toFixed(1)}</span></div>`).join('')
      : '<div class="text-[10px] text-[#8C8C8C] text-center py-2">尚未标定接口</div>';
  }

  function rebuildSnapPreview() {
    while (snapPreviewGroup.children.length) snapPreviewGroup.remove(snapPreviewGroup.children[0]);
    if (!state.snapTest.active) return;
    const mod = state.library.find(m => m.id === state.snapTest.libId), tP = state.ports.find(p => p.id === state.snapTest.targetPortId);
    if (!mod || !tP || !mod.ports.length) return;
    const sP = mod.ports.find(p => p.id === state.snapTest.sourcePortId) || mod.ports[0];
    const tf = computeSE3Alignment(tP, sP, state.snapTest.extraRotDeg);
    const g = new THREE.Group(); mod.primitives.forEach(pr => g.add(buildPrimitiveGroup(pr, true)));
    g.position.copy(tf.position); g.quaternion.copy(tf.quaternion); snapPreviewGroup.add(g);
  }

  function getStarterTemplates() {
    return {
      pavilion: { meta:{ code:'L3-PAVILION_01', name:'密肋格栅展亭', layer:'L3', sliceX:true, sliceY:false, sliceZ:false }, primitives:[
        { id:'p1', name:'基座', type:'box', x:0,y:0.15,z:0,rx:0,ry:0,rz:0,w:4.2,h:0.3,d:2.8,hollow:false,wallT:0.25,tone:'ink' },
        { id:'p2', name:'桁架', type:'truss', x:0,y:1.8,z:0,rx:0,ry:0,rz:0,w:4.0,h:3.0,d:2.6,bays:2,memberRadius:0.06,tone:'ink' },
        { id:'p3', name:'百叶', type:'louver', x:0,y:1.75,z:1.28,rx:0,ry:0,rz:0,w:3.7,h:2.6,d:0.18,count:12,orientation:'vertical',bladeAngle:15,hasFrame:true,tone:'white' },
        { id:'p4', name:'顶棚', type:'box', x:0,y:3.4,z:0,rx:0,ry:0,rz:0,w:4.5,h:0.2,d:3.1,hollow:false,wallT:0.25,tone:'white' }
      ], ports:[{ id:'pt1', pos:[-2.1,0.3,0], normal:[-1,0,0], up:[0,1,0], tag:'LINK_END', elastic:true },{ id:'pt2', pos:[2.1,0.3,0], normal:[1,0,0], up:[0,1,0], tag:'LINK_END', elastic:true }] },
      tower: { meta:{ code:'L1-TRUSS_TOWER', name:'高空斜撑桁架塔', layer:'L1', sliceX:false, sliceY:true, sliceZ:false }, primitives:[
        { id:'t1', name:'塔架', type:'truss', x:0,y:2.8,z:0,rx:0,ry:0,rz:0,w:2.0,h:5.6,d:2.0,bays:3,memberRadius:0.06,tone:'ink' },
        { id:'t2', name:'平台', type:'box', x:0,y:2.8,z:0,rx:0,ry:0,rz:0,w:2.8,h:0.22,d:2.8,hollow:false,wallT:0.25,tone:'white' }
      ], ports:[{ id:'tp1', pos:[0,0,0], normal:[0,-1,0], up:[0,0,1], tag:'GROUND_ANCHOR', elastic:false }] },
      arclink: { meta:{ code:'L2-ARC_LINK', name:'90°纯黑弧连廊', layer:'L2', sliceX:false, sliceY:false, sliceZ:false }, primitives:[
        { id:'a1', name:'弧板', type:'arc', x:0,y:0.2,z:0,rx:0,ry:0,rz:0,radius:3.2,angle:90,height:0.32,thickness:1.3,segments:16,tone:'ink' },
        { id:'a2', name:'护栏', type:'arc', x:0,y:0.75,z:0,rx:0,ry:0,rz:0,radius:3.2,angle:90,height:0.8,thickness:0.08,segments:16,tone:'white' }
      ], ports:[{ id:'ap1', pos:[2.5,0.2,0], normal:[0,0,1], up:[0,1,0], tag:'LINK_END', elastic:false }] },
      bridge: { meta:{ code:'L2-STRAIGHT_LINK', name:'直线高架连廊', layer:'L2', sliceX:true, sliceY:false, sliceZ:false }, primitives:[
        { id:'b1', name:'桥面', type:'box', x:0,y:0.18,z:0,rx:0,ry:0,rz:0,w:4.2,h:0.34,d:1.5,hollow:false,wallT:0.2,tone:'ink' },
        { id:'b2', name:'栏板A', type:'box', x:0,y:0.72,z:0.71,rx:0,ry:0,rz:0,w:4.2,h:0.75,d:0.08,hollow:false,wallT:0.1,tone:'white' },
        { id:'b3', name:'栏板B', type:'box', x:0,y:0.72,z:-0.71,rx:0,ry:0,rz:0,w:4.2,h:0.75,d:0.08,hollow:false,wallT:0.1,tone:'white' }
      ], ports:[{ id:'bp1', pos:[-2.1,0.2,0], normal:[-1,0,0], up:[0,1,0], tag:'LINK_END', elastic:true }] },
      deck: { meta:{ code:'L3-PORTAL_DECK', name:'门架观景台', layer:'L3', sliceX:false, sliceY:false, sliceZ:false }, primitives:[
        { id:'d1', name:'门架', type:'portal', x:0,y:1.7,z:0,rx:0,ry:0,rz:0,w:3.4,h:3.4,d:0.24,wallT:0.2,frames:2,spacing:2.2,tone:'ink' },
        { id:'d2', name:'折顶', type:'canopy', x:0,y:3.65,z:0,rx:0,ry:0,rz:0,w:3.8,d:2.8,ridgeH:0.85,thick:0.14,tone:'white' }
      ], ports:[{ id:'dp1', pos:[0,0,0], normal:[0,-1,0], up:[0,0,1], tag:'GROUND_ANCHOR', elastic:false }] },
      bench: { meta:{ code:'L4-MICRO_NODE', name:'长凳与微装置', layer:'L4', sliceX:true, sliceY:false, sliceZ:false }, primitives:[
        { id:'m1', name:'长凳', type:'box', x:0,y:0.35,z:0,rx:0,ry:0,rz:0,w:2.2,h:0.12,d:0.55,hollow:false,wallT:0.1,tone:'ink' },
        { id:'m2', name:'灯柱', type:'cylinder', x:0.9,y:1.4,z:0,rx:0,ry:0,rz:0,rTop:0.05,rBot:0.07,h:2.8,segments:8,tone:'ink' }
      ], ports:[{ id:'mp1', pos:[0,0,0], normal:[0,-1,0], up:[0,0,1], tag:'GROUND_ANCHOR', elastic:false }] }
    };
  }

  function saveCurrentAsModule(forceNew = false) {
    if (!state.primitives.length) return showToast('画布为空');
    readMetaInputs();
    let code = state.moduleMeta.code.trim() || ('MOD_'+(state.library.length+1)), name = state.moduleMeta.name.trim() || '自定义模块';
    if (forceNew) { const i = state.library.length+1; code=`${state.moduleMeta.layer}-CUSTOM_${i}`; name=`${name} (${i})`; state.moduleMeta.code=code; state.moduleMeta.name=name; syncMetaInputs(); }
    const mod = { id: genId('mod'), code, name, layer: state.moduleMeta.layer, slice:{ x:state.moduleMeta.sliceX, y:state.moduleMeta.sliceY, z:state.moduleMeta.sliceZ }, primitives: JSON.parse(JSON.stringify(state.primitives)), ports: JSON.parse(JSON.stringify(state.ports)), savedAt: new Date().toISOString() };
    const ex = forceNew ? -1 : state.library.findIndex(m => m.code === mod.code);
    if (ex >= 0) { mod.id = state.library[ex].id; state.library[ex] = mod; showToast(`已更新模块「${mod.name}」`); }
    else { state.library.unshift(mod); showToast(`已保存「${mod.name}」（空间组合可直接使用）`); }
    xhsStorageSet(STORAGE_KEY, state.library);
    renderLibrary(); switchRightTab('library');
  }

  function renderLibrary() {
    document.getElementById('lib-count').textContent = state.library.length;
    const list = document.getElementById('library-list');
    list.innerHTML = state.library.map(m => `
      <div class="border border-[#DCDCDC] hover:border-[#0D0D0D] bg-white p-2">
        <div class="flex items-center justify-between gap-1"><span class="text-[11px] font-bold truncate">${escapeHtml(m.name)}</span><span class="text-[9px] px-1 bg-[#0D0D0D] text-white shrink-0">${LAYER_LABELS[m.layer]||m.layer}</span></div>
        <div class="text-[10px] text-[#8C8C8C] mt-0.5">${m.primitives.length} 构件 · ${m.ports.length} 接口</div>
        <div class="grid grid-cols-3 gap-1 mt-1.5">
          <button class="swiss-btn py-1 text-[10px]" data-lib-load="${m.id}">载入</button>
          <button class="swiss-btn py-1 text-[10px]" data-lib-snap="${m.id}">咬合</button>
          <button class="swiss-btn py-1 text-[10px]" data-lib-del="${m.id}">删除</button>
        </div>
      </div>`).join('');
    list.querySelectorAll('[data-lib-load]').forEach(b => b.addEventListener('click', () => {
      const m = state.library.find(x => x.id === b.dataset.libLoad); if (!m) return;
      pushUndo(); state.primitives = JSON.parse(JSON.stringify(m.primitives)); state.ports = JSON.parse(JSON.stringify(m.ports));
      state.moduleMeta = { code:m.code, name:m.name, layer:m.layer, sliceX:!!(m.slice&&m.slice.x), sliceY:!!(m.slice&&m.slice.y), sliceZ:!!(m.slice&&m.slice.z) };
      syncMetaInputs(); selectForgeItem(null, null); showToast(`已载入「${m.name}」`);
    }));
    list.querySelectorAll('[data-lib-snap]').forEach(b => b.addEventListener('click', () => openSnapTest(b.dataset.libSnap)));
    list.querySelectorAll('[data-lib-del]').forEach(b => b.addEventListener('click', () => {
      state.library = state.library.filter(x => x.id !== b.dataset.libDel);
      xhsStorageSet(STORAGE_KEY, state.library);
      renderLibrary(); showToast('已移除模块');
    }));
  }

  // =========================================================================
  // 14. 切换与事件绑定
  // =========================================================================
  function mountViewportTo(targetSlotId) {
    const root = document.getElementById('shared-viewport-root');
    const slot = document.getElementById(targetSlotId);
    if (root && slot && root.parentElement !== slot) {
      slot.appendChild(root);
    }
    requestAnimationFrame(() => {
      const w = container.clientWidth, h = Math.max(1, container.clientHeight);
      aspect = w / h; renderer.setSize(w, h); updateCamera();
    });
  }

  function switchWorkspace(ws) {
    state.workspace = ws;
    const isB = ws === 'board';
    const isF = ws === 'forge';
    const isC = ws === 'compose';

    document.getElementById('board-shell').classList.toggle('hidden', !isB);
    document.getElementById('design-shell').classList.toggle('hidden', isB);
    document.getElementById('design-header').classList.toggle('hidden', isB);
    document.getElementById('design-subbar').classList.toggle('hidden', isB);

    ['design-hud-top', 'design-hud-bottom-left', 'design-hud-bottom-right'].forEach(id => {
      document.getElementById(id).classList.toggle('hidden', isB);
    });

    const tabCls = (active, borderL) => `px-2.5 py-1 text-[11px] ${borderL ? 'border-l border-[#0D0D0D]' : ''} ${active ? 'font-semibold bg-[#0D0D0D] text-white' : 'font-medium bg-white text-[#0D0D0D] hover:bg-[#F4F4F4]'}`;
    document.getElementById('ws-tab-board').className = tabCls(isB, false);
    document.getElementById('ws-tab-forge').className = tabCls(isF, true);
    document.getElementById('ws-tab-compose').className = tabCls(isC, true);

    document.getElementById('left-forge').classList.toggle('hidden', !isF);
    document.getElementById('right-forge').classList.toggle('hidden', !isF);
    document.getElementById('bar-forge-modes').classList.toggle('hidden', !isF);
    document.getElementById('header-forge-actions').classList.toggle('hidden', !isF);

    document.getElementById('left-compose').classList.toggle('hidden', !isC);
    document.getElementById('right-compose').classList.toggle('hidden', !isC);
    document.getElementById('bar-compose-modes').classList.toggle('hidden', !isC);
    document.getElementById('header-compose-actions').classList.toggle('hidden', !isC);

    forgeRootGroup.visible = isF;
    composeRootGroup.visible = !isF;
    volumesGroup.visible = isC && state.showVolumes;
    gridGroup.visible = state.showGrid && !isB;

    if (isB) {
      mountViewportTo('board-viewport-slot');
      gizmoGroup.visible = false;
      camState.target.set(0, 5.5, 0);
      camState.orthoZoom = 21;
      setViewPreset('axon');
      updateBoardMetricsAndGrammar();
      setTimeout(renderBoardSecondaryViews, 60);
    } else {
      mountViewportTo('design-viewport-slot');
      setForgeMode('select'); setComposeMode('select');
      if (isF) {
        camState.target.set(0, 1.8, 0); camState.orthoZoom = 7.5;
        rebuildForgeScene();
      } else {
        camState.target.set(0, 5.0, 0); camState.orthoZoom = 20;
        rebuildComposeVolumes();
        buildCityContext();
      }
      updateCamera();
    }
  }

  function setBoardSubMode(sub) {
    state.boardSubMode = sub;
    document.querySelectorAll('[data-board-sub]').forEach(b => b.classList.toggle('active', b.dataset.boardSub === sub));
    document.getElementById('board-sub-main').classList.toggle('hidden', sub !== 'main');
    document.getElementById('board-sub-catalog').classList.toggle('hidden', sub !== 'catalog');
    if (sub === 'catalog') renderModuleCatalogBoard();
    else {
      mountViewportTo('board-viewport-slot');
      setTimeout(renderBoardSecondaryViews, 60);
    }
  }

  function setGizmoMode(m) { state.gizmoMode = m; ['translate','rotate','scale'].forEach(k => document.getElementById('gizmo-'+k).classList.toggle('active', k===m)); rebuildGizmo(); }
  function setForgeMode(m) { state.mode = m; ['select','port','snaptest'].forEach(k => document.getElementById('mode-'+k).classList.toggle('active', k===m)); document.getElementById('port-mode-banner').classList.toggle('hidden', m!=='port'); document.getElementById('snaptest-banner').classList.toggle('hidden', m!=='snaptest'); if(m!=='port'&&hoverPortPreview){helpersGroup.remove(hoverPortPreview);hoverPortPreview=null;} if(m!=='snaptest'){state.snapTest.active=false;rebuildSnapPreview();} }
  function setComposeMode(m) {
    state.composeMode = m;
    document.getElementById('cmode-select').classList.toggle('active', m==='select');
    document.getElementById('cmode-city').classList.toggle('active', m==='city');
    document.getElementById('cmode-draw-box').classList.toggle('active', m==='draw_box');
    document.getElementById('cmode-draw-cyl').classList.toggle('active', m==='draw_cyl');
    document.getElementById('cmode-draw-corridor').classList.toggle('active', m==='draw_corridor');
    document.getElementById('draw-vol-banner').classList.toggle('hidden', !m.startsWith('draw_'));
    document.getElementById('city-edit-banner').classList.toggle('hidden', m!=='city');
    if (m === 'city' && !state.selectedCityId && state.cityBlocks.length) state.selectedCityId = state.cityBlocks[0].id;
    buildCityContext(); rebuildGizmo(); renderComposeInspector();
  }
  function switchRightTab(t) { document.querySelectorAll('[data-rtab]').forEach(b => { const a=b.dataset.rtab===t; b.classList.toggle('bg-[#0D0D0D]',a); b.classList.toggle('text-white',a); b.classList.toggle('bg-white',!a); b.classList.toggle('text-[#333333]',!a); }); ['inspector','module','library'].forEach(k => document.getElementById('rtab-'+k).classList.toggle('hidden', k!==t)); }
  function selectVolume(id) { state.selectedVolumeId = id; rebuildComposeVolumes(); }
  function syncMetaInputs() { document.getElementById('mod-code').value=state.moduleMeta.code; document.getElementById('mod-name').value=state.moduleMeta.name; document.getElementById('mod-layer').value=state.moduleMeta.layer; document.getElementById('slice-x').checked=state.moduleMeta.sliceX; document.getElementById('slice-y').checked=state.moduleMeta.sliceY; document.getElementById('slice-z').checked=state.moduleMeta.sliceZ; }
  function readMetaInputs() { state.moduleMeta.code=document.getElementById('mod-code').value; state.moduleMeta.name=document.getElementById('mod-name').value; state.moduleMeta.layer=document.getElementById('mod-layer').value; state.moduleMeta.sliceX=document.getElementById('slice-x').checked; state.moduleMeta.sliceY=document.getElementById('slice-y').checked; state.moduleMeta.sliceZ=document.getElementById('slice-z').checked; }
  function openSnapTest(pref = null) {
    if (!state.ports.length) return showToast('当前模块需要至少1个接口');
    const v = state.library.filter(m => m.ports && m.ports.length); if (!v.length) return showToast('模块库无带接口模块');
    state.snapTest.active = true; state.snapTest.libId = pref&&v.some(m=>m.id===pref)?pref:v[0].id; state.snapTest.targetPortId = state.ports[0].id; state.snapTest.sourcePortId = v.find(m=>m.id===state.snapTest.libId).ports[0].id; state.snapTest.extraRotDeg = 0;
    setForgeMode('snaptest');
    document.getElementById('snaptest-module-select').innerHTML = v.map(m=>`<option value="${m.id}" ${m.id===state.snapTest.libId?'selected':''}>${escapeHtml(m.name)}</option>`).join('');
    document.getElementById('snaptest-target-port').innerHTML = state.ports.map((p,i)=>`<option value="${p.id}">接口${i+1}</option>`).join('');
    document.getElementById('snaptest-source-port').innerHTML = v.find(m=>m.id===state.snapTest.libId).ports.map((p,i)=>`<option value="${p.id}">接口${i+1}</option>`).join('');
    rebuildSnapPreview();
  }
  function downloadJson(fn, obj) { openJsonExportModal(fn, obj); }
  let toastT = null; function showToast(msg) { const e=document.getElementById('toast'); e.textContent=msg; e.classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>e.classList.remove('show'),2400); }
  function escapeHtml(s) { return String(s||'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }


  // =========================================================================
  // 12. 配色系统、街区新增、展板多视口渲染、构件目录与 2K 出版级出图引擎
  // =========================================================================
  function syncBoardHeaderInputs() {
    const t = document.getElementById('board-project-title'); if (t) t.value = state.projectTitle;
    const s = document.getElementById('board-site-name'); if (s) s.value = state.siteName;
    const c = document.getElementById('board-drawing-code'); if (c) c.value = state.drawingCode;
  }

  function initPaletteSelectors() {
    const opts = Object.entries(PALETTES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
    ['board-palette-select', 'design-palette-select'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.innerHTML = opts; el.value = state.colorConfig.palette; }
    });
    syncPaletteUI();
  }

  function syncPaletteUI() {
    const pal = PALETTES[state.colorConfig.palette] || PALETTES.vermilion;
    const swHtml = pal.colors.map(c => `<span class="swatch-dot" style="background:#${c.toString(16).padStart(6,'0')}"></span>`).join('') +
      `<span class="text-[9px] font-mono-tech text-[#666666] ml-auto">#${state.colorConfig.seed}</span>`;
    ['board-palette-swatches', 'design-palette-swatches'].forEach(id => { const e = document.getElementById(id); if (e) e.innerHTML = swHtml; });
    ['board-palette-select', 'design-palette-select'].forEach(id => { const e = document.getElementById(id); if (e) e.value = state.colorConfig.palette; });
    ['board-color-mode', 'design-color-mode'].forEach(id => { const e = document.getElementById(id); if (e) e.value = state.colorConfig.mode; });
    const pct = Math.round((state.colorConfig.ratio != null ? state.colorConfig.ratio : 0.35) * 100);
    const dr = document.getElementById('design-color-ratio'); if (dr) dr.value = pct;
    const br = document.getElementById('bp-color-ratio'); if (br) br.value = pct;
    const bv = document.getElementById('bp-color-ratio-val'); if (bv) bv.textContent = pct + '%';
  }

  function applyColorChange() {
    syncPaletteUI();
    if (state.workspace === 'forge') rebuildForgeScene();
    else regenerateAllVolumes();
  }

  function addNewCityBlock() {
    const idx = state.cityBlocks.length + 1;
    const ang = idx * 0.9;
    const x = Math.round(Math.cos(ang) * 24);
    const z = Math.round(Math.sin(ang) * 24);
    const blk = { id: genId('city'), name: `自定义街区楼 ${idx}`, x, y: 6, z, w: 10, h: 12, d: 10, ry: 0, style: 'curtain_grid', windowDensity: 1.1, hasParapet: true, hasPenthouse: true, shade: 'light' };
    state.cityBlocks.push(blk);
    state.selectedCityId = blk.id;
    state.showCity = true;
    document.getElementById('chk-show-city').checked = true;
    setComposeMode('city');
    showToast(`已新增街区建筑：${blk.name}`);
  }

  function newBlankProject() {
    state.volumes = [];
    state.selectedVolumeId = null;
    state.projectTitle = '新建参数化离散方案';
    state.siteName = '自定义设计基地';
    state.drawingCode = 'C01';
    state.explodeRatio = 0;
    document.getElementById('slider-explode').value = 0;
    document.getElementById('explode-val').textContent = '0%';
    document.getElementById('board-explode-slider').value = 0;
    document.getElementById('board-explode-readout').textContent = '0.00';
    state.cityBlocks = createCityBlockPreset('waterfront');
    buildCityContext();
    syncBoardHeaderInputs();
    regenerateAllVolumes();
    switchWorkspace('compose');
    showToast('已创建全新空白项目，可自由添加或拉框绘制建筑形体');
  }

  function updateBoardMetricsAndGrammar() {
    const total = state.generatedInstances.length;
    const r = state.topoReport;
    const isoCnt = r.isolatedIds ? r.isolatedIds.size : 0;
    const allPct = total ? Math.round(((total - isoCnt) / total) * 100) : 100;
    const circPct = r.circTotal ? Math.round((r.circReachable / r.circTotal) * 100) : 100;
    const elInst = document.getElementById('board-stat-instances'); if (elInst) elInst.textContent = total;
    const elConn = document.getElementById('board-stat-conn'); if (elConn) elConn.textContent = allPct + '%';
    const elCirc = document.getElementById('board-stat-circ'); if (elCirc) elCirc.textContent = state.lang==='en' ? (r.circConnected ? 'OPTIMAL' : `${circPct}%`) : (r.circConnected ? '全部贯通' : `联通 ${circPct}%`);

    const counts = { L1: 0, L2: 0, L3: 0, L4: sceneryGroup.children.length, L5: state.cityBlocks.length };
    state.generatedInstances.forEach(i => { if (counts[i.layer] !== undefined) counts[i.layer]++; });
    Object.keys(counts).forEach(k => { const e = document.getElementById('cnt-' + k); if (e) e.textContent = counts[k]; });

    const gb = document.getElementById('board-grammar-badge');
    if (gb) {
      gb.textContent = state.lang==='en' ? ((r.allConnected && r.circConnected) ? 'SOLVER: 100% CONNECTED' : `UNLINKED (${r.isolatedIds.size}/${r.deadCircIds.size})`) : ((r.allConnected && r.circConnected) ? '拓扑与交通校验 100% 通过' : `待缝合 (${r.isolatedIds.size} 孤立 / ${r.deadCircIds.size} 断头)`);
    }

    // 实时绘制瑞士风节点语法 SVG
    const svgWrap = document.getElementById('board-grammar-svg');
    if (svgWrap) {
      svgWrap.innerHTML = `<svg viewBox="0 0 560 96" class="w-full h-full">
        <defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="#0D0D0D"/></marker></defs>
        <line x1="88" y1="48" x2="122" y2="48" stroke="#0D0D0D" stroke-width="1.2" marker-end="url(#arr)"/>
        <line x1="208" y1="48" x2="242" y2="48" stroke="#0D0D0D" stroke-width="1.2" marker-end="url(#arr)"/>
        <path d="M 328 48 C 344 48, 344 22, 362 22 L 456 22 C 468 22, 468 42, 474 44" fill="none" stroke="#0D0D0D" stroke-width="1.1"/>
        <line x1="328" y1="48" x2="360" y2="48" stroke="#0D0D0D" stroke-width="1.2" marker-end="url(#arr)"/>
        <line x1="446" y1="48" x2="472" y2="48" stroke="#0D0D0D" stroke-width="1.2" marker-end="url(#arr)"/>
        <path d="M 328 48 C 344 48, 344 74, 362 74 L 456 74 C 468 74, 468 54, 474 52" fill="none" stroke="#0D0D0D" stroke-width="1.1" stroke-dasharray="3 2"/>

        <rect x="6" y="30" width="82" height="36" fill="#FFFFFF" stroke="#0D0D0D" stroke-width="1.2"/>
        <text x="47" y="46" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0D0D0D">${state.lang==='en'?'SEED_SITE':'基地与街区'}</text>
        <text x="47" y="59" text-anchor="middle" font-size="8" font-family="monospace" fill="#666666">L5 · ${counts.L5} 栋</text>

        <rect x="124" y="30" width="84" height="36" fill="#FFFFFF" stroke="#0D0D0D" stroke-width="1.2"/>
        <text x="166" y="46" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0D0D0D">${state.lang==='en'?'TRUSS_TOWER':'垂直桁架塔'}</text>
        <text x="166" y="59" text-anchor="middle" font-size="8" font-family="monospace" fill="#666666">L1 · ${counts.L1} 件</text>

        <rect x="244" y="30" width="84" height="36" fill="#0D0D0D" stroke="#0D0D0D" stroke-width="1.2"/>
        <text x="286" y="46" text-anchor="middle" font-size="9.5" font-weight="700" fill="#FFFFFF">${state.lang==='en'?'BRIDGE_LINK':'线性交通连廊'}</text>
        <text x="286" y="59" text-anchor="middle" font-size="8" font-family="monospace" fill="#DCDCDC">L2 · ${counts.L2} 件</text>

        <rect x="362" y="30" width="84" height="36" fill="#FFFFFF" stroke="#0D0D0D" stroke-width="1.2"/>
        <text x="404" y="46" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0D0D0D">${state.lang==='en'?'PAVILION_BOX':'格栅核心展亭'}</text>
        <text x="404" y="59" text-anchor="middle" font-size="8" font-family="monospace" fill="#666666">L3 · ${counts.L3} 件</text>

        <rect x="474" y="30" width="80" height="36" fill="#FAFAFA" stroke="#0D0D0D" stroke-width="1.2"/>
        <text x="514" y="46" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0D0D0D">${state.lang==='en'?'FURNITURE_NODES':'微节点配景'}</text>
        <text x="514" y="59" text-anchor="middle" font-size="8" font-family="monospace" fill="#666666">L4 · ${counts.L4} 件</text>
      </svg>`;
    }
  }

  // 计算 3 个人眼透视相机位姿（自动对准当前建筑群核心，并支持“换视角”轮换）
  function getEyeLevelCameraSpecs() {
    const box = new THREE.Box3();
    if (generatedGroup.children.length) box.setFromObject(generatedGroup);
    else box.set(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 12, 10));
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const rad = Math.max(10, Math.max(s.x, s.z) * 0.72);
    const v = state.perspCamVariant % 3;
    const angShift = v * 0.65;
    return [
      { // 01 庭院广场 24mm 广角仰视
        fov: 62,
        pos: new THREE.Vector3(c.x - Math.cos(0.4 + angShift) * rad, 1.85, c.z + Math.sin(0.4 + angShift) * rad),
        target: new THREE.Vector3(c.x, Math.min(8, c.y + 1.5), c.z)
      },
      { // 02 高架连廊 35mm 中焦
        fov: 46,
        pos: new THREE.Vector3(c.x + Math.cos(0.8 + angShift) * rad * 0.78, Math.max(4.5, c.y * 0.75), c.z + Math.sin(0.8 + angShift) * rad * 0.78),
        target: new THREE.Vector3(c.x - 1.5, Math.max(3.5, c.y * 0.9), c.z - 1.5)
      },
      { // 03 展亭中庭 50mm 人眼特写
        fov: 38,
        pos: new THREE.Vector3(c.x + Math.sin(1.2 + angShift) * rad * 0.65, 2.2, c.z - Math.cos(1.2 + angShift) * rad * 0.65),
        target: new THREE.Vector3(c.x, Math.min(6.5, c.y * 0.8), c.z)
      }
    ];
  }

  let _boardRefreshTimer = null;
  function scheduleBoardViewsRefresh() {
    if (state.workspace !== 'board' || state.boardSubMode !== 'main') return;
    clearTimeout(_boardRefreshTimer);
    _boardRefreshTimer = setTimeout(renderBoardSecondaryViews, 80);
  }

  function renderSnapshotToCanvas(targetCanvas, cam, w, h) {
    if (!targetCanvas) return;
    targetCanvas.width = w; targetCanvas.height = h;
    const prevW = container.clientWidth, prevH = Math.max(1, container.clientHeight);
    const prevGizmo = gizmoGroup.visible;
    const prevVols = volumesGroup.visible;
    const prevGrid = gridGroup.visible;
    gizmoGroup.visible = false; volumesGroup.visible = false; gridGroup.visible = false;

    renderer.setSize(w, h, false);
    renderer.render(scene, cam);
    const ctx = targetCanvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(renderer.domElement, 0, 0, w, h);

    gizmoGroup.visible = prevGizmo; volumesGroup.visible = prevVols; gridGroup.visible = prevGrid;
    renderer.setSize(prevW, prevH, false);
  }

  function renderBoardSecondaryViews() { requestRender(2);
    if (state.workspace !== 'board' || state.boardSubMode !== 'main') return;
    const specs = getEyeLevelCameraSpecs();
    specs.forEach((sp, idx) => {
      const cv = document.getElementById('persp-canvas-' + idx);
      if (!cv) return;
      const cw = Math.max(220, cv.clientWidth || 240);
      const ch = Math.max(120, cv.clientHeight || 135);
      const cam = new THREE.PerspectiveCamera(sp.fov, cw / ch, 0.2, 400);
      cam.position.copy(sp.pos); cam.lookAt(sp.target);
      renderSnapshotToCanvas(cv, cam, cw, ch);
    });

    // 底部总平面图（正交顶视）
    const pcv = document.getElementById('plan-canvas');
    if (pcv) {
      const pw = Math.max(260, pcv.clientWidth || 320);
      const ph = Math.max(96, pcv.clientHeight || 110);
      const asp = pw / ph;
      const zoom = 26;
      const pCam = new THREE.OrthographicCamera(-zoom * asp, zoom * asp, zoom, -zoom, 0.1, 300);
      pCam.position.set(0, 95, 0);
      pCam.up.set(0, 0, -1);
      pCam.lookAt(0, 0, 0);
      renderSnapshotToCanvas(pcv, pCam, pw, ph);
    }
    renderer.render(scene, activeCamera);
  }

  // 构件目录图版（参考图2）
  function renderModuleCatalogBoard() {
    const grid = document.getElementById('catalog-grid');
    if (!grid) return;
    grid.innerHTML = state.library.map((m, idx) => `
      <div class="border border-[#0D0D0D] bg-white flex flex-col cursor-pointer hover:bg-[#FAFAFA]" data-cat-mod="${m.id}">
        <div class="px-2 py-1.5 border-b border-[#EAEAEA] flex items-center justify-between text-[10px]">
          <span class="font-bold font-mono-tech">${String(idx+1).padStart(2,'0')} // ${escapeHtml(m.name)}</span>
          <span class="text-[9px] text-[#666666] font-mono-tech">${m.layer}</span>
        </div>
        <div class="h-36 flex items-center justify-center bg-white relative p-2">
          <canvas id="cat-cv-${m.id}" class="w-full h-full block"></canvas>
          <span class="absolute bottom-1 right-2 text-[9px] font-mono-tech text-[#555555]">接口 ${(m.ports||[]).length} · 构件 ${(m.primitives||[]).length}</span>
        </div>
      </div>`).join('');

    grid.querySelectorAll('[data-cat-mod]').forEach(card => card.addEventListener('click', () => {
      const m = state.library.find(x => x.id === card.dataset.catMod);
      if (!m) return;
      state.primitives = JSON.parse(JSON.stringify(m.primitives));
      state.ports = JSON.parse(JSON.stringify(m.ports));
      state.moduleMeta = { code: m.code, name: m.name, layer: m.layer, sliceX: !!(m.slice && m.slice.x), sliceY: !!(m.slice && m.slice.y), sliceZ: !!(m.slice && m.slice.z) };
      syncMetaInputs();
      switchWorkspace('forge');
      showToast(`已载入模块至工坊：${m.name}`);
    }));

    // 用临时单模块场景渲染每张等轴测目录缩略图
    const prevForge = forgeRootGroup.visible, prevComp = composeRootGroup.visible, prevGrid = gridGroup.visible, prevGiz = gizmoGroup.visible;
    forgeRootGroup.visible = false; composeRootGroup.visible = false; gridGroup.visible = false; gizmoGroup.visible = false;
    const tempGrp = new THREE.Group();
    scene.add(tempGrp);
    const prevW = container.clientWidth, prevH = Math.max(1, container.clientHeight);

    state.library.forEach((m, idx) => {
      const cv = document.getElementById('cat-cv-' + m.id);
      if (!cv) return;
      while (tempGrp.children.length) tempGrp.remove(tempGrp.children[0]);
      _colorContext = { active: true, seed: state.colorConfig.seed, layer: m.layer || 'L3', instIdx: idx + 1, partCounter: 1 };
      (m.primitives || []).forEach(p => tempGrp.add(buildPrimitiveGroup(p, false)));
      const box = new THREE.Box3().setFromObject(tempGrp);
      const c = box.getCenter(new THREE.Vector3());
      const sz = box.getSize(new THREE.Vector3());
      const rad = Math.max(2.5, Math.max(sz.x, sz.y, sz.z) * 0.82);
      const cw = 260, ch = 170, asp = cw / ch;
      const iso = new THREE.OrthographicCamera(-rad * asp, rad * asp, rad, -rad, 0.1, 200);
      iso.position.set(c.x + 24, c.y + 18, c.z + 24);
      iso.lookAt(c);
      cv.width = cw; cv.height = ch;
      renderer.setSize(cw, ch, false);
      renderer.render(scene, iso);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(renderer.domElement, 0, 0, cw, ch);
    });

    scene.remove(tempGrp);
    forgeRootGroup.visible = prevForge; composeRootGroup.visible = prevComp; gridGroup.visible = prevGrid; gizmoGroup.visible = prevGiz;
    renderer.setSize(prevW, prevH, false);

    // 右侧规则摘要
    const sum = document.getElementById('catalog-grammar-summary');
    if (sum) {
      sum.innerHTML = `
        <div class="border border-[#0D0D0D] bg-white p-2.5 space-y-1">
          <div class="font-bold">当前项目：${escapeHtml(state.projectTitle)}</div>
          <div class="text-[#555555]">模块库总数：${state.library.length} 类离散构件</div>
          <div class="text-[#555555]">已生成实例：${state.generatedInstances.length} 个</div>
          <div class="text-[#555555]">配色方案：${(PALETTES[state.colorConfig.palette]||PALETTES.mono).label}</div>
        </div>
        <div class="border border-[#DCDCDC] bg-white p-2.5 space-y-1">
          <div class="font-bold">拓扑连通校验</div>
          <div>全体相连：${state.topoReport.allConnected ? '✓ 100% 连通' : '⚠ 存在孤立块'}</div>
          <div>交通流线：${state.topoReport.circConnected ? '✓ 全部贯通' : '⚠ 存在未通节点'}</div>
        </div>`;
    }
  }

  // =========================================================================
  // 13. 真正 2K (2560 × 1440) 出版级瑞士网格竞赛展板导出引擎
  // =========================================================================
  function captureHighResGL(cam, w, h) {
    const prevW = container.clientWidth, prevH = Math.max(1, container.clientHeight);
    const prevGiz = gizmoGroup.visible, prevVols = volumesGroup.visible, prevGrid = gridGroup.visible;
    gizmoGroup.visible = false; volumesGroup.visible = false; gridGroup.visible = false;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    if (cam.isPerspectiveCamera) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
    else if (cam.isOrthographicCamera) {
      const asp = w / h;
      const halfH = (cam.top - cam.bottom) / 2;
      cam.left = -halfH * asp; cam.right = halfH * asp;
      cam.updateProjectionMatrix();
    }
    renderer.render(scene, cam);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(renderer.domElement, 0, 0, w, h);

    gizmoGroup.visible = prevGiz; volumesGroup.visible = prevVols; gridGroup.visible = prevGrid;
    applyWebGLBudgetSize(prevW, prevH);
    updateCamera();
    return c;
  }

  function export2KMainView() {
    showToast('正在渲染 2K 主视图 (2560×1440)...');
    setTimeout(() => {
      const W = 2560, H = 1440;
      const mainImg = captureHighResGL(activeCamera.clone(), W, H);
      const out = document.createElement('canvas'); out.width = W; out.height = H;
      const ctx = out.getContext('2d');
      ctx.drawImage(mainImg, 0, 0);
      // 出版级左下角角标与比例尺
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(44, H - 120, 560, 76);
      ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 2;
      ctx.strokeRect(44, H - 120, 560, 76);
      ctx.fillStyle = '#0D0D0D';
      ctx.font = 'bold 26px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText(`轴测 // 离散  ·  ${state.projectTitle}`, 64, H - 82);
      ctx.font = '16px "JetBrains Mono",monospace';
      ctx.fillStyle = '#555555';
      ctx.fillText(`CODE: ${state.drawingCode}   SITE: ${state.siteName}   INSTANCES: ${state.generatedInstances.length}   2560×1440 (2K)`, 64, H - 56);

      saveCanvasImageToAlbum(out, '2K 纯主视图 (' + state.drawingCode + ')');
    }, 30);
  }

  function export2KBoard() {
    showToast('正在高精度合成 2K 竞赛展板 (2560×1440)...');
    setTimeout(() => {
      const W = 2560, H = 1440;
      const out = document.createElement('canvas'); out.width = W; out.height = H;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);

      const headH = 128, footH = 260, leftW = 540, rightW = 380;
      const mainX = leftW, mainY = headH, mainW = W - leftW - rightW, mainH = H - headH - footH;

      // 1. 渲染 5 个高分辨率 3D 视口
      const mainImg = captureHighResGL(activeCamera.clone(), mainW, mainH);
      ctx.drawImage(mainImg, mainX, mainY, mainW, mainH);

      const specs = getEyeLevelCameraSpecs();
      const pPad = 24, pBoxW = leftW - pPad * 2, pBoxH = Math.floor((mainH - 120) / 3) - 24;
      specs.forEach((sp, i) => {
        const cam = new THREE.PerspectiveCamera(sp.fov, pBoxW / pBoxH, 0.2, 400);
        cam.position.copy(sp.pos); cam.lookAt(sp.target);
        const img = captureHighResGL(cam, pBoxW, pBoxH);
        const py = headH + 66 + i * (pBoxH + 46);
        const titles = ['01 // 庭院广场视角', '02 // 高架连廊视角', '03 // 展亭中庭视角'];
        const cams = ['CAM_01 · 24mm', 'CAM_02 · 35mm', 'CAM_03 · 50mm'];
        ctx.fillStyle = '#0D0D0D'; ctx.font = 'bold 18px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText(titles[i], pPad, py - 10);
        ctx.drawImage(img, pPad, py, pBoxW, pBoxH);
        ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 2; ctx.strokeRect(pPad, py, pBoxW, pBoxH);
        ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillRect(pPad + pBoxW - 148, py + pBoxH - 28, 142, 22);
        ctx.strokeRect(pPad + pBoxW - 148, py + pBoxH - 28, 142, 22);
        ctx.fillStyle = '#0D0D0D'; ctx.font = '13px "JetBrains Mono",monospace';
        ctx.fillText(cams[i], pPad + pBoxW - 140, py + pBoxH - 12);
      });

      // 底部总平面图
      const planX = 1660, planY = H - footH + 48, planW = W - planX - 28, planH = footH - 68;
      const pAsp = planW / planH, pZoom = 26;
      const pCam = new THREE.OrthographicCamera(-pZoom * pAsp, pZoom * pAsp, pZoom, -pZoom, 0.1, 300);
      pCam.position.set(0, 95, 0); pCam.up.set(0, 0, -1); pCam.lookAt(0, 0, 0);
      const planImg = captureHighResGL(pCam, planW, planH);
      ctx.drawImage(planImg, planX, planY, planW, planH);
      ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 2; ctx.strokeRect(planX, planY, planW, planH);

      // 2. 绘制瑞士网格主分割线
      ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 2.5;
      ctx.strokeRect(1, 1, W - 2, H - 2);
      const line = (x1,y1,x2,y2) => { ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); };
      line(0, headH, W, headH);
      line(0, H - footH, W, H - footH);
      line(leftW, headH, leftW, H - footH);
      line(W - rightW, headH, W - rightW, H - footH);
      line(W - 220, 0, W - 220, headH);
      line(640, H - footH, 640, H);
      line(1632, H - footH, 1632, H);

      // 3. 顶部标题区文字
      ctx.fillStyle = '#0D0D0D';
      ctx.font = 'bold 46px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('轴测 // 离散', 32, 62);
      ctx.font = '600 22px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText(state.projectTitle, 320, 58);
      ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillStyle = '#555555';
      ctx.fillText(`参数化离散建筑生成系统 · 基地：${state.siteName}   |   配色：${(PALETTES[state.colorConfig.palette]||PALETTES.mono).label}`, 32, 100);

      // 右上角统计信息与图框号
      const r = state.topoReport;
      const tot = state.generatedInstances.length;
      const connPct = tot ? Math.round(((tot - (r.isolatedIds ? r.isolatedIds.size : 0)) / tot) * 100) : 100;
      ctx.textAlign = 'right'; ctx.fillStyle = '#0D0D0D';
      ctx.font = '16px "JetBrains Mono",monospace';
      ctx.fillText(`构件总数: ${tot}  |  连通率: ${connPct}%  |  交通流线: ${r.circConnected ? '全部贯通' : '待贯通'}`, W - 244, 48);
      ctx.fillStyle = '#555555';
      ctx.fillText(`[30°/60° 正交轴测]  [爆炸系数: ${Math.round(state.explodeRatio*100)}%]  [2560×1440 2K]`, W - 244, 92);
      ctx.textAlign = 'center'; ctx.fillStyle = '#0D0D0D';
      ctx.font = 'bold 54px "JetBrains Mono",monospace';
      ctx.fillText(state.drawingCode, W - 110, 74);
      ctx.font = '15px "PingFang SC",sans-serif'; ctx.fillStyle = '#555555';
      ctx.fillText('比例 1:200 · 竞赛展板', W - 110, 108);
      ctx.textAlign = 'left';

      // 左栏标题
      ctx.fillStyle = '#0D0D0D'; ctx.font = 'bold 22px "PingFang SC",sans-serif';
      ctx.fillText('人眼透视视口 // PERSPECTIVES', 24, headH + 40);

      // 4. 右栏：垂直爆炸标尺 + 五大系统图例 + 配色色板
      const rx = W - rightW + 28;
      ctx.fillStyle = '#0D0D0D'; ctx.font = 'bold 22px "PingFang SC",sans-serif';
      ctx.fillText('分层爆炸标尺', rx, headH + 42);
      const trackX = rx + 26, trackTop = headH + 86, trackH = 380;
      ctx.lineWidth = 4; line(trackX, trackTop, trackX, trackTop + trackH);
      const ticks = [[0,'1.0 [完全爆炸]'],[0.25,'0.75'],[0.5,'0.50 [半拆解]'],[0.75,'0.25'],[1,'0.0 [合拢]']];
      ctx.font = '16px "JetBrains Mono",monospace'; ctx.lineWidth = 2;
      ticks.forEach(([f, lbl]) => {
        const ty = trackTop + f * trackH;
        line(trackX - 10, ty, trackX + 18, ty);
        ctx.fillText(lbl, trackX + 28, ty + 6);
      });
      const curY = trackTop + (1 - state.explodeRatio) * trackH;
      ctx.fillStyle = '#0D0D0D'; ctx.fillRect(trackX - 16, curY - 10, 32, 20);

      // 五大系统图例
      const counts = { L1:0, L2:0, L3:0, L4:sceneryGroup.children.length, L5:state.cityBlocks.length };
      state.generatedInstances.forEach(i => { if (counts[i.layer] !== undefined) counts[i.layer]++; });
      const legItems = [
        ['L1 · 高空垂直系统', counts.L1], ['L2 · 线性交通连廊', counts.L2],
        ['L3 · 核心体量展亭', counts.L3], ['L4 · 微节点与配景', counts.L4], ['L5 · 共享基地街区', counts.L5]
      ];
      let ly = headH + 530;
      ctx.font = 'bold 18px "PingFang SC",sans-serif'; ctx.fillText('五大空间系统统计', rx, ly);
      ly += 18;
      legItems.forEach(([label, cnt]) => {
        ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 1.5; ctx.strokeRect(rx, ly, rightW - 56, 44);
        ctx.fillStyle = '#0D0D0D'; ctx.font = '16px "PingFang SC",sans-serif'; ctx.fillText(label, rx + 14, ly + 28);
        ctx.textAlign = 'right'; ctx.font = 'bold 16px "JetBrains Mono",monospace'; ctx.fillText(String(cnt), rx + rightW - 70, ly + 28);
        ctx.textAlign = 'left'; ly += 54;
      });

      // 配色色块
      const pal = PALETTES[state.colorConfig.palette] || PALETTES.mono;
      ly += 14;
      ctx.font = 'bold 16px "PingFang SC",sans-serif'; ctx.fillText(`配色：${pal.label}`, rx, ly);
      ly += 14;
      pal.colors.forEach((hex, i) => {
        ctx.fillStyle = '#' + hex.toString(16).padStart(6, '0');
        ctx.fillRect(rx + i * 52, ly, 42, 26);
        ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 1.2; ctx.strokeRect(rx + i * 52, ly, 42, 26);
      });

      // 5. 底部三栏：参数控制 | 节点语法图 | 总平面图标题与比例尺
      ctx.fillStyle = '#0D0D0D'; ctx.font = 'bold 20px "PingFang SC",sans-serif';
      ctx.fillText('参数演算配置', 28, H - footH + 38);
      const pRows = [
        ['聚合填充密度', document.getElementById('bp-density').value + '%', parseInt(document.getElementById('bp-density').value,10)/100],
        ['纵向生长倾向', document.getElementById('bp-vertical').value + '%', parseInt(document.getElementById('bp-vertical').value,10)/100],
        ['彩色点缀比例', Math.round((state.colorConfig.ratio||0)*100) + '%', state.colorConfig.ratio||0],
        ['街区细部密度', Math.round(state.cityDetailLevel*100) + '%', state.cityDetailLevel]
      ];
      pRows.forEach(([nm, txt, v], idx) => {
        const y = H - footH + 84 + idx * 44;
        ctx.font = '16px "PingFang SC",sans-serif'; ctx.fillStyle = '#333333'; ctx.fillText(nm, 28, y);
        ctx.strokeStyle = '#8C8C8C'; ctx.lineWidth = 2; line(170, y - 5, 520, y - 5);
        ctx.fillStyle = '#0D0D0D'; ctx.fillRect(170 + Math.min(1, Math.max(0, v)) * 340, y - 13, 14, 16);
        ctx.font = 'bold 16px "JetBrains Mono",monospace'; ctx.fillText(txt, 540, y);
      });

      // 底部中栏：节点语法图
      ctx.fillStyle = '#0D0D0D'; ctx.font = 'bold 20px "PingFang SC",sans-serif';
      ctx.fillText('节点语法与拓扑聚合关系图', 668, H - footH + 38);
      const nodes = [
        ['基地街区', `L5 · ${counts.L5}`, false], ['垂直桁架塔', `L1 · ${counts.L1}`, false],
        ['线性交通连廊', `L2 · ${counts.L2}`, true], ['格栅核心展亭', `L3 · ${counts.L3}`, false],
        ['微节点配景', `L4 · ${counts.L4}`, false]
      ];
      nodes.forEach(([t1, t2, dark], i) => {
        const nx = 674 + i * 188, ny = H - footH + 106, nw = 154, nh = 74;
        if (i < nodes.length - 1) { ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 2; line(nx + nw, ny + nh/2, nx + 188, ny + nh/2); }
        ctx.fillStyle = dark ? '#0D0D0D' : '#FFFFFF'; ctx.fillRect(nx, ny, nw, nh);
        ctx.strokeStyle = '#0D0D0D'; ctx.lineWidth = 2; ctx.strokeRect(nx, ny, nw, nh);
        ctx.textAlign = 'center';
        ctx.fillStyle = dark ? '#FFFFFF' : '#0D0D0D'; ctx.font = 'bold 17px "PingFang SC",sans-serif'; ctx.fillText(t1, nx + nw/2, ny + 32);
        ctx.fillStyle = dark ? '#DCDCDC' : '#666666'; ctx.font = '14px "JetBrains Mono",monospace'; ctx.fillText(t2, nx + nw/2, ny + 56);
        ctx.textAlign = 'left';
      });

      // 底部右栏：总平面图标题、比例尺与指北针
      ctx.fillStyle = '#0D0D0D'; ctx.font = 'bold 20px "PingFang SC",sans-serif';
      ctx.fillText('总平面图 // THE WHOLE FIELD IN PLAN', planX, H - footH + 36);
      // 比例尺
      const sx = planX + 18, sy = planY + planH - 36;
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillRect(sx - 8, sy - 10, 176, 38);
      ctx.fillStyle = '#0D0D0D'; ctx.fillRect(sx, sy, 40, 8);
      ctx.strokeRect(sx + 40, sy, 40, 8); ctx.fillRect(sx + 80, sy, 80, 8);
      ctx.font = '12px "JetBrains Mono",monospace'; ctx.fillText('0     5    10        20m', sx, sy + 24);
      // 指北针
      const nx = planX + planW - 32, ny = planY + planH - 28;
      ctx.beginPath(); ctx.arc(nx, ny, 18, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0D0D0D'; ctx.font = 'bold 16px "JetBrains Mono",monospace'; ctx.textAlign = 'center'; ctx.fillText('N', nx, ny + 6); ctx.textAlign = 'left';

      saveCanvasImageToAlbum(out, '2K 高清竞赛展板 (' + state.drawingCode + ')');
    }, 40);
  }


  // =========================================================================
  // 14. 全界面中英文实时切换引擎 (ZH / EN)
  // =========================================================================
  const I18N = {
    zh: {
      board_subtitle: '参数化离散建筑生成系统 · 竞赛级建筑展板',
      site_prefix: '基地：',
      st_status: '状态', st_simulating: '实时推演', st_modules: '构件', st_conn: '连通率', st_flow: '流线',
      sub_main: '[ 综合竞赛展板 ]', sub_catalog: '[ 构件目录图版 ]',
      v_axon: '[ 30°/60° 轴测 ]', v_top: '[ 顶视 ]', v_front: '[ 立面 ]', v_persp: '[ 透视 ]', v_wire: '[ 纯线稿 ]',
      scale_badge: '比例 1:200 · 2K',
      btn_enter_design: '进入设计界面 →', btn_new_proj: '＋ 新建项目', btn_export_2k: '⬇ 导出 2K 高清展板', btn_export_main: '纯主图',
      export_2k_short: '导出 2K',
      persp_title: '人眼透视视口', btn_cycle_cams: '换视角',
      cam_01: '01 // 庭院广场视角', cam_02: '02 // 高架连廊视角', cam_03: '03 // 展亭中庭视角',
      explode_title: '分层爆炸', exp_10: '1.0 [完全爆炸]', exp_05: '0.50 [半拆解]', exp_00: '0.0 [合拢状态]',
      legend_title: '五大空间系统 (点击显隐)',
      leg_L1: 'L1 · 高空垂直系统', leg_L2: 'L2 · 线性交通连廊', leg_L3: 'L3 · 核心体量展亭', leg_L4: 'L4 · 微节点与配景', leg_L5: 'L5 · 共享基地街区',
      color_title: '构件配色随机上色', btn_reroll: '🎲 随机换色',
      btn_callouts: '标注引线', btn_scenery: '树人配景', btn_forge: '模块工坊',
      param_title: '实时参数微调', param_sub: '实时演算',
      p_density: '聚合填充密度', p_vertical: '纵向生长倾向', p_color: '彩色点缀占比', p_city: '街区立面细节',
      grammar_title: '节点语法与拓扑聚合图', btn_stitch: '一键缝合贯通',
      plan_title: '总平面图 // 全域俯视',
      ws_board: '★ 出图展板', ws_forge: '① 模块工坊', ws_compose: '② 空间组合与生成'
    },
    en: {
      board_subtitle: 'PARAMETRIC DISCRETE ARCHITECTURE ENGINE // EXHIBITION BOARD',
      site_prefix: 'SITE: ',
      st_status: 'STATUS', st_simulating: 'SIMULATING', st_modules: 'MODULES', st_conn: 'CONNECTIVITY', st_flow: 'FLOW',
      sub_main: '[ EXHIBITION BOARD ]', sub_catalog: '[ MODULE CATALOG ]',
      v_axon: '[ AXONOMETRIC 30°/60° ]', v_top: '[ TOP ]', v_front: '[ FRONT ]', v_persp: '[ PERSP ]', v_wire: '[ WIREFRAME ]',
      scale_badge: 'SCALE 1:200 · 2K',
      btn_enter_design: 'BUILD MODE →', btn_new_proj: '+ NEW PROJECT', btn_export_2k: '⬇ EXPORT 2K BOARD', btn_export_main: 'VIEW ONLY',
      export_2k_short: 'EXPORT 2K',
      persp_title: 'HUMAN-EYE PERSPECTIVES', btn_cycle_cams: 'CYCLE CAMS',
      cam_01: '01 // COURTYARD PLAZA', cam_02: '02 // ELEVATED PROMENADE', cam_03: '03 // PAVILION ATRIUM',
      explode_title: 'EXPLODE', exp_10: '1.0 [EXPLODED]', exp_05: '0.50 [HALF]', exp_00: '0.0 [ASSEMBLED]',
      legend_title: 'FIVE SPATIAL SYSTEMS',
      leg_L1: 'L1 // AIR SYSTEMS', leg_L2: 'L2 // GROUND LINKS', leg_L3: 'L3 // BUILDINGS + DEVICES', leg_L4: 'L4 // FURNITURE POINTS', leg_L5: 'L5 // SHARED GROUND',
      color_title: 'COMPONENT COLORING', btn_reroll: '🎲 RANDOMIZE',
      btn_callouts: 'CALLOUTS', btn_scenery: 'TREES & SCALE', btn_forge: 'MODULE FORGE',
      param_title: 'PARAMETER CONTROLS', param_sub: 'LIVE SOLVER',
      p_density: 'AGGREGATION', p_vertical: 'VERTICAL BIAS', p_color: 'COLOR ACCENT', p_city: 'URBAN DETAIL',
      grammar_title: 'NODE GRAMMAR // ASSEMBLY GRAPH', btn_stitch: 'AUTO-STITCH',
      plan_title: 'THE WHOLE FIELD IN PLAN',
      ws_board: '★ EXHIBITION', ws_forge: '① MODULE FORGE', ws_compose: '② MASSING & SOLVER'
    }
  };

  function setLanguage(lang) { requestRender(2);
    state.lang = lang === 'en' ? 'en' : 'zh';
    const dict = I18N[state.lang];
    document.querySelectorAll('[data-lang-btn]').forEach(b => b.classList.toggle('active', b.dataset.langBtn === state.lang));
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n;
      if (dict[k] !== undefined) el.textContent = dict[k];
    });
    const bs = document.getElementById('board-brand-sub');
    if (bs) bs.textContent = state.lang === 'en' ? 'SYSTEM v2.0' : '轴测·离散';
    document.getElementById('ws-tab-board').textContent = dict.ws_board;
    document.getElementById('ws-tab-forge').textContent = dict.ws_forge;
    document.getElementById('ws-tab-compose').textContent = dict.ws_compose;

    if (state.drawingCode === 'C15') {
      state.projectTitle = state.lang === 'en' ? 'CENTURY SQUARE // URBAN AGGREGATION' : '世纪广场 · 离散空中聚落';
      state.siteName = state.lang === 'en' ? 'CENTURY SQUARE CORE' : '世纪广场核心区';
      syncBoardHeaderInputs();
    }
    // 清除旧语言标注节点以即时刷新双语 3D 引线
    badgeLayer.querySelectorAll('[data-badge-id^="board_"]').forEach(n => n.remove());
    updateBoardMetricsAndGrammar();
    showToast(state.lang === 'en' ? 'Switched to English UI' : '已切换为简体中文界面');
  }

  // 绑定所有事件

  // 展板导航与项目控制事件
  document.querySelectorAll('[data-lang-btn]').forEach(b => b.addEventListener('click', () => setLanguage(b.dataset.langBtn)));
  document.getElementById('ws-tab-board').addEventListener('click', () => switchWorkspace('board'));
  document.getElementById('btn-goto-board').addEventListener('click', () => switchWorkspace('board'));
  document.getElementById('btn-left-goto-board').addEventListener('click', () => switchWorkspace('board'));
  document.getElementById('btn-enter-design').addEventListener('click', () => switchWorkspace('compose'));
  document.getElementById('btn-board-enter-forge').addEventListener('click', () => switchWorkspace('forge'));
  document.getElementById('btn-board-new-project').addEventListener('click', newBlankProject);
  document.getElementById('btn-design-new-project').addEventListener('click', newBlankProject);
  document.getElementById('btn-export-2k-board').addEventListener('click', export2KBoard);
  document.getElementById('btn-export-2k-main').addEventListener('click', export2KMainView);

  document.getElementById('board-project-title').addEventListener('input', e => { state.projectTitle = e.target.value; });
  document.getElementById('board-site-name').addEventListener('input', e => { state.siteName = e.target.value; });
  document.getElementById('board-drawing-code').addEventListener('input', e => { state.drawingCode = e.target.value; });

  document.querySelectorAll('[data-board-sub]').forEach(b => b.addEventListener('click', () => setBoardSubMode(b.dataset.boardSub)));
  document.getElementById('btn-catalog-back-main').addEventListener('click', () => setBoardSubMode('main'));
  document.getElementById('btn-catalog-to-compose').addEventListener('click', () => switchWorkspace('compose'));
  document.getElementById('btn-catalog-new-mod').addEventListener('click', () => { switchWorkspace('forge'); openNewMod(); });

  document.querySelectorAll('[data-bview]').forEach(b => b.addEventListener('click', () => {
    setViewPreset(b.dataset.bview);
    document.querySelectorAll('[data-bview]').forEach(x => x.classList.toggle('active', x === b));
  }));
  document.getElementById('btn-board-wireframe').addEventListener('click', e => {
    state.wireframeOnly = !state.wireframeOnly;
    e.currentTarget.classList.toggle('active', state.wireframeOnly);
    regenerateAllVolumes();
  });
  document.getElementById('btn-board-callouts').addEventListener('click', e => { requestRender(2);
    state.showBoardCallouts = !state.showBoardCallouts;
    e.currentTarget.classList.toggle('active', state.showBoardCallouts);
  });
  document.getElementById('btn-board-scenery').addEventListener('click', e => {
    state.showScenery = !state.showScenery;
    e.currentTarget.classList.toggle('active', state.showScenery);
    document.getElementById('chk-show-scenery').checked = state.showScenery;
    buildSceneryLayer(); scheduleBoardViewsRefresh();
  });
  document.getElementById('board-preset-select').addEventListener('change', e => {
    loadCompetitionPreset(e.target.value);
    setTimeout(renderBoardSecondaryViews, 60);
  });
  document.getElementById('btn-refresh-persps').addEventListener('click', () => {
    state.perspCamVariant = (state.perspCamVariant + 1) % 3;
    renderBoardSecondaryViews();
    showToast('已切换人眼透视机位');
  });
  document.querySelectorAll('[data-focus-cam]').forEach(card => card.addEventListener('click', () => {
    const idx = parseInt(card.dataset.focusCam, 10) || 0;
    const sp = getEyeLevelCameraSpecs()[idx];
    if (!sp) return;
    activeCamera = perspCam;
    camState.target.copy(sp.target);
    const diff = sp.pos.clone().sub(sp.target);
    camState.distance = diff.length();
    camState.phi = Math.asin(Math.max(-0.9, Math.min(0.9, diff.y / camState.distance)));
    camState.theta = Math.atan2(diff.x, diff.z);
    updateCamera();
    showToast(`主视口已切换至人眼视角 CAM_0${idx+1}`);
  }));

  // 展板垂直爆炸标尺（与设计区爆炸滑块双向联动）
  document.getElementById('board-explode-slider').addEventListener('input', e => {
    const val = parseInt(e.target.value, 10);
    state.explodeRatio = val / 100;
    document.getElementById('board-explode-readout').textContent = state.explodeRatio.toFixed(2);
    document.getElementById('slider-explode').value = val;
    document.getElementById('explode-val').textContent = val + '%';
    renderer.shadowMap.needsUpdate = true; applyExplodeTransform();
  });

  // 五大系统图例显隐开关
  document.querySelectorAll('[data-layer-toggle]').forEach(pill => pill.addEventListener('click', () => {
    const k = pill.dataset.layerToggle;
    state.layerVisibility[k] = !state.layerVisibility[k];
    pill.classList.toggle('off', !state.layerVisibility[k]);
    renderer.shadowMap.needsUpdate = true; applyExplodeTransform();
  }));

  // 配色与构件随机上色控制（展板与设计区双向联动）
  ['board-palette-select', 'design-palette-select'].forEach(id => document.getElementById(id).addEventListener('change', e => {
    state.colorConfig.palette = e.target.value;
    if (state.colorConfig.mode === 'off' && e.target.value !== 'mono') state.colorConfig.mode = 'part';
    applyColorChange();
  }));
  ['board-color-mode', 'design-color-mode'].forEach(id => document.getElementById(id).addEventListener('change', e => {
    state.colorConfig.mode = e.target.value;
    applyColorChange();
  }));
  ['btn-board-reroll-color', 'btn-design-reroll-color'].forEach(id => document.getElementById(id).addEventListener('click', () => {
    state.colorConfig.seed = Math.floor(Math.random() * 9999) + 1;
    if (state.colorConfig.mode === 'off') state.colorConfig.mode = 'part';
    applyColorChange();
    showToast(`已随机重摇构件配色 (#${state.colorConfig.seed})`);
  }));
  document.getElementById('design-color-ratio').addEventListener('change', e => {
    state.colorConfig.ratio = Math.max(0, Math.min(1, (parseFloat(e.target.value) || 0) / 100));
    applyColorChange();
  });

  // 展板底部实时参数微调
  document.getElementById('bp-density').addEventListener('input', e => {
    const v = parseInt(e.target.value, 10);
    document.getElementById('bp-density-val').textContent = v + '%';
    state.volumes.forEach(vol => { vol.params.fillDensity = v / 100; });
    regenerateAllVolumes();
  });
  document.getElementById('bp-vertical').addEventListener('input', e => {
    const v = parseInt(e.target.value, 10);
    document.getElementById('bp-vertical-val').textContent = v + '%';
    state.volumes.forEach(vol => { vol.params.verticalBias = v / 100; });
    regenerateAllVolumes();
  });
  document.getElementById('bp-color-ratio').addEventListener('input', e => {
    const v = parseInt(e.target.value, 10);
    document.getElementById('bp-color-ratio-val').textContent = v + '%';
    state.colorConfig.ratio = v / 100;
    applyColorChange();
  });
  document.getElementById('bp-city-detail').addEventListener('input', e => {
    const v = parseInt(e.target.value, 10);
    document.getElementById('bp-city-detail-val').textContent = v + '%';
    state.cityDetailLevel = v / 100;
    buildCityContext(); scheduleBoardViewsRefresh();
  });
  document.getElementById('btn-board-auto-stitch').addEventListener('click', () => {
    autoStitchGraph(false); autoStitchGraph(true);
  });

  // 街区编辑模式与街区预设控制
  document.getElementById('cmode-city').addEventListener('click', () => setComposeMode(state.composeMode === 'city' ? 'select' : 'city'));
  document.getElementById('btn-exit-city-mode').addEventListener('click', () => setComposeMode('select'));
  document.getElementById('btn-add-city-block').addEventListener('click', addNewCityBlock);
  document.getElementById('btn-apply-city-preset').addEventListener('click', () => {
    const key = document.getElementById('city-preset-select').value;
    state.cityBlocks = createCityBlockPreset(key);
    state.selectedCityId = (state.cityBlocks[0] && state.cityBlocks[0].id) || null;
    buildCityContext(); renderComposeInspector(); updateBoardMetricsAndGrammar(); scheduleBoardViewsRefresh();
    showToast('已切换周边街区格局');
  });
  document.getElementById('chk-show-scenery').addEventListener('change', e => {
    state.showScenery = e.target.checked;
    document.getElementById('btn-board-scenery').classList.toggle('active', state.showScenery);
    buildSceneryLayer(); scheduleBoardViewsRefresh();
  });

  document.getElementById('ws-tab-forge').addEventListener('click', () => switchWorkspace('forge'));
  document.getElementById('ws-tab-compose').addEventListener('click', () => switchWorkspace('compose'));
  document.getElementById('btn-goto-forge-from-compose').addEventListener('click', () => switchWorkspace('forge'));
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setViewPreset(b.dataset.view)));
  document.getElementById('btn-reset-cam').addEventListener('click', () => { camState.target.set(0, state.workspace==='compose'?4.5:1.8, 0); setViewPreset(state.viewMode); });
  document.getElementById('gizmo-translate').addEventListener('click', () => setGizmoMode('translate'));
  document.getElementById('gizmo-rotate').addEventListener('click', () => setGizmoMode('rotate'));
  document.getElementById('gizmo-scale').addEventListener('click', () => setGizmoMode('scale'));

  document.getElementById('mode-select').addEventListener('click', () => setForgeMode('select'));
  document.getElementById('mode-port').addEventListener('click', () => setForgeMode(state.mode==='port'?'select':'port'));
  document.getElementById('mode-snaptest').addEventListener('click', () => state.mode==='snaptest'?setForgeMode('select'):openSnapTest());
  document.getElementById('btn-exit-port-mode').addEventListener('click', () => setForgeMode('select'));
  document.getElementById('btn-exit-snaptest').addEventListener('click', () => setForgeMode('select'));
  document.getElementById('btn-undo').addEventListener('click', undo);
  document.getElementById('btn-redo').addEventListener('click', redo);

  document.getElementById('cmode-select').addEventListener('click', () => setComposeMode('select'));
  document.getElementById('cmode-draw-box').addEventListener('click', () => setComposeMode('draw_box'));
  document.getElementById('cmode-draw-cyl').addEventListener('click', () => setComposeMode('draw_cyl'));
  document.getElementById('cmode-draw-corridor').addEventListener('click', () => setComposeMode('draw_corridor'));
  document.getElementById('btn-exit-draw-vol').addEventListener('click', () => setComposeMode('select'));

  document.querySelectorAll('[data-comp-preset]').forEach(b => b.addEventListener('click', () => loadCompetitionPreset(b.dataset.compPreset)));
  document.querySelectorAll('[data-add-vol]').forEach(b => b.addEventListener('click', () => {
    const sh = b.dataset.addVol, off = (state.volumes.length % 5) * 4 - 6;
    const dims = (sh==='tower'||sh==='twisted')?[6,16,6] : (sh==='corridor'||sh==='skybar')?[16,4,4.5] : sh==='courtyard'?[18,8,18] : [10,7,8];
    const nv = createVolumeObject(sh, off, sh==='skybar'?11:dims[1]/2, -off*0.5, dims[0], dims[1], dims[2]);
    state.volumes.push(nv); selectVolume(nv.id); regenerateSingleVolume(nv.id); showToast(`已添加：${nv.name}`);
  }));

  document.getElementById('btn-link-pair').addEventListener('click', () => {
    const vA = state.volumes.find(v => v.id === document.getElementById('link-vol-a').value);
    const vB = state.volumes.find(v => v.id === document.getElementById('link-vol-b').value);
    linkTwoVolumes(vA, vB, document.getElementById('link-style').value, document.getElementById('link-level').value);
  });
  document.getElementById('btn-link-all-sprawl').addEventListener('click', () => {
    if (state.volumes.length < 2) return showToast('请至少放置 2 个形体再执行串联');
    const baseVols = [...state.volumes];
    for (let i = 0; i < baseVols.length - 1; i++) linkTwoVolumes(baseVols[i], baseVols[i+1], 'sprawl', 'mid');
  });

  document.getElementById('btn-run-topo').addEventListener('click', () => { runTopologyChecks(); showToast('已刷新连通性与交通联通校验'); });
  document.getElementById('btn-hl-isolated').addEventListener('click', () => {
    state.highlightMode = state.highlightMode === 'isolated' ? 'none' : 'isolated';
    renderTopoHighlights();
    showToast(state.highlightMode==='isolated' ? `已高亮 ${state.topoReport.isolatedIds.size} 个孤立模块` : '已取消高亮');
  });
  document.getElementById('btn-hl-deadcirc').addEventListener('click', () => {
    state.highlightMode = state.highlightMode === 'deadcirc' ? 'none' : 'deadcirc';
    renderTopoHighlights();
    showToast(state.highlightMode==='deadcirc' ? `已高亮 ${state.topoReport.deadCircIds.size} 段未贯通交通` : '已取消高亮');
  });
  document.getElementById('btn-stitch-all').addEventListener('click', () => autoStitchGraph(false));
  document.getElementById('btn-stitch-circ').addEventListener('click', () => autoStitchGraph(true));

  document.getElementById('btn-clear-vols').addEventListener('click', () => { state.volumes=[]; state.selectedVolumeId=null; regenerateAllVolumes(); rebuildComposeVolumes(); });
  document.getElementById('btn-gen-all').addEventListener('click', () => { regenerateAllVolumes(); showToast('已重新生成全部形体'); });
  document.getElementById('slider-explode').addEventListener('input', (e) => { state.explodeRatio = parseInt(e.target.value,10)/100; document.getElementById('explode-val').textContent=e.target.value+'%'; document.getElementById('board-explode-slider').value=e.target.value; document.getElementById('board-explode-readout').textContent=state.explodeRatio.toFixed(2); renderer.shadowMap.needsUpdate = true; applyExplodeTransform(); });
  document.getElementById('chk-show-volumes').addEventListener('change', (e) => { state.showVolumes=e.target.checked; rebuildComposeVolumes(); });
  document.getElementById('chk-show-city').addEventListener('change', (e) => { state.showCity=e.target.checked; cityContextGroup.visible=state.showCity; });
  document.getElementById('btn-export-png').addEventListener('click', export2KBoard);

  // 模块工坊事件
  document.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => addPrimitive(b.dataset.add)));
  document.getElementById('op-duplicate').addEventListener('click', () => { const o=getSelectedPrim(); if(!o)return; pushUndo(); const c=JSON.parse(JSON.stringify(o)); c.id=genId(c.type); c.x=round3(c.x+1.5); state.primitives.push(c); selectForgeItem('primitive',c.id); });
  document.getElementById('op-rot90').addEventListener('click', () => { const p=getSelectedPrim(); if(!p)return; pushUndo(); p.ry=((p.ry||0)+90)%360; rebuildForgeScene(); });
  document.getElementById('op-delete').addEventListener('click', deleteSelectedForge);
  document.getElementById('op-ground').addEventListener('click', () => { const p=getSelectedPrim(); if(!p)return; const g=primitivesGroup.children.find(c=>c.userData.primId===p.id); if(!g)return; const b=new THREE.Box3().setFromObject(g); if(!isFinite(b.min.y))return; pushUndo(); p.y=round3(p.y-b.min.y); rebuildForgeScene(); });
  document.getElementById('op-center-xz').addEventListener('click', () => { const p=getSelectedPrim(); if(!p)return; pushUndo(); p.x=0; p.z=0; rebuildForgeScene(); });
  document.getElementById('op-stack-top').addEventListener('click', () => { const o=getSelectedPrim(); if(!o)return; const g=primitivesGroup.children.find(c=>c.userData.primId===o.id); if(!g)return; const h=new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).y; pushUndo(); const c=JSON.parse(JSON.stringify(o)); c.id=genId(c.type); c.y=round3(o.y+h); state.primitives.push(c); selectForgeItem('primitive',c.id); });
  document.getElementById('op-mirror-x').addEventListener('click', () => { const o=getSelectedPrim(); if(!o)return; pushUndo(); const c=JSON.parse(JSON.stringify(o)); c.id=genId(c.type); c.x=round3(-c.x); state.primitives.push(c); selectForgeItem('primitive',c.id); });
  document.getElementById('op-mirror-z').addEventListener('click', () => { const o=getSelectedPrim(); if(!o)return; pushUndo(); const c=JSON.parse(JSON.stringify(o)); c.id=genId(c.type); c.z=round3(-c.z); state.primitives.push(c); selectForgeItem('primitive',c.id); });
  document.getElementById('arr-tab-linear').addEventListener('click', () => { document.getElementById('arr-tab-linear').className='px-1.5 py-0.5 bg-[#0D0D0D] text-white'; document.getElementById('arr-tab-radial').className='px-1.5 py-0.5 bg-white text-[#333333]'; document.getElementById('arr-panel-linear').classList.remove('hidden'); document.getElementById('arr-panel-radial').classList.add('hidden'); });
  document.getElementById('arr-tab-radial').addEventListener('click', () => { document.getElementById('arr-tab-radial').className='px-1.5 py-0.5 bg-[#0D0D0D] text-white'; document.getElementById('arr-tab-linear').className='px-1.5 py-0.5 bg-white text-[#333333]'; document.getElementById('arr-panel-radial').classList.remove('hidden'); document.getElementById('arr-panel-linear').classList.add('hidden'); });
  document.getElementById('op-array').addEventListener('click', () => { const o=getSelectedPrim(); if(!o)return; const ax=document.getElementById('arr-axis').value, cnt=Math.max(2,parseInt(document.getElementById('arr-count').value,10)||3), st=parseFloat(document.getElementById('arr-step').value)||1.5; pushUndo(); for(let i=1;i<cnt;i++){const c=JSON.parse(JSON.stringify(o)); c.id=genId(c.type); c[ax]=round3(o[ax]+st*i); state.primitives.push(c);} rebuildForgeScene(); });
  document.getElementById('op-radial-array').addEventListener('click', () => { const o=getSelectedPrim(); if(!o)return; const cnt=Math.max(2,parseInt(document.getElementById('rad-count').value,10)||4), tot=parseFloat(document.getElementById('rad-angle').value)||360, rot=document.getElementById('rad-rot').checked; const sd=tot===360?360/cnt:tot/(cnt-1); pushUndo(); for(let i=1;i<cnt;i++){const a=THREE.MathUtils.degToRad(sd*i), c=JSON.parse(JSON.stringify(o)); c.id=genId(c.type); c.x=round3(o.x*Math.cos(a)+o.z*Math.sin(a)); c.z=round3(-o.x*Math.sin(a)+o.z*Math.cos(a)); if(rot)c.ry=round3(((o.ry||0)+sd*i)%360); state.primitives.push(c);} rebuildForgeScene(); });
  document.getElementById('btn-clear-scene').addEventListener('click', () => { pushUndo(); state.primitives=[]; state.ports=[]; selectForgeItem(null,null); });
  document.querySelectorAll('[data-template]').forEach(b => b.addEventListener('click', () => { const t=getStarterTemplates()[b.dataset.template]; if(!t)return; pushUndo(); state.primitives=JSON.parse(JSON.stringify(t.primitives)); state.ports=JSON.parse(JSON.stringify(t.ports)); state.moduleMeta=JSON.parse(JSON.stringify(t.meta)); syncMetaInputs(); selectForgeItem(null,null); }));
  document.querySelectorAll('[data-rtab]').forEach(b => b.addEventListener('click', () => switchRightTab(b.dataset.rtab)));
  document.querySelectorAll('[data-snap]').forEach(b => b.addEventListener('click', () => { state.snap=parseFloat(b.dataset.snap); document.querySelectorAll('[data-snap]').forEach(x=>x.classList.toggle('active',x===b)); }));
  document.getElementById('btn-toggle-labels').addEventListener('click', (e) => { state.showLabels=!state.showLabels; e.currentTarget.classList.toggle('active',state.showLabels); });
  document.getElementById('btn-toggle-grid').addEventListener('click', (e) => { state.showGrid=!state.showGrid; gridGroup.visible=state.showGrid; e.currentTarget.classList.toggle('active',state.showGrid); });

  function openNewMod() { const n=state.library.length+1; document.getElementById('new-mod-name').value=`自定义模块 ${n}`; document.getElementById('new-mod-code').value=`L3-CUSTOM_${n}`; document.getElementById('new-module-modal').classList.remove('hidden'); }
  function closeNewMod() { document.getElementById('new-module-modal').classList.add('hidden'); }
  document.getElementById('btn-new-module').addEventListener('click', openNewMod);
  document.getElementById('btn-empty-new-mod').addEventListener('click', openNewMod);
  document.getElementById('btn-lib-new-module').addEventListener('click', openNewMod);
  document.getElementById('btn-close-new-modal').addEventListener('click', closeNewMod);
  document.getElementById('btn-cancel-new-modal').addEventListener('click', closeNewMod);
  document.getElementById('btn-confirm-new-modal').addEventListener('click', () => {
    const name=document.getElementById('new-mod-name').value.trim()||'自定义模块', code=document.getElementById('new-mod-code').value.trim()||'MOD_'+(state.library.length+1), layer=document.getElementById('new-mod-layer').value, wb=document.getElementById('new-mod-with-base').checked;
    pushUndo(); state.moduleMeta={code,name,layer,sliceX:false,sliceY:false,sliceZ:false};
    state.primitives = wb ? [{id:genId('box'),name:'基础底板',type:'box',x:0,y:0.15,z:0,rx:0,ry:0,rz:0,w:3,h:0.3,d:3,hollow:false,wallT:0.25,tone:'ink'}] : [];
    state.ports = []; syncMetaInputs(); selectForgeItem(wb?'primitive':null, wb?state.primitives[0].id:null); closeNewMod(); showToast(`已新建模块：${name}`);
  });

  ['slice-x','slice-y','slice-z','mod-code','mod-name','mod-layer'].forEach(id => document.getElementById(id).addEventListener('change', () => { readMetaInputs(); rebuildForgeScene(); }));
  document.getElementById('btn-save-module').addEventListener('click', () => saveCurrentAsModule(false));
  document.getElementById('btn-quick-save').addEventListener('click', () => saveCurrentAsModule(false));
  document.getElementById('btn-save-as-new').addEventListener('click', () => saveCurrentAsModule(true));
  document.getElementById('btn-export-current-json').addEventListener('click', () => { readMetaInputs(); downloadJson(`${state.moduleMeta.code}.json`, { meta:state.moduleMeta, primitives:state.primitives, ports:state.ports }); });
  document.getElementById('btn-export-all-json').addEventListener('click', () => downloadJson('轴测离散_模块库.json', { modules: state.library }));
  var _btnImportJson = document.getElementById('btn-import-json');
  if (_btnImportJson) _btnImportJson.addEventListener('click', openJsonImportModal);
  var _btnCloseJson = document.getElementById('btn-close-json-modal');
  if (_btnCloseJson) _btnCloseJson.addEventListener('click', closeJsonTransferModal);
  var _btnCancelJson = document.getElementById('btn-cancel-json-modal');
  if (_btnCancelJson) _btnCancelJson.addEventListener('click', closeJsonTransferModal);
  var _btnConfirmJson = document.getElementById('btn-confirm-json-import');
  if (_btnConfirmJson) _btnConfirmJson.addEventListener('click', function () {
    var area = document.getElementById('json-modal-textarea');
    if (!area || !area.value.trim()) { showToast('请先粘贴有效的 JSON 内容'); return; }
    try {
      var d = JSON.parse(area.value);
      if (Array.isArray(d.modules)) {
        state.library = d.modules.concat(state.library);
        xhsStorageSet(STORAGE_KEY, state.library);
        renderLibrary();
        closeJsonTransferModal();
        showToast('已导入 ' + d.modules.length + ' 个模块');
      } else if (Array.isArray(d.primitives)) {
        state.primitives = d.primitives;
        state.ports = d.ports || [];
        rebuildForgeScene();
        closeJsonTransferModal();
        showToast('已导入模块构件');
      } else {
        showToast('JSON 格式不匹配：缺少 modules 或 primitives 字段');
      }
    } catch (err) {
      showToast('JSON 解析失败，请检查格式');
    }
  });
  var _btnCloseImg = document.getElementById('btn-close-img-modal');
  if (_btnCloseImg) _btnCloseImg.addEventListener('click', closeImagePreviewModal);
  var _btnDoneImg = document.getElementById('btn-done-img-modal');
  if (_btnDoneImg) _btnDoneImg.addEventListener('click', closeImagePreviewModal);
  var _btnRetryAlbum = document.getElementById('btn-retry-save-album');
  if (_btnRetryAlbum) _btnRetryAlbum.addEventListener('click', async function () {
    if (!_lastExportDataUrl) return;
    var mt = window.xhs && window.xhs.miniTool;
    if (!mt || typeof mt.saveImageToPhotosAlbum !== 'function') return;
    try {
      var fp = _lastExportDataUrl;
      if (typeof mt.writeTempFile === 'function') {
        var tmp = await mt.writeTempFile({ data: _lastExportDataUrl });
        if (tmp && tmp.filePath) fp = tmp.filePath;
      }
      await mt.saveImageToPhotosAlbum({ filePath: fp });
      closeImagePreviewModal();
      showToast('已保存至系统相册');
    } catch (err) {
      showToast('保存失败，请确认相册权限');
    }
  });
  document.getElementById('snaptest-module-select').addEventListener('change', (e) => { state.snapTest.libId=e.target.value; rebuildSnapPreview(); });
  document.getElementById('snaptest-target-port').addEventListener('change', (e) => { state.snapTest.targetPortId=e.target.value; rebuildSnapPreview(); });
  document.getElementById('snaptest-source-port').addEventListener('change', (e) => { state.snapTest.sourcePortId=e.target.value; rebuildSnapPreview(); });
  document.getElementById('btn-rotate-snap').addEventListener('click', () => { state.snapTest.extraRotDeg=(state.snapTest.extraRotDeg+90)%360; rebuildSnapPreview(); });
  document.getElementById('btn-toggle-left').addEventListener('click', () => { document.getElementById('panel-left').classList.toggle('open'); document.getElementById('panel-right').classList.remove('open'); });
  document.getElementById('btn-toggle-right').addEventListener('click', () => { document.getElementById('panel-right').classList.toggle('open'); document.getElementById('panel-left').classList.remove('open'); });

  window.addEventListener('keydown', (e) => {
    if (['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) return;
    if (e.key==='g'||e.key==='G') setGizmoMode('translate');
    else if (e.key==='r'||e.key==='R') setGizmoMode('rotate');
    else if (e.key==='s'||e.key==='S') setGizmoMode('scale');
    else if (e.key==='p'||e.key==='P') { if (state.workspace==='forge') setForgeMode(state.mode==='port'?'select':'port'); }
    else if (e.key==='b'||e.key==='B') { if (state.workspace==='compose') setComposeMode(state.composeMode==='city'?'select':'city'); }
    else if (e.key==='v'||e.key==='V'||e.key==='Escape') { closeNewMod(); setForgeMode('select'); setComposeMode('select'); }
    else if (e.key==='Delete'||e.key==='Backspace') { if (state.workspace==='forge') deleteSelectedForge(); }
    else if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z') { e.preventDefault(); undo(); }
    else if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='y') { e.preventDefault(); redo(); }
  });

  window.addEventListener('resize', () => {
    const w = container.clientWidth, h = Math.max(1, container.clientHeight);
    aspect = w / h;
    applyWebGLBudgetSize(w, h);
    updateCamera();
  });

  async function initApp() {
    const tpls = getStarterTemplates();
    let loaded = null;
    try { loaded = await xhsStorageGet(STORAGE_KEY); } catch (e) {}
    state.library = (Array.isArray(loaded) && loaded.length) ? loaded : Object.keys(tpls).map(k => {
      const t = tpls[k];
      return { id:genId('mod'), code:t.meta.code, name:t.meta.name, layer:t.meta.layer, slice:{x:t.meta.sliceX,y:t.meta.sliceY,z:t.meta.sliceZ}, primitives:JSON.parse(JSON.stringify(t.primitives)), ports:JSON.parse(JSON.stringify(t.ports)), savedAt:new Date().toISOString() };
    });

    state.primitives = JSON.parse(JSON.stringify(tpls.pavilion.primitives));
    state.ports = JSON.parse(JSON.stringify(tpls.pavilion.ports));
    state.moduleMeta = JSON.parse(JSON.stringify(tpls.pavilion.meta));
    syncMetaInputs();
    renderLibrary();

    initPaletteSelectors();
    // 默认载入「世纪广场 · 离散空中聚落 (C15)」展示项目并进入瑞士网格竞赛出图展板页
    loadCompetitionPreset('century_square');
    switchWorkspace('board');
  }

  var _dirtyFrames = 4;
  function requestRender(n) {
    if (n == null) n = 2;
    _dirtyFrames = Math.max(_dirtyFrames || 0, n);
  }
  function animate() {
    if (webglState.paused) {
      webglState.rafId = 0;
      return;
    }
    webglState.rafId = requestAnimationFrame(animate);
    if (!webglState.contextLost && _dirtyFrames > 0) {
      var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      _dirtyFrames--;
      renderer.render(scene, activeCamera);
      updateOverlayLabels();
      var dt = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0;
      if (webglState.tier === 'default') {
        if (dt > 65) {
          webglState.slowFrameStreak++;
          if (webglState.slowFrameStreak >= 8) {
            webglState.tier = 'low';
            webglState.slowFrameStreak = 0;
            renderer.shadowMap.enabled = false;
            applyWebGLBudgetSize(container.clientWidth, container.clientHeight);
            showToast('已自动切换至流畅省电档位（DPR 1.0）');
          }
        } else {
          webglState.slowFrameStreak = 0;
        }
      }
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      webglState.paused = true;
      if (webglState.rafId) {
        cancelAnimationFrame(webglState.rafId);
        webglState.rafId = 0;
      }
    } else {
      webglState.paused = false;
      requestRender(2);
      if (!webglState.rafId) animate();
    }
  });

  function bootApp() {
    try {
      const w = container.clientWidth, h = Math.max(1, container.clientHeight);
      aspect = w / h;
      applyWebGLBudgetSize(w, h);
      Promise.resolve(initApp()).then(function () {
        setStartupStatus('', true);
        animate();
      }).catch(function () {
        setStartupStatus('工作区初始化失败，请退出后重新打开。', false);
      });
    } catch (err) {
      setStartupStatus('工作区启动异常，请退出后重新打开。', false);
    }
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    bootApp();
  } else {
    window.addEventListener('DOMContentLoaded', bootApp);
  }
})();