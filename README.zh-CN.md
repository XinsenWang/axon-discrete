<div align="center">

# 轴测·离散 · AXON // DISCRETE

**参数化离散建筑生成系统 · 模块工坊 · 空间组合求解器 · 2K 竞赛展板出图引擎**

[![License: MIT](https://img.shields.io/badge/License-MIT-0D0D0D.svg?style=flat-square)](./LICENSE)
[![Zero CDN](https://img.shields.io/badge/运行模式-100%25%20离线%20%7C%20零%20CDN-0D0D0D.svg?style=flat-square)](#快速开始)
[![Three.js](https://img.shields.io/badge/3D-Three.js%20r128-0D0D0D.svg?style=flat-square)](#项目结构)
[![Live Demo](https://img.shields.io/badge/在线体验-GitHub%20Pages-0D0D0D.svg?style=flat-square)](https://xinsenwang.github.io/axon-discrete/)

[English](./README.md) · [简体中文](./README.zh-CN.md) · [在线体验](https://xinsenwang.github.io/axon-discrete/) · [观看介绍视频](https://xinsenwang.github.io/axon-discrete/docs/showcase.html)

</div>

---

## 宣传介绍视频与海报（`B08 · 包豪斯三原色版`）

> **在线观看完整宣传视频：**[打开视频与宣传展示页](https://xinsenwang.github.io/axon-discrete/docs/showcase.html) · [直接下载 MP4（`axon_discrete_bauhaus_promo.mp4`）](https://github.com/XinsenWang/axon-discrete/releases/download/v1.0.0/axon_discrete_bauhaus_promo.mp4)

<div align="center">
  <a href="https://xinsenwang.github.io/axon-discrete/docs/showcase.html">
    <img src="./docs/images/promo-poster-b08.jpg" alt="AXON // DISCRETE 包豪斯三原色宣传页 B08（点击观看宣传视频）" width="760" />
  </a>
</div>

---

![2K 瑞士网格竞赛展板](./docs/images/competition-board-2k.jpg)

## 项目简介

**轴测·离散（AXON // DISCRETE）** 是一款零依赖、纯前端运行的参数化离散建筑设计与竞赛出图系统。基于 Three.js 构建，将**建筑模块工坊**、**离散空间组合求解器**、**连通性与交通拓扑诊断**以及 **2K（2560 × 1440）瑞士网格竞赛展板出图引擎** 融为一体，100% 本地离线运行，无任何外部 CDN 依赖。

### 界面与出图展示

| 2K 纯主视图出图（`2560 × 1440`） | 2K 瑞士网格竞赛展板（`2560 × 1440`） |
| :---: | :---: |
| ![2K 纯主视图](./docs/images/axonometric-2k.jpg) | ![2K 瑞士网格竞赛展板](./docs/images/competition-board-2k.jpg) |
| **空间组合与离散求解工作区** | **模块工坊建模工作区** |
| ![空间组合工作区](./docs/images/workspace-massing.jpg) | ![模块工坊工作区](./docs/images/workspace-forge.jpg) |

---

## 核心功能

### 1. 模块工坊（`① MODULE FORGE`）
- **13 类基础几何模板**：立方体/框体、圆柱/棱柱、弧墙/弧连廊、百叶格栅、空间桁架、坡道/楼梯、折板坡屋顶、L 形转角墙、门式钢架、拱门/拱廊、锥顶/棱锥、环形天桥、螺旋楼梯/旋转塔核。
- **三维坐标轴操纵器**：支持移动（`G`）、旋转（`R`）、缩放（`S`）、贴齐地面、镜像及线性/环形参数化阵列。
- **接口语法与咬合测试（`P`）**：直接在几何体表面贴点标注方向接口（连廊端、展亭侧、塔架顶/底、接地锚点、悬挑端等），支持实时旋转咬合预览。
- **模块库与 JSON 互通**：支持按 `L1`–`L4` 空间层级保存至模块库，并通过弹窗完成模块 JSON 的导出与粘贴导入。

### 2. 空间组合与生成（`② MASSING & SOLVER`）
- **6 套竞赛体块预设**：世纪广场离散空中聚落（C15）、斜倾双塔连桥、阶梯梯田聚落、错位悬挑叠盒、垂直山丘村落、双核架空巨构。
- **形体变形与离散求解**：支持无上限尺寸编辑、扭转、顶部收分/悬挑、X/Z 剪动倾斜、中庭天井挖空与场域权重离散聚合。
- **拓扑连通校验与一键缝合**：实时检测全部模块相连率与交通流线贯通状态，高亮孤立模块与断头交通，支持一键缝合与架桥贯通。
- **配色方案与周边街区**：内置包豪斯三原色等多套出版级建筑配色，支持自由编辑周边街区楼体（`B`）及开关乔木与尺度人。

### 3. 出图展板与 2K 出版引擎（`★ EXHIBITION`）
- **瑞士网格竞赛展板**：集成 `30°/60°` 正交轴测主图、3 组人眼透视视口（`24mm` / `35mm` / `50mm`）、五大系统垂直分层爆炸标尺、参数演统计、节点语法拓扑图与总平面图。
- **构件目录图版**：一键切换至全套活动模块的正交构件目录视图。
- **2K 高清出图（`2560 × 1440`）**：支持导出纯主视图或完整瑞士网格竞赛展板，并兼容小红书小工具相册保存接口。
- **中英文实时切换**：顶部支持 `中 / EN` 全界面即时切换。

---

## 快速开始

无需构建工具或 npm 安装，直接克隆即可运行：

```bash
git clone https://github.com/XinsenWang/axon-discrete.git
cd axon-discrete

# 方式一：直接在浏览器打开 index.html
# 方式二：启动本地静态服务
python -m http.server 8080
# 访问 http://localhost:8080
```

### 打包离线小工具 `.zip`

本项目已完整适配离线容器规范（零外链 CDN、ES2017 / Chrome 61 兼容、WebGL 像素预算与自动降档、上下文丢失恢复）：

```bash
python scripts/build_minitool_zip.py
# 输出：axon-discrete-minitool.zip（约 226 KB，根目录直接为 index.html）
```

---

## 快捷键说明

| 快捷键 | 功能 |
| --- | --- |
| `G` / `R` / `S` | 切换坐标轴：移动 / 旋转 / 缩放 |
| `V` / `Esc` | 返回选择模式 / 退出当前绘制或编辑状态 |
| `P` | 模块工坊：贴点加接口模式 |
| `B` | 空间组合：街区楼体自由编辑模式 |
| `Delete` / `Backspace` | 模块工坊：删除当前选中构件或接口 |
| `Ctrl/Cmd + Z` / `Y` | 撤销 / 重做 |
| `右键拖拽` / `Shift + 右键拖拽` | 旋转视角 / 平移视角 |

---

## 项目结构

```text
axon-discrete/
├── index.html                  # 独立入口（零 CDN，可直接部署 GitHub Pages）
├── assets/
│   ├── styles.css              # Chrome 61 兼容瑞士建筑风样式系统
│   ├── app.js                  # 模块工坊、离散求解器、拓扑校验与 2K 出图引擎
│   └── three.min.js            # 本地打包 Three.js r128
├── docs/images/                # 项目展示图与 2K 出图样例
├── scripts/
│   └── build_minitool_zip.py   # 一键离线小工具 zip 打包脚本
├── LICENSE                     # MIT 开源协议
├── README.md                   # 英文文档
└── README.zh-CN.md             # 中文文档
```

---

## 开源协议

基于 [MIT License](./LICENSE) 开源 © 2026 Xinsen Wang。
