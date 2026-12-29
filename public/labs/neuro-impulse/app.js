/* Interactive Canvas & UI controller for Neurophysiology Classroom Simulator. */
(function () {
  const M = window.NeuroModel;
  const $ = (id) => document.getElementById(id);

  // ==================== SHARED APPLICATION STATE ====================
  const state = {
    activeView: "generation",
    // View 1: Generation & Tug-of-war
    gen: {
      playing: false,
      slow: false,
      mode: "idle", // "idle" | "ap" | "buildRest"
      tMs: 0.4,
      buildProgress: 1.0,
      stage: 0,
      showCl: true,
      highlightPump: false,
      advancedSteady: false,
      pumpPhase: 0, // 0..1 repeating conformational cycle
      eqSpawnAccum: 0
    },
    // View 2: Concentration Lab
    conc: {
      naOut: 145,
      kOut: 4.5,
      showCl: true,
      playingAP: false,
      tMs: 0.4,
      droplet: null
    },
    // View 3: Conduction & Galvanometer
    cond: {
      subMode: "axon", // "axon" | "galv"
      axonWaves: [],
      axonPaused: false,
      axonSlow: false,
      galvType: "dualCompare", // "dualCompare" | "withSynapse" | "singleFiber"
      galvStim: null,
      galvElapsed: 0,
      galvRunning: false,
      galvPaused: false,
      galvSlow: false,
      galvEvents: [],
      galvNeedle: 0, // Top/main meter (-1..+1)
      galvTransNeedle: -0.78 // Transmembrane meter (-0.78 = -70mV rest, +0.42 = +35mV peak)
    },
    // View 4: Synapse
    syn: {
      nt: "excitatory",
      drug: "none",
      playing: false,
      slow: false,
      isReverse: false,
      tMs: 0,
      stage: 0
    }
  };

  // ==================== PARTICLE SYSTEMS ====================
  function makeIonPool(count, yMin, yMax, kind, xMin, xMax) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: xMin + Math.random() * (xMax - xMin),
        y: yMin + Math.random() * (yMax - yMin),
        vx: (Math.random() - 0.5) * 26,
        vy: (Math.random() - 0.5) * 22,
        kind
      });
    }
    return arr;
  }

  const genParticles = {
    naOut: makeIonPool(38, 26, 174, "Na", 28, 812),
    naIn: makeIonPool(5, 294, 434, "Na", 28, 812),
    kOut: makeIonPool(4, 26, 174, "K", 28, 812),
    kIn: makeIonPool(44, 294, 434, "K", 28, 812),
    clOut: makeIonPool(42, 26, 174, "Cl", 28, 812),
    aIn: makeIonPool(14, 305, 428, "A", 42, 798),
    transits: []
  };

  const concParticles = {
    naOut: makeIonPool(36, 30, 160, "Na", 28, 812),
    naIn: makeIonPool(5, 276, 396, "Na", 28, 812),
    kOut: makeIonPool(5, 30, 160, "K", 28, 812),
    kIn: makeIonPool(40, 276, 396, "K", 28, 812),
    clOut: makeIonPool(41, 30, 160, "Cl", 28, 812),
    aIn: makeIonPool(12, 286, 392, "A", 40, 800),
    transits: []
  };

  // Fixed deterministic neurotransmitter molecule specs for crisp clearance animation
  const SYN_MOL_SPECS = Array.from({ length: 12 }, (_, i) => ({
    id: i,
    vesIdx: i % 3, // 0=left, 1=mid, 2=right vesicle
    recIdx: i % 3, // target postsynaptic receptor
    fate: i < 6 ? "degrade" : "reuptake",
    jitterX: ((i % 4) - 1.5) * 14,
    phaseOff: (i % 5) * 0.14
  }));

  // ==================== STAGE COPY ====================
  const GEN_STAGES = [
    {
      t: 0.4,
      caption: "静息态：K⁺ 漏通道开放，向外的浓度差与向内的电场力相等，出 = 进（净流动 = 0），电位稳定在 -70.0 mV。",
      tag: "双力拔河平衡",
      text: "静息时 K⁺ 并非单向无止境流出：外流带出的正电荷迅速建立“外正内负”电场，产生向内电场力把 K⁺ 往回拉；当浓度差 = 电场力时，出膜与进膜速率相等，电位稳在 -70.0 mV。"
    },
    {
      t: 1.48,
      caption: "阈电位（-55 mV）：适宜刺激使少量 Na⁺ 内流去极化，触及阈值后触发电压门控 Na⁺ 通道正反馈开放。",
      tag: "阈电位触发",
      text: "此时膜内仍为负电位，Na⁺ 受到向内的浓度差与向内的电场力共同吸引，快速启动去极化。"
    },
    {
      t: 2.18,
      caption: "去极化与反极化（峰值）：电压门控 Na⁺ 通道大量开放，Na⁺ 顺浓度差快速内流；膜内变正后产生向外电场力与之抗衡。",
      tag: "Na⁺ 主导峰值",
      text: "膜内翻转为正电位后，向外的电场力开始排斥 Na⁺ 继续内流（与向内浓度差方向相反），加之 Na⁺ 通道迅速失活，电位停在 +35.1 mV 峰值；浓度计显示仍维持“外高钠”！"
    },
    {
      t: 3.15,
      caption: "复极化与后超极化：Na⁺ 通道失活关闭，电压门控 K⁺ 通道开放；K⁺ 同样受浓度差与电场力共同调控，同时钠钾泵加速运转。",
      tag: "K⁺ 外流复极",
      text: "复极化初期膜内为正，浓度差与电场力均指向膜外，K⁺ 急速外流；过 0 mV 恢复外正内负后，电场力反向指向膜内拉住 K⁺，在短暂超极化后回归平衡。"
    },
    {
      t: 6.4,
      caption: "恢复期：兴奋后胞内局部 [Na⁺] 升高强烈激活钠钾泵（效率升至 85%–95%），主动运出 3 Na⁺、运进 2 K⁺ 维持浓度格局。",
      tag: "钠钾泵高速恢复",
      text: "静息时钠钾泵以约 20% 基础效率抵消漏流；兴奋后因局部胞内 [Na⁺] 升高，泵迅速加速运转（运出 3 Na⁺、运进 2 K⁺，耗 ATP），将微小偏移完全复原。"
    }
  ];

  const SYN_STAGES = [
    { t: 1.2, caption: "① 兴奋传至突触小体：电信号打开突触前膜电压门控 Ca²⁺ 通道，Ca²⁺ 内流触发突触小泡移动。" },
    { t: 2.6, caption: "② 递质释放（电信号 → 化学信号）：突触小泡与突触前膜融合，以胞吐方式释放神经递质（耗 ATP）。" },
    { t: 3.7, caption: "③ 间隙扩散（化学信号）：神经递质在突触间隙的组织液中自由扩散（不耗能）到达突触后膜。" },
    { t: 5.2, caption: "④ 结合受体（化学信号 → 电信号）：递质与突触后膜特异性受体结合（不进入胞内），打开对应离子通道改变后膜电位。" },
    { t: 8.2, caption: "⑤ 信号终止：递质脱离受体后，分别奔向绿色降解酶被分解为碎片，或经蓝色回收转运体回到突触前膜内循环利用。" }
  ];

  const DRUG_INFO = {
    none: { name: "正常生理传递", badge: "正常", cls: "badge-ex" },
    botulinum: { name: "肉毒杆菌毒素（阻断 Ca²⁺ 内流/胞吐）", badge: "传递阻断", cls: "badge-block" },
    curare: { name: "箭毒 / 银环蛇毒（竞争受体不开门）", badge: "传递阻断", cls: "badge-block" },
    organophosphate: { name: "有机磷农药（抑制递质降解酶）", badge: "持续作用", cls: "badge-warn" },
    cocaine: { name: "可卡因 / SSRI（抑制前膜重摄取）", badge: "间隙滞留", cls: "badge-warn" },
    sedative: { name: "镇静剂 / 酒精（增强 Cl⁻ 通道开放）", badge: "深度抑制", cls: "badge-in" }
  };

  // ==================== DRAWING HELPERS ====================
  function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, width, headLen) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const angle = Math.atan2(dy, dx);
    const hl = headLen || 10;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width || 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(angle) * (hl * 0.55), y2 - Math.sin(angle) * (hl * 0.55));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(angle - Math.PI / 6), y2 - hl * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - hl * Math.cos(angle + Math.PI / 6), y2 - hl * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawIonDot(ctx, x, y, kind, alpha, radius) {
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    const r = radius || (kind === "Cl" ? 6 : 7);
    if (kind === "Na") {
      ctx.fillStyle = "#d46212";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = `600 ${r > 7 ? 9.5 : 8.5}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Na⁺", x, y + 0.5);
    } else if (kind === "K") {
      ctx.fillStyle = "#0c7b88";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = `600 ${r > 7 ? 9.5 : 8.5}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("K⁺", x, y + 0.5);
    } else if (kind === "Cl") {
      ctx.fillStyle = "#7a6cb0";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 8px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Cl⁻", x, y + 0.5);
    } else if (kind === "A") {
      ctx.fillStyle = "#f4dfe4";
      ctx.strokeStyle = "#9f4b5b";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(x, y, 15, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#8a3244";
      ctx.font = "600 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("A⁻", x, y + 0.5);
    }
    ctx.restore();
  }

  function updatePool(arr, dt, xMin, xMax, yMin, yMax) {
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < xMin) { p.x = xMin; p.vx = Math.abs(p.vx); }
      if (p.x > xMax) { p.x = xMax; p.vx = -Math.abs(p.vx); }
      if (p.y < yMin) { p.y = yMin; p.vy = Math.abs(p.vy); }
      if (p.y > yMax) { p.y = yMax; p.vy = -Math.abs(p.vy); }
    }
  }

  function drawBilayer(ctx, w, yTop, yBot, channelRanges) {
    ctx.fillStyle = "#f2f8fc";
    ctx.fillRect(0, 0, w, yTop);
    ctx.fillStyle = "#fcfaf4";
    ctx.fillRect(0, yBot, w, ctx.canvas.height - yBot);

    const bulkLineY = yTop - 28;
    ctx.save();
    ctx.strokeStyle = "#b8cad8";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(12, bulkLineY);
    ctx.lineTo(w - 12, bulkLineY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#566a7c";
    ctx.font = "600 11.5px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("膜外体相溶液（恒定电中性，净电荷 = 0）", 14, 18);
    ctx.textAlign = "center";
    ctx.fillText("贴膜净电荷薄层（仅此极薄层决定膜电位）", w / 2, bulkLineY - 6);
    ctx.textAlign = "left";
    ctx.fillText("细胞内液（高 K⁺ · 含不可透膜负电大分子 A⁻）", 14, ctx.canvas.height - 10);
    ctx.restore();

    const midY = (yTop + yBot) / 2;
    const step = 14;
    for (let x = 8; x < w - 6; x += step) {
      let blocked = false;
      for (let c = 0; c < channelRanges.length; c++) {
        if (x > channelRanges[c][0] - 6 && x < channelRanges[c][1] + 6) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      ctx.strokeStyle = "#d5c7a3";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - 2, yTop + 6); ctx.lineTo(x - 2, midY - 2);
      ctx.moveTo(x + 2, yTop + 6); ctx.lineTo(x + 2, midY - 2);
      ctx.moveTo(x - 2, yBot - 6); ctx.lineTo(x - 2, midY + 2);
      ctx.moveTo(x + 2, yBot - 6); ctx.lineTo(x + 2, midY + 2);
      ctx.stroke();
      ctx.fillStyle = "#c9a86b";
      ctx.beginPath();
      ctx.arc(x, yTop + 5, 5.2, 0, Math.PI * 2);
      ctx.arc(x, yBot - 5, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMembraneCharges(ctx, w, yTop, yBot, vm, channelRanges) {
    const mag = Math.min(1, Math.abs(vm) / 70);
    const outSign = vm <= 0 ? "+" : "−";
    const inSign = vm <= 0 ? "−" : "+";
    const outCol = vm <= 0 ? "#c94a1f" : "#1d5fa7";
    const inCol = vm <= 0 ? "#1d5fa7" : "#c94a1f";
    if (mag < 0.08) return;

    ctx.save();
    ctx.font = "700 14px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const spacing = Math.round(58 - 22 * mag);
    for (let x = 34; x < w - 26; x += spacing) {
      let skip = false;
      for (let i = 0; i < channelRanges.length; i++) {
        if (x > channelRanges[i][0] - 14 && x < channelRanges[i][1] + 14) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
      ctx.globalAlpha = 0.35 + 0.65 * mag;
      ctx.fillStyle = outCol;
      ctx.fillText(outSign, x, yTop - 11);
      ctx.fillStyle = inCol;
      ctx.fillText(inSign, x, yBot + 13);
    }
    ctx.restore();
  }

  function drawChannelProtein(ctx, cx, yTop, yBot, color, openAmount, label, sublabel, inactivated, slim) {
    const h = yBot - yTop + 16;
    const y = yTop - 8;
    const halfGap = slim ? (3 + openAmount * 5) : (4 + openAmount * 11);
    const lobeW = slim ? 10 : 16;

    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = "#1f2e3d";
    ctx.lineWidth = 1.4;
    drawRoundRect(ctx, cx - halfGap - lobeW, y, lobeW, h, slim ? 5 : 7);
    ctx.fill(); ctx.stroke();
    drawRoundRect(ctx, cx + halfGap, y, lobeW, h, slim ? 5 : 7);
    ctx.fill(); ctx.stroke();

    if (openAmount < 0.15) {
      ctx.fillStyle = "#334155";
      ctx.fillRect(cx - halfGap - 2, (yTop + yBot) / 2 - 4, halfGap * 2 + 4, 8);
    }

    if (inactivated) {
      ctx.strokeStyle = "#9a3412";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + halfGap + 6, yBot + 6);
      ctx.quadraticCurveTo(cx + 8, yBot + 18, cx, yBot + 2);
      ctx.stroke();
      ctx.fillStyle = "#b91c1c";
      ctx.beginPath();
      ctx.arc(cx, yBot + 1, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 8px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("失活", cx, yBot + 1);
    }

    ctx.fillStyle = "#14202c";
    ctx.font = `600 ${slim ? 10.5 : 12}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(label, cx, yBot + 30);
    if (sublabel) {
      ctx.fillStyle = "#526171";
      ctx.font = "500 10.5px system-ui, sans-serif";
      ctx.fillText(sublabel, cx, yBot + 44);
    }
    ctx.restore();
  }

  // Animated 3 Na+ out / 2 K+ in Na+/K+-ATPase pump with real efficiency bar & bold arrows!
  function drawAnimatedNaKPump(ctx, cx, yTop, yBot, highlight, pumpPhase, pumpEff) {
    const h = yBot - yTop + 22;
    const y = yTop - 11;
    const midY = (yTop + yBot) / 2;
    const isNaHalf = pumpPhase < 0.5;
    const u = isNaHalf ? (pumpPhase / 0.5) : ((pumpPhase - 0.5) / 0.5); // 0..1 within half-cycle
    const highEff = pumpEff >= 55;

    ctx.save();
    // Efficiency meter pill above pump
    drawRoundRect(ctx, cx - 54, yTop - 68, 108, 36, 7);
    ctx.fillStyle = highEff ? "#e7f6ee" : "rgba(255,255,255,0.94)";
    ctx.strokeStyle = highEff ? "#1c8554" : "#cbd5e1";
    ctx.lineWidth = highEff ? 1.8 : 1.2;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highEff ? "#15633e" : "#475569";
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`泵效率 ${pumpEff}%${highEff ? " · 加速" : " · 基础"}`, cx, yTop - 54);
    // Mini bar inside meter
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(cx - 44, yTop - 44, 88, 6);
    ctx.fillStyle = highEff ? "#1c8554" : "#5e7d91";
    ctx.fillRect(cx - 44, yTop - 44, (88 * pumpEff) / 100, 6);

    // Highlight halo
    if (highlight || highEff) {
      ctx.fillStyle = highEff ? "rgba(28, 133, 84, 0.14)" : "rgba(15, 98, 130, 0.14)";
      drawRoundRect(ctx, cx - 52, y - 10, 104, h + 20, 14);
      ctx.fill();
    }

    // Pump body
    ctx.fillStyle = (highlight || highEff) ? "#1b7a99" : "#5c7a8e";
    ctx.strokeStyle = "#162836";
    ctx.lineWidth = 1.6;
    drawRoundRect(ctx, cx - 35, y, 70, h, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Na⁺-K⁺泵", cx, midY - 6);
    ctx.font = "600 9.5px ui-monospace, monospace";
    ctx.fillText("3Na⁺↑ 2K⁺↓", cx, midY + 9);

    // Large, unmistakable transport arrows on left (3 Na+ out) and right (2 K+ in)!
    const arrowW = (highlight || highEff) ? 4.2 : 3.2;
    // Left side: 3 Na+ pumped OUT (bottom -> top)
    drawArrow(ctx, cx - 44, yBot + 24, cx - 44, yTop - 28, "#d46212", arrowW, 10);
    // Right side: 2 K+ pumped IN (top -> bottom)
    drawArrow(ctx, cx + 44, yTop - 26, cx + 44, yBot + 26, "#0c7b88", arrowW, 10);

    // Animated ion clusters physically riding through the pump!
    if (isNaHalf) {
      // 3 Na+ moving upward from intracellular to extracellular
      const travelY = (yBot + 36) - u * (yBot - yTop + 72);
      const offsets = [[-10, 0], [0, -10], [10, 0]];
      offsets.forEach(([ox, oy]) => drawIonDot(ctx, cx - 18 + ox * 0.7, travelY + oy, "Na", 1, 6.5));
      ctx.fillStyle = "#b4430a";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillText("运出 3 Na⁺", cx - 44, yBot + 42);
      // ATP hydrolysis flash during Na+ pumping
      if (u > 0.25 && u < 0.78) {
        drawRoundRect(ctx, cx - 34, yBot + 52, 68, 20, 6);
        ctx.fillStyle = "#fef3c7";
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 1.2;
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#92400e";
        ctx.font = "700 10.5px ui-monospace, monospace";
        ctx.fillText("ATP 供能!", cx, yBot + 65);
      }
    } else {
      // 2 K+ moving downward from extracellular to intracellular
      const travelY = (yTop - 34) + u * (yBot - yTop + 70);
      drawIonDot(ctx, cx + 10, travelY - 5, "K", 1, 6.5);
      drawIonDot(ctx, cx + 22, travelY + 5, "K", 1, 6.5);
      ctx.fillStyle = "#0c7b88";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillText("运进 2 K⁺", cx + 44, yBot + 42);
      ctx.fillStyle = "#526171";
      ctx.font = "600 10px ui-monospace, monospace";
      ctx.fillText("主动运输", cx, yBot + 64);
    }

    ctx.restore();
  }

  // Unified Dual-Force Tug-of-War Card ("浓度差" vs "电场力") for ANY channel!
  function drawForceBox(ctx, cx, yTop, yBot, opts) {
    // opts: { title, borderCol, concDir: -1|+1 (up=-1 out, down=+1 in), concLen, concCol,
    //         elecDir: -1|+1, elecLen, refLen?, statusTxt, statusCol, bottomTxt? }
    const boxW = opts.width || 134;
    const boxH = 222;
    const midY = (yTop + yBot) / 2;
    ctx.save();
    drawRoundRect(ctx, cx - boxW / 2, yTop - 78, boxW, boxH, 8);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.strokeStyle = opts.borderCol || "#cbd5e1";
    ctx.lineWidth = 1.3;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#14202c";
    ctx.font = "600 11.5px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(opts.title, cx, yTop - 60);

    // Optional baseline reference dashed ticks (for View 2 comparison!)
    if (opts.refLen) {
      ctx.save();
      ctx.strokeStyle = "#94a3b8";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      const ryC = midY + opts.concDir * opts.refLen;
      const ryE = midY + opts.elecDir * opts.refLen;
      ctx.beginPath();
      ctx.moveTo(cx - boxW / 2 + 8, ryC);
      ctx.lineTo(cx - 2, ryC);
      ctx.moveTo(cx + 2, ryE);
      ctx.lineTo(cx + boxW / 2 - 8, ryE);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#64748b";
      ctx.font = "500 9.5px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("正常", cx - boxW / 2 + 6, ryC - 3);
      ctx.restore();
    }

    // Center baseline
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - boxW / 2 + 12, midY);
    ctx.lineTo(cx + boxW / 2 - 12, midY);
    ctx.stroke();

    // Left arrow: 浓度差
    const xC = cx - 24;
    const yC2 = midY + opts.concDir * opts.concLen;
    drawArrow(ctx, xC, midY, xC, yC2, opts.concCol, 4.2, 9);
    ctx.fillStyle = opts.concCol;
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(opts.concDir < 0 ? "浓度差↑" : "浓度差↓", xC, opts.concDir < 0 ? yC2 - 9 : yC2 + 12);

    // Right arrow: 电场力
    const xE = cx + 24;
    const yE2 = midY + opts.elecDir * opts.elecLen;
    const elecCol = opts.elecDir === opts.concDir ? "#1d5fa7" : "#c0322b";
    drawArrow(ctx, xE, midY, xE, yE2, elecCol, 4.2, 9);
    ctx.fillStyle = elecCol;
    ctx.fillText(opts.elecDir < 0 ? "电场力↑" : "电场力↓", xE, opts.elecDir < 0 ? yE2 - 9 : yE2 + 12);

    // Status & optional numeric readout
    ctx.fillStyle = opts.statusCol || "#17784b";
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.fillText(opts.statusTxt, cx, yBot + 52);
    if (opts.bottomTxt) {
      ctx.fillStyle = "#14202c";
      ctx.font = "600 11px ui-monospace, monospace";
      ctx.fillText(opts.bottomTxt, cx, yBot + 69);
    }
    ctx.restore();
  }

  // ==================== VIEW 1: GENERATION & PUMP RENDERING ====================
  function renderGenCanvas(dt, clock) {
    const canvas = $("canvas-gen");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const yTop = 198;
    const yBot = 266;

    let vm, pKVis, pNaVis, phase, naOutL, naInL, kOutL, kInL, pumpEff, pumpNote;
    if (state.gen.mode === "buildRest") {
      const targetRest = M.BASELINE.vRest;
      const p = state.gen.buildProgress;
      vm = Number((targetRest * (1 - Math.exp(-4.5 * p)) / (1 - Math.exp(-4.5))).toFixed(1));
      pKVis = 86;
      pNaVis = state.gen.advancedSteady ? 6 : 3;
      phase = 0;
      naOutL = 145.00; naInL = 15.00; kOutL = 4.50; kInL = 140.00;
      pumpEff = 20;
      pumpNote = "静息建立过程：泵基础运转（20%）维持大格局";
    } else {
      const s = M.sampleAP(state.gen.tMs, M.CONST.NA_OUT_BASE, M.CONST.K_OUT_BASE);
      vm = s.vm;
      pKVis = s.pKVisual;
      pNaVis = s.pNaVisual;
      phase = s.phase;
      naOutL = s.naOutLive; naInL = s.naInLive; kOutL = s.kOutLive; kInL = s.kInLive;
      pumpEff = s.pumpEff;
      pumpNote = s.pumpNote;
    }

    // Advance Na+/K+ pump animation phase proportionally to real efficiency!
    const pumpSpeed = (0.14 + (pumpEff / 100) * 0.65) * (state.gen.slow ? 0.35 : 1.0);
    state.gen.pumpPhase = (state.gen.pumpPhase + dt * pumpSpeed) % 1.0;

    // Channel positions
    const chKLeak = 204;
    const chNaLeak = 264; // shown in advanced steady-state mode!
    const chNaVolt = 382;
    const chKVolt = 532;
    const chPump = 720;

    const ranges = [
      [chKLeak - 30, chKLeak + 30],
      [chNaVolt - 30, chNaVolt + 30],
      [chKVolt - 30, chKVolt + 30],
      [chPump - 44, chPump + 44]
    ];
    if (state.gen.advancedSteady) ranges.push([chNaLeak - 18, chNaLeak + 18]);

    ctx.clearRect(0, 0, w, h);
    drawBilayer(ctx, w, yTop, yBot, ranges);
    drawMembraneCharges(ctx, w, yTop, yBot, vm, ranges);

    updatePool(genParticles.naOut, dt, 26, w - 26, 28, yTop - 32);
    updatePool(genParticles.naIn, dt, 26, w - 26, yBot + 54, h - 26);
    updatePool(genParticles.kOut, dt, 26, w - 26, 28, yTop - 32);
    updatePool(genParticles.kIn, dt, 26, w - 26, yBot + 54, h - 26);
    updatePool(genParticles.clOut, dt, 26, w - 26, 28, yTop - 32);
    updatePool(genParticles.aIn, dt * 0.25, 42, w - 42, yBot + 62, h - 30);

    if (state.gen.showCl) {
      genParticles.clOut.forEach((p) => drawIonDot(ctx, p.x, p.y, "Cl", 0.34));
    }
    genParticles.aIn.forEach((p) => drawIonDot(ctx, p.x, p.y, "A", 0.85));
    genParticles.naOut.forEach((p) => drawIonDot(ctx, p.x, p.y, "Na", 0.92));
    genParticles.naIn.forEach((p) => drawIonDot(ctx, p.x, p.y, "Na", 0.92));
    genParticles.kOut.forEach((p) => drawIonDot(ctx, p.x, p.y, "K", 0.92));
    genParticles.kIn.forEach((p) => drawIonDot(ctx, p.x, p.y, "K", 0.92));

    const naOpen = phase === 1 ? 0.45 : (phase === 2 ? 1.0 : 0.0);
    const naInact = phase === 3;
    const kVoltOpen = phase === 3 ? 1.0 : 0.0;

    drawChannelProtein(ctx, chKLeak, yTop, yBot, "#1796a5", 0.85, "K⁺ 漏通道", "静息开放", false, false);
    if (state.gen.advancedSteady) {
      drawChannelProtein(ctx, chNaLeak, yTop, yBot, "#d98945", 0.55, "Na⁺ 漏通道", "微量漏入", false, true);
    }
    drawChannelProtein(ctx, chNaVolt, yTop, yBot, "#e27824", naOpen, "电压门控 Na⁺ 通道", phase === 2 ? "大量开放" : (naInact ? "失活关闭" : "关闭"), naInact, false);
    drawChannelProtein(ctx, chKVolt, yTop, yBot, "#0f6e86", kVoltOpen, "电压门控 K⁺ 通道", phase === 3 ? "大量开放" : "关闭", false, false);
    drawAnimatedNaKPump(ctx, chPump, yTop, yBot, state.gen.highlightPump || phase === 4, state.gen.pumpPhase, pumpEff);

    // Deterministic paired equilibrium transits so equal in/out is 100% visually clear!
    state.gen.eqSpawnAccum += dt * (state.gen.slow ? 0.4 : 1.0);
    if (state.gen.mode === "buildRest" && state.gen.buildProgress < 0.78) {
      if (state.gen.eqSpawnAccum >= 0.24) {
        state.gen.eqSpawnAccum = 0;
        genParticles.transits.push({ x: chKLeak, y: yBot + 24, dir: -1, kind: "K", speed: 92 });
      }
    } else if (phase === 0 || phase === 4) {
      if (state.gen.eqSpawnAccum >= 0.45) {
        state.gen.eqSpawnAccum = 0;
        if (state.gen.advancedSteady) {
          // 1 K+ out paired simultaneously with 1 Na+ leaking in -> zero net charge!
          genParticles.transits.push({ x: chKLeak, y: yBot + 22, dir: -1, kind: "K", speed: 78 });
          genParticles.transits.push({ x: chNaLeak, y: yTop - 22, dir: 1, kind: "Na", speed: 78 });
        } else {
          // Strict paired 1 K+ out (left lane) & 1 K+ in (right lane) simultaneously!
          genParticles.transits.push({ x: chKLeak - 6, y: yBot + 22, dir: -1, kind: "K", speed: 78 });
          genParticles.transits.push({ x: chKLeak + 6, y: yTop - 22, dir: 1, kind: "K", speed: 78 });
        }
      }
    } else if (phase === 1 || phase === 2) {
      const interval = phase === 2 ? 0.12 : 0.28;
      if (state.gen.eqSpawnAccum >= interval) {
        state.gen.eqSpawnAccum = 0;
        genParticles.transits.push({ x: chNaVolt + (Math.random() - 0.5) * 10, y: yTop - 26, dir: 1, kind: "Na", speed: 150 });
      }
    } else if (phase === 3) {
      if (state.gen.eqSpawnAccum >= 0.14) {
        state.gen.eqSpawnAccum = 0;
        genParticles.transits.push({ x: chKVolt + (Math.random() - 0.5) * 10, y: yBot + 26, dir: -1, kind: "K", speed: 140 });
      }
    }

    for (let i = genParticles.transits.length - 1; i >= 0; i--) {
      const tr = genParticles.transits[i];
      tr.y += tr.dir * tr.speed * dt;
      drawIonDot(ctx, tr.x, tr.y, tr.kind, 1, 7.2);
      if (tr.y < yTop - 42 || tr.y > yBot + 42) genParticles.transits.splice(i, 1);
    }

    // Visual pairing badge right above leak channels in rest/steady state
    if (phase === 0 || phase === 4) {
      ctx.save();
      if (state.gen.advancedSteady) {
        drawRoundRect(ctx, chKLeak - 26, yTop - 54, 118, 22, 6);
        ctx.fillStyle = "#e7f6ee";
        ctx.strokeStyle = "#1c8554";
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#15633e";
        ctx.font = "600 10.5px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("1 K⁺出 = 1 Na⁺进", (chKLeak + chNaLeak) / 2, yTop - 40);
      } else if (state.gen.mode !== "buildRest" || state.gen.buildProgress >= 0.85) {
        drawRoundRect(ctx, chKLeak - 42, yTop - 54, 84, 22, 6);
        ctx.fillStyle = "#e7f6ee";
        ctx.strokeStyle = "#1c8554";
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#15633e";
        ctx.font = "600 10.5px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("1出 = 1进(等量)", chKLeak, yTop - 40);
      }
      ctx.restore();
    }

    // ========== UNIFIED "浓度差 vs 电场力" ON ALL 3 ION CHANNELS ==========
    if (phase === 0 || phase === 4 || state.gen.mode === "buildRest") {
      const chemLen = 46;
      const elecFrac = Math.min(1, Math.abs(vm) / Math.abs(M.BASELINE.vRest));
      const elecLen = Math.max(5, chemLen * elecFrac);
      const balanced = elecFrac >= 0.94;
      drawForceBox(ctx, 84, yTop, yBot, {
        title: "K⁺ 漏通道双力",
        borderCol: "#b8dce2",
        concDir: -1,
        concLen: chemLen,
        concCol: "#0c7b88",
        elecDir: 1,
        elecLen: elecLen,
        statusTxt: balanced
          ? (state.gen.advancedSteady ? "稳态：微出=微进" : "平衡：出=进(净=0)")
          : "浓度差>电场力：净出",
        statusCol: balanced ? "#17784b" : "#b45309",
        bottomTxt: state.gen.advancedSteady ? "纯K⁺=-92,稳态=-70" : `Vm = ${vm.toFixed(1)} mV`
      });
    } else if (phase === 1 || phase === 2) {
      const chemLen = 46;
      const insidePos = vm > 0;
      const elecLen = insidePos
        ? Math.max(8, Math.min(40, (vm / 42) * 40))
        : Math.max(8, Math.min(36, (Math.abs(vm) / 70) * 36));
      drawForceBox(ctx, chNaVolt - 110, yTop, yBot, {
        title: "Na⁺ 通道双力",
        borderCol: "#f1c7a3",
        concDir: 1,
        concLen: chemLen,
        concCol: "#d46212",
        elecDir: insidePos ? -1 : 1,
        elecLen: elecLen,
        statusTxt: insidePos ? "膜内变正→电场力反抗" : "二力同向→急速内流",
        statusCol: insidePos ? "#c0322b" : "#d46212",
        bottomTxt: `Vm = ${vm > 0 ? "+" : ""}${vm.toFixed(1)} mV`
      });
    } else if (phase === 3) {
      // Voltage-gated K+ channel ALSO has Concentration vs Electric Force!
      const chemLen = 46;
      const insidePos = vm > 0;
      const elecLen = insidePos
        ? Math.max(8, Math.min(34, (vm / 36) * 34))
        : Math.max(8, Math.min(46, (Math.abs(vm) / 75) * 46));
      drawForceBox(ctx, chKVolt - 110, yTop, yBot, {
        title: "电压门控 K⁺ 双力",
        borderCol: "#b8dce2",
        concDir: -1,
        concLen: chemLen,
        concCol: "#0c7b88",
        elecDir: insidePos ? -1 : 1,
        elecLen: elecLen,
        statusTxt: insidePos ? "二力同向→急速外流" : "恢复外正内负→电场拉回",
        statusCol: insidePos ? "#0c7b88" : "#c0322b",
        bottomTxt: `Vm = ${vm > 0 ? "+" : ""}${vm.toFixed(1)} mV`
      });
    }

    // Update DOM readouts
    $("gen-vm-badge").textContent = `${vm > 0 ? "+" : ""}${vm.toFixed(1)} mV`;
    $("gen-pk-bar").style.width = `${pKVis}%`;
    $("gen-pna-bar").style.width = `${pNaVis}%`;
    $("gen-pk-val").textContent = pKVis > 60 ? "高" : "低";
    $("gen-pna-val").textContent = pNaVis > 60 ? "暴开" : (pNaVis > 15 ? "开启" : "关闭");
    $("gen-perm-winner").textContent = pNaVis > pKVis ? "Na⁺ 主导（反极化）" : "K⁺ 主导";
    $("gen-pump-bar").style.width = `${pumpEff}%`;
    $("gen-pump-val").textContent = `${pumpEff}%`;
    $("gen-pump-note").textContent = pumpNote;

    $("gen-na-out").textContent = naOutL.toFixed(2);
    $("gen-na-in").textContent = naInL.toFixed(2);
    $("gen-na-ratio").textContent = `外高 ${(naOutL / naInL).toFixed(1)}:1`;
    $("gen-k-out").textContent = kOutL.toFixed(2);
    $("gen-k-in").textContent = kInL.toFixed(2);
    $("gen-k-ratio").textContent = `内高 1:${(kInL / kOutL).toFixed(1)}`;

    renderGenScope(vm);
  }

  function renderGenScope(liveVm) {
    const canvas = $("scope-gen");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const padL = 46, padR = 16, padT = 16, padB = 26;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const vMin = -100, vMax = 55;
    const yOf = (v) => padT + ((vMax - v) / (vMax - vMin)) * ph;
    const xOf = (t) => padL + (t / 8.0) * pw;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    [40, 0, -55, -70, -90].forEach((tv) => {
      const y = yOf(tv);
      ctx.strokeStyle = tv === -55 ? "#e8a87c" : (tv === 0 ? "#cbd5e1" : "#edf2f7");
      ctx.setLineDash(tv === -55 ? [4, 3] : []);
      ctx.lineWidth = tv === 0 ? 1.2 : 1;
      ctx.beginPath();
      ctx.moveTo(padL, y); ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = tv === -55 ? "#b45309" : "#64748b";
      ctx.font = "500 11px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${tv}`, padL - 6, y);
    });

    ctx.fillStyle = "#b45309";
    ctx.font = "500 10px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("阈电位 -55", w - padR - 2, yOf(-55) - 7);
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText("时间 (ms)", padL + pw / 2, h - 10);

    if (state.gen.mode === "buildRest") {
      const targetRest = M.BASELINE.vRest;
      ctx.strokeStyle = "#0c7b88";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const steps = 100;
      const curSteps = Math.max(2, Math.floor(steps * state.gen.buildProgress));
      for (let i = 0; i <= curSteps; i++) {
        const u = i / steps;
        const v = targetRest * (1 - Math.exp(-4.5 * u)) / (1 - Math.exp(-4.5));
        const x = padL + u * pw;
        const y = yOf(v);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = "#0c7b88";
      ctx.beginPath();
      ctx.arc(padL + state.gen.buildProgress * pw, yOf(liveVm), 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#d9e4ee";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 160; i++) {
        const t = (i / 160) * 8.0;
        const v = M.sampleAP(t, M.CONST.NA_OUT_BASE, M.CONST.K_OUT_BASE).vm;
        if (i === 0) ctx.moveTo(xOf(t), yOf(v)); else ctx.lineTo(xOf(t), yOf(v));
      }
      ctx.stroke();

      ctx.strokeStyle = "#0f6282";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const n = Math.max(2, Math.round((state.gen.tMs / 8.0) * 160));
      for (let i = 0; i <= n; i++) {
        const t = (i / 160) * 8.0;
        const v = M.sampleAP(t, M.CONST.NA_OUT_BASE, M.CONST.K_OUT_BASE).vm;
        if (i === 0) ctx.moveTo(xOf(t), yOf(v)); else ctx.lineTo(xOf(t), yOf(v));
      }
      ctx.stroke();

      ctx.fillStyle = liveVm > 0 ? "#d46212" : "#0f6282";
      ctx.beginPath();
      ctx.arc(xOf(state.gen.tMs), yOf(liveVm), 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  }

  // ==================== VIEW 2: CONCENTRATION LAB RENDERING ====================
  function syncConcParticleCounts() {
    const targetNa = Math.max(10, Math.min(64, Math.round((state.conc.naOut / 145) * 36)));
    const targetK = Math.max(2, Math.min(28, Math.round((state.conc.kOut / 4.5) * 5)));
    const targetCl = targetNa + targetK;
    const adjust = (arr, target, kind) => {
      while (arr.length < target) {
        arr.push({
          x: 40 + Math.random() * 760,
          y: 34 + Math.random() * 116,
          vx: (Math.random() - 0.5) * 26,
          vy: (Math.random() - 0.5) * 20,
          kind
        });
      }
      while (arr.length > target) arr.pop();
    };
    adjust(concParticles.naOut, targetNa, "Na");
    adjust(concParticles.kOut, targetK, "K");
    adjust(concParticles.clOut, targetCl, "Cl");
  }

  function triggerDroplet(ionLabel) {
    state.conc.droplet = { ion: ionLabel, y: 12, alpha: 1, timer: 1.2 };
    const meter = $("neutral-meter");
    meter.classList.remove("pulse");
    void meter.offsetWidth;
    meter.classList.add("pulse");
  }

  function renderConcCanvas(dt) {
    const canvas = $("canvas-conc");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const yTop = 186;
    const yBot = 248;

    const s = M.sampleAP(state.conc.tMs, state.conc.naOut, state.conc.kOut);
    const p = s.potentials;
    const vm = s.vm;
    const phase = s.phase;

    const chK = 265;
    const chNa = 560;
    const ranges = [[chK - 34, chK + 34], [chNa - 34, chNa + 34]];

    ctx.clearRect(0, 0, w, h);
    drawBilayer(ctx, w, yTop, yBot, ranges);
    drawMembraneCharges(ctx, w, yTop, yBot, vm, ranges);

    updatePool(concParticles.naOut, dt, 24, w - 24, 28, yTop - 32);
    updatePool(concParticles.naIn, dt, 24, w - 24, yBot + 50, h - 22);
    updatePool(concParticles.kOut, dt, 24, w - 24, 28, yTop - 32);
    updatePool(concParticles.kIn, dt, 24, w - 24, yBot + 50, h - 22);
    updatePool(concParticles.clOut, dt, 24, w - 24, 28, yTop - 32);
    updatePool(concParticles.aIn, dt * 0.25, 36, w - 36, yBot + 56, h - 26);

    if (state.conc.showCl) {
      concParticles.clOut.forEach((pt) => drawIonDot(ctx, pt.x, pt.y, "Cl", 0.32));
    }
    concParticles.aIn.forEach((pt) => drawIonDot(ctx, pt.x, pt.y, "A", 0.8));
    concParticles.naOut.forEach((pt) => drawIonDot(ctx, pt.x, pt.y, "Na", 0.92));
    concParticles.naIn.forEach((pt) => drawIonDot(ctx, pt.x, pt.y, "Na", 0.92));
    concParticles.kOut.forEach((pt) => drawIonDot(ctx, pt.x, pt.y, "K", 0.92));
    concParticles.kIn.forEach((pt) => drawIonDot(ctx, pt.x, pt.y, "K", 0.92));

    // Relative driving-force factors compared to baseline (1.0 = normal!)
    const baseKLog = Math.log10(M.BASELINE.kRatio);
    const curKLog = Math.log10(p.kRatio);
    const kFluxFactor = Math.max(0.35, Math.min(1.65, curKLog / baseKLog));

    const baseNaLog = Math.log10(M.BASELINE.naRatio);
    const curNaLog = Math.log10(Math.max(1.15, p.naRatio));
    const naFluxFactor = Math.max(0.15, Math.min(1.55, curNaLog / baseNaLog));

    const naOpen = phase === 1 ? 0.45 : (phase === 2 ? 1.0 : 0.0);
    drawChannelProtein(ctx, chK, yTop, yBot, "#1796a5", 0.85, "K⁺ 通道", "决定静息电位", false, false);
    drawChannelProtein(ctx, chNa, yTop, yBot, "#e27824", naOpen, "电压门控 Na⁺ 通道", phase === 2 ? "开放（决定峰值）" : "静息关闭", phase === 3, false);

    // Visual Flux Arrows directly through channel pores whose thickness & label show flow volume!
    const drawFluxOverlay = (cx, dir, factor, color, ionName) => {
      const thick = Math.max(2.5, Math.min(12, 6 * factor));
      const len = Math.max(28, Math.min(54, 40 * factor));
      const yStart = dir < 0 ? yBot + 6 : yTop - 6;
      const yEnd = dir < 0 ? yTop - len + 18 : yBot + len - 18;
      ctx.save();
      ctx.globalAlpha = 0.28;
      drawArrow(ctx, cx, yStart, cx, yEnd, color, thick, Math.max(9, thick * 1.4));
      ctx.globalAlpha = 1;
      const tag = factor < 0.88 ? "流量 ↓ 减少" : (factor > 1.12 ? "流量 ↑ 增多" : "流量正常");
      const tagCol = factor < 0.88 ? "#c0322b" : (factor > 1.12 ? "#17784b" : "#475569");
      drawRoundRect(ctx, cx - 54, yTop - 72, 108, 22, 6);
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.strokeStyle = tagCol;
      ctx.lineWidth = 1.2;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = tagCol;
      ctx.font = "600 10.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${ionName}${dir < 0 ? "外流" : "内流"}:${tag}`, cx, yTop - 57.5);
      ctx.restore();
    };
    drawFluxOverlay(chK, -1, kFluxFactor, "#0c7b88", "K⁺");
    drawFluxOverlay(chNa, 1, naFluxFactor, "#d46212", "Na⁺");

    // Transiting particles whose spawn rate AND speed directly visualize flux magnitude!
    if (Math.random() < dt * (7.5 * kFluxFactor)) {
      concParticles.transits.push({
        x: chK + (Math.random() - 0.5) * 10,
        y: yBot + 22,
        dir: -1,
        kind: "K",
        speed: 72 * kFluxFactor + 24
      });
    }
    if ((phase === 2 || phase === 1) && p.canFire) {
      if (Math.random() < dt * (15 * naFluxFactor)) {
        concParticles.transits.push({
          x: chNa + (Math.random() - 0.5) * 12,
          y: yTop - 24,
          dir: 1,
          kind: "Na",
          speed: 115 * naFluxFactor + 45
        });
      }
    }

    for (let i = concParticles.transits.length - 1; i >= 0; i--) {
      const tr = concParticles.transits[i];
      tr.y += tr.dir * tr.speed * dt;
      drawIonDot(ctx, tr.x, tr.y, tr.kind, 1, 6.8);
      if (tr.y < yTop - 38 || tr.y > yBot + 38) concParticles.transits.splice(i, 1);
    }

    // Unified Dual-Force Cards WITH baseline "正常" dashed reference ticks!
    const refLen = 34;
    const kLen = Math.max(12, Math.min(48, refLen * kFluxFactor));
    const naLen = Math.max(8, Math.min(48, refLen * naFluxFactor));

    const kStatus = kFluxFactor < 0.9 ? "浓度差↓→外流↓" : (kFluxFactor > 1.1 ? "浓度差↑→外流↑" : "与正常基线一致");
    const naStatus = naFluxFactor < 0.9 ? "浓度差↓→内流↓" : (naFluxFactor > 1.1 ? "浓度差↑→内流↑" : "与正常基线一致");

    drawForceBox(ctx, 102, yTop, yBot, {
      width: 152,
      title: "静息 · K⁺ 双力对比",
      borderCol: "#b8dce2",
      concDir: -1,
      concLen: kLen,
      concCol: "#0c7b88",
      elecDir: 1,
      elecLen: kLen,
      refLen: refLen,
      statusTxt: kStatus,
      statusCol: kFluxFactor < 0.9 ? "#c0322b" : (kFluxFactor > 1.1 ? "#17784b" : "#475569"),
      bottomTxt: `V_rest = ${p.vRest} mV`
    });

    drawForceBox(ctx, w - 102, yTop, yBot, {
      width: 154,
      title: "兴奋 · Na⁺ 双力对比",
      borderCol: "#f2cfa9",
      concDir: 1,
      concLen: naLen,
      concCol: "#d46212",
      elecDir: -1,
      elecLen: naLen,
      refLen: refLen,
      statusTxt: naStatus,
      statusCol: naFluxFactor < 0.9 ? "#c0322b" : (naFluxFactor > 1.1 ? "#17784b" : "#475569"),
      bottomTxt: `V_peak = ${p.vPeak > 0 ? "+" : ""}${p.vPeak} mV`
    });

    // Electroneutral dropper animation
    if (state.conc.droplet) {
      const dr = state.conc.droplet;
      dr.timer -= dt;
      dr.y += 65 * dt;
      dr.alpha = Math.max(0, Math.min(1, dr.timer / 0.5));
      ctx.save();
      ctx.globalAlpha = dr.alpha;
      const dx = dr.ion === "KCl" ? 310 : 510;
      drawRoundRect(ctx, dx - 68, Math.min(82, dr.y), 136, 28, 14);
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = dr.ion === "KCl" ? "#0c7b88" : "#d46212";
      ctx.lineWidth = 2;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#14202c";
      ctx.font = "600 11.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`滴加电中性 ${dr.ion} 溶液`, dx, Math.min(82, dr.y) + 14);
      ctx.restore();
      if (dr.timer <= 0) state.conc.droplet = null;
    }

    renderConcScope(s);
  }

  function renderConcScope(curSample) {
    const canvas = $("scope-conc");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const padL = 46, padR = 16, padT = 18, padB = 26;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const vMin = -100, vMax = 60;
    const yOf = (v) => padT + ((vMax - v) / (vMax - vMin)) * ph;
    const xOf = (t) => padL + (t / 8.0) * pw;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    [40, 0, -55, -70, -90].forEach((tv) => {
      const y = yOf(tv);
      ctx.strokeStyle = tv === 0 ? "#cbd5e1" : (tv === -55 ? "#f0be96" : "#edf2f7");
      ctx.setLineDash(tv === -55 ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(padL, y); ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#64748b";
      ctx.font = "500 11px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${tv}`, padL - 6, y);
    });

    // Baseline dashed
    ctx.save();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (let i = 0; i <= 160; i++) {
      const t = (i / 160) * 8.0;
      const v = M.sampleAP(t, M.CONST.NA_OUT_BASE, M.CONST.K_OUT_BASE).vm;
      if (i === 0) ctx.moveTo(xOf(t), yOf(v)); else ctx.lineTo(xOf(t), yOf(v));
    }
    ctx.stroke();
    ctx.restore();

    // Current solid
    ctx.save();
    ctx.strokeStyle = "#0f6282";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    for (let i = 0; i <= 160; i++) {
      const t = (i / 160) * 8.0;
      const v = M.sampleAP(t, state.conc.naOut, state.conc.kOut).vm;
      if (i === 0) ctx.moveTo(xOf(t), yOf(v)); else ctx.lineTo(xOf(t), yOf(v));
    }
    ctx.stroke();
    ctx.restore();

    const p = curSample.potentials;
    const dRest = Number((p.vRest - M.BASELINE.vRest).toFixed(1));
    const dPeak = Number((p.vPeak - M.BASELINE.vPeak).toFixed(1));
    if (Math.abs(dRest) >= 1.5) {
      const rx = xOf(0.55);
      drawArrow(ctx, rx, yOf(M.BASELINE.vRest), rx, yOf(p.vRest), "#0c7b88", 2.4, 7);
      ctx.fillStyle = "#0c7b88";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`Δ静息 ${dRest > 0 ? "+" : ""}${dRest}`, rx + 6, (yOf(M.BASELINE.vRest) + yOf(p.vRest)) / 2 + 3);
    }
    if (Math.abs(dPeak) >= 1.5) {
      const px = xOf(2.25);
      drawArrow(ctx, px, yOf(M.BASELINE.vPeak), px, yOf(p.vPeak), "#d46212", 2.4, 7);
      ctx.fillStyle = "#d46212";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`Δ峰值 ${dPeak > 0 ? "+" : ""}${dPeak}`, px + 10, (yOf(M.BASELINE.vPeak) + yOf(p.vPeak)) / 2 + 3);
    }

    if (state.conc.playingAP) {
      ctx.fillStyle = "#d46212";
      ctx.beginPath();
      ctx.arc(xOf(state.conc.tMs), yOf(curSample.vm), 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.font = "500 11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = "#64748b";
    ctx.fillText("--- 正常对照 (-70 / +35 mV)", w - padR - 4, 24);
    ctx.fillStyle = "#0f6282";
    ctx.fillText("━━ 当前实验条件", w - padR - 4, 39);
  }

  function updateConcUI() {
    const p = M.computePotentials(state.conc.naOut, state.conc.kOut);
    $("val-na").textContent = String(state.conc.naOut);
    $("ratio-na").textContent = `${p.naRatio.toFixed(1)}:1`;
    $("val-k").textContent = state.conc.kOut.toFixed(1);
    $("ratio-k").textContent = `${p.kRatio.toFixed(1)}:1`;

    $("conc-vrest-now").textContent = `${p.vRest.toFixed(1)} mV`;
    $("conc-vpeak-now").textContent = `${p.vPeak > 0 ? "+" : ""}${p.vPeak.toFixed(1)} mV`;

    const dR = Number((p.vRest - M.BASELINE.vRest).toFixed(1));
    const dP = Number((p.vPeak - M.BASELINE.vPeak).toFixed(1));
    $("conc-vrest-diff").textContent = Math.abs(dR) < 1.2
      ? "与对照几乎一致（基本不变）"
      : (dR > 0 ? `绝对值减小 ${Math.abs(dR)} mV（上移）` : `绝对值增大 ${Math.abs(dR)} mV（超极化）`);
    $("conc-vpeak-diff").textContent = Math.abs(dP) < 1.2
      ? "与对照几乎一致（基本不变）"
      : (dP > 0 ? `峰值升高 +${dP} mV` : `峰值降低 ${dP} mV`);

    const exp = M.explainConcentrationChange(state.conc.naOut, state.conc.kOut);
    $("conc-causal-title").textContent = exp.title;
    $("conc-causal-chain").textContent = exp.chain;

    $("cond-na-label").textContent = String(state.conc.naOut);
    $("cond-k-label").textContent = state.conc.kOut.toFixed(1);
    syncConcParticleCounts();
  }

  // ==================== VIEW 3A: AXON BIDIRECTIONAL CONDUCTION ====================
  const AXON_SEGS = ["A", "B", "C", "D", "E", "F", "G"];

  function getAxonSegState(segIdx) {
    const p = M.computePotentials(state.conc.naOut, state.conc.kOut);
    if (!p.canFire) return { vm: p.vRest, status: "rest" };
    let bestVm = p.vRest;
    let status = "rest";
    const speedSegPerMs = 0.78;
    for (let i = 0; i < state.cond.axonWaves.length; i++) {
      const wv = state.cond.axonWaves[i];
      const dist = Math.abs(segIdx - wv.originIdx);
      const localT = wv.elapsedMs - dist / speedSegPerMs;
      if (localT >= 0 && localT <= 5.5) {
        const s = M.sampleAP(1.0 + localT, state.conc.naOut, state.conc.kOut);
        if (s.vm > bestVm) bestVm = s.vm;
        if (localT >= 0.4 && localT <= 1.75) status = "excited";
        else if (localT > 1.75 && localT <= 3.6 && status !== "excited") status = "refractory";
      }
    }
    return { vm: bestVm, status };
  }

  function renderAxonCanvas(dt) {
    const canvas = $("canvas-axon");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const p = M.computePotentials(state.conc.naOut, state.conc.kOut);

    if (!state.cond.axonPaused) {
      const rate = state.cond.axonSlow ? 0.35 : 1.1;
      for (let i = state.cond.axonWaves.length - 1; i >= 0; i--) {
        state.cond.axonWaves[i].elapsedMs += dt * rate;
        if (state.cond.axonWaves[i].elapsedMs > 15) state.cond.axonWaves.splice(i, 1);
      }
    }

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fbfdff";
    ctx.fillRect(0, 0, w, h);

    const padX = 76;
    const segW = (w - padX * 2) / AXON_SEGS.length;
    const memTop = 148;
    const memBot = 248;

    ctx.fillStyle = "#f9f3e3";
    ctx.fillRect(padX, memTop, w - padX * 2, memBot - memTop);
    ctx.strokeStyle = "#b89b63";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(padX, memTop); ctx.lineTo(w - padX, memTop);
    ctx.moveTo(padX, memBot); ctx.lineTo(w - padX, memBot);
    ctx.stroke();

    const segStates = AXON_SEGS.map((_, idx) => getAxonSegState(idx));

    AXON_SEGS.forEach((lbl, idx) => {
      const x0 = padX + idx * segW;
      const cx = x0 + segW / 2;
      const st = segStates[idx];

      if (st.status === "excited") {
        ctx.fillStyle = "rgba(212, 98, 18, 0.16)";
        ctx.fillRect(x0 + 2, memTop + 2, segW - 4, memBot - memTop - 4);
      } else if (st.status === "refractory") {
        ctx.fillStyle = "rgba(100, 116, 139, 0.18)";
        ctx.fillRect(x0 + 2, memTop + 2, segW - 4, memBot - memTop - 4);
      }

      if (idx > 0) {
        ctx.strokeStyle = "#e2d8be";
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, memTop + 4); ctx.lineTo(x0, memBot - 4);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const isExc = st.vm > 0;
      ctx.font = "700 18px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const offset of [-32, 0, 32]) {
        ctx.fillStyle = isExc ? "#1d5fa7" : "#c94a1f";
        ctx.fillText(isExc ? "−" : "+", cx + offset, memTop - 16);
        ctx.fillText(isExc ? "−" : "+", cx + offset, memBot + 16);
        ctx.fillStyle = isExc ? "#c94a1f" : "#1d5fa7";
        ctx.fillText(isExc ? "+" : "−", cx + offset, memTop + 18);
        ctx.fillText(isExc ? "+" : "−", cx + offset, memBot - 18);
      }

      ctx.fillStyle = st.status === "excited" ? "#b4430a" : "#14202c";
      ctx.font = "600 14px system-ui, sans-serif";
      ctx.fillText(`${lbl} 区`, cx, (memTop + memBot) / 2 - 8);
      ctx.font = "600 12.5px ui-monospace, monospace";
      ctx.fillText(`${st.vm > 0 ? "+" : ""}${st.vm.toFixed(0)} mV`, cx, (memTop + memBot) / 2 + 12);

      const stTxt = st.status === "excited" ? "兴奋区" : (st.status === "refractory" ? "不应期（防折返）" : "未兴奋区");
      ctx.fillStyle = st.status === "excited" ? "#d46212" : "#64748b";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillText(stTxt, cx, memBot + 42);

      const crestH = Math.max(0, (st.vm - p.vRest) / 115) * 62;
      if (crestH > 4) {
        ctx.fillStyle = "rgba(212, 98, 18, 0.25)";
        ctx.fillRect(x0 + 22, memTop - 42 - crestH, segW - 44, crestH);
        ctx.fillStyle = "#d46212";
        ctx.font = "600 11px ui-monospace, monospace";
        ctx.fillText(`波峰 ${st.vm > 0 ? "+" : ""}${st.vm.toFixed(0)}`, cx, memTop - 48 - crestH);
      }
    });

    // Local Current Arrows
    for (let idx = 0; idx < AXON_SEGS.length; idx++) {
      if (segStates[idx].status !== "excited") continue;
      for (const dir of [-1, 1]) {
        const nb = idx + dir;
        if (nb < 0 || nb >= AXON_SEGS.length) continue;
        if (segStates[nb].status !== "rest") continue;
        const xExc = padX + (idx + 0.5) * segW;
        const xRest = padX + (nb + 0.5) * segW;
        drawArrow(ctx, xRest, memTop - 36, xExc, memTop - 36, "#1d5fa7", 3.6, 10);
        drawArrow(ctx, xExc, (memTop + memBot) / 2 + 28, xRest, (memTop + memBot) / 2 + 28, "#d46212", 4, 11);

        ctx.save();
        ctx.font = "600 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#1d5fa7";
        ctx.fillText("膜外局部电流", (xExc + xRest) / 2, memTop - 47);
        ctx.fillStyle = "#d46212";
        ctx.fillText("膜内局部电流（=传导方向）", (xExc + xRest) / 2, memBot + 66);
        ctx.restore();
      }
    }

    ctx.fillStyle = "#526171";
    ctx.font = "500 12.5px system-ui, sans-serif";
    ctx.textAlign = "left";
    const statusStr = state.cond.axonPaused ? "【已暂停 — 可指图讲解或点击单步推进】" : (state.cond.axonSlow ? "【慢速 0.3× 演示中】" : "提示：点击 A–G 任意区段施加刺激，可随时按暂停定格局部电流");
    ctx.fillText(statusStr, 22, 24);

    if (!p.canFire) {
      ctx.save();
      drawRoundRect(ctx, w / 2 - 220, 42, 440, 34, 8);
      ctx.fillStyle = "#fdecec";
      ctx.strokeStyle = "#c0322b";
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#c0322b";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`当前膜外 [Na⁺] = ${state.conc.naOut} mM 过低，无法产生有效动作电位（传导阻滞）`, w / 2, 63);
      ctx.restore();
    }
  }

  // ==================== VIEW 3B: GALVANOMETER & DUAL COMPARE ====================
  const GALV_POS = { a: 135, b: 420, c: 535, d: 705, e1: 250, e2: 590, syn: 490 };

  function computeGalvSchedule(stimKey, galvType) {
    const xStim = GALV_POS[stimKey];
    const withSyn = galvType === "withSynapse";
    const vFiber = 150;
    const synDelay = 0.95;

    const arrivalTime = (xTarget) => {
      if (!withSyn) return Math.abs(xTarget - xStim) / vFiber;
      const stimLeft = xStim < GALV_POS.syn;
      const targetLeft = xTarget < GALV_POS.syn;
      if (stimLeft === targetLeft) return Math.abs(xTarget - xStim) / vFiber;
      if (stimLeft && !targetLeft) {
        return Math.abs(GALV_POS.syn - xStim) / vFiber + synDelay + Math.abs(xTarget - GALV_POS.syn) / vFiber;
      }
      return null;
    };

    return { xStim, tE1: arrivalTime(GALV_POS.e1), tE2: arrivalTime(GALV_POS.e2), withSyn, vFiber, synDelay };
  }

  function startGalvStim(stimKey) {
    state.cond.galvStim = stimKey;
    state.cond.galvElapsed = 0;
    state.cond.galvRunning = true;
    state.cond.galvPaused = false;
    $("galv-btn-pause").textContent = "暂停";
    state.cond.galvNeedle = 0;
    state.cond.galvTransNeedle = -0.78;

    const sch = computeGalvSchedule(stimKey, state.cond.galvType);
    const events = [];

    if (state.cond.galvType === "dualCompare") {
      if (Math.abs(sch.tE1 - sch.tE2) < 0.05) {
        events.push({ t: sch.tE1, text: "【表1 双极膜外】两极同时兴奋（电位差=0）→ 指针不偏转（0 次）！", dir: 0, logged: false });
        events.push({ t: sch.tE1 + 0.01, text: "【表2 一外一内】兴奋到达 E1 刺入点 → 指针由 -70 mV 跨 0 反转至 +35 mV，再回 -70 mV！", dir: 1, logged: false });
      } else {
        const firstLeft = sch.tE1 < sch.tE2;
        events.push({
          t: Math.min(sch.tE1, sch.tE2),
          text: firstLeft
            ? "【表1】第 1 次向左偏转（E1先兴奋）；【表2 一外一内】同步由 -70 跨 0 冲向 +35 mV！"
            : "【表1】第 1 次向右偏转（E2先兴奋）；【表2】暂保持静息 -70 mV",
          dir: firstLeft ? -1 : 1,
          logged: false
        });
        events.push({
          t: Math.max(sch.tE1, sch.tE2),
          text: firstLeft
            ? "【表1】第 2 次向右偏转（E2后兴奋），随后归 0"
            : "【表1】第 2 次向左偏转（E1后兴奋）；【表2 一外一内】同步由 -70 跨 0 冲向 +35 mV！",
          dir: firstLeft ? 1 : -1,
          logged: false
        });
      }
    } else if (sch.tE1 !== null && sch.tE2 !== null && Math.abs(sch.tE1 - sch.tE2) < 0.05) {
      events.push({ t: sch.tE1, text: "两极同时兴奋，电位差始终为 0 → 指针不偏转（0 次）", dir: 0, logged: false });
    } else {
      if (sch.tE1 !== null) events.push({ t: sch.tE1, text: "兴奋到达左电极 → 指针向左偏转", dir: -1, logged: false });
      if (sch.tE2 !== null) events.push({ t: sch.tE2, text: "兴奋到达右电极 → 指针向右偏转", dir: 1, logged: false });
      events.sort((x, y) => x.t - y.t);
      if (events.length === 2) {
        events[0].text = events[0].dir === -1 ? "第 1 次：兴奋到达左电极 → 指针向左偏转" : "第 1 次：兴奋到达右电极 → 指针向右偏转";
        events[1].text = events[1].dir === -1
          ? "第 2 次：兴奋到达左电极 → 指针向左偏转"
          : (sch.withSyn ? "第 2 次：经突触延搁后到达右电极 → 指针向右偏转" : "第 2 次：兴奋到达右电极 → 指针向右偏转");
      } else if (events.length === 1) {
        events[0].text = "仅右电极兴奋（突触单向传递阻断逆传）→ 指针仅向右偏转 1 次";
      }
    }

    state.cond.galvEvents = events;
    $("galv-cur-stim").textContent = `位点 ${stimKey}`;
    $("galv-cur-count").textContent = "演示中...";
    $("galv-steps").innerHTML = `<p class="empty-hint">兴奋正在沿神经纤维传导...</p>`;
  }

  function drawMeterDial(ctx, gx, gy, gr, needleVal, title, labels) {
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    [-0.78, 0, 0.78].forEach((ang, i) => {
      const a = -Math.PI / 2 + ang;
      ctx.strokeStyle = i === 1 ? "#0f6282" : "#94a3b8";
      ctx.lineWidth = i === 1 ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * (gr - 12), gy + Math.sin(a) * (gr - 12));
      ctx.lineTo(gx + Math.cos(a) * (gr - 4), gy + Math.sin(a) * (gr - 4));
      ctx.stroke();
    });

    ctx.fillStyle = "#475569";
    ctx.font = "600 10.5px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(labels[1], gx, gy - gr + 19);
    ctx.fillText(labels[0], gx - gr * 0.52, gy - 6);
    ctx.fillText(labels[2], gx + gr * 0.52, gy - 6);

    const nAng = -Math.PI / 2 + needleVal * 0.78;
    drawArrow(ctx, gx, gy + 8, gx + Math.cos(nAng) * (gr - 11), gy + Math.sin(nAng) * (gr - 11), "#c0322b", 3, 9);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(gx, gy + 8, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Clean pill label below the circular dial so it never collides with border
    const tw = Math.max(108, title.length * 10 + 18);
    drawRoundRect(ctx, gx - tw / 2, gy + gr + 4, tw, 20, 6);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.2;
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#14202c";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillText(title, gx, gy + gr + 17.5);
    ctx.restore();
  }

  function renderGalvCanvas(dt) {
    const canvas = $("canvas-galv");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const gType = state.cond.galvType;
    const withSyn = gType === "withSynapse";
    const isDual = gType === "dualCompare";
    const fiberY = isDual ? 216 : 278;

    let e1Exc = false, e2Exc = false;
    let needle = 0;
    let transTarget = -0.78; // -70 mV resting deflection!
    let waveLeftX = null, waveRightX = null, inCleft = false;

    if (state.cond.galvRunning && state.cond.galvStim) {
      if (!state.cond.galvPaused) {
        state.cond.galvElapsed += dt * (state.cond.galvSlow ? 0.35 : 1.0);
      }
      const t = state.cond.galvElapsed;
      const sch = computeGalvSchedule(state.cond.galvStim, gType);
      const dx = t * sch.vFiber;

      if (!withSyn) {
        waveLeftX = sch.xStim - dx;
        waveRightX = sch.xStim + dx;
      } else if (sch.xStim < GALV_POS.syn) {
        waveLeftX = sch.xStim - dx;
        const distToSyn = GALV_POS.syn - sch.xStim;
        if (dx < distToSyn) waveRightX = sch.xStim + dx;
        else if (t < distToSyn / sch.vFiber + sch.synDelay) { waveRightX = GALV_POS.syn - 8; inCleft = true; }
        else waveRightX = GALV_POS.syn + 14 + (t - distToSyn / sch.vFiber - sch.synDelay) * sch.vFiber;
      } else {
        waveLeftX = Math.max(GALV_POS.syn + 16, sch.xStim - dx);
        waveRightX = sch.xStim + dx;
      }

      if (sch.tE1 !== null && t >= sch.tE1 && t <= sch.tE1 + 0.55) e1Exc = true;
      if (sch.tE2 !== null && t >= sch.tE2 && t <= sch.tE2 + 0.55) e2Exc = true;

      if (e1Exc && !e2Exc) needle = -1;
      else if (!e1Exc && e2Exc) needle = 1;
      else needle = 0;

      // Transmembrane meter at E1 (outside vs inside): rests at -0.78 (-70mV), flips to +0.52 (+35mV) when E1 excites!
      if (sch.tE1 !== null && t >= sch.tE1 && t <= sch.tE1 + 0.65) {
        const u = (t - sch.tE1) / 0.65;
        const bell = Math.sin(u * Math.PI);
        transTarget = -0.78 + 1.35 * bell;
      }

      let loggedChanged = false;
      state.cond.galvEvents.forEach((ev) => {
        if (!ev.logged && t >= ev.t) { ev.logged = true; loggedChanged = true; }
      });
      if (loggedChanged) {
        const done = state.cond.galvEvents.filter((e) => e.logged);
        if (isDual) {
          const b1Cnt = state.cond.galvStim === "b" ? 0 : 2;
          $("galv-cur-count").textContent = `表1:${b1Cnt}次 / 表2:跨0反转`;
        } else {
          const totalDef = done.filter((e) => e.dir !== 0).length;
          $("galv-cur-count").textContent = `${totalDef} 次`;
        }
        $("galv-steps").innerHTML = done.map((e) => `<div class="galv-step-item">${e.text}</div>`).join("");
      }

      if (t > 5.0) {
        state.cond.galvRunning = false;
      }
    }

    state.cond.galvNeedle += (needle - state.cond.galvNeedle) * Math.min(1, dt * 14);
    state.cond.galvTransNeedle += (transTarget - state.cond.galvTransNeedle) * Math.min(1, dt * 12);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fbfdff";
    ctx.fillRect(0, 0, w, h);

    // Top Galvanometer (表1: Both electrodes on outer membrane)
    const gx = 420, gy = isDual ? 74 : 92, gr = isDual ? 50 : 60;
    drawMeterDial(ctx, gx, gy, gr, state.cond.galvNeedle, isDual ? "表1:双极均在膜外" : "灵敏电流表", ["左偏", "0", "右偏"]);

    // Wires for Table 1 (both on top outer membrane)
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(gx - gr, gy); ctx.lineTo(GALV_POS.e1, gy); ctx.lineTo(GALV_POS.e1, fiberY - 18);
    ctx.moveTo(gx + gr, gy); ctx.lineTo(GALV_POS.e2, gy); ctx.lineTo(GALV_POS.e2, fiberY - 18);
    ctx.stroke();

    // Fiber geometry
    ctx.save();
    if (!withSyn) {
      drawRoundRect(ctx, 80, fiberY - 18, 680, 36, 16);
      ctx.fillStyle = "#f9f1df";
      ctx.strokeStyle = "#b89b63";
      ctx.lineWidth = 2.5;
      ctx.fill(); ctx.stroke();
    } else {
      drawRoundRect(ctx, 80, fiberY - 18, GALV_POS.syn - 90, 36, 16);
      ctx.fillStyle = "#f9f1df";
      ctx.strokeStyle = "#b89b63";
      ctx.lineWidth = 2.5;
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.arc(GALV_POS.syn - 12, fiberY, 22, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      drawRoundRect(ctx, GALV_POS.syn + 18, fiberY - 18, 760 - (GALV_POS.syn + 18), 36, 16);
      ctx.fillStyle = "#eef6fb";
      ctx.strokeStyle = "#5c89a6";
      ctx.lineWidth = 2.5;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = inCleft ? "#d46212" : "#0f6282";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(inCleft ? "突触延搁中..." : "化学突触 (→)", GALV_POS.syn + 2, fiberY - 34);
    }
    ctx.restore();

    // Electrodes E1 & E2 on outer membrane
    [
      { x: GALV_POS.e1, exc: e1Exc, lbl: "左电极 E1(膜外)" },
      { x: GALV_POS.e2, exc: e2Exc, lbl: "右电极 E2(膜外)" }
    ].forEach((el) => {
      ctx.fillStyle = el.exc ? "#d46212" : "#334155";
      ctx.fillRect(el.x - 7, fiberY - 22, 14, 8);
      ctx.font = "700 13px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = el.exc ? "#1d5fa7" : "#c94a1f";
      ctx.fillText(el.exc ? "外(−)" : "外(+)", el.x, fiberY - 30);
      ctx.fillStyle = "#475569";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.fillText(el.lbl, el.x, fiberY - 45);
    });

    // Bottom Meter (表2: One electrode OUTSIDE, one electrode INSIDE at E1!) in dualCompare mode!
    if (isDual) {
      const m2x = 250, m2y = 352, m2r = 50;
      drawMeterDial(ctx, m2x, m2y, m2r, state.cond.galvTransNeedle, "表2:一外一内(测跨膜)", ["-70", "0", "+35"]);

      // Left wire of 表2: connects to OUTER membrane at x = 228
      ctx.strokeStyle = "#0c7b88";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(m2x - m2r, m2y);
      ctx.lineTo(186, m2y);
      ctx.lineTo(186, fiberY + 20);
      ctx.lineTo(228, fiberY + 20);
      ctx.stroke();
      ctx.fillStyle = "#0c7b88";
      ctx.fillRect(222, fiberY + 16, 12, 6);

      // Right wire of 表2: micro-electrode PIERCING INSIDE axon at x = 250!
      ctx.strokeStyle = "#c0322b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(m2x + m2r, m2y);
      ctx.lineTo(318, m2y);
      ctx.lineTo(318, fiberY + 46);
      ctx.lineTo(250, fiberY + 46);
      ctx.lineTo(250, fiberY + 2);
      ctx.stroke();
      // Sharp microelectrode tip inside axon
      ctx.fillStyle = "#c0322b";
      ctx.beginPath();
      ctx.arc(250, fiberY + 2, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Callout explaining the difference right beside 表2!
      ctx.save();
      drawRoundRect(ctx, 360, 304, 438, 114, 8);
      ctx.fillStyle = "#f5faff";
      ctx.strokeStyle = "#bfd8ec";
      ctx.lineWidth = 1.3;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#0f6282";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("同一次兴奋 · 两种电极接法对照结论：", 376, 326);
      ctx.fillStyle = "#14202c";
      ctx.font = "500 12px system-ui, sans-serif";
      ctx.fillText("• 表1（双极均在膜外）：静息指 0；刺激 a 偏转 2 次，刺激中点 b 偏转 0 次。", 376, 350);
      ctx.fillText("• 表2（一极膜外、一极刺入膜内）：静息即已偏转指向 -70 mV（测静息电位）；", 376, 372);
      ctx.fillText("  兴奋传至刺入点时，指针跨 0 反转至 +35 mV 再回 -70 mV（测动作电位）！", 376, 394);
      ctx.fillStyle = "#c0322b";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.fillText("红针 = 刺入膜内电极  |  青线 = 膜外电极", 376, 412);
      ctx.restore();
    }

    // Stimulus site pins (a, b, c, d)
    const pinY = isDual ? (fiberY + 58) : (fiberY + 56);
    [
      { k: "a", x: GALV_POS.a },
      { k: "b", x: GALV_POS.b },
      { k: "c", x: GALV_POS.c },
      { k: "d", x: GALV_POS.d }
    ].forEach((pt) => {
      const active = state.cond.galvStim === pt.k;
      ctx.fillStyle = active ? "#d46212" : "#0f6282";
      ctx.beginPath();
      ctx.arc(pt.x, pinY, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 12.5px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pt.k, pt.x, pinY + 0.5);
      drawArrow(ctx, pt.x, pinY - 13, pt.x, fiberY + 20, active ? "#d46212" : "#94a3b8", 2, 6);
    });

    // Moving impulse pulses
    const drawWavePulse = (wx) => {
      if (wx === null || wx < 84 || wx > 756) return;
      ctx.save();
      ctx.fillStyle = "rgba(212, 98, 18, 0.88)";
      ctx.beginPath();
      ctx.arc(wx, fiberY, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("冲动", wx, fiberY);
      ctx.restore();
    };
    if (state.cond.galvRunning) {
      drawWavePulse(waveLeftX);
      drawWavePulse(waveRightX);
    }
  }

  // ==================== VIEW 4: SYNAPSE WITH TRUE DEGRADATION & REUPTAKE ANIMATION ====================
  function updateSynapseCopy() {
    const nt = state.syn.nt;
    const drug = state.syn.drug;
    const badge = $("syn-outcome-badge");
    const title = $("syn-outcome-title");
    const desc = $("syn-outcome-desc");

    if (state.syn.isReverse) {
      badge.className = "outcome-badge badge-block";
      badge.textContent = "无法逆传";
      title.textContent = "反向刺激突触后神经元 → 兴奋止步于突触间隙";
      desc.textContent = "突触后膜能自身产生动作电位，但因为突触后膜没有突触小泡、突触前膜没有递质受体，兴奋不能逆传回突触前神经元（单向传递）。";
      return;
    }

    const dInfo = DRUG_INFO[drug];
    if (drug === "botulinum") {
      badge.className = "outcome-badge badge-block";
      badge.textContent = "传递阻断";
      title.textContent = dInfo.name;
      desc.textContent = "突触前膜 Ca²⁺ 内流或胞吐受阻，突触小泡无法释放神经递质；突触后膜离子通道不开，膜电位维持 -70 mV 不变（如肌肉松弛）。";
    } else if (drug === "curare") {
      badge.className = "outcome-badge badge-block";
      badge.textContent = "传递阻断";
      title.textContent = dInfo.name;
      desc.textContent = "神经递质正常释放入突触间隙，但拮抗剂抢先占据突触后膜特异性受体却不打开通道，递质无法发挥作用，后膜不产生电位变化。";
    } else if (drug === "organophosphate") {
      badge.className = "outcome-badge badge-warn";
      badge.textContent = nt === "excitatory" ? "持续兴奋" : "持续抑制";
      title.textContent = dInfo.name;
      desc.textContent = nt === "excitatory"
        ? "降解酶被抑制，乙酰胆碱无法被酶切分解而反复结合后膜受体，导致 Na⁺ 持续内流、突触后神经元持续高频兴奋（肌肉痉挛）。"
        : "降解酶被抑制，抑制性递质在间隙中持续结合受体，Cl⁻ 持续内流，导致突触后神经元持续处于超极化抑制状态。";
    } else if (drug === "cocaine") {
      badge.className = "outcome-badge badge-warn";
      badge.textContent = nt === "excitatory" ? "持续兴奋" : "持续抑制";
      title.textContent = dInfo.name;
      desc.textContent = nt === "excitatory"
        ? "突触前膜回收转运体被阻断，递质撞回间隙持续堆积并反复刺激后膜，引起强烈持续兴奋（长期吸毒还会使后膜受体减少导致成瘾）。"
        : "突触前膜回收转运体受阻，抑制性递质滞留于突触间隙，持续打开 Cl⁻ 通道使突触后膜持续超极化。";
    } else if (drug === "sedative") {
      badge.className = "outcome-badge badge-in";
      badge.textContent = "深度抑制";
      title.textContent = dInfo.name;
      desc.textContent = "药物增强突触后膜 Cl⁻ 通道开放，大量 Cl⁻ 顺浓度梯度（膜外 115 mM → 膜内 8 mM）内流，后膜强烈超极化（约 -85 mV），极难兴奋。";
    } else if (nt === "excitatory") {
      badge.className = "outcome-badge badge-ex";
      badge.textContent = "后膜兴奋";
      title.textContent = "兴奋性递质（如乙酰胆碱 ACh）· 正常传递";
      desc.textContent = "ACh 与突触后膜受体结合，打开化学门控 Na⁺ 通道，Na⁺ 顺浓度梯度内流，使突触后膜去极化跨过 -55 mV 阈电位并产生动作电位（外正内负 → 外负内正）。";
    } else {
      badge.className = "outcome-badge badge-in";
      badge.textContent = "后膜抑制";
      title.textContent = "抑制性递质（如 GABA）· 正常传递";
      desc.textContent = "GABA 与后膜受体结合，打开化学门控 Cl⁻ 通道，Cl⁻ 顺浓度梯度内流（膜外 115 mM → 膜内 8 mM），使后膜电位由 -70 mV 降至约 -80 mV（超极化，外正内负更明显），更难产生兴奋！";
    }
  }

  function renderSynapseCanvas(dt, clock) {
    const canvas = $("canvas-synapse");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const t = state.syn.tMs;
    const nt = state.syn.nt;
    const drug = state.syn.drug;
    const isRev = state.syn.isReverse;

    const isInhib = nt === "inhibitory" || drug === "sedative";
    const ntColor = isInhib ? "#6d5ea8" : "#d46212";
    const postVm = M.sampleSynapsePostVm(t, nt, drug, isRev);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#f2f8fc";
    ctx.fillRect(0, 0, w, h);

    const vesPos = [{ x: 350, y: 122 }, { x: 420, y: 112 }, { x: 490, y: 124 }];
    const recXs = [335, 435, 535];
    const postY = 296;
    const ezX = 216, ezY = 248; // Degrading enzyme center
    const reupX = 612, reupY = 190; // Reuptake transporter center

    // 1. Presynaptic Terminal
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(290, 0);
    ctx.lineTo(290, 48);
    ctx.bezierCurveTo(210, 72, 165, 130, 175, 192);
    ctx.quadraticCurveTo(420, 214, 665, 192);
    ctx.bezierCurveTo(675, 130, 630, 72, 550, 48);
    ctx.lineTo(550, 0);
    ctx.closePath();
    ctx.fillStyle = "#fdf7e9";
    ctx.fill();
    ctx.strokeStyle = "#b89656";
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = "#5a4622";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("突触小体（轴突末梢）", 20, 24);
    ctx.fillStyle = "#6c5630";
    ctx.font = "500 10.5px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("注：效应由“递质+后膜受体”共同决定，部分末梢可共释放多种递质", w - 18, 24);
    ctx.textAlign = "left";
    ctx.fillStyle = "#5a4622";
    ctx.font = "600 12.5px system-ui, sans-serif";
    ctx.fillText("突触前膜", 192, 184);

    // Mitochondria
    const drawMito = (mx, my) => {
      ctx.fillStyle = "#fde4d2";
      ctx.strokeStyle = "#c26c3b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(mx, my, 38, 17, -0.15, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#9a4419";
      ctx.font = "600 10.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("线粒体(ATP)", mx, my + 3.5);
    };
    drawMito(268, 96);
    drawMito(574, 96);

    // Presynaptic AP arriving
    if (!isRev && t > 0.2 && t < 2.2) {
      const py = Math.min(182, 18 + (t - 0.2) * 110);
      ctx.fillStyle = "rgba(212, 98, 18, 0.28)";
      ctx.beginPath();
      ctx.arc(420, py, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b4430a";
      ctx.font = "700 11.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("电信号(动作电位)↓", 420, py + 4);
    }

    // Ca2+ Channel
    const caOpen = !isRev && t >= 0.8 && t <= 3.0 && drug !== "botulinum";
    ctx.fillStyle = "#1c8554";
    ctx.strokeStyle = "#104f32";
    ctx.lineWidth = 1.5;
    drawRoundRect(ctx, 174, 134, 24, 28, 5);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#15633e";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("Ca²⁺ 通道", 166, 150);
    if (caOpen) {
      drawArrow(ctx, 142, 148, 224, 148, "#1c8554", 3, 8);
      ctx.fillStyle = "#1c8554";
      ctx.textAlign = "left";
      ctx.fillText("Ca²⁺ 内流", 228, 151);
    }
    if (drug === "botulinum") {
      ctx.strokeStyle = "#c0322b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(170, 130); ctx.lineTo(204, 166);
      ctx.moveTo(204, 130); ctx.lineTo(170, 166);
      ctx.stroke();
      ctx.fillStyle = "#c0322b";
      ctx.textAlign = "right";
      ctx.fillText("肉毒毒素阻断胞吐", 166, 168);
    }

    // Reuptake Transporter on Presynaptic Membrane
    ctx.fillStyle = "#0f6282";
    ctx.strokeStyle = "#0b3d52";
    drawRoundRect(ctx, reupX - 18, reupY - 11, 36, 22, 5);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#0f6282";
    ctx.font = "600 11.5px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("回收转运体（重摄取）", 672, 194);
    if (drug === "cocaine") {
      ctx.strokeStyle = "#c0322b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(reupX - 20, reupY - 14); ctx.lineTo(reupX + 20, reupY + 14);
      ctx.moveTo(reupX + 20, reupY - 14); ctx.lineTo(reupX - 20, reupY + 14);
      ctx.stroke();
      ctx.fillStyle = "#c0322b";
      ctx.fillText("可卡因/SSRI 阻断回收", 672, 211);
    }

    // Synaptic Vesicles
    const exocytosis = !isRev && t >= 1.7 && drug !== "botulinum";
    const moveDown = !isRev && t >= 1.1 && drug !== "botulinum" ? Math.min(1, (t - 1.1) / 1.1) : 0;
    vesPos.forEach((vp) => {
      const vy = vp.y + moveDown * 66;
      const fusing = exocytosis && t >= 2.1 && t <= 3.4;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = ntColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (fusing) ctx.arc(vp.x, 192, 17, Math.PI, 0, false);
      else ctx.arc(vp.x, Math.min(176, vy), 17, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      if (!fusing && t < 2.5) {
        for (const [ox, oy] of [[-5, -4], [5, -3], [0, 5]]) {
          ctx.fillStyle = ntColor;
          ctx.beginPath();
          ctx.arc(vp.x + ox, Math.min(176, vy) + oy, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });

    // Recycled vesicle appearing inside terminal during Stage 5 reuptake!
    if (!isRev && drug !== "botulinum" && drug !== "cocaine" && t >= 8.0) {
      const recAlpha = Math.min(1, (t - 8.0) / 1.0);
      ctx.save();
      ctx.globalAlpha = recAlpha;
      ctx.fillStyle = "#e6f3f8";
      ctx.strokeStyle = "#0f6282";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(592, 146, 15, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = ntColor;
      ctx.beginPath(); ctx.arc(588, 144, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(596, 148, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0f6282";
      ctx.font = "600 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("回收再利用", 592, 126);
      ctx.restore();
    }

    ctx.fillStyle = "#526171";
    ctx.font = "500 11.5px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("突触小泡（含神经递质）", 420, 82);
    ctx.restore();

    // 2. Synaptic Cleft & Animated Chewing Degrading Enzyme!
    ctx.save();
    ctx.fillStyle = "#3f5d73";
    ctx.font = "600 12.5px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("突触间隙（组织液）", 20, 248);

    const chewing = !isRev && drug !== "organophosphate" && drug !== "botulinum" && t >= 7.0 && t <= 9.6;
    const mouthAngle = chewing ? (0.06 + 0.24 * Math.abs(Math.sin(clock * 12))) * Math.PI : 0.22 * Math.PI;
    ctx.fillStyle = drug === "organophosphate" ? "#cbd5e1" : "#1c8554";
    ctx.beginPath();
    ctx.arc(ezX, ezY, 15, mouthAngle, Math.PI * 2 - mouthAngle);
    ctx.lineTo(ezX, ezY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = drug === "organophosphate" ? "#c0322b" : "#15633e";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(drug === "organophosphate" ? "降解酶失活(有机磷)" : "降解酶（水解失活）", ezX, ezY + 28);
    if (drug === "organophosphate") {
      ctx.strokeStyle = "#c0322b";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ezX - 15, ezY - 15); ctx.lineTo(ezX + 15, ezY + 15);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Postsynaptic Membrane & Receptors
    ctx.save();
    ctx.fillStyle = "#f4f7fb";
    ctx.fillRect(0, postY, w, h - postY);
    ctx.strokeStyle = "#5c89a6";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, postY); ctx.lineTo(w, postY);
    ctx.stroke();

    ctx.fillStyle = "#2b4d66";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("突触后膜（下一神经元的树突膜或胞体膜）", 24, postY + 26);

    const postExc = postVm > 0;
    const postHyp = postVm < -73;
    ctx.font = "700 15px ui-monospace, monospace";
    ctx.textAlign = "center";
    for (let x = 55; x < w - 40; x += 65) {
      if (Math.abs(x - 335) < 40 || Math.abs(x - 435) < 40 || Math.abs(x - 535) < 40) continue;
      ctx.fillStyle = postExc ? "#1d5fa7" : "#c94a1f";
      ctx.fillText(postExc ? "−" : (postHyp ? "++" : "+"), x, postY - 12);
      ctx.fillStyle = postExc ? "#c94a1f" : "#1d5fa7";
      ctx.fillText(postExc ? "+" : (postHyp ? "−−" : "−"), x, postY + 46);
    }

    const ntBound = !isRev && drug !== "botulinum" && drug !== "curare" && t >= 4.0 &&
      (drug === "organophosphate" || drug === "cocaine" || t <= 6.85);

    recXs.forEach((rx) => {
      const open = ntBound;
      const gap = open ? 11 : 2;
      const chCol = isInhib ? "#6d5ea8" : "#d46212";
      ctx.fillStyle = chCol;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.4;
      drawRoundRect(ctx, rx - gap - 14, postY - 10, 14, 42, 5);
      ctx.fill(); ctx.stroke();
      drawRoundRect(ctx, rx + gap, postY - 10, 14, 42, 5);
      ctx.fill(); ctx.stroke();

      ctx.strokeStyle = chCol;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(rx - gap - 7, postY - 13, 6, 0, Math.PI, false);
      ctx.stroke();

      if (drug === "curare") {
        ctx.fillStyle = "#c0322b";
        ctx.fillRect(rx - gap - 13, postY - 22, 12, 10);
      }

      if (ntBound) {
        ctx.fillStyle = ntColor;
        ctx.beginPath();
        ctx.arc(rx - gap - 7, postY - 17, 5, 0, Math.PI * 2);
        ctx.fill();
        const ionKind = isInhib ? "Cl" : "Na";
        const flowCol = isInhib ? "#6d5ea8" : "#d46212";
        drawArrow(ctx, rx, postY - 20, rx, postY + 52, flowCol, 3.2, 9);
        const offsetY = ((clock * 85) % 56);
        drawIonDot(ctx, rx, postY - 10 + offsetY, ionKind, 0.95);
      }
    });

    ctx.fillStyle = isInhib ? "#5b4a96" : "#b4430a";
    ctx.font = "600 12.5px system-ui, sans-serif";
    ctx.textAlign = "center";
    const chTxt = isInhib
      ? "特异性受体 / 化学门控 Cl⁻ 通道（Cl⁻ 内流 → 超极化抑制）"
      : "特异性受体 / 化学门控 Na⁺ 通道（Na⁺ 内流 → 去极化兴奋）";
    ctx.fillText(chTxt, 435, postY + 82);
    if (drug === "curare") {
      ctx.fillStyle = "#c0322b";
      ctx.fillText("红色块 = 箭毒/蛇毒拮抗剂占据受体，通道无法打开", 435, postY + 102);
    }

    if (isRev) {
      drawArrow(ctx, 435, postY + 62, 435, postY - 18, "#c0322b", 4, 11);
      drawRoundRect(ctx, 210, 224, 420, 40, 8);
      ctx.fillStyle = "#fdecec";
      ctx.strokeStyle = "#c0322b";
      ctx.lineWidth = 1.8;
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#c0322b";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✕ 单向传递：突触后膜无突触小泡，兴奋无法逆传过突触！", 420, 249);
    }
    ctx.restore();

    // 4. TRUE MOLECULE LIFECYCLE: Exocytosis -> Diffusion -> Binding -> Actual Travel to Enzyme (Cleaved!) & Reuptake (Enters Terminal!)
    if (!isRev && drug !== "botulinum" && t >= 2.1) {
      SYN_MOL_SPECS.forEach((m) => {
        const startX = vesPos[m.vesIdx].x + m.jitterX * 0.4;
        const startY = 198;
        const recX = recXs[m.recIdx] - 18 + m.jitterX * 0.45;
        const recY = postY - 22;

        let mx = startX, my = startY;
        let cleaved = false;
        let cleaveProgress = 0;
        let alpha = 1;

        if (t < 4.1) {
          // Exocytosis & diffusion across synaptic cleft
          const u = Math.max(0, Math.min(1, (t - 2.1 - m.phaseOff) / 1.7));
          mx = startX + (recX - startX) * u + Math.sin(u * Math.PI * 2 + m.id) * 10;
          my = startY + (recY - startY) * u;
        } else if (t < 6.8) {
          // Hovering/bound at receptor (or bounced off if curare blocks receptor)
          const bounce = drug === "curare" ? (-18 - 10 * Math.abs(Math.sin(clock * 4 + m.id))) : 0;
          mx = recX + Math.sin(clock * 3 + m.id) * 4;
          my = recY + bounce + Math.cos(clock * 3 + m.id) * 3;
        } else {
          // Stage 5: Active clearance!
          const u = Math.max(0, Math.min(1.6, (t - 6.8 - m.phaseOff * 0.7) / 1.6));
          if (m.fate === "degrade") {
            if (drug === "organophosphate") {
              // Blocked enzyme -> molecule approaches and bounces back to receptor!
              const ping = Math.sin(clock * 3.5 + m.id) * 0.5 + 0.5;
              mx = recX + (ezX + 26 - recX) * (ping * 0.45);
              my = recY + (ezY - recY) * (ping * 0.45);
            } else if (u < 0.75) {
              // Physically flies into enzyme mouth!
              const k = u / 0.75;
              mx = recX + (ezX + 4 - recX) * k;
              my = recY + (ezY - recY) * k - Math.sin(k * Math.PI) * 18;
            } else {
              // Cleaved into 2 inactive half-fragments drifting away from enzyme!
              cleaved = true;
              cleaveProgress = Math.min(1, (u - 0.75) / 0.75);
              mx = ezX - 6 - cleaveProgress * 42;
              my = ezY - 6 - cleaveProgress * 18 + (m.id % 3 - 1) * 12;
              alpha = Math.max(0, 1 - cleaveProgress);
            }
          } else {
            // Reuptake path -> flies up to blue transporter and enters presynaptic terminal!
            if (drug === "cocaine") {
              // Blocked transporter -> bounces off red X back into cleft!
              const ping = Math.sin(clock * 3.8 + m.id) * 0.5 + 0.5;
              mx = recX + (reupX - recX) * (0.2 + ping * 0.55);
              my = recY + (reupY + 24 - recY) * (0.2 + ping * 0.55);
            } else if (u < 0.72) {
              const k = u / 0.72;
              mx = recX + (reupX - recX) * k;
              my = recY + (reupY - recY) * k + Math.sin(k * Math.PI) * 14;
            } else {
              // Passes THROUGH transporter into presynaptic terminal towards recycled vesicle!
              const k = Math.min(1, (u - 0.72) / 0.65);
              mx = reupX + (592 - reupX) * k;
              my = reupY + (146 - reupY) * k;
              alpha = Math.max(0.15, 1 - k * 0.75);
            }
          }
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        if (cleaved) {
          // Two separated half-fragments!
          ctx.fillStyle = "#94a3b8";
          ctx.beginPath();
          ctx.arc(mx - 4 - cleaveProgress * 8, my - 3, 3.6, 0, Math.PI);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(mx + 4 + cleaveProgress * 8, my + 3, 3.6, Math.PI, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = ntColor;
          ctx.beginPath();
          ctx.arc(mx, my, 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
      });

      // Subtle dashed trajectory hints during Stage 5
      if (t >= 6.8 && drug === "none") {
        ctx.save();
        ctx.strokeStyle = "rgba(28, 133, 84, 0.45)";
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(320, 268); ctx.quadraticCurveTo(270, 240, ezX + 18, ezY);
        ctx.stroke();
        ctx.strokeStyle = "rgba(15, 98, 130, 0.45)";
        ctx.beginPath();
        ctx.moveTo(540, 268); ctx.quadraticCurveTo(590, 236, reupX, reupY + 12);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#15633e";
        ctx.font = "600 10.5px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("酶降解为碎片", 155, 224);
        ctx.fillStyle = "#0f6282";
        ctx.fillText("经转运体回收", 666, 238);
        ctx.restore();
      }
    }

    // Signal conversion indicators
    const sig1 = !isRev && t >= 0.2 && t < 2.4;
    const sigC = !isRev && drug !== "botulinum" && t >= 2.1 && t < 8.4;
    const sig2 = isRev || (!isRev && drug !== "botulinum" && drug !== "curare" && t >= 4.2);
    $("sig-e1").classList.toggle("active", sig1);
    $("sig-chem").classList.toggle("active", sigC);
    $("sig-e2").classList.toggle("active", sig2);

    $("syn-vm-badge").textContent = `${postVm > 0 ? "+" : ""}${postVm.toFixed(1)} mV`;
    renderSynapseScope(postVm);
  }

  function renderSynapseScope(liveVm) {
    const canvas = $("scope-synapse");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const padL = 46, padR = 16, padT = 16, padB = 24;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const vMin = -95, vMax = 50;
    const yOf = (v) => padT + ((vMax - v) / (vMax - vMin)) * ph;
    const xOf = (t) => padL + (t / 10.0) * pw;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    [35, 0, -55, -70, -85].forEach((tv) => {
      const y = yOf(tv);
      ctx.strokeStyle = tv === -55 ? "#e8a87c" : (tv === 0 ? "#cbd5e1" : "#edf2f7");
      ctx.setLineDash(tv === -55 ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(padL, y); ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = tv === -55 ? "#b45309" : "#64748b";
      ctx.font = "500 11px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${tv}`, padL - 6, y);
    });

    ctx.strokeStyle = "#d9e4ee";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const tm = (i / 180) * 10.0;
      const v = M.sampleSynapsePostVm(tm, state.syn.nt, state.syn.drug, state.syn.isReverse);
      if (i === 0) ctx.moveTo(xOf(tm), yOf(v)); else ctx.lineTo(xOf(tm), yOf(v));
    }
    ctx.stroke();

    const isInhib = state.syn.nt === "inhibitory" || state.syn.drug === "sedative";
    const lineCol = (state.syn.drug === "botulinum" || state.syn.drug === "curare")
      ? "#64748b" : (isInhib ? "#6d5ea8" : "#d46212");
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    const steps = Math.max(2, Math.round((state.syn.tMs / 10.0) * 180));
    for (let i = 0; i <= steps; i++) {
      const tm = (i / 180) * 10.0;
      const v = M.sampleSynapsePostVm(tm, state.syn.nt, state.syn.drug, state.syn.isReverse);
      if (i === 0) ctx.moveTo(xOf(tm), yOf(v)); else ctx.lineTo(xOf(tm), yOf(v));
    }
    ctx.stroke();

    ctx.fillStyle = lineCol;
    ctx.beginPath();
    ctx.arc(xOf(state.syn.tMs), yOf(liveVm), 5.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // ==================== VIEW SWITCHING & EVENTS ====================
  function setActiveView(viewId, updateHash) {
    state.activeView = viewId;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const on = btn.dataset.view === viewId;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".view-panel").forEach((sec) => {
      sec.hidden = sec.id !== `view-${viewId}`;
    });
    if (updateHash) {
      try { history.replaceState(null, "", `#${viewId}`); } catch (_) {}
    }
  }

  function applyGenStage(idx) {
    state.gen.stage = idx;
    state.gen.mode = "idle";
    state.gen.playing = false;
    state.gen.tMs = GEN_STAGES[idx].t;
    $("gen-btn-pause").textContent = "继续播放";
    $("gen-stage-caption").textContent = GEN_STAGES[idx].caption;
    $("gen-callout-tag").textContent = GEN_STAGES[idx].tag;
    $("gen-callout-text").textContent = GEN_STAGES[idx].text;
    document.querySelectorAll("#gen-stage-strip .stage-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.stage) === idx);
    });
  }

  function applySynStage(idx) {
    state.syn.stage = idx;
    state.syn.isReverse = false;
    state.syn.playing = false;
    state.syn.tMs = SYN_STAGES[idx].t;
    $("syn-btn-pause").textContent = "继续播放";
    $("syn-caption").textContent = SYN_STAGES[idx].caption;
    document.querySelectorAll("#syn-stage-strip .stage-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.synstage) === idx);
    });
    updateSynapseCopy();
  }

  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => setActiveView(btn.dataset.view, true));
    });

    // View 1
    $("gen-btn-stim").addEventListener("click", () => {
      state.gen.mode = "ap";
      state.gen.tMs = 0.2;
      state.gen.playing = true;
      $("gen-btn-pause").textContent = "暂停";
    });
    $("gen-btn-build-rest").addEventListener("click", () => {
      state.gen.mode = "buildRest";
      state.gen.buildProgress = 0.01;
      state.gen.playing = true;
      $("gen-btn-pause").textContent = "暂停";
      $("gen-stage-caption").textContent = "静息建立过程演示：假设初始膜两侧电中性（0 mV），观察极少量 K⁺ 外流如何迅速拉长“向内电场力”，直至与浓度差相等！";
      $("gen-callout-tag").textContent = "从 0 mV 建立并稳定";
      $("gen-callout-text").textContent = state.gen.advancedSteady
        ? "进阶稳态：纯 K⁺ 平衡为 -91.8 mV，因存在微量 Na⁺ 漏入，正电荷微出（K⁺）与微进（Na⁺）在 -70.0 mV 抵消，钠钾泵持续搬回。"
        : "从 0 mV 出发，K⁺ 顺浓度差外流建立外正内负；当向内电场力 = 向外浓度差时，1 出 = 1 进（净流动为 0），电位稳定在 -70.0 mV！";
    });
    $("gen-btn-pause").addEventListener("click", () => {
      if (state.gen.mode === "idle") {
        state.gen.mode = "ap";
        state.gen.playing = true;
      } else {
        state.gen.playing = !state.gen.playing;
      }
      $("gen-btn-pause").textContent = state.gen.playing ? "暂停" : "继续播放";
    });
    $("gen-btn-slow").addEventListener("click", (e) => {
      state.gen.slow = !state.gen.slow;
      e.currentTarget.setAttribute("aria-pressed", state.gen.slow ? "true" : "false");
    });
    $("gen-chk-cl").addEventListener("change", (e) => { state.gen.showCl = e.target.checked; });
    $("gen-chk-pump").addEventListener("change", (e) => { state.gen.highlightPump = e.target.checked; });
    $("gen-chk-advanced").addEventListener("change", (e) => {
      state.gen.advancedSteady = e.target.checked;
      $("gen-callout-text").textContent = state.gen.advancedSteady
        ? "进阶稳态：已显示背景 Na⁺ 漏通道。纯 K⁺ 平衡电位约 -91.8 mV，因微量 Na⁺ 漏入稳在 -70.0 mV（1 K⁺ 出 = 1 Na⁺ 进，净电荷流 = 0），钠钾泵负责搬回。"
        : GEN_STAGES[state.gen.stage].text;
    });
    document.querySelectorAll("#gen-stage-strip .stage-btn").forEach((b) => {
      b.addEventListener("click", () => applyGenStage(Number(b.dataset.stage)));
    });

    // View 2
    const PRESETS = {
      normal: { na: 145, k: 4.5, drop: null },
      lowNa: { na: 70, k: 4.5, drop: "NaCl" },
      highNa: { na: 210, k: 4.5, drop: "NaCl" },
      highK: { na: 145, k: 14.0, drop: "KCl" },
      lowK: { na: 145, k: 2.0, drop: "KCl" }
    };
    document.querySelectorAll("#conc-presets .preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pr = PRESETS[btn.dataset.preset];
        state.conc.naOut = pr.na;
        state.conc.kOut = pr.k;
        $("slider-na").value = String(pr.na);
        $("slider-k").value = String(pr.k);
        document.querySelectorAll("#conc-presets .preset-btn").forEach((x) => x.classList.toggle("active", x === btn));
        updateConcUI();
        if (pr.drop) triggerDroplet(pr.drop);
      });
    });
    $("slider-na").addEventListener("input", (e) => {
      state.conc.naOut = Number(e.target.value);
      document.querySelectorAll("#conc-presets .preset-btn").forEach((x) => x.classList.remove("active"));
      updateConcUI();
      triggerDroplet("NaCl");
    });
    $("slider-k").addEventListener("input", (e) => {
      state.conc.kOut = Number(e.target.value);
      document.querySelectorAll("#conc-presets .preset-btn").forEach((x) => x.classList.remove("active"));
      updateConcUI();
      triggerDroplet("KCl");
    });
    $("conc-chk-cl").addEventListener("change", (e) => { state.conc.showCl = e.target.checked; });
    $("conc-btn-stim").addEventListener("click", () => {
      state.conc.tMs = 0.2;
      state.conc.playingAP = true;
    });

    // Modals
    $("conc-btn-myth").addEventListener("click", () => { $("myth-modal").hidden = false; });
    $("btn-close-myth").addEventListener("click", () => { $("myth-modal").hidden = true; });
    $("myth-modal").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.hidden = true; });

    $("btn-compare-drawer").addEventListener("click", () => {
      $("compare-drawer").hidden = false;
      $("btn-compare-drawer").setAttribute("aria-expanded", "true");
    });
    const fsBtn = $("btn-fullscreen");
    if (fsBtn) {
      fsBtn.addEventListener("click", async () => {
        try {
          if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
          else await document.exitFullscreen();
        } catch (_) {}
      });
      document.addEventListener("fullscreenchange", () => {
        fsBtn.textContent = document.fullscreenElement ? "退出全屏" : "全屏";
      });
    }
    $("btn-close-compare").addEventListener("click", () => {
      $("compare-drawer").hidden = true;
      $("btn-compare-drawer").setAttribute("aria-expanded", "false");
    });
    $("compare-drawer").addEventListener("click", (e) => {
      if (e.target === e.currentTarget) {
        e.currentTarget.hidden = true;
        $("btn-compare-drawer").setAttribute("aria-expanded", "false");
      }
    });

    // View 3
    document.querySelectorAll("#cond-toolbar .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cond.subMode = btn.dataset.condmode;
        document.querySelectorAll("#cond-toolbar .seg-btn").forEach((x) => x.classList.toggle("active", x === btn));
        $("cond-sub-axon").hidden = state.cond.subMode !== "axon";
        $("cond-sub-galv").hidden = state.cond.subMode !== "galv";
      });
    });
    $("axon-btn-mid").addEventListener("click", () => {
      state.cond.axonPaused = false;
      $("axon-btn-pause").textContent = "暂停";
      state.cond.axonWaves.push({ originIdx: 3, elapsedMs: 0 });
    });
    $("axon-btn-left").addEventListener("click", () => {
      state.cond.axonPaused = false;
      $("axon-btn-pause").textContent = "暂停";
      state.cond.axonWaves.push({ originIdx: 0, elapsedMs: 0 });
    });
    $("axon-btn-pause").addEventListener("click", () => {
      state.cond.axonPaused = !state.cond.axonPaused;
      $("axon-btn-pause").textContent = state.cond.axonPaused ? "继续" : "暂停";
    });
    $("axon-btn-slow").addEventListener("click", (e) => {
      state.cond.axonSlow = !state.cond.axonSlow;
      e.currentTarget.setAttribute("aria-pressed", state.cond.axonSlow ? "true" : "false");
    });
    $("axon-btn-step").addEventListener("click", () => {
      if (state.cond.axonWaves.length === 0) state.cond.axonWaves.push({ originIdx: 3, elapsedMs: 0.4 });
      state.cond.axonPaused = true;
      $("axon-btn-pause").textContent = "继续";
      state.cond.axonWaves.forEach((wv) => { wv.elapsedMs += 0.35; });
    });
    $("axon-btn-reset").addEventListener("click", () => {
      state.cond.axonWaves = [];
      state.cond.axonPaused = false;
      $("axon-btn-pause").textContent = "暂停";
    });
    $("canvas-axon").addEventListener("click", (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * e.currentTarget.width;
      const padX = 76;
      const segW = (e.currentTarget.width - padX * 2) / AXON_SEGS.length;
      const idx = Math.floor((x - padX) / segW);
      if (idx >= 0 && idx < AXON_SEGS.length) {
        state.cond.axonPaused = false;
        $("axon-btn-pause").textContent = "暂停";
        state.cond.axonWaves.push({ originIdx: idx, elapsedMs: 0 });
      }
    });

    document.querySelectorAll("[data-galvtype]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cond.galvType = btn.dataset.galvtype;
        document.querySelectorAll("[data-galvtype]").forEach((x) => x.classList.toggle("active", x === btn));
        state.cond.galvRunning = false;
        state.cond.galvPaused = false;
        $("galv-btn-pause").textContent = "暂停";
        state.cond.galvStim = null;
        state.cond.galvNeedle = 0;
        state.cond.galvTransNeedle = -0.78;
        $("galv-cur-stim").textContent = "未刺激";
        $("galv-cur-count").textContent = "0 次";
        $("galv-steps").innerHTML = `<p class="empty-hint">已切换测量接法，请点击上方 <strong>a / b / c / d</strong> 施加刺激。</p>`;
        const captions = {
          dualCompare: "同纤维对照模式：上表两极均接膜外（静息指 0，测两点电位差）；下表一极膜外、一极膜内（静息即偏向 -70 mV，直接测跨膜电位反转）！",
          withSynapse: "跨突触双电极（均在膜外）：两电极间夹有化学突触，刺激正中 b 时右侧存在突触延搁而偏转 2 次；刺激突触右侧 c/d 时单向传递仅偏转 1 次。",
          singleFiber: "同一神经纤维双电极（均在膜外）：刺激 a 或 d 发生 2 次相反偏转，刺激两极正中 b 时同时到达两极，指针不偏转（0 次）。"
        };
        $("galv-caption").textContent = captions[state.cond.galvType];
      });
    });
    document.querySelectorAll("[data-stim]").forEach((btn) => {
      btn.addEventListener("click", () => startGalvStim(btn.dataset.stim));
    });
    $("galv-btn-pause").addEventListener("click", () => {
      state.cond.galvPaused = !state.cond.galvPaused;
      $("galv-btn-pause").textContent = state.cond.galvPaused ? "继续" : "暂停";
    });
    $("galv-btn-slow").addEventListener("click", (e) => {
      state.cond.galvSlow = !state.cond.galvSlow;
      e.currentTarget.setAttribute("aria-pressed", state.cond.galvSlow ? "true" : "false");
    });
    $("galv-btn-reset").addEventListener("click", () => {
      state.cond.galvRunning = false;
      state.cond.galvPaused = false;
      $("galv-btn-pause").textContent = "暂停";
      state.cond.galvStim = null;
      state.cond.galvNeedle = 0;
      state.cond.galvTransNeedle = -0.78;
      $("galv-cur-stim").textContent = "未刺激";
      $("galv-cur-count").textContent = "0 次";
      $("galv-steps").innerHTML = `<p class="empty-hint">请点击上方 <strong>a / b / c / d</strong> 任一位点施加刺激。</p>`;
    });

    // View 4
    document.querySelectorAll("[data-nt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.syn.nt = btn.dataset.nt;
        state.syn.isReverse = false;
        if (state.syn.drug === "sedative" && state.syn.nt === "excitatory") {
          state.syn.drug = "none";
          document.querySelectorAll(".drug-btn").forEach((d) => d.classList.toggle("active", d.dataset.drug === "none"));
        }
        document.querySelectorAll("[data-nt]").forEach((x) => x.classList.toggle("active", x === btn));
        updateSynapseCopy();
      });
    });
    document.querySelectorAll(".drug-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.syn.drug = btn.dataset.drug;
        state.syn.isReverse = false;
        document.querySelectorAll(".drug-btn").forEach((x) => x.classList.toggle("active", x === btn));
        updateSynapseCopy();
      });
    });
    $("syn-btn-fire").addEventListener("click", () => {
      state.syn.isReverse = false;
      state.syn.tMs = 0.05;
      state.syn.playing = true;
      $("syn-btn-pause").textContent = "暂停";
      updateSynapseCopy();
    });
    $("syn-btn-reverse").addEventListener("click", () => {
      state.syn.isReverse = true;
      state.syn.tMs = 0.05;
      state.syn.playing = true;
      $("syn-btn-pause").textContent = "暂停";
      $("syn-caption").textContent = "反向刺激突触后神经元：突触后膜产生动作电位，但无法逆向通过突触间隙传回突触前神经元！";
      updateSynapseCopy();
    });
    $("syn-btn-pause").addEventListener("click", () => {
      state.syn.playing = !state.syn.playing;
      $("syn-btn-pause").textContent = state.syn.playing ? "暂停" : "继续播放";
    });
    $("syn-btn-slow").addEventListener("click", (e) => {
      state.syn.slow = !state.syn.slow;
      e.currentTarget.setAttribute("aria-pressed", state.syn.slow ? "true" : "false");
    });
    document.querySelectorAll("#syn-stage-strip .stage-btn").forEach((btn) => {
      btn.addEventListener("click", () => applySynStage(Number(btn.dataset.synstage)));
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        $("myth-modal").hidden = true;
        $("compare-drawer").hidden = true;
      }
    });
  }

  // ==================== MAIN ANIMATION LOOP ====================
  let lastTs = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const clock = now / 1000;

    if (state.gen.playing) {
      const rate = state.gen.slow ? 0.35 : 1.05;
      if (state.gen.mode === "ap") {
        state.gen.tMs += dt * rate * 1.35;
        if (state.gen.tMs >= 8.0) {
          state.gen.tMs = 0.4;
          state.gen.playing = false;
          state.gen.mode = "idle";
          $("gen-btn-pause").textContent = "暂停";
        }
        const sIdx = M.sampleAP(state.gen.tMs, 145, 4.5).phase;
        if (sIdx !== state.gen.stage) {
          state.gen.stage = sIdx;
          $("gen-stage-caption").textContent = GEN_STAGES[sIdx].caption;
          $("gen-callout-tag").textContent = GEN_STAGES[sIdx].tag;
          $("gen-callout-text").textContent = GEN_STAGES[sIdx].text;
          document.querySelectorAll("#gen-stage-strip .stage-btn").forEach((b) => {
            b.classList.toggle("active", Number(b.dataset.stage) === sIdx);
          });
        }
      } else if (state.gen.mode === "buildRest") {
        state.gen.buildProgress += dt * (state.gen.slow ? 0.14 : 0.34);
        if (state.gen.buildProgress >= 1.0) {
          state.gen.buildProgress = 1.0;
          state.gen.playing = false;
          $("gen-btn-pause").textContent = "重新播放";
        }
      }
    }

    if (state.conc.playingAP) {
      state.conc.tMs += dt * 1.5;
      if (state.conc.tMs >= 8.0) {
        state.conc.tMs = 0.4;
        state.conc.playingAP = false;
      }
    }

    if (state.syn.playing) {
      const rate = state.syn.slow ? 0.35 : 1.05;
      state.syn.tMs += dt * rate * 1.25;
      if (state.syn.tMs >= 10.0) {
        state.syn.tMs = 10.0;
        state.syn.playing = false;
        $("syn-btn-pause").textContent = "重新播放";
      }
      if (!state.syn.isReverse) {
        let sIdx = 0;
        if (state.syn.tMs > 6.8) sIdx = 4;
        else if (state.syn.tMs > 4.1) sIdx = 3;
        else if (state.syn.tMs > 3.0) sIdx = 2;
        else if (state.syn.tMs > 1.9) sIdx = 1;
        if (sIdx !== state.syn.stage) {
          state.syn.stage = sIdx;
          $("syn-caption").textContent = SYN_STAGES[sIdx].caption;
          document.querySelectorAll("#syn-stage-strip .stage-btn").forEach((b) => {
            b.classList.toggle("active", Number(b.dataset.synstage) === sIdx);
          });
        }
      }
    }

    if (state.activeView === "generation") renderGenCanvas(dt, clock);
    else if (state.activeView === "concentration") renderConcCanvas(dt);
    else if (state.activeView === "conduction") {
      if (state.cond.subMode === "axon") renderAxonCanvas(dt);
      else renderGalvCanvas(dt);
    } else if (state.activeView === "synapse") renderSynapseCanvas(dt, clock);

    requestAnimationFrame(tick);
  }

  function init(saved) {
    bindEvents();
    if (saved && saved.activeView) state.activeView = saved.activeView;
    if (saved && typeof saved.naOut === "number") {
      state.conc.naOut = saved.naOut;
      $("slider-na").value = String(saved.naOut);
    }
    if (saved && typeof saved.kOut === "number") {
      state.conc.kOut = saved.kOut;
      $("slider-k").value = String(saved.kOut);
    }

    const hashView = (location.hash || "").replace("#", "");
    if (["generation", "concentration", "conduction", "synapse"].includes(hashView)) {
      state.activeView = hashView;
    }

    setActiveView(state.activeView, false);
    updateConcUI();
    updateSynapseCopy();
    requestAnimationFrame(tick);
  }

  window.addEventListener("hashchange", () => {
    const hv = (location.hash || "").replace("#", "");
    if (["generation", "concentration", "conduction", "synapse"].includes(hv)) {
      setActiveView(hv, false);
    }
  });

  const hot = window.openArtifacts?.hot;
  hot?.snapshot(() => ({
    activeView: state.activeView,
    naOut: state.conc.naOut,
    kOut: state.conc.kOut
  }));
  if (hot) hot.ready(init);
  else init({});
})();
