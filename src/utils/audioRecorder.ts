// Cross-browser 16kHz Mono PCM WAV Recorder + MediaRecorder fallback
// Produces lightweight (~32KB/sec) standard audio/wav files universally supported by Gemini Audio models across Android Chrome, iOS Safari, and Desktop browsers.

export interface RecordedAudioResult {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  peakLevel: number;
}

function downsampleBuffer(buffer: Float32Array, inputSampleRate: number, outputSampleRate: number): Float32Array {
  if (outputSampleRate >= inputSampleRate) {
    return buffer;
  }
  const sampleRateRatio = inputSampleRate / outputSampleRate;
  const newLength = Math.round(buffer.length / sampleRateRatio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * sampleRateRatio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWavFromFloat32(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, 1, true); // Mono = 1 channel
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate = sampleRate * 2 bytes
  view.setUint16(32, 2, true); // block align = 2 bytes
  view.setUint16(34, 16, true); // bits per sample = 16
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export class UniversalVoiceRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private mediaChunks: Blob[] = [];
  private pcmChunks: Float32Array[] = [];
  private totalPcmSamples = 0;
  private inputSampleRate = 44100;
  private peakLevel = 0;
  private startedAt = 0;
  private muteGainNode: GainNode | null = null;
  private isStopped = false;
  private mode: 'wav' | 'media_recorder' = 'wav';
  private onLevel?: (level: number) => void;

  async start(onLevel?: (level: number) => void): Promise<void> {
    this.isStopped = false;
    this.onLevel = onLevel;
    this.pcmChunks = [];
    this.mediaChunks = [];
    this.totalPcmSamples = 0;
    this.peakLevel = 0;
    this.startedAt = Date.now();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('MIC_UNSUPPORTED');
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    // Always attach parallel MediaRecorder when supported so if ScriptProcessorNode outputs flat zeros on mobile, we never lose audio.
    if (typeof MediaRecorder !== 'undefined') {
      try {
        const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
        const supported = candidates.find((c) => MediaRecorder.isTypeSupported(c));
        this.mediaRecorder = supported
          ? new MediaRecorder(this.stream, { mimeType: supported })
          : new MediaRecorder(this.stream);
        this.mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            this.mediaChunks.push(ev.data);
          }
        };
        this.mediaRecorder.start(250);
      } catch {
        this.mediaRecorder = null;
      }
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (AudioCtx) {
      try {
        this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume();
        }
        this.inputSampleRate = this.audioCtx.sampleRate || 44100;
        this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream);
        this.processorNode = this.audioCtx.createScriptProcessor(4096, 1, 1);

        this.processorNode.onaudioprocess = (event) => {
          const input = event.inputBuffer.getChannelData(0);
          const copy = new Float32Array(input.length);
          let sumSq = 0;
          for (let i = 0; i < input.length; i++) {
            const v = input[i];
            copy[i] = v;
            sumSq += v * v;
            const abs = Math.abs(v);
            if (abs > this.peakLevel) this.peakLevel = abs;
          }
          this.pcmChunks.push(copy);
          this.totalPcmSamples += copy.length;
          const rms = Math.sqrt(sumSq / input.length);
          const normalizedLevel = Math.min(1, rms * 6.5);
          this.onLevel?.(normalizedLevel);
        };

        this.muteGainNode = this.audioCtx.createGain();
        this.muteGainNode.gain.value = 0;
        this.sourceNode.connect(this.processorNode);
        this.processorNode.connect(this.muteGainNode);
        this.muteGainNode.connect(this.audioCtx.destination);
        this.mode = 'wav';
        return;
      } catch {
        this.cleanupAudioNodes();
      }
    }

    this.mode = 'media_recorder';
    if (!this.mediaRecorder) {
      throw new Error('MIC_UNSUPPORTED');
    }
  }

  async stop(): Promise<RecordedAudioResult> {
    if (this.isStopped) {
      return {
        blob: new Blob([], { type: 'audio/wav' }),
        mimeType: 'audio/wav',
        durationMs: 0,
        peakLevel: 0,
      };
    }
    this.isStopped = true;
    const durationMs = Math.max(0, Date.now() - this.startedAt);

    // Finalize parallel MediaRecorder cleanly first
    const recorder = this.mediaRecorder;
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
    }
    this.mediaRecorder = null;

    if (this.mode === 'wav') {
      this.cleanupAudioNodes();
      this.stopStream();

      const merged = new Float32Array(this.totalPcmSamples);
      let offset = 0;
      for (const chunk of this.pcmChunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      this.pcmChunks = [];

      // If ScriptProcessor captured real signal (or no MediaRecorder fallback exists), return clean 16kHz WAV
      if (this.peakLevel >= 0.0008 || this.mediaChunks.length === 0) {
        this.mediaChunks = [];
        const downsampled = downsampleBuffer(merged, this.inputSampleRate, 16000);
        const wavBlob = encodeWavFromFloat32(downsampled, 16000);
        return {
          blob: wavBlob,
          mimeType: 'audio/wav',
          durationMs,
          peakLevel: this.peakLevel,
        };
      }
    } else {
      this.cleanupAudioNodes();
      this.stopStream();
    }

    const rawMime = (recorder?.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const blob = new Blob(this.mediaChunks, { type: rawMime });
    this.mediaChunks = [];
    this.pcmChunks = [];
    return {
      blob,
      mimeType: rawMime,
      durationMs,
      peakLevel: Math.max(0.2, this.peakLevel),
    };
  }

  cancel(): void {
    this.cleanupAudioNodes();
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.stopStream();
    this.pcmChunks = [];
    this.mediaChunks = [];
  }

  private cleanupAudioNodes(): void {
    try {
      this.processorNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.muteGainNode?.disconnect();
    } catch {
      // ignore
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // ignore
      }
    }
    this.processorNode = null;
    this.sourceNode = null;
    this.muteGainNode = null;
    this.audioCtx = null;
  }

  private stopStream(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode audio payload'));
    reader.readAsDataURL(blob);
  });
}
