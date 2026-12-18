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

  // DOM Elements
  const canvas = document.getElementById("headCanvas");
  const ctx = canvas.getContext("2d");
  const pinkTromboneEl = document.getElementById("pinkTrombone");

  const statusDot = document.getElementById("engineStatusDot");
  const statusText = document.getElementById("engineStatusText");
  const errorBanner = document.getElementById("errorBanner");

  const hudPitch = document.getElementById("hudPitch");
  const hudVowel = document.getElementById("hudVowel");
  const hudLevel = document.getElementById("hudLevel");

  const backingInput = document.getElementById("backingInput");
  const backingPlayBtn = document.getElementById("backingPlayBtn");
  const backingStopBtn = document.getElementById("backingStopBtn");
  const trackNameEl = document.getElementById("trackName");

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
  let backingGain = null;
  let synthAnalyser = null;
  let mixDest = null;
  let isolatedSynthDest = null;

  let ptElementReady = false;
  let ptAudioReady = false;
  let isSinging = false;

  // Backing Track State
  let backingBuffer = null;
  let backingSource = null;
  let isBackingPlaying = false;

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

  // Analyser Buffers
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
    setStatus("error", "Synth Error");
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
    const midi = Math.round(69 + 12 * Math.log2(hz / 440));
    const note = NOTE_NAMES[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return `${note}${octave}`;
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
      backingGain = audioCtx.createGain();
      synthAnalyser = audioCtx.createAnalyser();
      synthAnalyser.fftSize = 1024;
      synthAnalyser.smoothingTimeConstant = 0.72;

      timeDomainData = new Uint8Array(synthAnalyser.fftSize);
      freqData = new Uint8Array(synthAnalyser.frequencyBinCount);

      mixDest = audioCtx.createMediaStreamDestination();
      isolatedSynthDest = audioCtx.createMediaStreamDestination();

      synthGain.gain.value = Number(synthVolume.value) / 100;
      backingGain.gain.value = Number(backingVolume.value) / 100;

      // Backing track -> speakers + mixed video recorder bus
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

  async function ensurePinkTromboneReady() {
    await ensureAudioGraph();
    if (ptAudioReady) return true;

    if (!pinkTromboneEl || typeof pinkTromboneEl.setAudioContext !== "function") {
      showError(
        "Pink Trombone AudioWorklet failed to load. Confirm that pink-trombone.min.js and pink-trombone-worklet-processor.min.js are both present inside www/."
      );
      return false;
    }

    try {
      clearError();
      setStatus("ready", "Loading Worklet...");

      // Wait briefly for the element's load event if not fired yet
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

      // Ensure initial synth parameters match UI
      applyPitch(Number(pitchSlider.value));
      applyVibrato(Number(vibratoSlider.value));
      applyTenseness(Number(tensenessSlider.value));
      applyVowel(currentVowelKey);

      ptAudioReady = true;
      setStatus("ready", "Synth Ready");
      return true;
    } catch (err) {
      console.error("Pink Trombone initialization error:", err);
      showError(
        `Could not initialize Pink Trombone AudioWorklet (${err.message || err}). Ensure pink-trombone.min.js and pink-trombone-worklet-processor.min.js are served from the same folder.`
      );
      return false;
    }
  }

  function applyPitch(hz) {
    currentPitchHz = hz;
    pitchVal.textContent = `${Math.round(hz)} Hz`;
    hudPitch.textContent = `${Math.round(hz)} Hz (${hzToNote(hz)})`;
    if (ptAudioReady && pinkTromboneEl.frequency) {
      pinkTromboneEl.frequency.setTargetAtTime(hz, audioCtx.currentTime, 0.02);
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
    if (!ok) return;
    if (!isSinging) {
      pinkTromboneEl.start();
      if (pinkTromboneEl.intensity) {
        pinkTromboneEl.intensity.setTargetAtTime(1.0, audioCtx.currentTime, 0.04);
      }
      isSinging = true;
      singToggleBtn.textContent = "Mute Synth";
      singToggleBtn.classList.add("playing");
      setStatus("active", "Singing");
    }
  }

  function stopSinging() {
    if (isSinging && ptAudioReady) {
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
    if (ptAudioReady) setStatus("ready", "Synth Ready");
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
    const ok = await ensurePinkTromboneReady();
    if (!ok) return;
    await startSinging();

    const melodyRatios = [1, 1.122, 1.26, 1.189, 1.498, 1.26, 1.122, 1];
    const baseHz = Number(pitchSlider.value);
    seqStep = 0;

    const runStep = () => {
      const tokens = parseLyricTokens();
      const vowelKey = tokens[seqStep % tokens.length];
      const ratio = melodyRatios[seqStep % melodyRatios.length];
      const nextHz = Math.min(660, Math.max(85, baseHz * ratio));
      applyVowel(vowelKey);
      applyPitch(nextHz);
      pitchSlider.value = Math.round(nextHz);
      seqStep += 1;
    };

    const beatMs = Math.max(220, Math.round(60000 / Number(tempoSlider.value)));
    runStep();
    seqInterval = setInterval(runStep, beatMs);
    seqToggleBtn.textContent = "Stop Sequence";
  }

  // Backing Track Import & Playback
  backingInput.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      await ensureAudioGraph();
      trackNameEl.textContent = `Loading ${file.name}...`;
      const arrayBuf = await file.arrayBuffer();
      backingBuffer = await audioCtx.decodeAudioData(arrayBuf);
      trackNameEl.textContent = `${file.name} (${backingBuffer.duration.toFixed(1)}s)`;
      backingPlayBtn.disabled = false;
      backingStopBtn.disabled = false;
      clearError();
    } catch (err) {
      console.error("Backing track decode failed:", err);
      trackNameEl.textContent = "Load failed";
      showError(`Could not decode audio file "${file.name}". Please try a standard .wav or .mp3 file.`);
    }
  });

  async function playBackingTrack() {
    if (!backingBuffer) return;
    await ensureAudioGraph();
    stopBackingTrack();

    backingSource = audioCtx.createBufferSource();
    backingSource.buffer = backingBuffer;
    backingSource.loop = true;
    backingSource.connect(backingGain);
    backingSource.start(0);
    isBackingPlaying = true;
    backingPlayBtn.textContent = "Playing";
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
    isBackingPlaying = false;
    backingPlayBtn.textContent = "Play Track";
  }

  // Mixer Listeners
  backingVolume.addEventListener("input", () => {
    const val = Number(backingVolume.value);
    backingVolumeVal.textContent = `${val}%`;
    if (backingGain && audioCtx) {
      backingGain.gain.setTargetAtTime(val / 100, audioCtx.currentTime, 0.02);
    }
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

  backingPlayBtn.addEventListener("click", playBackingTrack);
  backingStopBtn.addEventListener("click", stopBackingTrack);
  seqToggleBtn.addEventListener("click", toggleSequence);

  stopAllBtn.addEventListener("click", () => {
    stopSequence();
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

  // Recording Helpers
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
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.48;
    const scale = Math.min(w, h) * 0.38;

    // Live loudness from AnalyserNode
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
    const pitchNorm = Math.max(0, Math.min(1, (currentPitchHz - 85) / (660 - 85)));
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

      // Pupil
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
    const tongueNormX = ((currentTongueIndex - 12) / (29 - 12)) * 2 - 1; // -1..1
    const tongueLift = ((4.0 - currentTongueDiam) / 2.0) * mouthHalfH * 0.7;

    ctx.save();
    ctx.clip(); // keep tongue inside mouth aperture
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
