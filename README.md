# Fisheye Visualizer

鱼眼相机模型可视化与标定算法教学工具。基于 React + Vite 构建，支持多种投影模型实时调参、棋盘格标定流程模拟与 3D 位姿交互。

## 功能概览

### 1. 正向畸变调参沙盒

- **多模型支持**：在「理想物理模型」与「畸变拟合模型」间切换，实时查看成像差异。
- **投影模型**：
  - 标准：**Pinhole**（针孔 + RadTan 径向/切向畸变）
  - 理想物理：**Equidistant**、**Equisolid**、**Orthographic**、**Stereographic**
  - 拟合模型：**KB (Kannala-Brandt)**、**PolyFisheye**、**OCAM (Scaramuzza)**、**MEI**、**FOV (Devernay)**
- **可调参数**：焦距 (f)、网格 Z 轴深度、各模型专用畸变系数（如 KB 的 k2/k3/k4、Pinhole 的 k1/k2/p1/p2 等）。
- **画布**：灰色网格为理想针孔直射，蓝色网格为当前模型畸变结果，红点标记光心。
- **公式与图示**：每个模型配有对应公式说明、极坐标分解图、像素坐标系转换公式；Pinhole 含针孔透视与 RadTan 畸变图解。

### 2. 逆向标定算法推演（3D 交互）

- **棋盘格设置**：行列数、格子尺寸、观测噪声等级。
- **3D 位姿交互**：在画布上拖拽旋转棋盘格（俯仰/偏航）、Shift/右键拖拽平移、滚轮调节距离；实时显示当前位姿下的角点投影。
- **多视角采集**：在不同位姿下「采集当前视图」，积累多组观测。
- **标定模拟流程**：一键运行「标定推演」，按步骤展示：多视图角点载入 → 张正友法初始化内参 → 全局重投影误差（Bundle Adjustment）→ LM 稀疏迭代 → 收敛结果（真值 vs 优化估计）。
- **显示开关**：理想网格、带噪观测、重投影、校正后点可单独开关，便于理解标定前后差异。

## 技术栈

- **React 19** + **Vite 7**
- **Tailwind CSS 4**（`@tailwindcss/vite`）
- **Lucide React**（图标）

## 本地运行

```bash
# 安装依赖
npm install

# 开发
npm run dev
```

浏览器访问 `http://localhost:5173`。

## 构建与预览

```bash
npm run build
npm run preview
```

部署到 **GitHub Pages** 时，请确保 `vite.config.js` 中 `base` 与仓库名一致（例如 `base: '/fisheye-visualizer/'`），否则静态资源路径会错误。

## 项目结构（简要）

- `src/App.jsx`：主应用，包含两种模式（正向沙盒 / 标定推演）的 state、投影与标定模拟逻辑、画布绘制、公式与图示组件。
- `src/index.css`：Tailwind 入口与自定义滚动条样式。
- `vite.config.js`：Vite + React + Tailwind 插件及 `base` 配置。

## 许可证

可随项目需求自行选择（如 MIT）。
