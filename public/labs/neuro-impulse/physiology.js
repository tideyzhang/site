/* Mammalian neuron physiology model (37°C, RT/F * ln(10) = 61.5 mV).
 * Exported to window.NeuroModel in browser and module.exports in Node for verification.
 */
(function (root) {
  const CONST = {
    RT_F_LOG10: 61.5,
    NA_OUT_BASE: 145.0,
    NA_IN_BASE: 15.0,
    K_OUT_BASE: 4.5,
    K_IN_BASE: 140.0,
    CL_OUT_BASE: 115.0,
    CL_IN_BASE: 8.0,
    THRESHOLD: -55.0,
    // GHK weighting tuned to mammalian neuron resting (-70.0 mV) & AP peak (+35.1 mV)
    // under Gaokao teaching standard (resting dominated by P_K; peak dominated by P_Na).
    P_K_REST: 1.0,
    P_NA_REST_LEAK: 0.004,
    REST_BG_OFFSET: 5.10,
    P_K_PEAK: 1.0,
    P_NA_PEAK: 5.8
  };

  function nernstCation(outConc, inConc) {
    return CONST.RT_F_LOG10 * Math.log10(Math.max(0.1, outConc) / Math.max(0.1, inConc));
  }

  function nernstAnion(outConc, inConc) {
    return CONST.RT_F_LOG10 * Math.log10(Math.max(0.1, inConc) / Math.max(0.1, outConc));
  }

  function computePotentials(naOut, kOut) {
    const na = Math.max(20, Math.min(260, Number(naOut)));
    const k = Math.max(1.0, Math.min(25, Number(kOut)));

    const eK = nernstCation(k, CONST.K_IN_BASE);
    const eNa = nernstCation(na, CONST.NA_IN_BASE);
    const eCl = nernstAnion(CONST.CL_OUT_BASE, CONST.CL_IN_BASE);

    const restNum = CONST.P_K_REST * k + CONST.P_NA_REST_LEAK * na + CONST.REST_BG_OFFSET;
    const restDen = CONST.P_K_REST * CONST.K_IN_BASE + CONST.P_NA_REST_LEAK * CONST.NA_IN_BASE;
    const vRest = CONST.RT_F_LOG10 * Math.log10(restNum / restDen);

    const peakNum = CONST.P_K_PEAK * k + CONST.P_NA_PEAK * na;
    const peakDen = CONST.P_K_PEAK * CONST.K_IN_BASE + CONST.P_NA_PEAK * CONST.NA_IN_BASE;
    const vPeak = CONST.RT_F_LOG10 * Math.log10(peakNum / peakDen);

    // After-hyperpolarization dips toward E_K (about 48% of gap between vRest and eK)
    const vHyp = vRest + 0.48 * (eK - vRest);

    // Can a full positive-overshoot action potential form?
    const canFire = na >= 38 && vPeak > CONST.THRESHOLD + 8;

    return {
      naOut: na,
      naIn: CONST.NA_IN_BASE,
      kOut: k,
      kIn: CONST.K_IN_BASE,
      naRatio: na / CONST.NA_IN_BASE,
      kRatio: CONST.K_IN_BASE / k,
      eK: Number(eK.toFixed(1)),
      eNa: Number(eNa.toFixed(1)),
      eCl: Number(eCl.toFixed(1)),
      vRest: Number(vRest.toFixed(1)),
      vPeak: Number(vPeak.toFixed(1)),
      vHyp: Number(vHyp.toFixed(1)),
      canFire
    };
  }

  const BASELINE = computePotentials(CONST.NA_OUT_BASE, CONST.K_OUT_BASE);

  // Smooth C1-like waveform sampler over tMs in [0, 8.0] ms
  function sampleAP(tMs, naOut, kOut) {
    const p = computePotentials(naOut, kOut);
    const vr = p.vRest;
    const vp = p.vPeak;
    const vh = p.vHyp;
    const th = Math.max(vr + 8, CONST.THRESHOLD);

    let vm = vr;
    let pK = 0.85;
    let pNa = 0.03;
    let phase = 0; // 0 rest, 1 threshold, 2 depol/peak, 3 repol/hyper, 4 recovery
    let dNaIn = 0;
    let dKIn = 0;

    if (tMs <= 1.0) {
      vm = vr;
      phase = 0;
      pK = 0.85;
      pNa = 0.03;
    } else if (tMs <= 1.55) {
      // Stimulus -> threshold (-55 mV)
      const u = (tMs - 1.0) / 0.55;
      const ease = u * u * (3 - 2 * u);
      vm = vr + (th - vr) * ease;
      pNa = 0.03 + 0.16 * ease;
      pK = 0.85;
      phase = 1;
      dNaIn = 0.002 * ease;
    } else if (tMs <= 2.25) {
      // Rapid depolarization to peak
      const u = (tMs - 1.55) / 0.70;
      const s = Math.sin(u * Math.PI * 0.5);
      vm = th + (vp - th) * s;
      pNa = 0.19 + 0.81 * Math.sin(u * Math.PI * 0.65);
      pK = 0.85 + 0.10 * u;
      phase = 2;
      dNaIn = 0.002 + 0.010 * s;
    } else if (tMs <= 3.65) {
      // Repolarization from peak down to after-hyperpolarization
      const u = (tMs - 2.25) / 1.40;
      const ease = u * u * (3 - 2 * u);
      vm = vp + (vh - vp) * ease;
      pNa = Math.max(0.02, 0.92 * Math.pow(1 - u, 3));
      pK = 0.95 + 0.05 * Math.sin(u * Math.PI);
      phase = 3;
      dNaIn = 0.012;
      dKIn = -0.011 * ease;
    } else if (tMs <= 5.6) {
      // After-hyperpolarization gradually returns to vRest
      const u = (tMs - 3.65) / 1.95;
      const ease = 1 - Math.pow(1 - u, 2);
      vm = vh + (vr - vh) * ease;
      pNa = 0.03;
      pK = 1.0 - 0.15 * ease;
      phase = 3;
      dNaIn = 0.012 * (1 - 0.35 * ease);
      dKIn = -0.011 * (1 - 0.35 * ease);
    } else {
      // Recovery & Na+/K+ pump baseline restoration
      const u = Math.min(1, (tMs - 5.6) / 2.4);
      vm = vr;
      pNa = 0.03;
      pK = 0.85;
      phase = 4;
      dNaIn = 0.008 * (1 - u);
      dKIn = -0.007 * (1 - u);
    }

    // Visual permeability percentages (relative dominance)
    const pKVisual = phase === 2 ? 14 : (phase === 3 ? 96 : 86);
    const pNaVisual = phase === 2 ? 96 : (phase === 1 ? 26 : (phase === 3 ? 6 : 4));

    // Na+/K+-ATPase pump efficiency (% of max capacity):
    // Rest: ~20% baseline fighting passive leak.
    // Depolarization: rising local [Na+]i starts activating intracellular Na+ sites (~30-50%).
    // Repolarization & post-spike recovery: peak local [Na+]i + negative Vm drives pump up to ~85-95%
    // (especially neuronal alpha3 isoform) before gradually relaxing back toward 20% baseline.
    let pumpEff = 20;
    let pumpNote = "静息基础维持（约 20%）";
    if (phase === 1) {
      pumpEff = 24;
      pumpNote = "少量 Na⁺ 内流，泵开始响应（约 24%）";
    } else if (phase === 2) {
      const u = Math.min(1, Math.max(0, (tMs - 1.55) / 0.70));
      pumpEff = Math.round(28 + 24 * u);
      pumpNote = `胞内 [Na⁺] 局部升高激活泵位点（${pumpEff}%）`;
    } else if (phase === 3) {
      const u = Math.min(1, Math.max(0, (tMs - 2.25) / 3.35));
      pumpEff = Math.round(58 + 37 * Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5));
      pumpNote = `兴奋后胞内 [Na⁺]↑ 强激活泵加速运转（${pumpEff}%）`;
    } else if (phase === 4) {
      const u = Math.min(1, Math.max(0, (tMs - 5.6) / 2.4));
      pumpEff = Math.round(95 - 65 * u);
      pumpNote = pumpEff > 55
        ? `恢复期高速运转泵出 Na⁺ / 泵入 K⁺（${pumpEff}%）`
        : `浓度趋于复原，泵效率回落至基础态（${pumpEff}%）`;
    }

    return {
      vm: Number(vm.toFixed(1)),
      pK,
      pNa,
      pKVisual,
      pNaVisual,
      pumpEff,
      pumpNote,
      phase,
      naOutLive: Number((p.naOut - dNaIn).toFixed(2)),
      naInLive: Number((p.naIn + dNaIn).toFixed(2)),
      kOutLive: Number((p.kOut - dKIn).toFixed(2)),
      kInLive: Number((p.kIn + dKIn).toFixed(2)),
      potentials: p
    };
  }

  // Structured 3-step plain-language causal explainer for View 2
  function explainConcentrationChange(naOut, kOut) {
    const cur = computePotentials(naOut, kOut);
    const dRest = Number((cur.vRest - BASELINE.vRest).toFixed(1));
    const dPeak = Number((cur.vPeak - BASELINE.vPeak).toFixed(1));
    const naChanged = Math.abs(naOut - CONST.NA_OUT_BASE) >= 5;
    const kChanged = Math.abs(kOut - CONST.K_OUT_BASE) >= 0.5;

    if (!naChanged && !kChanged) {
      return {
        title: "正常生理液基线（对照组）",
        steps: [
          "① 正常外液：Na⁺ 外高 ~10 倍、K⁺ 内高 ~31 倍",
          "② 静息看 K⁺ 门（-70.0 mV），峰值看 Na⁺ 门（+35.1 mV）",
          "③ 请点上方预设或拖滑块，对照灰虚线看偏移"
        ]
      };
    }

    if (kChanged && !naChanged) {
      if (kOut > CONST.K_OUT_BASE) {
        return {
          title: `高外 K⁺（${kOut} mM）：静息线上移（绝对值变小），峰值基本不变`,
          steps: [
            `① 加盐溶液 KCl（外液净电荷仍为 0）→ K⁺ 浓度差减小`,
            `② 静息 K⁺ 外流减少 → 贴膜电荷差变小`,
            `③ 静息电位上移至 ${cur.vRest} mV（绝对值变小 ${Math.abs(dRest)} mV）；峰值仍由 Na⁺ 门主控（${cur.vPeak} mV）`
          ]
        };
      }
      return {
        title: `低外 K⁺（${kOut} mM）：静息线下移（绝对值变大），峰值基本不变`,
        steps: [
          `① 降低外液 K⁺（外液净电荷仍为 0）→ K⁺ 浓度差增大`,
          `② 静息 K⁺ 外流增多 → 贴膜电荷差变大`,
          `③ 静息电位下移至 ${cur.vRest} mV（绝对值变大 ${Math.abs(dRest)} mV）；峰值仍由 Na⁺ 门主控（${cur.vPeak} mV）`
        ]
      };
    }

    if (naChanged && !kChanged) {
      if (naOut < CONST.NA_OUT_BASE) {
        return {
          title: `低外 Na⁺（${naOut} mM）：动作电位峰值下降，静息电位基本不变`,
          steps: [
            `① 降低外液 Na⁺（外液净电荷仍为 0）→ Na⁺ 浓度差减小`,
            `② 兴奋时 Na⁺ 内流减少${cur.vPeak <= 0 ? "（已无法翻转为正电位！）" : ""}`,
            `③ 峰值降至 ${cur.vPeak > 0 ? "+" : ""}${cur.vPeak} mV（下降 ${Math.abs(dPeak)} mV）；静息时 Na⁺ 门关闭，基线几乎不变（${cur.vRest} mV）`
          ]
        };
      }
      return {
        title: `高外 Na⁺（${naOut} mM）：动作电位峰值升高，静息电位基本不变`,
        steps: [
          `① 加盐溶液 NaCl（外液净电荷仍为 0）→ Na⁺ 浓度差增大`,
          `② 兴奋时 Na⁺ 内流增多`,
          `③ 峰值升至 +${cur.vPeak} mV（升高 ${Math.abs(dPeak)} mV）；静息时 Na⁺ 门关闭，基线几乎不变（${cur.vRest} mV）`
        ]
      };
    }

    return {
      title: `同时改变膜外 Na⁺（${naOut} mM）与 K⁺（${kOut} mM）`,
      steps: [
        `① K⁺ 变化主导静息电位 → 基线移至 ${cur.vRest} mV`,
        `② Na⁺ 变化主导动作电位 → 峰值移至 ${cur.vPeak > 0 ? "+" : ""}${cur.vPeak} mV`,
        `③ 膜外溶液整体始终电中性（净电荷 = 0）`
      ]
    };
  }

  // Postsynaptic waveform sampler for View 4 (t in [0, 10] ms)
  function sampleSynapsePostVm(tMs, ntType, drugType, isReverse) {
    const rest = -70.0;
    if (isReverse) {
      // Reverse stimulation triggers postsynaptic AP directly at t=1.0..4.5, no presynaptic effect
      if (tMs >= 0.8 && tMs <= 6.0) {
        return sampleAP(tMs + 0.2, CONST.NA_OUT_BASE, CONST.K_OUT_BASE).vm;
      }
      return rest;
    }

    // Effective neurotransmitter arrival at postsynaptic membrane starts around t = 4.2 ms
    if (tMs < 4.2) return rest;

    // Blocked delivery or blocked receptor -> flat line
    if (drugType === "botulinum" || drugType === "curare") {
      return rest;
    }

    const dt = tMs - 4.2;

    // Sedative forces strong Cl- hyperpolarization
    if (drugType === "sedative" || ntType === "inhibitory") {
      const amp = drugType === "sedative" ? -15.0 : -10.5;
      if (drugType === "organophosphate" || drugType === "cocaine") {
        // Sustained hyperpolarization
        const rise = 1 - Math.exp(-dt * 1.6);
        return Number((rest + amp * rise).toFixed(1));
      }
      // Transient IPSP
      const env = Math.pow(dt / 1.4, 1.3) * Math.exp(1.3 * (1 - dt / 1.4));
      return Number((rest + amp * Math.min(1.15, Math.max(0, env))).toFixed(1));
    }

    // Excitatory neurotransmitter (ACh)
    if (drugType === "organophosphate" || drugType === "cocaine") {
      // Sustained repeated firing / persistent depolarization
      const cycle = dt % 1.65;
      const ap = sampleAP(1.25 + cycle * 1.95, CONST.NA_OUT_BASE, CONST.K_OUT_BASE).vm;
      return Number(Math.max(-50, ap).toFixed(1));
    }

    // Normal excitatory single action potential triggered by EPSP
    return sampleAP(1.0 + dt * 1.35, CONST.NA_OUT_BASE, CONST.K_OUT_BASE).vm;
  }

  const api = {
    CONST,
    BASELINE,
    computePotentials,
    sampleAP,
    explainConcentrationChange,
    sampleSynapsePostVm
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.NeuroModel = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
