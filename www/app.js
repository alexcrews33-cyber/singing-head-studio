(() => {
  "use strict";

  // Verified phoneme presets from zakaton/Pink-Trombone
  const VOWEL_PRESETS = {
    ah: { label: "ah (ɑ)", index: 12.0, diameter: 2.05, mouthOpen: 0.92, lipWidth: 0.86 },
    eh: { label: "eh (e)", index: 19.4, diameter: 3.43, mouthOpen: 0.62, lipWidth: 0.98 },
    ee: { label: "ee (i)", index: 27.2, diameter: 2.20, mouthOpen: 0.34, lipWidth: 1.12 },
    oh: { label: "oh (ɔ)", index: 17.7, diameter: 2.05, mouthOpen: 0.74, lipWidth: 0.64 },
    oo: { label: "oo (u)", index: 22.8, diameter: 2.05, mouthOpen: 0.36, lipWidth: 0.52 },
    ae: { label: "ae (æ)", index: 14.93, diameter: 2.78, mouthOpen: 0.82, lipWidth: 1.02 },
    uh: { label: "uh (ə)", index: 20.7, diameter: 2.80, mouthOpen: 0.48, lipWidth: 0.80 },
  };

  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const MIN_PITCH_HZ = 80;
  const MAX_PITCH_HZ = 800;

  // DOM Elements
  const canvas = document.getElementById("headCanvas");
  const ctx = canvas.getContext("2d");
  const pinkTromboneEl = document.getElementById("pinkTrombone");
  const mediaFallback = document.getElementById("mediaFallback");

  const statusDot = document.getElementById("engineStatusDot");
  const statusText = document.getElementById("engineStatusText");
  const errorBanner = document.getElementById("errorBanner");

  const hudPitch = document.getElementById("hudPitch");
  const hudVowel = document.getElementById("hudVowel");
  const hudLevel = document.getElementById("hudLevel");
  const hudTracker = document.getElementById("hudTracker");

  const backingInput = document.getElementById("backingInput");
  const backingPlayBtn = document.getElementById("backingPlayBtn");
  const backingStopBtn = document.getElementById("backingStopBtn");
  const trackNameEl = document.getElementById("trackName");
  const mediaModeNote = document.getElementById("mediaModeNote");

  const autoSingBtn = document.getElementById("autoSingBtn");
  const isolatedSynthBtn = document.getElementById("isolatedSynthBtn");
  const micFollowBtn = document.getElementById("micFollowBtn");
  const muteBackingToggle = document.getElementById("muteBackingToggle");
  const trackerModeBadge = document.getElementById("trackerModeBadge");
  const trackerAnalysisBar = document.getElementById("trackerAnalysisBar");
  const trackerAnalysisText = document.getElementById("trackerAnalysisText");
  const trackerProgress = document.getElementById("trackerProgress");
  const gateSlider = document.getElementById("gateSlider");
  const gateVal = document.getElementById("gateVal");
  const smoothingSlider = document.getElementById("smoothingSlider");
  const smoothingVal = document.getElementById("smoothingVal");
  const octaveButtons = document.getElementById("octaveButtons");

  const backingVolume = document.getElementById("backingVolume");
  const backingVolumeVal = document.getElementById("backingVolumeVal");
  const synthVolume = document.getElementById("synthVolume");
  const synthVolumeVal = document.getElementById("synthVolumeVal");

  const singToggleBtn = document.getElementById("singToggleBtn");
  const stopAllBtn = document.getElementById("stopAllBtn");
  const pitchSlider = document.getElementById("pitchSlider");
  const pitchVal = document.getElementById("pitchVal");
  const vibratoSlider = document.getElementById("vibratoSlider");
  const vibratoVal = document.getElementById("vibratoVal");
  const vowelButtons = document.getElementById("vowelButtons");
  const lyricInput = document.getElementById("lyricInput");
  const tempoSlider = document.getElementById("tempoSlider");
  const tempoVal = document.getElementById("tempoVal");
  const seqToggleBtn = document.getElementById("seqToggleBtn");

  const tongueIndexSlider = document.getElementById("tongueIndexSlider");
  const tongueIndexVal = document.getElementById("tongueIndexVal");
  const tongueDiamSlider = document.getElementById("tongueDiamSlider");
  const tongueDiamVal = document.getElementById("tongueDiamVal");
  const tensenessSlider = document.getElementById("tensenessSlider");
  const tensenessVal = document.getElementById("tensenessVal");

  const recordVideoBtn = document.getElementById("recordVideoBtn");
  const recordVocalBtn = document.getElementById("recordVocalBtn");
  const recTimer = document.getElementById("recTimer");
  const exportNote = document.getElementById("exportNote");

  // Audio Graph State
  let audioCtx = null;
  let synthGain = null;
  let backingPreGain = null;
  let backingGain = null;
  let synthAnalyser = null;
  let backingAnalyser = null;
  let mixDest = null;
  let isolatedSynthDest = null;
  let mediaElementSourceNode = null;

  // Mic Tracking State
  let micStream = null;
  let micSourceNode = null;
  let micAnalyser = null;
  let isMicFollowing = false;

  let ptElementReady = false;
  let ptAudioReady = false;
  let ptFallbackActive = false;
  let fallbackOscillator = null;
  let isSinging = false;

  // Universal Media State
  let mediaMode = "none"; // "none" | "buffer" | "element"
  let backingBuffer = null;
  let backingSource = null;
  let mediaObjectUrl = null;
  let isBackingPlaying = false;
  let savedBackingVol = Number(backingVolume.value);
  let lastMediaName = "";

  // Auto-Sing Tracker State
  let trackerMode = "idle"; // "idle" | "auto" | "isolated" | "mic"
  let octaveShift = 0;
  let analyzedFrames = null; // Pre-analyzed frames for buffer mode
  let mediaStartAudioTime = 0;
  let smoothedPitchHz = Number(pitchSlider.value);
  let smoothedRms = 0;
  let smoothedCentroid = 900;
  let lastDetectedVowel = "ah";
  let vowelHoldCount = 0;
  let trackerTimeBuf = new Float32Array(2048);
  let trackerFreqBuf = new Uint8Array(1024);

  // Sequence State
  let seqInterval = null;
  let seqStep = 0;

  // Active Synth Parameters (used for canvas animation)
  let currentVowelKey = "ah";
  let currentPitchHz = Number(pitchSlider.value);
  let targetMouthOpen = VOWEL_PRESETS.ah.mouthOpen;
  let targetLipWidth = VOWEL_PRESETS.ah.lipWidth;
  let smoothMouthOpen = 0.12;
  let smoothLipWidth = 0.85;
  let smoothLevel = 0;
  let currentTongueIndex = VOWEL_PRESETS.ah.index;
  let currentTongueDiam = VOWEL_PRESETS.ah.diameter;

  // Synth Analyser Buffers
  let timeDomainData = null;
  let freqData = null;

  // Recorder State (two independent paths)
  let videoRecorder = null;
  let videoChunks = [];
  let videoCanvasStream = null;
  let vocalRecorder = null;
  let vocalChunks = [];
  let recTimerInterval = null;
  let recStartMs = 0;

  // Detect Pink Trombone custom element load
  if (pinkTromboneEl) {
    pinkTromboneEl.addEventListener("load", () => {
      ptElementReady = true;
      setStatus("ready", "Synth Ready");
    });
  }

  function showError(message) {
    errorBanner.textContent = message;
    errorBanner.hidden = false;
    setStatus("error", "Alert");
  }

  function clearError() {
    errorBanner.hidden = true;
    errorBanner.textContent = "";
  }

  function setStatus(kind, label) {
    statusDot.className = "status-dot " + kind;
    statusText.textContent = label;
  }

  function hzToNote(hz) {
    const clamped = Math.max(20, hz);
    const midi = Math.round(69 + 12 * Math.log2(clamped / 440));
    const note = NOTE_NAMES[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return `${note}${octave}`;
  }

  function clampPitchForSynth(hz) {
    return Math.min(MAX_PITCH_HZ, Math.max(MIN_PITCH_HZ, hz));
  }

  function setTrackerBadge(mode) {
    trackerMode = mode;
    if (mode === "auto") {
      trackerModeBadge.textContent = "Auto-Sing";
      trackerModeBadge.className = "badge active";
      hudTracker.textContent = "Tracker: Auto";
    } else if (mode === "isolated") {
      trackerModeBadge.textContent = "Isolated Synth";
      trackerModeBadge.className = "badge isolated";
      hudTracker.textContent = "Tracker: Isolated";
    } else if (mode === "mic") {
      trackerModeBadge.textContent = "Live Mic";
      trackerModeBadge.className = "badge mic";
      hudTracker.textContent = "Tracker: Mic";
    } else {
      trackerModeBadge.textContent = "Idle";
      trackerModeBadge.className = "badge";
      hudTracker.textContent = "Tracker: Off";
    }
  }

  async function ensureAudioGraph() {
    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) {
        showError("Web Audio API is not supported in this browser/WebView.");
        throw new Error("AudioContext unavailable");
      }
      audioCtx = new AudioContextCtor();

      synthGain = audioCtx.createGain();
      backingPreGain = audioCtx.createGain();
      backingPreGain.gain.value = 1.0;
      backingGain = audioCtx.createGain();

      synthAnalyser = audioCtx.createAnalyser();
      synthAnalyser.fftSize = 1024;
      synthAnalyser.smoothingTimeConstant = 0.72;

      // Tap backingPreGain BEFORE backingGain so muting the backing track
      // never silences the Auto-Sing Tracker!
      backingAnalyser = audioCtx.createAnalyser();
      backingAnalyser.fftSize = 2048;
      backingAnalyser.smoothingTimeConstant = 0.35;

      trackerTimeBuf = new Float32Array(backingAnalyser.fftSize);
      trackerFreqBuf = new Uint8Array(backingAnalyser.frequencyBinCount);

      timeDomainData = new Uint8Array(synthAnalyser.fftSize);
      freqData = new Uint8Array(synthAnalyser.frequencyBinCount);

      mixDest = audioCtx.createMediaStreamDestination();
      isolatedSynthDest = audioCtx.createMediaStreamDestination();

      synthGain.gain.value = Number(synthVolume.value) / 100;
      backingGain.gain.value = muteBackingToggle.checked ? 0 : Number(backingVolume.value) / 100;

      // Backing track -> preGain -> analyser (for tracking) & backingGain -> speakers + mixed video bus
      backingPreGain.connect(backingAnalyser);
      backingPreGain.connect(backingGain);
      backingGain.connect(audioCtx.destination);
      backingGain.connect(mixDest);

      // Synth voice -> analyser -> synthGain -> speakers + mixed bus + isolated vocal bus
      synthAnalyser.connect(synthGain);
      synthGain.connect(audioCtx.destination);
      synthGain.connect(mixDest);
      synthGain.connect(isolatedSynthDest);
    }

    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
  }

  async function verifyPinkTromboneWorkletAsset() {
    const workletPath = "./pink-trombone-worklet-processor.min.js";
    let response;
    try {
      response = await fetch(workletPath, { cache: "no-store" });
    } catch (err) {
      throw new Error(
        `Could not fetch ${workletPath}: ${err.message || err}`,
        { cause: err },
      );
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} while loading ${workletPath}`);
    }

    const source = await response.text();
    if (!source.trim() || /^\s*(?:<!doctype html|<html\b)/i.test(source)) {
      throw new Error(
        `${workletPath} returned an empty response or HTML instead of JavaScript`,
      );
    }
  }

  function pinkTromboneLoadErrorMessage(err) {
    const detail = err?.message || String(err);
    if (/HTTP 404\b/.test(detail)) {
      return `Pink Trombone AudioWorklet processor returned HTTP 404 for ./pink-trombone-worklet-processor.min.js. Confirm the file is present in www/ and copied into the app's public assets.`;
    }
    if (err?.name === "AbortError") {
      return `Pink Trombone AudioWorklet loading was aborted (${detail}). Check that the worklet script is reachable and served from www/.`;
    }
    if (
      err?.name === "SyntaxError" ||
      err?.name === "NotSupportedError" ||
      /registerProcessor|syntax|parse/i.test(detail)
    ) {
      return `Pink Trombone AudioWorklet could not parse or register its processor (${detail}). Check that pink-trombone-worklet-processor.min.js is valid JavaScript and registers "pink-trombone-worklet-processor".`;
    }
    return `Could not initialize Pink Trombone AudioWorklet (${detail}). Check that pink-trombone.min.js and ./pink-trombone-worklet-processor.min.js are available from the app's www/ directory.`;
  }

  function activatePinkTromboneFallback(err) {
    ptFallbackActive = true;
    setStatus("ready", "Basic Synth Ready");
    showError(
      `${pinkTromboneLoadErrorMessage(err)} Using a basic sine tone instead; vowel shaping is unavailable. Media playback remains available.`,
    );
    return true;
  }

  async function ensurePinkTromboneReady() {
    await ensureAudioGraph();
    if (ptAudioReady || ptFallbackActive) return true;

    if (!pinkTromboneEl || typeof pinkTromboneEl.setAudioContext !== "function") {
      return activatePinkTromboneFallback(
        new Error(
          "Pink Trombone custom element is unavailable. Confirm both scripts are present in www/.",
        ),
      );
    }

    try {
      clearError();
      setStatus("ready", "Loading Worklet...");
      await verifyPinkTromboneWorkletAsset();

      if (!ptElementReady) {
        await new Promise((resolve) => {
          const onLoad = () => {
            ptElementReady = true;
            resolve();
          };
          pinkTromboneEl.addEventListener("load", onLoad, { once: true });
          setTimeout(resolve, 600);
        });
      }

      await pinkTromboneEl.setAudioContext(audioCtx);
      pinkTromboneEl.connect(synthAnalyser);

      applyPitch(Number(pitchSlider.value));
      applyVibrato(Number(vibratoSlider.value));
      applyTenseness(Number(tensenessSlider.value));
      applyVowel(currentVowelKey);

      ptAudioReady = true;
      setStatus("ready", "Synth Ready");
      return true;
    } catch (err) {
      console.error("Pink Trombone initialization error:", err);
      return activatePinkTromboneFallback(err);
    }
  }

  function applyBackingGain() {
    if (!backingGain || !audioCtx) return;
    const gainValue = muteBackingToggle.checked ? 0 : Number(backingVolume.value) / 100;
    backingGain.gain.setTargetAtTime(gainValue, audioCtx.currentTime, 0.02);
  }

  function applyPitch(hz, updateSlider = false) {
    const clamped = clampPitchForSynth(hz);
    currentPitchHz = clamped;
    pitchVal.textContent = `${Math.round(clamped)} Hz`;
    hudPitch.textContent = `${Math.round(clamped)} Hz (${hzToNote(clamped)})`;
    if (fallbackOscillator) {
      fallbackOscillator.frequency.setTargetAtTime(
        clamped,
        audioCtx.currentTime,
        0.02,
      );
    }
    if (updateSlider) {
      pitchSlider.value = Math.round(clamped);
    }
    if (ptAudioReady && pinkTromboneEl.frequency) {
      pinkTromboneEl.frequency.setTargetAtTime(clamped, audioCtx.currentTime, 0.02);
    }
  }

  function applyVibrato(percent) {
    vibratoVal.textContent = `${percent}%`;
    if (ptAudioReady && pinkTromboneEl.vibrato) {
      pinkTromboneEl.vibrato.frequency.value = 5.4;
      pinkTromboneEl.vibrato.gain.value = (percent / 100) * 0.015;
      pinkTromboneEl.vibrato.wobble.value = (percent / 100) * 0.4;
    }
  }

  function applyTenseness(percent) {
    tensenessVal.textContent = `${percent}%`;
    const voiceness = Math.max(0, Math.min(1, percent / 100));
    const tenseness = 1 - Math.cos(voiceness * Math.PI * 0.5);
    const loudness = Math.pow(tenseness, 0.25);
    if (ptAudioReady) {
      if (pinkTromboneEl.tenseness) pinkTromboneEl.tenseness.value = tenseness;
      if (pinkTromboneEl.loudness) pinkTromboneEl.loudness.value = loudness;
    }
  }

  function applyTongue(index, diameter) {
    currentTongueIndex = index;
    currentTongueDiam = diameter;
    tongueIndexSlider.value = index.toFixed(1);
    tongueDiamSlider.value = diameter.toFixed(2);
    tongueIndexVal.textContent = index.toFixed(1);
    tongueDiamVal.textContent = diameter.toFixed(2);
    if (ptAudioReady && pinkTromboneEl.tongue) {
      pinkTromboneEl.tongue.index.setTargetAtTime(index, audioCtx.currentTime, 0.03);
      pinkTromboneEl.tongue.diameter.setTargetAtTime(diameter, audioCtx.currentTime, 0.03);
    }
  }

  function applyVowel(key) {
    const preset = VOWEL_PRESETS[key];
    if (!preset) return;
    currentVowelKey = key;
    targetMouthOpen = preset.mouthOpen;
    targetLipWidth = preset.lipWidth;
    hudVowel.textContent = `Vowel: ${preset.label}`;
    applyTongue(preset.index, preset.diameter);

    vowelButtons.querySelectorAll(".chip").forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.vowel === key);
    });
  }

  async function startSinging() {
    const ok = await ensurePinkTromboneReady();
    if (!ok) return false;
    if (!isSinging) {
      if (ptFallbackActive) {
        try {
          fallbackOscillator = audioCtx.createOscillator();
          fallbackOscillator.type = "sine";
          fallbackOscillator.frequency.value = currentPitchHz;
          fallbackOscillator.connect(synthAnalyser);
          fallbackOscillator.start();
        } catch (err) {
          fallbackOscillator = null;
          showError(
            `The basic fallback tone could not start (${err.message || err}). Media playback remains available.`,
          );
          return false;
        }
      } else {
        pinkTromboneEl.start();
        if (pinkTromboneEl.intensity) {
          pinkTromboneEl.intensity.setTargetAtTime(1.0, audioCtx.currentTime, 0.04);
        }
      }
      isSinging = true;
      singToggleBtn.textContent = "Mute Synth";
      singToggleBtn.classList.add("playing");
      setStatus("active", "Singing");
    }
    return true;
  }

  function stopSinging() {
    if (isSinging && ptFallbackActive && fallbackOscillator) {
      fallbackOscillator.stop();
      fallbackOscillator.disconnect();
      fallbackOscillator = null;
    } else if (isSinging && ptAudioReady) {
      try {
        if (pinkTromboneEl.intensity) {
          pinkTromboneEl.intensity.setTargetAtTime(0.0, audioCtx.currentTime, 0.03);
        }
        pinkTromboneEl.stop();
      } catch (e) {
        console.warn("Error stopping Pink Trombone:", e);
      }
    }
    isSinging = false;
    singToggleBtn.textContent = "Sing";
    singToggleBtn.classList.remove("playing");
    if (ptFallbackActive) setStatus("ready", "Basic Synth Ready");
    else if (ptAudioReady) setStatus("ready", "Synth Ready");
  }

  function stopSequence() {
    if (seqInterval) {
      clearInterval(seqInterval);
      seqInterval = null;
    }
    seqToggleBtn.textContent = "Play Sequence";
  }

  function parseLyricTokens() {
    const raw = lyricInput.value.toLowerCase().trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    const tokens = [];
    for (const part of parts) {
      if (VOWEL_PRESETS[part]) {
        tokens.push(part);
      } else if (part.includes("oo") || part.includes("u")) {
        tokens.push("oo");
      } else if (part.includes("ee") || part.includes("i")) {
        tokens.push("ee");
      } else if (part.includes("oh") || part.includes("o")) {
        tokens.push("oh");
      } else if (part.includes("eh") || part.includes("e")) {
        tokens.push("eh");
      } else if (part.includes("ae")) {
        tokens.push("ae");
      } else {
        tokens.push("ah");
      }
    }
    return tokens.length ? tokens : ["ah", "oh", "ee", "oo"];
  }

  async function toggleSequence() {
    if (seqInterval) {
      stopSequence();
      return;
    }
    stopAutoSing();
    stopMicFollow();
    const ok = await startSinging();
    if (!ok) return;

    const melodyRatios = [1, 1.122, 1.26, 1.189, 1.498, 1.26, 1.122, 1];
    const baseHz = Number(pitchSlider.value);
    seqStep = 0;

    const runStep = () => {
      const tokens = parseLyricTokens();
      const vowelKey = tokens[seqStep % tokens.length];
      const ratio = melodyRatios[seqStep % melodyRatios.length];
      const nextHz = clampPitchForSynth(baseHz * ratio);
      applyVowel(vowelKey);
      applyPitch(nextHz, true);
      seqStep += 1;
    };

    const beatMs = Math.max(220, Math.round(60000 / Number(tempoSlider.value)));
    runStep();
    seqInterval = setInterval(runStep, beatMs);
    seqToggleBtn.textContent = "Stop Sequence";
  }

  // =========================================================
  // Pitch Detection (Autocorrelation) & Vowel Mapping
  // =========================================================
  function computeRms(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const s = buf[i];
      sum += s * s;
    }
    return Math.sqrt(sum / buf.length);
  }

  // Normalized autocorrelation pitch detector for 80–800 Hz
  function detectPitchAutocorrelation(buf, sampleRate) {
    const size = buf.length;
    const minLag = Math.max(2, Math.floor(sampleRate / MAX_PITCH_HZ));
    const maxLag = Math.min(Math.floor(size / 2), Math.floor(sampleRate / MIN_PITCH_HZ));
    if (maxLag <= minLag) return -1;

    // Subtract DC offset
    let mean = 0;
    for (let i = 0; i < size; i++) mean += buf[i];
    mean /= size;

    let bestLag = -1;
    let bestCorr = 0;
    const windowSize = size - maxLag;

    // Compute lag 0 energy for normalization
    let energy0 = 0;
    for (let i = 0; i < windowSize; i++) {
      const v = buf[i] - mean;
      energy0 += v * v;
    }
    if (energy0 < 1e-6) return -1;

    const corrs = new Float32Array(maxLag + 1);
    for (let lag = minLag; lag <= maxLag; lag++) {
      let num = 0;
      let den2 = 0;
      for (let i = 0; i < windowSize; i++) {
        const a = buf[i] - mean;
        const b = buf[i + lag] - mean;
        num += a * b;
        den2 += b * b;
      }
      const denom = Math.sqrt(energy0 * den2) + 1e-9;
      const corr = num / denom;
      corrs[lag] = corr;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestLag = lag;
      }
    }

    // Require clear periodicity threshold
    if (bestLag <= 0 || bestCorr < 0.36) return -1;

    // Parabolic interpolation around peak lag for smooth sub-sample frequency
    const left = bestLag > minLag ? corrs[bestLag - 1] : corrs[bestLag];
    const center = corrs[bestLag];
    const right = bestLag < maxLag ? corrs[bestLag + 1] : corrs[bestLag];
    const denom = left - 2 * center + right;
    const shift = Math.abs(denom) > 1e-6 ? 0.5 * (left - right) / denom : 0;
    const refinedLag = Math.max(minLag, Math.min(maxLag, bestLag + shift));

    const freq = sampleRate / refinedLag;
    if (!Number.isFinite(freq) || freq < MIN_PITCH_HZ || freq > MAX_PITCH_HZ) return -1;
    return freq;
  }

  // Map spectral centroid + band energy ratios to one of the 7 vowel presets
  function mapSpectrumToVowel(freqBytes, sampleRate) {
    const nyquist = sampleRate * 0.5;
    const binHz = nyquist / freqBytes.length;

    let totalWeight = 0;
    let weightedHz = 0;
    let lowE = 0; // 180–550 Hz (F1 low / oo, ee)
    let midLowE = 0; // 550–1050 Hz (F1 open / ah, oh)
    let midHighE = 0; // 1050–1950 Hz (F2 back/mid / ae, uh)
    let highE = 0; // 1950–3400 Hz (F2 front / ee, eh)

    const maxBin = Math.min(freqBytes.length - 1, Math.floor(4200 / binHz));
    for (let i = 1; i <= maxBin; i++) {
      const mag = freqBytes[i] / 255;
      const hz = i * binHz;
      totalWeight += mag;
      weightedHz += mag * hz;
      if (hz >= 180 && hz < 550) lowE += mag;
      else if (hz >= 550 && hz < 1050) midLowE += mag;
      else if (hz >= 1050 && hz < 1950) midHighE += mag;
      else if (hz >= 1950 && hz <= 3400) highE += mag;
    }

    const centroid = totalWeight > 0.01 ? weightedHz / totalWeight : 900;
    const norm = Math.max(0.001, lowE + midLowE + midHighE + highE);
    const l = lowE / norm;
    const ml = midLowE / norm;
    const mh = midHighE / norm;
    const h = highE / norm;

    let vowel = "uh";
    if (l > 0.44 && h < 0.16) {
      vowel = "oo";
    } else if (h > 0.28 && l >= 0.22) {
      vowel = "ee";
    } else if (h > 0.24 && mh > 0.26) {
      vowel = "eh";
    } else if (ml > 0.36 && mh > 0.24) {
      vowel = "ae";
    } else if (ml > 0.38 && l > 0.22) {
      vowel = "oh";
    } else if (ml > 0.34 && centroid > 750 && centroid < 1550) {
      vowel = "ah";
    } else if (centroid < 680) {
      vowel = "oo";
    } else if (centroid < 980) {
      vowel = "oh";
    } else if (centroid < 1300) {
      vowel = "ah";
    } else if (centroid < 1650) {
      vowel = "uh";
    } else if (centroid < 2050) {
      vowel = "eh";
    } else {
      vowel = "ee";
    }

    return { vowel, centroid };
  }

  // Offline fast analysis for decoded AudioBuffer (gives rock-solid frame map)
  async function analyzeAudioBuffer(buffer) {
    const channelData = buffer.getChannelData(0);
    const sampleRate = buffer.sampleRate;
    const hopSec = 0.04; // 25 Hz frame rate
    const hopSamples = Math.max(256, Math.round(sampleRate * hopSec));
    const frameSize = 2048;
    const totalFrames = Math.max(1, Math.floor((channelData.length - frameSize) / hopSamples));
    const frames = new Array(totalFrames);

    trackerAnalysisBar.hidden = false;
    trackerAnalysisText.textContent = "Analyzing pitch & vowel contour...";
    trackerProgress.value = 0;

    const frameSlice = new Float32Array(frameSize);
    const fakeFreqBins = new Uint8Array(64);
    const chunkSize = 80;

    for (let f = 0; f < totalFrames; f++) {
      const start = f * hopSamples;
      for (let i = 0; i < frameSize; i++) {
        frameSlice[i] = channelData[start + i] || 0;
      }

      const rms = computeRms(frameSlice);
      let hz = -1;
      let vowel = "ah";
      if (rms > 0.01) {
        hz = detectPitchAutocorrelation(frameSlice, sampleRate);
        // Estimate spectral band balance quickly via zero-crossing + low/high energy split
        let zcr = 0;
        let diffEnergy = 0;
        for (let i = 1; i < frameSize; i++) {
          const cur = frameSlice[i];
          const prev = frameSlice[i - 1];
          if ((cur >= 0 && prev < 0) || (cur < 0 && prev >= 0)) zcr += 1;
          const d = cur - prev;
          diffEnergy += d * d;
        }
        const zcrRate = zcr / frameSize;
        const bright = Math.min(1, Math.sqrt(diffEnergy / frameSize) / (rms + 1e-6));
        const pseudoCentroid = 380 + zcrRate * 4800 * 0.55 + bright * 1450;

        if (pseudoCentroid < 680) vowel = "oo";
        else if (pseudoCentroid < 940) vowel = "oh";
        else if (pseudoCentroid < 1220) vowel = "ah";
        else if (pseudoCentroid < 1520) vowel = "ae";
        else if (pseudoCentroid < 1820) vowel = "uh";
        else if (pseudoCentroid < 2200) vowel = "eh";
        else vowel = "ee";
      }

      frames[f] = { rms, hz, vowel };

      if (f % chunkSize === 0) {
        trackerProgress.value = Math.round((f / totalFrames) * 100);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    trackerProgress.value = 100;
    trackerAnalysisText.textContent = `Analyzed ${totalFrames} frames (${buffer.duration.toFixed(1)}s)`;
    setTimeout(() => {
      if (trackerMode === "auto" || trackerMode === "isolated") {
        trackerAnalysisBar.hidden = true;
      }
    }, 1800);

    return { hopSec, frames };
  }

  // Apply one tracked frame to Pink Trombone with exponential smoothing
  function applyTrackedFrame(rawHz, rawRms, detectedVowel, rawCentroid) {
    const gate = Number(gateSlider.value) / 100;
    const smoothFactor = Number(smoothingSlider.value) / 100;
    const alpha = Math.max(0.05, 1 - smoothFactor * 0.92);

    // Map noise gate slider (0.01..0.80) to practical RMS threshold
    const rmsThreshold = 0.008 + gate * 0.14;
    smoothedRms += (rawRms - smoothedRms) * Math.max(0.18, alpha);
    smoothedCentroid += (rawCentroid - smoothedCentroid) * 0.25;

    const isVoiced = smoothedRms >= rmsThreshold;

    if (ptAudioReady && pinkTromboneEl.intensity) {
      const targetIntensity = isVoiced ? Math.min(1.0, (smoothedRms - rmsThreshold) * 6.5 + 0.35) : 0.0;
      pinkTromboneEl.intensity.setTargetAtTime(targetIntensity, audioCtx.currentTime, 0.035);
    }

    if (isVoiced && rawHz > 0) {
      const shiftedHz = clampPitchForSynth(rawHz * Math.pow(2, octaveShift));
      smoothedPitchHz += (shiftedHz - smoothedPitchHz) * alpha;
      applyPitch(smoothedPitchHz, true);
    }

    // Small hysteresis prevents vowel flickering on fast transients
    if (isVoiced && detectedVowel) {
      if (detectedVowel === lastDetectedVowel) {
        vowelHoldCount = Math.min(10, vowelHoldCount + 1);
      } else {
        vowelHoldCount += 1;
        if (vowelHoldCount >= 2 || smoothedRms > rmsThreshold * 2.2) {
          lastDetectedVowel = detectedVowel;
          vowelHoldCount = 0;
          applyVowel(detectedVowel);
        }
      }
    }
  }

  // Real-time tracker step called from the main requestAnimationFrame loop
  function updateTrackerFromLiveSignal() {
    if (trackerMode === "idle") return;

    if (trackerMode === "mic" && micAnalyser && isMicFollowing) {
      micAnalyser.getFloatTimeDomainData(trackerTimeBuf);
      micAnalyser.getByteFrequencyData(trackerFreqBuf);
      const rms = computeRms(trackerTimeBuf);
      const hz = detectPitchAutocorrelation(trackerTimeBuf, audioCtx.sampleRate);
      const { vowel, centroid } = mapSpectrumToVowel(trackerFreqBuf, audioCtx.sampleRate);
      applyTrackedFrame(hz, rms, vowel, centroid);
      return;
    }

    if ((trackerMode === "auto" || trackerMode === "isolated") && isBackingPlaying) {
      // Live AnalyserNode tapped before backingGain (always works even if backing is muted)
      backingAnalyser.getFloatTimeDomainData(trackerTimeBuf);
      backingAnalyser.getByteFrequencyData(trackerFreqBuf);
      let rms = computeRms(trackerTimeBuf);
      let hz = detectPitchAutocorrelation(trackerTimeBuf, audioCtx.sampleRate);
      const { vowel: liveVowel, centroid } = mapSpectrumToVowel(trackerFreqBuf, audioCtx.sampleRate);
      let vowel = liveVowel;

      // Blend with pre-analyzed frame data when playing a decoded AudioBuffer for sharper stability
      if (mediaMode === "buffer" && analyzedFrames && backingBuffer) {
        const elapsed = Math.max(0, audioCtx.currentTime - mediaStartAudioTime) % backingBuffer.duration;
        const idx = Math.min(
          analyzedFrames.frames.length - 1,
          Math.floor(elapsed / analyzedFrames.hopSec)
        );
        const frame = analyzedFrames.frames[idx];
        if (frame) {
          rms = Math.max(rms, frame.rms);
          if (hz <= 0 && frame.hz > 0) hz = frame.hz;
          if (!vowel && frame.vowel) vowel = frame.vowel;
        }
      }

      applyTrackedFrame(hz, rms, vowel, centroid);
    }
  }

  // =========================================================
  // Universal Audio & Video Importer
  // =========================================================
  function revokeMediaUrl() {
    if (mediaObjectUrl) {
      URL.revokeObjectURL(mediaObjectUrl);
      mediaObjectUrl = null;
    }
  }

  function enableMediaControls(enabled) {
    backingPlayBtn.disabled = !enabled;
    backingStopBtn.disabled = !enabled;
    autoSingBtn.disabled = !enabled;
    isolatedSynthBtn.disabled = !enabled;
  }

  backingInput.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    try {
      await ensureAudioGraph();
      stopBackingTrack();
      stopAutoSing();
      analyzedFrames = null;
      revokeMediaUrl();
      lastMediaName = file.name;
      trackNameEl.textContent = `Loading ${file.name}...`;
      enableMediaControls(false);

      // Attempt 1: Decode directly into AudioBuffer (best for audio files & fast offline analysis)
      let decodedOk = false;
      try {
        const arrayBuf = await file.arrayBuffer();
        backingBuffer = await audioCtx.decodeAudioData(arrayBuf);
        mediaMode = "buffer";
        decodedOk = true;
        trackNameEl.textContent = `${file.name} (${backingBuffer.duration.toFixed(1)}s)`;
        mediaModeNote.textContent = "Decoded in-memory buffer. Ready for Analyze & Auto-Sing or Isolated Synth generation.";
        enableMediaControls(true);
        clearError();
      } catch (decodeErr) {
        console.warn("decodeAudioData failed, falling back to MediaElementAudioSourceNode:", decodeErr);
      }

      // Attempt 2: Universal Fallback via hidden <video> element + MediaElementAudioSourceNode
      if (!decodedOk) {
        backingBuffer = null;
        mediaMode = "element";
        mediaObjectUrl = URL.createObjectURL(file);
        mediaFallback.src = mediaObjectUrl;
        mediaFallback.loop = true;
        mediaFallback.muted = false;
        mediaFallback.volume = 1.0;

        if (!mediaElementSourceNode) {
          mediaElementSourceNode = audioCtx.createMediaElementSource(mediaFallback);
          mediaElementSourceNode.connect(backingPreGain);
        }

        await new Promise((resolve, reject) => {
          const onReady = () => {
            cleanup();
            resolve();
          };
          const onErr = () => {
            cleanup();
            reject(new Error("Browser could not play this media container."));
          };
          const cleanup = () => {
            mediaFallback.removeEventListener("loadedmetadata", onReady);
            mediaFallback.removeEventListener("canplay", onReady);
            mediaFallback.removeEventListener("error", onErr);
          };
          mediaFallback.addEventListener("loadedmetadata", onReady, { once: true });
          mediaFallback.addEventListener("canplay", onReady, { once: true });
          mediaFallback.addEventListener("error", onErr, { once: true });
          mediaFallback.load();
        });

        const dur = Number.isFinite(mediaFallback.duration)
          ? `${mediaFallback.duration.toFixed(1)}s`
          : "streaming";
        trackNameEl.textContent = `${file.name} (${dur})`;
        mediaModeNote.textContent =
          "Using live MediaElement fallback (video/container stream routed into backing bus). Auto-Sing tracks in real time during playback.";
        enableMediaControls(true);
        clearError();
      }
    } catch (err) {
      console.error("Universal media import failed:", err);
      mediaMode = "none";
      trackNameEl.textContent = "Load failed";
      enableMediaControls(false);
      showError(
        `Could not import "${file.name}" (${err.message || err}). Try a different audio or video file (.mp3, .wav, .m4a, .mp4, .webm).`
      );
    }
  });

  async function playBackingTrack() {
    if (mediaMode === "none") return false;
    await ensureAudioGraph();
    stopBackingTrack();
    applyBackingGain();

    if (mediaMode === "buffer" && backingBuffer) {
      backingSource = audioCtx.createBufferSource();
      backingSource.buffer = backingBuffer;
      backingSource.loop = true;
      backingSource.connect(backingPreGain);
      mediaStartAudioTime = audioCtx.currentTime;
      backingSource.start(0);
      isBackingPlaying = true;
      backingPlayBtn.textContent = "Playing";
      return true;
    }

    if (mediaMode === "element" && mediaFallback.src) {
      try {
        mediaFallback.currentTime = 0;
        await mediaFallback.play();
        isBackingPlaying = true;
        backingPlayBtn.textContent = "Playing";
        return true;
      } catch (err) {
        showError(`Playback blocked or failed (${err.message || err}). Tap Play Media again.`);
        return false;
      }
    }
    return false;
  }

  function stopBackingTrack() {
    if (backingSource) {
      try {
        backingSource.stop();
        backingSource.disconnect();
      } catch (e) {
        // Ignore already stopped source
      }
      backingSource = null;
    }
    if (mediaFallback && !mediaFallback.paused) {
      try {
        mediaFallback.pause();
      } catch (e) {
        // Ignore pause errors
      }
    }
    isBackingPlaying = false;
    backingPlayBtn.textContent = "Play Media";
  }

  // =========================================================
  // Auto-Sing Tracker & Isolated Synth Controls
  // =========================================================
  function stopAutoSing() {
    if (trackerMode === "auto" || trackerMode === "isolated") {
      if (trackerMode === "isolated") {
        isolatedSynthBtn.textContent = "Generate Isolated Synth";
        isolatedSynthBtn.classList.remove("playing");
        if (vocalRecorder && vocalRecorder.state === "recording") {
          vocalRecorder.stop();
        }
        muteBackingToggle.checked = false;
        backingVolume.value = String(savedBackingVol);
        backingVolumeVal.textContent = `${savedBackingVol}%`;
        applyBackingGain();
      }
      autoSingBtn.textContent = "Analyze & Auto-Sing";
      autoSingBtn.classList.remove("playing");
      setTrackerBadge("idle");
    }
  }

  async function toggleAutoSing() {
    if (trackerMode === "auto") {
      stopAutoSing();
      stopBackingTrack();
      stopSinging();
      return;
    }
    if (mediaMode === "none") {
      showError("Import an audio or video file first to use Analyze & Auto-Sing.");
      return;
    }

    stopSequence();
    stopMicFollow();
    stopAutoSing();

    const ok = await startSinging();
    if (!ok) return;

    if (mediaMode === "buffer" && backingBuffer && !analyzedFrames) {
      analyzedFrames = await analyzeAudioBuffer(backingBuffer);
    }

    const started = await playBackingTrack();
    if (!started) return;

    setTrackerBadge("auto");
    autoSingBtn.textContent = "Stop Auto-Sing";
    autoSingBtn.classList.add("playing");
  }

  async function toggleIsolatedSynth() {
    if (trackerMode === "isolated") {
      stopAutoSing();
      stopBackingTrack();
      stopSinging();
      return;
    }
    if (mediaMode === "none") {
      showError("Import an audio or video file first to generate an isolated synth track.");
      return;
    }

    stopSequence();
    stopMicFollow();
    stopAutoSing();

    // Save backing volume and mute backing output so only the synth vocal is heard & exported
    savedBackingVol = Number(backingVolume.value) || 80;
    muteBackingToggle.checked = true;
    applyBackingGain();

    const ok = await startSinging();
    if (!ok) return;

    if (mediaMode === "buffer" && backingBuffer && !analyzedFrames) {
      analyzedFrames = await analyzeAudioBuffer(backingBuffer);
    }

    const started = await playBackingTrack();
    if (!started) return;

    setTrackerBadge("isolated");
    isolatedSynthBtn.textContent = "Stop & Save Isolated Synth";
    isolatedSynthBtn.classList.add("playing");

    // Automatically start isolated synth vocal recording so user gets an instant export
    if (typeof MediaRecorder !== "undefined" && (!vocalRecorder || vocalRecorder.state !== "recording")) {
      await toggleVocalRecording();
    }
    exportNote.textContent = "Backing track muted. Playing & recording isolated Pink Trombone synth vocal...";
  }

  // Live Mic Follow toggle with clean error handling
  function stopMicFollow() {
    if (micSourceNode) {
      try {
        micSourceNode.disconnect();
      } catch (e) {
        // Ignore disconnect error
      }
      micSourceNode = null;
    }
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    isMicFollowing = false;
    micFollowBtn.textContent = "Live Mic Follow";
    micFollowBtn.classList.remove("tracking");
    if (trackerMode === "mic") {
      setTrackerBadge("idle");
    }
  }

  async function toggleMicFollow() {
    if (isMicFollowing) {
      stopMicFollow();
      stopSinging();
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      showError("Microphone access (getUserMedia) is not supported on this device or WebView.");
      return;
    }

    stopSequence();
    stopAutoSing();
    stopBackingTrack();

    try {
      clearError();
      await ensureAudioGraph();
      const ok = await startSinging();
      if (!ok) return;

      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      micSourceNode = audioCtx.createMediaStreamSource(micStream);
      micAnalyser = audioCtx.createAnalyser();
      micAnalyser.fftSize = 2048;
      micAnalyser.smoothingTimeConstant = 0.35;
      // Route mic ONLY to analyser (never speakers) to prevent feedback howl
      micSourceNode.connect(micAnalyser);

      isMicFollowing = true;
      setTrackerBadge("mic");
      micFollowBtn.textContent = "Stop Mic Follow";
      micFollowBtn.classList.add("tracking");
    } catch (err) {
      console.error("Live Mic Follow error:", err);
      stopMicFollow();
      if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
        showError("Microphone permission denied. Allow microphone access in browser/Android app settings and try again.");
      } else if (err && err.name === "NotFoundError") {
        showError("No microphone input device was found.");
      } else {
        showError(`Could not start Live Mic Follow (${err.message || err}).`);
      }
    }
  }

  // Auto-Sing Event Listeners
  autoSingBtn.addEventListener("click", toggleAutoSing);
  isolatedSynthBtn.addEventListener("click", toggleIsolatedSynth);
  micFollowBtn.addEventListener("click", toggleMicFollow);

  muteBackingToggle.addEventListener("change", () => {
    applyBackingGain();
  });

  gateSlider.addEventListener("input", () => {
    gateVal.textContent = `${gateSlider.value}%`;
  });

  smoothingSlider.addEventListener("input", () => {
    smoothingVal.textContent = `${smoothingSlider.value}%`;
  });

  octaveButtons.addEventListener("click", (event) => {
    const btn = event.target.closest(".octave-chip[data-octave]");
    if (!btn) return;
    octaveShift = Number(btn.dataset.octave) || 0;
    octaveButtons.querySelectorAll(".octave-chip").forEach((chip) => {
      chip.classList.toggle("active", Number(chip.dataset.octave) === octaveShift);
    });
  });

  // Mixer Listeners
  backingVolume.addEventListener("input", () => {
    const val = Number(backingVolume.value);
    backingVolumeVal.textContent = `${val}%`;
    if (val > 0 && muteBackingToggle.checked) {
      muteBackingToggle.checked = false;
    }
    applyBackingGain();
  });

  synthVolume.addEventListener("input", () => {
    const val = Number(synthVolume.value);
    synthVolumeVal.textContent = `${val}%`;
    if (synthGain && audioCtx) {
      synthGain.gain.setTargetAtTime(val / 100, audioCtx.currentTime, 0.02);
    }
  });

  // Voice & Control Listeners
  singToggleBtn.addEventListener("click", () => {
    if (isSinging) stopSinging();
    else startSinging();
  });

  backingPlayBtn.addEventListener("click", () => {
    if (isBackingPlaying) stopBackingTrack();
    else playBackingTrack();
  });
  backingStopBtn.addEventListener("click", () => {
    stopAutoSing();
    stopBackingTrack();
  });
  seqToggleBtn.addEventListener("click", toggleSequence);

  stopAllBtn.addEventListener("click", () => {
    stopSequence();
    stopAutoSing();
    stopMicFollow();
    stopSinging();
    stopBackingTrack();
  });

  pitchSlider.addEventListener("input", () => applyPitch(Number(pitchSlider.value)));
  vibratoSlider.addEventListener("input", () => applyVibrato(Number(vibratoSlider.value)));
  tensenessSlider.addEventListener("input", () => applyTenseness(Number(tensenessSlider.value)));
  tempoSlider.addEventListener("input", () => {
    tempoVal.textContent = `${tempoSlider.value} BPM`;
    if (seqInterval) {
      stopSequence();
      toggleSequence();
    }
  });

  tongueIndexSlider.addEventListener("input", () => {
    applyTongue(Number(tongueIndexSlider.value), Number(tongueDiamSlider.value));
  });
  tongueDiamSlider.addEventListener("input", () => {
    applyTongue(Number(tongueIndexSlider.value), Number(tongueDiamSlider.value));
  });

  vowelButtons.addEventListener("click", (event) => {
    const btn = event.target.closest(".chip[data-vowel]");
    if (!btn) return;
    applyVowel(btn.dataset.vowel);
  });

  // =========================================================
  // Recording Helpers (No 30s Cap, No Watermark)
  // =========================================================
  function pickSupportedMime(candidates) {
    if (typeof MediaRecorder === "undefined") return "";
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return "";
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function startTimer() {
    recStartMs = Date.now();
    recTimer.classList.add("active");
    clearInterval(recTimerInterval);
    recTimerInterval = setInterval(() => {
      const totalSec = Math.floor((Date.now() - recStartMs) / 1000);
      const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
      const secs = String(totalSec % 60).padStart(2, "0");
      recTimer.textContent = `${mins}:${secs}`;
    }, 250);
  }

  function stopTimerIfIdle() {
    const anyRecording =
      (videoRecorder && videoRecorder.state === "recording") ||
      (vocalRecorder && vocalRecorder.state === "recording");
    if (!anyRecording) {
      clearInterval(recTimerInterval);
      recTimerInterval = null;
      recTimer.classList.remove("active");
    }
  }

  async function toggleVideoRecording() {
    if (videoRecorder && videoRecorder.state === "recording") {
      videoRecorder.stop();
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      showError("MediaRecorder is not supported in this Android WebView version.");
      return;
    }

    await ensureAudioGraph();

    const mimeType = pickSupportedMime([
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ]);

    videoCanvasStream = canvas.captureStream(30);
    const combinedTracks = [
      ...videoCanvasStream.getVideoTracks(),
      ...mixDest.stream.getAudioTracks(),
    ];
    const combinedStream = new MediaStream(combinedTracks);

    videoChunks = [];
    videoRecorder = mimeType
      ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 2_500_000 })
      : new MediaRecorder(combinedStream);

    videoRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) videoChunks.push(e.data);
    };

    videoRecorder.onstop = () => {
      const blobType = videoRecorder.mimeType || "video/webm";
      const blob = new Blob(videoChunks, { type: blobType });
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      downloadBlob(blob, `singing-head-mix-${ts}.webm`);
      videoCanvasStream.getTracks().forEach((t) => t.stop());
      videoCanvasStream = null;
      recordVideoBtn.textContent = "Record Mixed Video (.webm)";
      recordVideoBtn.classList.remove("recording");
      exportNote.textContent = `Saved mixed video (${(blob.size / (1024 * 1024)).toFixed(2)} MB).`;
      stopTimerIfIdle();
    };

    videoRecorder.start(250);
    recordVideoBtn.textContent = "Stop & Save Video";
    recordVideoBtn.classList.add("recording");
    exportNote.textContent = "Recording canvas + mixed audio (backing track + synth)...";
    startTimer();
  }

  async function toggleVocalRecording() {
    if (vocalRecorder && vocalRecorder.state === "recording") {
      vocalRecorder.stop();
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      showError("MediaRecorder is not supported in this Android WebView version.");
      return;
    }

    await ensureAudioGraph();

    const mimeType = pickSupportedMime([
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
    ]);

    vocalChunks = [];
    vocalRecorder = mimeType
      ? new MediaRecorder(isolatedSynthDest.stream, { mimeType })
      : new MediaRecorder(isolatedSynthDest.stream);

    vocalRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) vocalChunks.push(e.data);
    };

    vocalRecorder.onstop = () => {
      const blobType = vocalRecorder.mimeType || "audio/webm";
      const ext = blobType.includes("ogg") ? "ogg" : "webm";
      const blob = new Blob(vocalChunks, { type: blobType });
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      downloadBlob(blob, `singing-head-vocal-only-${ts}.${ext}`);
      recordVocalBtn.textContent = "Record Vocal Only (Audio)";
      recordVocalBtn.classList.remove("recording");
      exportNote.textContent = `Saved isolated vocal audio (${(blob.size / 1024).toFixed(0)} KB).`;
      stopTimerIfIdle();
    };

    vocalRecorder.start(250);
    recordVocalBtn.textContent = "Stop & Save Vocal";
    recordVocalBtn.classList.add("recording");
    exportNote.textContent = "Recording isolated Singing Head synth audio (no backing track)...";
    startTimer();
  }

  recordVideoBtn.addEventListener("click", toggleVideoRecording);
  recordVocalBtn.addEventListener("click", toggleVocalRecording);

  // Canvas HiDPI Resize
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  // Real-Time Wireframe Singing Head Renderer
  function drawHead(now) {
    resizeCanvas();
    updateTrackerFromLiveSignal();

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.48;
    const scale = Math.min(w, h) * 0.38;

    // Live loudness from Synth AnalyserNode
    let rms = 0;
    if (synthAnalyser && timeDomainData) {
      synthAnalyser.getByteTimeDomainData(timeDomainData);
      synthAnalyser.getByteFrequencyData(freqData);
      let sumSq = 0;
      for (let i = 0; i < timeDomainData.length; i++) {
        const sample = (timeDomainData[i] - 128) / 128;
        sumSq += sample * sample;
      }
      rms = Math.sqrt(sumSq / timeDomainData.length);
    }

    const activeAmp = isSinging ? Math.min(1, rms * 3.8 + 0.08) : Math.min(1, rms * 3.2);
    smoothLevel += (activeAmp - smoothLevel) * 0.22;
    smoothMouthOpen += ((isSinging ? targetMouthOpen : 0.08) - smoothMouthOpen) * 0.18;
    smoothLipWidth += (targetLipWidth - smoothLipWidth) * 0.18;

    hudLevel.textContent = `Level: ${Math.round(smoothLevel * 100)}%`;

    // Pitch-driven hue shift (cyan low -> electric violet/magenta high)
    const pitchNorm = Math.max(0, Math.min(1, (currentPitchHz - MIN_PITCH_HZ) / (MAX_PITCH_HZ - MIN_PITCH_HZ)));
    const mainColor = `hsl(${185 + pitchNorm * 130}, 100%, 60%)`;
    const glowColor = `hsla(${185 + pitchNorm * 130}, 100%, 58%, ${0.28 + smoothLevel * 0.55})`;

    // Background clear + subtle studio grid
    ctx.fillStyle = "#05070c";
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.strokeStyle = "rgba(38, 56, 90, 0.28)";
    ctx.lineWidth = 1;
    const grid = Math.max(24, scale * 0.35);
    for (let x = cx % grid; x < w; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = cy % grid; y < h; y += grid) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    // Frequency halo ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = mainColor;
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 14 + smoothLevel * 18;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.45 + smoothLevel * 0.4;
    ctx.beginPath();
    const ringPts = 64;
    for (let i = 0; i <= ringPts; i++) {
      const a = (i / ringPts) * Math.PI * 2;
      const bin = freqData ? freqData[i % Math.min(freqData.length, 64)] / 255 : 0;
      const r = scale * (1.16 + bin * 0.24 * (0.35 + smoothLevel));
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Subtle head bob with pitch & energy
    const bobY = Math.sin(now * 0.004) * (2 + smoothLevel * 6) - pitchNorm * 4;
    const jawDrop = smoothMouthOpen * (0.28 + smoothLevel * 0.38) * scale;

    ctx.save();
    ctx.translate(cx, cy + bobY);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Outer cranial wireframe
    ctx.strokeStyle = mainColor;
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 14 + smoothLevel * 20;
    ctx.lineWidth = 2.4;

    ctx.beginPath();
    ctx.moveTo(-scale * 0.72, -scale * 0.32);
    ctx.bezierCurveTo(-scale * 0.74, -scale * 0.96, scale * 0.74, -scale * 0.96, scale * 0.72, -scale * 0.32);
    ctx.bezierCurveTo(scale * 0.76, scale * 0.16, scale * 0.56, scale * 0.62, scale * 0.30, scale * 0.86 + jawDrop * 0.55);
    ctx.quadraticCurveTo(0, scale * 1.02 + jawDrop * 0.72, -scale * 0.30, scale * 0.86 + jawDrop * 0.55);
    ctx.bezierCurveTo(-scale * 0.56, scale * 0.62, -scale * 0.76, scale * 0.16, -scale * 0.72, -scale * 0.32);
    ctx.closePath();
    ctx.stroke();

    // Cross-contour wireframe latitude/longitude lines
    ctx.shadowBlur = 4;
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = glowColor;

    // Vertical centerline
    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.80);
    ctx.lineTo(0, scale * 0.94 + jawDrop * 0.62);
    ctx.stroke();

    // Forehead & cheek arcs
    [-0.45, -0.14, 0.16].forEach((yy) => {
      ctx.beginPath();
      const hw = scale * (yy < 0 ? 0.68 : 0.62);
      ctx.moveTo(-hw, scale * yy);
      ctx.quadraticCurveTo(0, scale * (yy + 0.08), hw, scale * yy);
      ctx.stroke();
    });

    // Side longitudinal ribs
    [-0.36, 0.36].forEach((xx) => {
      ctx.beginPath();
      ctx.moveTo(scale * xx, -scale * 0.72);
      ctx.quadraticCurveTo(scale * xx * 1.18, 0, scale * xx * 0.68, scale * 0.84 + jawDrop * 0.45);
      ctx.stroke();
    });

    // Glowing Eyes
    ctx.strokeStyle = mainColor;
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 12 + smoothLevel * 12;
    ctx.lineWidth = 2;
    const eyeY = -scale * 0.18;
    const eyeX = scale * 0.30;
    const eyeW = scale * 0.17;
    const eyeH = scale * (0.065 + smoothLevel * 0.025);

    [-1, 1].forEach((side) => {
      ctx.beginPath();
      ctx.ellipse(side * eyeX, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(side * eyeX, eyeY - pitchNorm * eyeH * 0.25, scale * 0.032, 0, Math.PI * 2);
      ctx.fill();
    });

    // Nose bridge wireframe
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.12);
    ctx.lineTo(-scale * 0.07, scale * 0.16);
    ctx.lineTo(scale * 0.07, scale * 0.16);
    ctx.closePath();
    ctx.stroke();

    // Dynamic Mouth & Tongue
    const mouthY = scale * 0.44;
    const mouthHalfW = scale * 0.27 * smoothLipWidth;
    const mouthHalfH = Math.max(scale * 0.03, jawDrop * 0.52);

    ctx.fillStyle = "rgba(255, 78, 205, 0.14)";
    ctx.strokeStyle = "#ff4ecd";
    ctx.shadowColor = "#ff4ecd";
    ctx.shadowBlur = 12 + smoothLevel * 16;
    ctx.lineWidth = 2.4;

    ctx.beginPath();
    ctx.moveTo(-mouthHalfW, mouthY);
    ctx.quadraticCurveTo(0, mouthY - mouthHalfH * 0.85, mouthHalfW, mouthY);
    ctx.quadraticCurveTo(0, mouthY + mouthHalfH * 1.15, -mouthHalfW, mouthY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Articulated Tongue curve driven by Pink Trombone tongue index & diameter
    const tongueNormX = ((currentTongueIndex - 12) / (29 - 12)) * 2 - 1;
    const tongueLift = ((4.0 - currentTongueDiam) / 2.0) * mouthHalfH * 0.7;

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "#00f0ff";
    ctx.fillStyle = "rgba(0, 240, 255, 0.32)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(
      tongueNormX * mouthHalfW * 0.28,
      mouthY + mouthHalfH * 0.72 - tongueLift * 0.45,
      mouthHalfW * 0.62,
      Math.max(scale * 0.04, mouthHalfH * 0.55),
      0,
      Math.PI,
      Math.PI * 2
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    requestAnimationFrame(drawHead);
  }

  requestAnimationFrame(drawHead);
})();
