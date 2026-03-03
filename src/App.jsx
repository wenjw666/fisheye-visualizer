import React, { useState, useEffect, useRef } from 'react';
import { Camera, Settings2, Grid3X3, Info, Image as ImageIcon, Loader2, Maximize2, Target, Calculator, FileOutput, CheckCircle2, MousePointer2, Trash2 } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState('manual'); 

  // === 光学参数状态 (Ground Truth 真值) ===
  const [model, setModel] = useState('KB'); 
  const [focalLength, setFocalLength] = useState(300);
  const [zDepth, setZDepth] = useState(1.2); 

  const [kbParams, setKbParams] = useState({ k2: 0.15, k3: -0.02, k4: 0.001 }); 
  const [meiXi, setMeiXi] = useState(1.0);
  const [fovOmega, setFovOmega] = useState(1.0);
  const [pinholeParams, setPinholeParams] = useState({ k1: -0.25, k2: 0.08, p1: 0.0, p2: 0.0 }); 
  const [ocamParams, setOcamParams] = useState({ p0: 0.0, p1: 1.0, p2: -0.1, p3: 0.05 });
  const [polyParams, setPolyParams] = useState({ k2: 0.1, k3: -0.05, k4: 0.01 }); 

  // === 标定教学状态 ===
  const [boardCols, setBoardCols] = useState(9);
  const [boardRows, setBoardRows] = useState(6);
  const [squareSize, setSquareSize] = useState(0.15); 
  const [noiseLevel, setNoiseLevel] = useState(1.0); 
  
  // 3D 位姿交互状态
  const [livePose, setLivePose] = useState({ pitch: 0.3, yaw: 0.2, tx: 0, ty: 0, tz: 1.0 });
  const [capturedViews, setCapturedViews] = useState([]); 
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({x: 0, y: 0});
  const [dragMode, setDragMode] = useState('rotate'); 

  const [calibState, setCalibState] = useState('idle'); 
  const [mathLogs, setMathLogs] = useState([]);
  const [calibResults, setCalibResults] = useState(null); 
  
  // 画布显示控制开关
  const [showIdeal, setShowIdeal] = useState(true);
  const [showNoisy, setShowNoisy] = useState(true);
  const [showReproj, setShowReproj] = useState(true);
  const [showCorrected, setShowCorrected] = useState(false);

  const canvasRef = useRef(null);
  const calibCanvasRef = useRef(null);

  // === 投影算法 ===
  const projectPoint = (X, Y, Z, isIdeal = false) => {
    if ((isIdeal || model === 'Pinhole') && Z <= 0.001) return null; 

    const r3d = Math.sqrt(X * X + Y * Y);
    const theta = Math.atan2(r3d, Z); 
    const cos_phi = r3d === 0 ? 1.0 : X / r3d; 
    const sin_phi = r3d === 0 ? 0.0 : Y / r3d;

    if (isIdeal) return [focalLength * (X / Z), focalLength * (Y / Z)];

    if (model === 'Equidistant') {
      const rd = theta;
      return [focalLength * rd * cos_phi, focalLength * rd * sin_phi];
    } 
    else if (model === 'Equisolid') {
      const rd = 2.0 * Math.sin(theta / 2.0);
      return [focalLength * rd * cos_phi, focalLength * rd * sin_phi];
    } 
    else if (model === 'Orthographic') {
      const rd = Math.sin(theta);
      return [focalLength * rd * cos_phi, focalLength * rd * sin_phi];
    } 
    else if (model === 'Stereographic') {
      const rd = 2.0 * Math.tan(theta / 2.0);
      return [focalLength * rd * cos_phi, focalLength * rd * sin_phi];
    }
    else if (model === 'KB') {
      const { k2, k3, k4 } = kbParams;
      const theta_d = theta + k2 * Math.pow(theta, 3) + k3 * Math.pow(theta, 5) + k4 * Math.pow(theta, 7);
      return [focalLength * theta_d * cos_phi, focalLength * theta_d * sin_phi];
    } 
    else if (model === 'PolyFisheye') {
      const { k2, k3, k4 } = polyParams;
      const theta_d = theta + k2 * Math.pow(theta, 2) + k3 * Math.pow(theta, 3) + k4 * Math.pow(theta, 4);
      return [focalLength * theta_d * cos_phi, focalLength * theta_d * sin_phi];
    }
    else if (model === 'OCAM') {
      if (r3d === 0) return [0, 0];
      const theta_elev = Math.atan2(-Z, r3d); 
      const { p0, p1, p2, p3 } = ocamParams;
      const rho = p0 + p1 * theta_elev + p2 * Math.pow(theta_elev, 2) + p3 * Math.pow(theta_elev, 3);
      return [focalLength * (X / r3d) * rho, focalLength * (Y / r3d) * rho];
    }
    else if (model === 'MEI') {
      const norm = Math.sqrt(X * X + Y * Y + Z * Z);
      const zc = Z + meiXi * norm; 
      if (zc <= 0.01) return null; 
      return [focalLength * (X / zc), focalLength * (Y / zc)];
    } 
    else if (model === 'FOV') {
      if (Z <= 0.01) return null; 
      const ru = Math.sqrt(X * X + Y * Y) / Z;
      const w = Math.max(fovOmega, 0.0001); 
      const rd = (1.0 / w) * Math.atan(2 * ru * Math.tan(w / 2.0));
      const scale = ru === 0 ? 1.0 : rd / ru;
      return [focalLength * (X / Z) * scale, focalLength * (Y / Z) * scale];
    } 
    else if (model === 'Pinhole') {
      const xu = X / Z;
      const yu = Y / Z;
      const r2 = xu * xu + yu * yu;
      const { k1, k2, p1, p2 } = pinholeParams;
      const cdist = 1 + k1 * r2 + k2 * r2 * r2;
      const xd = xu * cdist + 2 * p1 * xu * yu + p2 * (r2 + 2 * xu * xu);
      const yd = yu * cdist + 2 * p2 * xu * yu + p1 * (r2 + 2 * yu * yu);
      return [focalLength * xd, focalLength * yd];
    }
    return [0, 0];
  };

  // 根据位姿生成棋盘格数据 (Calibration用)
  const generateBoardPoints = (currentPose, applyNoise = false) => {
    const points = [];
    const t_x = currentPose.tx - ((boardCols - 1) * squareSize) / 2; 
    const t_y = currentPose.ty - ((boardRows - 1) * squareSize) / 2; 

    for (let i = 0; i < boardRows; i++) {
      for (let j = 0; j < boardCols; j++) {
        const Pw_X = j * squareSize;
        const Pw_Y = i * squareSize;
        const Pw_Z = 0;

        let x1 = Pw_X * Math.cos(currentPose.yaw) + Pw_Z * Math.sin(currentPose.yaw);
        let y1 = Pw_Y;
        let z1 = -Pw_X * Math.sin(currentPose.yaw) + Pw_Z * Math.cos(currentPose.yaw);

        let x2 = x1;
        let y2 = y1 * Math.cos(currentPose.pitch) - z1 * Math.sin(currentPose.pitch);
        let z2 = y1 * Math.sin(currentPose.pitch) + z1 * Math.cos(currentPose.pitch);

        const Pc_X = x2 + t_x;
        const Pc_Y = y2 + t_y;
        const Pc_Z = z2 + currentPose.tz;

        const p_ideal = projectPoint(Pc_X, Pc_Y, Pc_Z, true); 
        const p_true = projectPoint(Pc_X, Pc_Y, Pc_Z, false); 
        
        if (p_ideal && p_true) {
          let p_noisy = [...p_true];
          if (applyNoise) {
            p_noisy[0] += (Math.random() - 0.5) * 2 * noiseLevel;
            p_noisy[1] += (Math.random() - 0.5) * 2 * noiseLevel;
          }

          const r_ideal = Math.hypot(p_ideal[0], p_ideal[1]);
          const r_dist = Math.hypot(p_true[0], p_true[1]);
          const scale_back = r_dist > 0 ? r_ideal / r_dist : 1.0;
          const p_corrected = [p_ideal[0] + (p_noisy[0]-p_true[0])*scale_back, p_ideal[1] + (p_noisy[1]-p_true[1])*scale_back];

          points.push({ ideal2d: p_ideal, true2d: p_true, noisy2d: p_noisy, corrected2d: p_corrected, valid: true });
        } else {
          points.push({ valid: false }); 
        }
      }
    }
    return points;
  };

  // === 鼠标交互事件 (Canvas) ===
  const handleMouseDown = (e) => {
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setDragMode(e.button === 2 || e.shiftKey ? 'translate' : 'rotate');
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (dragMode === 'translate') {
      setLivePose(p => ({ ...p, tx: p.tx + dx * 0.005, ty: p.ty + dy * 0.005 }));
    } else {
      setLivePose(p => ({ ...p, yaw: p.yaw + dx * 0.01, pitch: p.pitch + dy * 0.01 }));
    }
    setDragStart({ x: e.clientX, y: e.clientY });
  };

  const handleWheel = (e) => {
    e.preventDefault();
    setLivePose(p => ({ ...p, tz: Math.max(0.1, p.tz + e.deltaY * 0.002) }));
  };

  useEffect(() => {
    const canvas = calibCanvasRef.current;
    if (canvas) {
      canvas.addEventListener('wheel', handleWheel, { passive: false });
      return () => canvas.removeEventListener('wheel', handleWheel);
    }
  }, [livePose]);

  // === 标定流程操作 ===
  const addCapture = () => {
    const newPoints = generateBoardPoints(livePose, true);
    setCapturedViews([...capturedViews, { pose: {...livePose}, points: newPoints }]);
    setCalibState('idle'); 
    setCalibResults(null);
    setMathLogs([]);
  };

  const runCalibrationSimulation = async () => {
    setCalibState('calibrating');
    setMathLogs([]);
    setCalibResults(null);
    const addLog = (log) => setMathLogs(prev => [...prev, log]);
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    addLog({ type: 'header', text: '步骤 1: 载入多视图观测数据' });
    await sleep(400);
    const validPoints = capturedViews.reduce((acc, view) => acc + view.points.filter(p => p.valid).length, 0);
    addLog({ type: 'text', text: `共计 ${capturedViews.length} 个标定板位姿，成功提取 ${validPoints} 个有效角点。` });
    
    await sleep(600);
    addLog({ type: 'header', text: '步骤 2: 初始化参数 (张正友标定法)' });
    await sleep(400);
    addLog({ type: 'text', text: `利用所有位姿的单应性矩阵联合求解内参 K。` });
    
    await sleep(600);
    addLog({ type: 'header', text: `步骤 3: 构建全局重投影误差 (Bundle Adjustment)` });
    await sleep(400);
    addLog({ type: 'math', text: `\\arg\\min_{\\theta, R_i, t_i} \\sum \\| p_{ij} - \\pi_{${model}}(P_j, \\theta, R_i, t_i) \\|^2` });

    let thetaParams = "";
    if (model === 'KB') thetaParams = "\\theta = [f, u_0, v_0, k_2, k_3, k_4]^T";
    else if (model === 'Pinhole') thetaParams = "\\theta = [f, u_0, v_0, k_1, k_2, p_1, p_2]^T";
    
    if (thetaParams) {
       await sleep(400);
       addLog({ type: 'math', text: thetaParams });
    }

    await sleep(600);
    addLog({ type: 'header', text: '步骤 4: LM 稀疏矩阵迭代下降' });
    let currentError = noiseLevel * 10.0; 
    for (let iter = 1; iter <= 4; iter++) {
      await sleep(400);
      currentError = currentError * (0.3 + Math.random() * 0.2); 
      addLog({ type: 'code', text: `Iter ${iter}: Schur Complement solved... Error = ${currentError.toFixed(4)} px` });
    }

    await sleep(600);
    addLog({ type: 'header', text: '步骤 5: 全局 BA 收敛' });
    
    const noiseFactor = Math.max(0.01, 0.1 - (capturedViews.length * 0.015)); 
    const genOpt = (val) => val * (1 + (Math.random() - 0.5) * noiseFactor * noiseLevel); 
    
    const results = { f: { true: focalLength, opt: genOpt(focalLength) } };
    if (model === 'KB') {
      results.k2 = { true: kbParams.k2, opt: genOpt(kbParams.k2) };
      results.k3 = { true: kbParams.k3, opt: genOpt(kbParams.k3) };
      results.k4 = { true: kbParams.k4, opt: genOpt(kbParams.k4) };
    }
    if (model === 'Pinhole') {
      results.k1 = { true: pinholeParams.k1, opt: genOpt(pinholeParams.k1) };
      results.k2 = { true: pinholeParams.k2, opt: genOpt(pinholeParams.k2) };
      results.p1 = { true: pinholeParams.p1, opt: genOpt(pinholeParams.p1) };
      results.p2 = { true: pinholeParams.p2, opt: genOpt(pinholeParams.p2) };
    }
    
    setCalibResults(results);
    setCalibState('done');
  };

  const drawGridMesh = (ctx, cx, cy, pointsArray, pointType, color, lineWidth, isDashed = false) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    if (isDashed) ctx.setLineDash([5, 5]); else ctx.setLineDash([]);
    const getIdx = (r, c) => r * boardCols + c;
    for (let r = 0; r < boardRows; r++) {
      ctx.beginPath();
      let first = true;
      for (let c = 0; c < boardCols; c++) {
        const p = pointsArray[getIdx(r, c)];
        if (!p.valid) { first = true; continue; }
        const px = cx + p[pointType][0];
        const py = cy + p[pointType][1];
        if (first) { ctx.moveTo(px, py); first = false; } else { ctx.lineTo(px, py); }
      }
      ctx.stroke();
    }
    for (let c = 0; c < boardCols; c++) {
      ctx.beginPath();
      let first = true;
      for (let r = 0; r < boardRows; r++) {
        const p = pointsArray[getIdx(r, c)];
        if (!p.valid) { first = true; continue; }
        const px = cx + p[pointType][0];
        const py = cy + p[pointType][1];
        if (first) { ctx.moveTo(px, py); first = false; } else { ctx.lineTo(px, py); }
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };

  // === 画布重绘 1：正向调参沙盒 ===
  useEffect(() => {
    if (activeTab !== 'manual') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const cx = width / 2;
    const cy = height / 2;

    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 0); ctx.lineTo(cx, height);
    ctx.moveTo(0, cy); ctx.lineTo(width, cy);
    ctx.stroke();

    const gridSize = 6.0; 
    const lines = 15;     
    const samples = 150;  

    const drawGrid = (isIdeal, color, lineWidth) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      for (let i = 0; i < lines; i++) {
        const y = -gridSize + (i * (gridSize * 2) / (lines - 1));
        ctx.beginPath();
        let firstPoint = true;
        for (let j = 0; j <= samples; j++) {
          const x = -gridSize + (j * (gridSize * 2) / samples);
          const pt = projectPoint(x, y, zDepth, isIdeal);
          if (pt) {
            const px = cx + pt[0];
            const py = cy + pt[1];
            if (px > -2000 && px < width + 2000 && py > -2000 && py < height + 2000) {
               if (firstPoint) { ctx.moveTo(px, py); firstPoint = false; }
               else { ctx.lineTo(px, py); }
            } else { firstPoint = true; }
          } else { firstPoint = true; }
        }
        ctx.stroke();
      }
      for (let i = 0; i < lines; i++) {
        const x = -gridSize + (i * (gridSize * 2) / (lines - 1));
        ctx.beginPath();
        let firstPoint = true;
        for (let j = 0; j <= samples; j++) {
          const y = -gridSize + (j * (gridSize * 2) / samples);
          const pt = projectPoint(x, y, zDepth, isIdeal);
          if (pt) {
            const px = cx + pt[0];
            const py = cy + pt[1];
            if (px > -2000 && px < width + 2000 && py > -2000 && py < height + 2000) {
               if (firstPoint) { ctx.moveTo(px, py); firstPoint = false; }
               else { ctx.lineTo(px, py); }
            } else { firstPoint = true; }
          } else { firstPoint = true; }
        }
        ctx.stroke();
      }
    };

    drawGrid(true, '#d1d5db', 1);
    drawGrid(false, '#2563eb', 2.5);

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();

  }, [model, focalLength, zDepth, kbParams, meiXi, fovOmega, pinholeParams, ocamParams, polyParams, activeTab]);

  // === 画布重绘 2：逆向标定教学 ===
  useEffect(() => {
    if (activeTab !== 'calibration') return;
    const canvas = calibCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const cx = width / 2;
    const cy = height / 2;

    ctx.clearRect(0, 0, width, height);
    
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 0); ctx.lineTo(cx, height);
    ctx.moveTo(0, cy); ctx.lineTo(width, cy);
    ctx.stroke();

    capturedViews.forEach((view) => {
       const alpha = 0.4; 
       if (showIdeal) drawGridMesh(ctx, cx, cy, view.points, 'ideal2d', `rgba(156, 163, 175, 0.4)`, 1, true);
       if (showNoisy) drawGridMesh(ctx, cx, cy, view.points, 'noisy2d', `rgba(239, 68, 68, ${alpha})`, 1.5);
       
       if ((calibState === 'calibrating' || calibState === 'done') && showReproj) {
         drawGridMesh(ctx, cx, cy, view.points, 'true2d', `rgba(16, 185, 129, ${alpha + 0.2})`, 1.5);
         ctx.strokeStyle = `rgba(234, 179, 8, ${alpha + 0.2})`;
         ctx.lineWidth = 1;
         ctx.beginPath();
         view.points.filter(p=>p.valid).forEach(p => {
           ctx.moveTo(cx + p.noisy2d[0], cy + p.noisy2d[1]);
           ctx.lineTo(cx + p.true2d[0], cy + p.true2d[1]);
         });
         ctx.stroke();
       }
       if (calibState === 'done' && showCorrected) {
         drawGridMesh(ctx, cx, cy, view.points, 'corrected2d', `rgba(59, 130, 246, ${alpha + 0.2})`, 1.5);
       }

       view.points.filter(p=>p.valid).forEach(p => {
         if (showNoisy) {
           const px_noisy = cx + p.noisy2d[0];
           const py_noisy = cy + p.noisy2d[1];
           ctx.strokeStyle = `rgba(239, 68, 68, ${alpha + 0.4})`;
           ctx.lineWidth = 1.5;
           ctx.beginPath();
           ctx.moveTo(px_noisy - 3, py_noisy - 3); ctx.lineTo(px_noisy + 3, py_noisy + 3);
           ctx.moveTo(px_noisy + 3, py_noisy - 3); ctx.lineTo(px_noisy - 3, py_noisy + 3);
           ctx.stroke();
         }
         if ((calibState === 'calibrating' || calibState === 'done') && showReproj) {
           ctx.fillStyle = `rgba(16, 185, 129, ${alpha + 0.4})`;
           ctx.beginPath();
           ctx.arc(cx + p.true2d[0], cy + p.true2d[1], 2.5, 0, Math.PI*2);
           ctx.fill();
         }
         if (calibState === 'done' && showCorrected) {
           ctx.fillStyle = `rgba(59, 130, 246, ${alpha + 0.4})`;
           const s = 4;
           ctx.fillRect(cx + p.corrected2d[0] - s/2, cy + p.corrected2d[1] - s/2, s, s);
         }
       });
    });

    if (calibState !== 'calibrating' && calibState !== 'done') {
       const livePoints = generateBoardPoints(livePose, false); 
       drawGridMesh(ctx, cx, cy, livePoints, 'true2d', 'rgba(255, 255, 255, 0.8)', 2);
       if (showIdeal) drawGridMesh(ctx, cx, cy, livePoints, 'ideal2d', 'rgba(255, 255, 255, 0.3)', 1, true);
    }

  }, [livePose, capturedViews, calibState, activeTab, showIdeal, showNoisy, showReproj, showCorrected, model, focalLength, squareSize]);


  // === 完整图文说明组件群 (仅在 Manual 页使用) ===
  const PinholeGraph = () => (
    <div className="mt-3 bg-white p-3 border border-slate-200 rounded-lg shadow-sm">
      <div className="flex items-center gap-2 text-xs font-bold text-slate-700 mb-2">
        <ImageIcon size={14} className="text-blue-500"/> 传统针孔透视投影 (Pinhole Projection)
      </div>
      <div className="w-full flex flex-col items-center justify-center bg-slate-50 rounded p-2 border border-slate-100 overflow-hidden">
        <svg className="w-full max-h-[250px] bg-slate-50" viewBox="0 0 400 200">
          <line x1="200" y1="180" x2="200" y2="20" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 2"/>
          <text x="205" y="30" fontSize="12" fill="#64748b" fontWeight="bold">Z (光轴)</text>
          <circle cx="200" cy="150" r="4" fill="#334155" />
          <line x1="100" y1="90" x2="300" y2="90" stroke="#3b82f6" strokeWidth="2" opacity="0.6"/>
          <circle cx="260" cy="30" r="4" fill="#ef4444" />
          <text x="265" y="25" fontSize="12" fill="#ef4444">P1</text>
          <line x1="200" y1="150" x2="260" y2="30" stroke="#ef4444" strokeWidth="1" />
          <circle cx="360" cy="140" r="4" fill="#f59e0b" />
          <text x="365" y="135" fontSize="12" fill="#f59e0b">P2(侧方点)</text>
          <line x1="200" y1="150" x2="380" y2="140" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 4" />
          <text x="320" y="180" fontSize="11" fill="#ef4444" fontWeight="bold">无法相交！</text>
        </svg>
      </div>
    </div>
  );

  const RadTanDistortionGraph = () => (
    <div className="mt-3 bg-white p-3 border border-slate-200 rounded-lg shadow-sm">
      <div className="flex items-center gap-2 text-xs font-bold text-slate-700 mb-2">
        <ImageIcon size={14} className="text-emerald-500"/> RadTan (径向与切向) 畸变图解
      </div>
      <div className="w-full flex gap-2 justify-center">
        <div className="w-1/2 flex flex-col items-center bg-slate-50 rounded p-2 border border-slate-100">
           <div className="text-[10px] font-bold text-slate-600 mb-1">径向畸变 (k1, k2)</div>
           <svg className="w-full max-h-[120px]" viewBox="0 0 100 100">
              <rect x="20" y="20" width="60" height="60" fill="none" stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2"/>
              <path d="M 20 20 Q 50 10 80 20 Q 90 50 80 80 Q 50 90 20 80 Q 10 50 20 20" fill="none" stroke="#ef4444" strokeWidth="1.5"/>
              <path d="M 20 20 Q 50 30 80 20 Q 70 50 80 80 Q 50 70 20 80 Q 30 50 20 20" fill="none" stroke="#3b82f6" strokeWidth="1.5"/>
              <circle cx="50" cy="50" r="2" fill="#334155"/>
           </svg>
        </div>
        <div className="w-1/2 flex flex-col items-center bg-slate-50 rounded p-2 border border-slate-100">
           <div className="text-[10px] font-bold text-slate-600 mb-1">切向畸变 (p1, p2)</div>
           <svg className="w-full max-h-[120px]" viewBox="0 0 100 100">
              <rect x="20" y="20" width="60" height="60" fill="none" stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2"/>
              <polygon points="15,25 75,15 85,85 25,75" fill="none" stroke="#f59e0b" strokeWidth="1.5"/>
              <circle cx="50" cy="50" r="2" fill="#334155"/>
           </svg>
        </div>
      </div>
    </div>
  );

  const PixelConversion = () => (
    <div className="mt-5 bg-orange-50 p-4 rounded-xl border border-orange-200 shadow-sm text-slate-700">
      <div className="flex items-center gap-2 text-sm font-bold text-orange-800 mb-3 border-b border-orange-200 pb-2">
        <Maximize2 size={16}/> 像素坐标系转换 (通用收尾公式)
      </div>
      <div className="font-mono text-[13px] bg-white p-3 rounded border border-orange-100 shadow-inner leading-loose">
        <div className="text-slate-500 font-sans mb-1 text-xs font-bold">为了得到点 p 的畸变坐标 (x<sub>d</sub>, y<sub>d</sub>)，有：</div>
        <div>x<sub>d</sub> = scale * a</div>
        <div>y<sub>d</sub> = scale * b</div>
        <div className="text-slate-500 font-sans mt-3 mb-1 text-xs font-bold">设点 O<sub>3</sub> 在像素平面 uv 下的坐标为 (U<sub>0</sub>, V<sub>0</sub>)：</div>
        <div className="font-bold text-orange-600 bg-orange-50 px-2 py-1 rounded inline-block w-full">
          u = f<sub>x</sub> * x<sub>d</sub> + U<sub>0</sub><br/>
          v = f<sub>y</sub> * y<sub>d</sub> + V<sub>0</sub>
        </div>
      </div>
    </div>
  );

  const PolarGraph = () => {
    const O1_y = 210; const O2_y = 120; const O3_y = 50;  
    const Z_axis_x = 200; const P_x = 350; const P_y = 30;   
    const p_x = Z_axis_x + (O2_y - O1_y) * (P_x - Z_axis_x) / (P_y - O1_y);
    const p_prime_x = Z_axis_x + (p_x - Z_axis_x) * 0.65; 

    return (
      <div className="mt-3 bg-white p-3 border border-slate-200 rounded-lg shadow-sm">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700 mb-2">
          <ImageIcon size={14} className="text-blue-500"/> 三维几何投影与极坐标分解
        </div>
        <div className="w-full flex flex-col items-center justify-center bg-slate-50 rounded p-2 border border-slate-100 overflow-hidden">
          <svg className="w-full max-h-[300px] bg-slate-50" viewBox="0 0 400 260">
            <defs>
              <marker id="arrowhead" markerWidth="6" markerHeight="4" refX="3" refY="2" orient="auto"><polygon points="0 0, 6 2, 0 4" fill="#64748b" /></marker>
              <marker id="arrowhead_orange" markerWidth="6" markerHeight="4" refX="3" refY="2" orient="auto"><polygon points="0 0, 6 2, 0 4" fill="#f59e0b" /></marker>
            </defs>
            <line x1={Z_axis_x} y1="250" x2={Z_axis_x} y2="10" stroke="#94a3b8" strokeWidth="1.5" markerEnd="url(#arrowhead)" />
            <path d={`M 100 ${O1_y} A 100 100 0 0 1 300 ${O1_y}`} fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="4 4" />
            <ellipse cx={Z_axis_x} cy={O1_y} rx="100" ry="25" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
            <circle cx={Z_axis_x} cy={O1_y} r="3" fill="#334155" />
            <polygon points="60,140 320,140 340,100 80,100" fill="#3b82f6" fillOpacity="0.1" stroke="#3b82f6" strokeWidth="1"/>
            <line x1="60" y1={O2_y} x2="340" y2={O2_y} stroke="#3b82f6" strokeWidth="1.5" strokeDasharray="4 2"/>
            <circle cx={Z_axis_x} cy={O2_y} r="3" fill="#3b82f6" />
            <polygon points="50,70 330,70 350,30 70,30" fill="#f59e0b" fillOpacity="0.1" stroke="#f59e0b" strokeWidth="1"/>
            <line x1="50" y1={O3_y} x2="350" y2={O3_y} stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 2"/>
            <circle cx={Z_axis_x} cy={O3_y} r="3" fill="#f59e0b" />
            <line x1={Z_axis_x} y1={O3_y} x2="360" y2={O3_y} stroke="#f59e0b" strokeWidth="1" markerEnd="url(#arrowhead_orange)"/>
            <line x1={Z_axis_x} y1={O1_y} x2={P_x} y2={P_y} stroke="#ef4444" strokeWidth="1.5" strokeDasharray="5 3" />
            <circle cx={P_x} cy={P_y} r="4" fill="#ef4444" />
            <circle cx={p_x} cy={O2_y} r="4" fill="#94a3b8" />
            <line x1={Z_axis_x} y1={O2_y} x2={p_x} y2={O2_y} stroke="#94a3b8" strokeWidth="1" strokeDasharray="2 2"/>
            <path d={`M ${Z_axis_x} ${O2_y} Q ${Z_axis_x + 20} ${O2_y + 20} ${p_prime_x} ${O2_y}`} fill="none" stroke="#10b981" strokeWidth="2" />
            <circle cx={p_prime_x} cy={O2_y} r="4" fill="#10b981" />
            <line x1={p_prime_x} y1={O2_y} x2={p_prime_x} y2={O3_y} stroke="#10b981" strokeWidth="1" strokeDasharray="3 3"/>
            <circle cx={p_prime_x} cy={O3_y} r="3" fill="#f59e0b" />
            <line x1={Z_axis_x} y1={O3_y} x2={p_prime_x} y2={O3_y} stroke="#f59e0b" strokeWidth="1" />
            <path d={`M ${Z_axis_x} ${O1_y - 30} A 30 30 0 0 1 ${Z_axis_x + 30 * Math.sin(Math.atan2(P_x-Z_axis_x, O1_y-P_y))} ${O1_y - 30 * Math.cos(Math.atan2(P_x-Z_axis_x, O1_y-P_y))}`} fill="none" stroke="#ef4444" strokeWidth="1.5" />
            <text x={Z_axis_x + 12} y={O1_y - 35} fontSize="12" fill="#ef4444" fontWeight="bold">θ</text>
          </svg>
        </div>
      </div>
    );
  }

  const IdealCurvesSVG = () => (
    <svg className="w-full h-32 bg-white rounded border border-slate-200" viewBox="-10 -10 120 120">
      <line x1="0" y1="100" x2="100" y2="100" stroke="#cbd5e1" strokeWidth="1" />
      <line x1="0" y1="100" x2="0" y2="0" stroke="#cbd5e1" strokeWidth="1" />
      <text x="102" y="102" fontSize="5" fill="#94a3b8">θ</text>
      <text x="-5" y="-2" fontSize="5" fill="#94a3b8">r_d</text>
      <path d="M 0 100 L 80 20" fill="none" stroke="#3b82f6" strokeWidth="1.5" />
      <path d="M 0 100 Q 40 100 80 40" fill="none" stroke="#10b981" strokeWidth="1.5" />
      <path d="M 0 100 Q 50 80 80 30" fill="none" stroke="#f59e0b" strokeWidth="1.5" />
      <path d="M 0 100 Q 60 70 70 0" fill="none" stroke="#ef4444" strokeWidth="1.5" />
      <circle cx="10" cy="5" r="1.5" fill="#3b82f6" /><text x="15" y="7" fontSize="4" fill="#475569">Equidistant</text>
      <circle cx="10" cy="15" r="1.5" fill="#10b981" /><text x="15" y="17" fontSize="4" fill="#475569">Orthographic</text>
    </svg>
  );

  const FormulaDisplay = () => {
    switch (model) {
      case 'Equidistant':
      case 'Equisolid':
      case 'Orthographic':
      case 'Stereographic':
        return (
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4 text-slate-700">
            <p className="font-semibold text-sm mb-2">{model} 物理理论模型:</p>
            <IdealCurvesSVG />
            <PolarGraph />
            <PixelConversion />
          </div>
        );
      case 'Pinhole':
        return (
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4 text-slate-700">
            <p className="font-semibold text-sm mb-2 text-slate-800">传统针孔 (Pinhole) + RadTan 畸变模型:</p>
            <div className="font-mono text-sm font-bold bg-white p-3 rounded shadow-sm border border-slate-300">
              x<sub>u</sub> = X / Z, y<sub>u</sub> = Y / Z <br/>
              r<sup>2</sup> = x<sub>u</sub><sup>2</sup> + y<sub>u</sub><sup>2</sup><br/>
              <span className="text-blue-600">c_dist</span> = 1 + k<sub>1</sub>r<sup>2</sup> + k<sub>2</sub>r<sup>4</sup><br/>
              x<sub>d</sub> = x<sub>u</sub> * <span className="text-blue-600">c_dist</span> + 2p<sub>1</sub>x<sub>u</sub>y<sub>u</sub> + p<sub>2</sub>(r<sup>2</sup>+2x<sub>u</sub><sup>2</sup>)
            </div>
            <PinholeGraph />
            <RadTanDistortionGraph />
            <PixelConversion />
          </div>
        );
      case 'KB':
        return (
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4 text-slate-700">
            <p className="font-semibold text-sm mb-2">KB模型 (等距奇数次多项式):</p>
            <div className="font-mono text-sm font-bold bg-white p-3 rounded shadow-sm border border-blue-100">
              <span className="text-blue-600">r_d</span> = θ + k<sub>2</sub>θ<sup>3</sup> + k<sub>3</sub>θ<sup>5</sup> + k<sub>4</sub>θ<sup>7</sup>
            </div>
            <PolarGraph />
            <PixelConversion />
          </div>
        );
      case 'PolyFisheye':
        return (
          <div className="bg-amber-50 p-4 rounded-xl border border-amber-200 mt-4 text-slate-700">
            <p className="font-semibold text-sm mb-2 text-amber-800">PolyFisheye (全多项式暴力拟合):</p>
            <div className="font-mono text-sm font-bold bg-white p-3 rounded shadow-sm border border-amber-200">
              <span className="text-blue-600">r_d</span> = θ + <span className="text-red-500">k<sub>2</sub>θ<sup>2</sup></span> + k<sub>3</sub>θ<sup>3</sup> + <span className="text-red-500">k<sub>4</sub>θ<sup>4</sup></span>
            </div>
            <PolarGraph />
            <PixelConversion />
          </div>
        );
      case 'OCAM':
        return (
          <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-200 mt-4 text-slate-700">
            <p className="font-semibold text-sm mb-2 text-indigo-800">OCAM模型 (Scaramuzza):</p>
            <div className="font-mono text-sm font-bold bg-white p-3 rounded shadow-sm border border-indigo-200">
              <span className="text-blue-600">ρ</span> = p<sub>0</sub> + p<sub>1</sub>θ<sub>elev</sub> + p<sub>2</sub>θ<sub>elev</sub><sup>2</sup> + p<sub>3</sub>θ<sub>elev</sub><sup>3</sup>
            </div>
            <PixelConversion />
          </div>
        );
      case 'MEI':
        return (
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4 text-slate-700">
            <p className="font-semibold text-sm mb-2">MEI统一模型 (CataCamera):</p>
            <div className="font-mono text-sm font-bold bg-white p-3 rounded shadow-sm border border-blue-100">
              z<sub>c</sub> = Z + <span className="text-blue-600">ξ</span> × √(X<sup>2</sup>+Y<sup>2</sup>+Z<sup>2</sup>)
            </div>
            <PixelConversion />
          </div>
        );
      case 'FOV':
        return (
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4 text-slate-700">
            <p className="font-semibold text-sm mb-2">FOV模型 (Devernay):</p>
            <div className="font-mono text-sm font-bold bg-white p-3 rounded shadow-sm border border-emerald-100">
              <span className="text-blue-600">r_d</span> = (1/ω) * arctan(2 * r<sub>u</sub> * tan(ω/2))
            </div>
            <PixelConversion />
          </div>
        );
      default: return null;
    }
  };


  return (
    <div className="min-h-screen bg-slate-100 p-4 md:p-6 font-sans flex flex-col">
      
      {/* === 全局导航栏 === */}
      <div className="w-full max-w-5xl mx-auto mb-6 flex bg-white rounded-xl shadow-sm border border-slate-200 p-1 overflow-hidden shrink-0">
         <button 
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold transition-all rounded-lg ${activeTab === 'manual' ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' : 'text-slate-500 hover:bg-slate-50'}`}
            onClick={() => setActiveTab('manual')}
         >
            <Grid3X3 size={18}/> 正向畸变调参沙盒
         </button>
         <button 
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold transition-all rounded-lg ${activeTab === 'calibration' ? 'bg-emerald-50 text-emerald-700 shadow-sm border border-emerald-100' : 'text-slate-500 hover:bg-slate-50'}`}
            onClick={() => setActiveTab('calibration')}
         >
            <Target size={18}/> 逆向标定算法推演 (3D交互)
         </button>
      </div>

      {/* ======================================= */}
      {/* 页面 1: 正向畸变调试沙盒 */}
      {/* ======================================= */}
      <div className={activeTab === 'manual' ? 'flex flex-col xl:flex-row gap-6 max-w-[1400px] mx-auto w-full flex-1 min-h-0' : 'hidden'}>
        <div className="w-full xl:w-[450px] bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col shrink-0 overflow-y-auto custom-scrollbar h-[85vh]">
          <div className="flex items-center gap-2 mb-6 text-slate-800">
            <Settings2 size={24} className="text-blue-600"/>
            <h1 className="text-xl font-bold">相机模型调试台</h1>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-bold text-slate-700 mb-2">选择投影模型</label>
            <select 
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-blue-500 font-semibold"
              value={model} onChange={(e) => { setModel(e.target.value); }}
            >
              <optgroup label="基础非鱼眼模型 (Standard)">
                <option value="Pinhole">★ 传统针孔 (Pinhole + RadTan)</option>
              </optgroup>
              <optgroup label="理论物理设计模型 (Ideal Physical)">
                <option value="Equidistant">等距投影 (Equidistant)</option>
                <option value="Equisolid">等立体角投影 (Equisolid Angle)</option>
                <option value="Orthographic">正交投影 (Orthographic)</option>
                <option value="Stereographic">体视投影 (Stereographic)</option>
              </optgroup>
              <optgroup label="畸变拟合模型 (Mathematical Fitting)">
                <option value="KB">★ KB模型 (Kannala-Brandt)</option>
                <option value="PolyFisheye">全多项式模型 (PolyFisheye)</option>
                <option value="OCAM">OCAM模型 (Scaramuzza)</option>
                <option value="MEI">MEI模型 (CataCamera)</option>
                <option value="FOV">FOV模型 (Devernay)</option>
              </optgroup>
            </select>
          </div>

          <div className="mb-6 space-y-4 bg-slate-50 p-3 rounded-lg border border-slate-100">
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700">全局参数</label>
            <div>
              <div className="flex justify-between text-xs text-slate-500 mb-1"><span>焦距尺度 (f)</span><span>{focalLength} px</span></div>
              <input type="range" min="100" max="800" step="10" value={focalLength} onChange={e => setFocalLength(parseFloat(e.target.value))} className="w-full accent-blue-600" />
            </div>
            <div>
              <div className="flex justify-between text-xs text-slate-500 mb-1"><span>网格 Z轴深度</span><span>{zDepth.toFixed(1)} m</span></div>
              <input type="range" min="0.1" max="10" step="0.1" value={zDepth} onChange={e => setZDepth(parseFloat(e.target.value))} className="w-full accent-blue-600" />
            </div>
          </div>

          {['KB', 'PolyFisheye', 'OCAM', 'MEI', 'FOV', 'Pinhole'].includes(model) && (
            <div className="mb-4 space-y-3">
              <label className="block text-sm font-bold text-slate-700">模型专用参数 / 畸变系数</label>
              
              {model === 'KB' && [{ name: 'k2', min: -0.5, max: 0.5, step: 0.01 }, { name: 'k3', min: -0.1, max: 0.1, step: 0.001 }, { name: 'k4', min: -0.01, max: 0.01, step: 0.0001 }].map(param => (
                <div key={param.name}>
                  <div className="flex justify-between text-xs font-mono mb-1"><span>{param.name}</span><span>{kbParams[param.name].toFixed(param.step.toString().split('.')[1]?.length || 2)}</span></div>
                  <input type="range" min={param.min} max={param.max} step={param.step} value={kbParams[param.name]} onChange={e => setKbParams({...kbParams, [param.name]: parseFloat(e.target.value)})} className="w-full accent-emerald-500" />
                </div>
              ))}

              {model === 'Pinhole' && [{ name: 'k1', min: -0.5, max: 0.5, step: 0.01 }, { name: 'k2', min: -0.1, max: 0.1, step: 0.001 }, {name: 'p1', min: -0.1, max: 0.1, step: 0.001}, {name: 'p2', min: -0.1, max: 0.1, step: 0.001}].map(param => (
                <div key={param.name}>
                  <div className="flex justify-between text-xs font-mono mb-1"><span>{param.name}</span><span>{pinholeParams[param.name].toFixed(param.step.toString().split('.')[1]?.length || 2)}</span></div>
                  <input type="range" min={param.min} max={param.max} step={param.step} value={pinholeParams[param.name]} onChange={e => setPinholeParams({...pinholeParams, [param.name]: parseFloat(e.target.value)})} className={`w-full ${param.name.includes('p')?'accent-orange-500':'accent-emerald-500'}`} />
                </div>
              ))}

              {model === 'PolyFisheye' && [{ name: 'k2', min: -0.5, max: 0.5, step: 0.01 }, { name: 'k3', min: -0.1, max: 0.1, step: 0.001 }, { name: 'k4', min: -0.01, max: 0.01, step: 0.0001 }].map(param => (
                <div key={param.name}>
                  <div className="flex justify-between text-xs font-mono mb-1"><span className={param.name === 'k2' || param.name === 'k4' ? 'text-red-500 font-bold' : ''}>{param.name}</span><span>{polyParams[param.name].toFixed(param.step.toString().split('.')[1]?.length || 2)}</span></div>
                  <input type="range" min={param.min} max={param.max} step={param.step} value={polyParams[param.name]} onChange={e => setPolyParams({...polyParams, [param.name]: parseFloat(e.target.value)})} className="w-full accent-amber-500" />
                </div>
              ))}

              {model === 'OCAM' && [{ name: 'p0', min: -2.0, max: 2.0, step: 0.1 }, { name: 'p1', min: -2.0, max: 2.0, step: 0.05 }, { name: 'p2', min: -0.5, max: 0.5, step: 0.01 }, { name: 'p3', min: -0.1, max: 0.1, step: 0.005 }].map(param => (
                <div key={param.name}>
                  <div className="flex justify-between text-xs font-mono mb-1"><span>{param.name}</span><span>{ocamParams[param.name].toFixed(2)}</span></div>
                  <input type="range" min={param.min} max={param.max} step={param.step} value={ocamParams[param.name]} onChange={e => setOcamParams({...ocamParams, [param.name]: parseFloat(e.target.value)})} className="w-full accent-indigo-500" />
                </div>
              ))}

              {model === 'MEI' && (
                <div>
                  <div className="flex justify-between text-xs font-mono mb-1"><span>ξ (Xi) 球面光心偏移</span><span>{meiXi.toFixed(2)}</span></div>
                  <input type="range" min="0" max="2" step="0.05" value={meiXi} onChange={e => setMeiXi(parseFloat(e.target.value))} className="w-full accent-emerald-500" />
                </div>
              )}

              {model === 'FOV' && (
                <div>
                  <div className="flex justify-between text-xs font-mono mb-1"><span>ω (Omega) 视场角拉伸参数</span><span>{fovOmega.toFixed(2)}</span></div>
                  <input type="range" min="0.01" max="3.14" step="0.05" value={fovOmega} onChange={e => setFovOmega(parseFloat(e.target.value))} className="w-full accent-emerald-500" />
                </div>
              )}
            </div>
          )}

          <FormulaDisplay />
        </div>

        {/* 右侧展示区 */}
        <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col items-center justify-center">
          <div className="w-full flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2"><Grid3X3 className="text-blue-600"/> 传感器成像动态平面</h2>
            <div className="flex gap-4 text-sm text-slate-500 font-semibold bg-slate-50 p-2 rounded-lg border">
               <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-slate-300 block"></span> 理想针孔直射</span>
               <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-blue-600 block"></span> 模型畸变结果</span>
            </div>
          </div>
          <div className="relative w-full max-w-[750px] aspect-square bg-slate-50 rounded-xl border overflow-hidden flex items-center justify-center">
            <canvas ref={canvasRef} width={800} height={800} className="w-full h-full object-contain" />
          </div>
        </div>
      </div>


      {/* ======================================= */}
      {/* 页面 2: 逆向标定教学沙盒 (包含 3D 交互) */}
      {/* ======================================= */}
      <div className={activeTab === 'calibration' ? 'flex flex-col xl:flex-row gap-6 max-w-[1400px] mx-auto w-full flex-1 min-h-0' : 'hidden'}>
        
        {/* 左侧控制栏 */}
        <div className="w-full xl:w-[380px] flex flex-col gap-4 shrink-0 overflow-y-auto custom-scrollbar h-[85vh]">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 shrink-0">
            <div className="flex items-center gap-2 mb-5 text-slate-800 border-b pb-3">
              <Target size={24} className="text-emerald-600"/>
              <h1 className="text-lg font-bold">虚拟标定实验室</h1>
            </div>

            <div className="space-y-4 mb-6">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                 <label className="block text-xs font-bold text-slate-600 mb-2">1. 验证目标物理模型</label>
                 <select className="w-full p-2 text-sm bg-white border border-slate-200 rounded font-semibold" value={model} onChange={e => {setModel(e.target.value); setCapturedViews([]); setCalibState('idle');}}>
                    <option value="KB">鱼眼超广角 (Kannala-Brandt)</option>
                    <option value="Pinhole">普通广角 (Pinhole + RadTan)</option>
                 </select>
                 <p className="text-[10px] text-slate-400 mt-2">提示：选择 Pinhole 并将标定板拖到边缘，观察边缘点“反转折叠”现象。</p>
              </div>

              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                 <label className="block text-xs font-bold text-slate-600 mb-3">2. 标定板属性与噪声</label>
                 <div className="flex justify-between items-center mb-3">
                   <span className="text-xs text-slate-500">单格物理尺寸 (m)</span>
                   <input type="range" min="0.05" max="0.5" step="0.05" value={squareSize} onChange={e=>{setSquareSize(parseFloat(e.target.value));}} className="w-24 accent-emerald-500"/>
                   <span className="text-xs font-mono">{squareSize.toFixed(2)}</span>
                 </div>
                 <div className="flex justify-between items-center mb-2">
                   <span className="text-xs text-slate-500">特征提取噪声 (px)</span>
                   <input type="range" min="0" max="5" step="0.5" value={noiseLevel} onChange={e=>{setNoiseLevel(parseFloat(e.target.value));}} className="w-24 accent-emerald-500"/>
                   <span className="text-xs font-mono text-red-500">{noiseLevel.toFixed(1)}</span>
                 </div>
              </div>
            </div>

            <div className="space-y-3">
              <button 
                onClick={addCapture}
                className="w-full flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold py-3 rounded-lg transition-colors shadow-sm"
              >
                <Camera size={16}/> 拍摄当前位姿 (已存 {capturedViews.length} 张)
              </button>
              
              <div className="flex gap-2">
                 <button 
                   onClick={() => { setCapturedViews([]); setCalibState('idle'); setCalibResults(null); setMathLogs([]); }}
                   className="flex-1 flex items-center justify-center gap-2 bg-rose-50 text-red-600 hover:bg-rose-100 text-xs font-bold py-2 rounded-lg border border-rose-200"
                 >
                   <Trash2 size={14}/> 清空数据
                 </button>
                 <button 
                   onClick={runCalibrationSimulation}
                   disabled={capturedViews.length === 0 || calibState === 'calibrating'}
                   className="flex-[2] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold py-2 rounded-lg transition-colors shadow-sm"
                 >
                   <Calculator size={16}/> 运行 LM 算法优化
                 </button>
              </div>
            </div>
          </div>

          {/* 标定结果面板 */}
          {calibState === 'done' && calibResults && (
            <div className="bg-emerald-50 rounded-2xl shadow-sm border border-emerald-200 p-5 animate-in fade-in slide-in-from-bottom-4 duration-500 shrink-0">
               <div className="flex items-center gap-2 mb-4 text-emerald-800 border-b border-emerald-200 pb-2">
                 <CheckCircle2 size={20}/>
                 <h2 className="text-base font-bold">标定参数收敛结果</h2>
               </div>
               
               <p className="text-xs text-emerald-700 mb-3 leading-relaxed">
                 利用 <b>{capturedViews.length}</b> 组位姿数据进行全局 BA 优化。算法求解出的参数与镜头真实参数存在合理范围的噪声偏差。
               </p>

               <div className="space-y-2">
                 <div className="flex justify-between text-[10px] font-bold text-slate-500 px-1">
                   <span>参数</span><span>计算值 (Opt)</span><span>真实值 (GT)</span>
                 </div>
                 {Object.entries(calibResults).map(([key, data]) => (
                   <div key={key} className="flex justify-between items-center bg-white p-2 rounded border border-emerald-100 text-sm">
                     <span className="font-mono font-bold text-emerald-800">{key}</span>
                     <span className="font-mono text-emerald-600">{data.opt.toFixed(4)}</span>
                     <span className="font-mono text-slate-400">{data.true.toFixed(4)}</span>
                   </div>
                 ))}
               </div>
            </div>
          )}
        </div>

        {/* 右侧区 */}
        <div className="flex-1 flex flex-col gap-4 overflow-hidden h-[85vh]">
          
          {/* 特征点对比可视化 */}
          <div className="flex-[3] bg-slate-900 rounded-2xl shadow-inner border border-slate-700 relative flex flex-col overflow-hidden">
             
             {/* 顶部控制条 & 图例 */}
             <div className="bg-slate-800/80 backdrop-blur border-b border-slate-700 p-3 flex justify-between items-center z-10">
               <div className="text-slate-200 text-sm font-bold flex items-center gap-2">
                  <MousePointer2 size={16} className="text-emerald-400"/> 3D 标定交互视图
                  <span className="text-[10px] text-slate-400 ml-2 font-normal hidden sm:inline">(左键: 旋转 | 右/Shift键: 平移 | 滚轮: 前后)</span>
               </div>
               
               <div className="flex gap-4 text-xs font-medium bg-slate-950/50 py-1.5 px-3 rounded-lg border border-slate-700">
                 <label className="flex items-center gap-1.5 cursor-pointer text-slate-300 hover:text-white">
                   <input type="checkbox" checked={showIdeal} onChange={e=>setShowIdeal(e.target.checked)} className="accent-slate-400"/>
                   <span className="border-b-2 border-dashed border-slate-400">无畸变理论点</span>
                 </label>
                 <label className="flex items-center gap-1.5 cursor-pointer text-slate-300 hover:text-white">
                   <input type="checkbox" checked={showNoisy} onChange={e=>setShowNoisy(e.target.checked)} className="accent-red-500"/>
                   <span className="text-red-400">观测畸变点(红十字)</span>
                 </label>
                 <label className="flex items-center gap-1.5 cursor-pointer text-slate-300 hover:text-white">
                   <input type="checkbox" checked={showReproj} onChange={e=>setShowReproj(e.target.checked)} className="accent-emerald-500" disabled={calibState === 'idle'}/>
                   <span className={calibState === 'idle' ? 'text-slate-600' : 'text-emerald-400'}>优化重投影(绿圆)</span>
                 </label>
                 <label className="flex items-center gap-1.5 cursor-pointer text-slate-300 hover:text-white">
                   <input type="checkbox" checked={showCorrected} onChange={e=>setShowCorrected(e.target.checked)} className="accent-blue-500" disabled={calibState !== 'done'}/>
                   <span className={calibState !== 'done' ? 'text-slate-600' : 'text-blue-400'}>矫正去畸变点(蓝方)</span>
                 </label>
               </div>
             </div>

             <div className="flex-1 relative flex items-center justify-center">
               <canvas 
                  ref={calibCanvasRef}
                  width={900} height={500}
                  className="w-full h-full object-contain cursor-move touch-none"
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={() => setIsDragging(false)}
                  onMouseLeave={() => setIsDragging(false)}
                  onContextMenu={(e) => e.preventDefault()}
               />
               
               {/* 动态残差解说弹窗 */}
               {(calibState === 'calibrating' || calibState === 'done') && showReproj && (
                 <div className="absolute bottom-4 left-4 bg-slate-800/90 border border-slate-600 p-3 rounded-lg max-w-[280px] shadow-lg pointer-events-none">
                   <p className="text-xs text-yellow-400 font-bold mb-1 flex items-center gap-1"><span className="w-4 h-0.5 bg-yellow-400"></span> 重投影误差 (Reprojection Error)</p>
                   <p className="text-[10px] text-slate-300 leading-relaxed">红点(观测值)与绿圈(理论推算值)之间的黄色连线长度。LM优化算法的核心就是让这些黄线的总和最小化。</p>
                 </div>
               )}
             </div>
          </div>

          {/* 数学推演日志 */}
          <div className="flex-[2] bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
             <div className="bg-slate-50 border-b border-slate-200 p-2.5 px-4 flex justify-between items-center shrink-0">
               <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                 <FileOutput size={16} className="text-emerald-600"/> 底层算法推演控制台
               </div>
               {calibState === 'calibrating' && <div className="flex items-center gap-2 text-xs text-emerald-600 font-bold"><Loader2 size={14} className="animate-spin"/> 联合优化求解中...</div>}
             </div>
             
             <div className="flex-1 p-4 overflow-y-auto bg-slate-50 font-mono text-[13px] text-slate-700 space-y-4 custom-scrollbar">
                {mathLogs.length === 0 ? (
                  <div className="text-slate-400 h-full flex flex-col items-center justify-center italic text-sm">
                    <p>1. 在上方黑框中用鼠标拖拽生成任意标定位姿</p>
                    <p>2. 点击「拍摄」保存多张位姿数据</p>
                    <p>3. 运行 LM 算法查看数学推演</p>
                  </div>
                ) : (
                  mathLogs.map((log, idx) => {
                    if (log.type === 'header') return <div key={idx} className="font-bold text-emerald-700 border-l-4 border-emerald-500 pl-2 py-0.5 mt-4 bg-emerald-50">- {log.text} -</div>;
                    if (log.type === 'text') return <div key={idx} className="text-slate-600 font-sans">{log.text}</div>;
                    if (log.type === 'math') return <div key={idx} className="bg-white p-2 rounded border border-slate-200 text-blue-800 font-bold overflow-x-auto whitespace-nowrap">{log.text}</div>;
                    if (log.type === 'code') return <pre key={idx} className="bg-slate-800 text-emerald-400 p-3 rounded-lg overflow-x-auto leading-relaxed">{log.text}</pre>;
                    return null;
                  })
                )}
             </div>
          </div>
        </div>

      </div>

    </div>
  );
}