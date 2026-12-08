import { TrackAnalysis } from './analysis/TrackAnalysis.js';

const DECODE_RATE = 48000;

export default class AudioManager {
    constructor() {
        this.audioContext = null;
        this.audioElement = null;
        this.sourceNode = null;
        this.analyser = null;
        this.streamDestination = null;

        this.isPlaying = false;
        this.isLoaded = false;
        
        // Frequency data arrays
        this.dataArray = null;
        this.bufferLength = 0;

        // Current track info
        this.trackName = "No track loaded";
        this.file = null; // kept so the offline exporter can decode the full track
        this.duration = 0;
        this.currentTime = 0;

        // Callbacks
        this.onPlay = null;
        this.onPause = null;
        this.onTimeUpdate = null;
        this.onLoaded = null;
        this.onEnded = null;
        // Smoothed frequency data
        this.smoothedBass = 0;
        this.smoothedMid = 0;
        this.smoothedHigh = 0;
        this.smoothedAvg = 0;
        this.smoothingFactor = 0.85; // 0 = no smoothing, 0.99 = heavily smoothed

        // Dedicated analyser for beat detection — the main analyser's
        // smoothingTimeConstant flattens kick transients too much to detect
        this.beatAnalyser = null;
        this.beatData = null;

        // Adaptive beat detection state (kick detection on raw bass energy)
        this.beat = {
            history: [],     // {t, e} raw bass samples over the last ~1s
            lastBeatTime: 0,
            intervals: [],   // recent inter-beat intervals (ms) for BPM
            bpm: 0,
            strength: 0,     // instant/average energy ratio at the last beat
            isBeat: false,   // true only on the frame a beat was detected
        };
        this.beatCallbacks = []; // push (strength, bpm) => {} to subscribe (fires on kicks)
        this.gridBeatCallbacks = []; // push () => {} to subscribe (fires on every beat of the tempo grid)

        // Whole-track analysis, done once in a worker when a track loads.
        // While it's ready, every reading below comes from it, looked up by
        // playback time; until then (or if it fails) the live analysers are
        // used instead.
        this.analysis = null;
        this.analysisStatus = 'none'; // 'none' | 'running' | 'ready' | 'failed'
        this.onAnalysis = null; // (status, analysis) => {}
        this.analysisJob = 0;
        this.analysisPromise = null;
        this.analysisWorker = null;
        this.lastAnalysisTime = null; // track time of the previous reading
        this.frame = { bass: 0, mid: 0, high: 0, avg: 0, kick: 0, snare: 0, hat: 0, bands: null, time: 0 };

        // The media element's clock, and when it last moved (see playhead())
        this.clockTime = 0;
        this.clockSeenAt = 0;
    }

    // The track plays as a plain media element, which every browser handles
    // without fuss. It is only sent through Web Audio (see route()) when
    // something needs the samples as they play: recording, or the live
    // analysers when the whole-track analysis failed.
    init() {
        if (this.audioElement) return;

        // iOS mutes Web Audio when the ring/silent switch is on unless the
        // page declares itself a media-playback session (Safari 16.4+)
        if (navigator.audioSession) {
            navigator.audioSession.type = 'playback';
        }

        this.createElement();
    }

    createElement() {
        // Create audio element
        this.audioElement = new Audio();
        this.audioElement.crossOrigin = "anonymous";
        
        // Hook up audio element events
        this.audioElement.addEventListener('play', () => {
            this.isPlaying = true;
            this.wakeOutput();
            if (this.onPlay) this.onPlay();
        });

        this.audioElement.addEventListener('pause', () => {
            this.isPlaying = false;
            if (this.onPause) this.onPause();
        });

        this.audioElement.addEventListener('timeupdate', () => {
            this.currentTime = this.audioElement.currentTime;
            if (this.onTimeUpdate) this.onTimeUpdate(this.currentTime, this.duration);
        });

        this.audioElement.addEventListener('loadedmetadata', () => {
            this.duration = this.audioElement.duration;
            this.isLoaded = true;
            if (this.onLoaded) this.onLoaded();
        });

        this.audioElement.addEventListener('ended', () => {
            this.isPlaying = false;
            if (this.onEnded) this.onEnded();
        });
    }

    // Send the track through Web Audio from now on. Can't be undone for this
    // element, so it's left until something needs it.
    route() {
        if (this.audioContext) return;

        // Create context
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // Create analyser
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 256; // 128 frequency bins
        // We can also let the analyser do some native smoothing
        this.analyser.smoothingTimeConstant = 0.7; 
        
        this.bufferLength = this.analyser.frequencyBinCount;
        this.dataArray = new Uint8Array(this.bufferLength);

        // Fast-attack analyser for onset/beat detection. The default byte
        // range tops out at -30dB, which saturates on loud masters and erases
        // kick transients — widen it to keep headroom up to 0dBFS.
        this.beatAnalyser = this.audioContext.createAnalyser();
        this.beatAnalyser.fftSize = 256;
        this.beatAnalyser.smoothingTimeConstant = 0.15;
        this.beatAnalyser.minDecibels = -70;
        this.beatAnalyser.maxDecibels = 0;
        this.beatData = new Uint8Array(this.beatAnalyser.frequencyBinCount);

        // Create stream destination for recording
        this.streamDestination = this.audioContext.createMediaStreamDestination();

        // Connect nodes
        this.sourceNode = this.audioContext.createMediaElementSource(this.audioElement);

        // Source -> Analyser
        this.sourceNode.connect(this.analyser);

        // Source -> Beat Analyser (analysis only, not routed to output)
        this.sourceNode.connect(this.beatAnalyser);
        
        // Analyser -> Output (Speakers)
        this.analyser.connect(this.audioContext.destination);
        
        // Analyser -> Stream Destination (For Recording)
        this.analyser.connect(this.streamDestination);

        // If the output stops while the track is playing, start it again
        this.audioContext.addEventListener('statechange', () => {
            if (this.isPlaying) this.wakeOutput();
        });
        this.wakeOutput();
    }

    loadFromFile(file) {
        this.init();
        
        if (this.audioElement.src) {
            URL.revokeObjectURL(this.audioElement.src);
        }

        const url = URL.createObjectURL(file);
        this.audioElement.src = url;
        this.trackName = file.name;
        this.file = file;
        this.audioElement.load();
        this.analyseFile(file);
    }

    // Decode the track and analyse all of it in a worker. Resolves with the
    // TrackAnalysis, or null if it failed or another track was loaded first.
    analyseFile(file) {
        const job = ++this.analysisJob;
        this.analysisWorker?.terminate();
        this.analysisWorker = null;
        this.analysis = null;
        this.beat.bpm = 0;
        this.setAnalysisStatus('running');

        this.analysisPromise = this.runAnalysis(file, job).then(
            (data) => {
                if (job !== this.analysisJob) return null;
                this.analysis = new TrackAnalysis(data);
                this.lastAnalysisTime = null;
                this.beat.bpm = this.analysis.bpm;
                this.setAnalysisStatus('ready');
                return this.analysis;
            },
            (e) => {
                if (job !== this.analysisJob) return null;
                console.warn('Track analysis failed; using live analysis instead:', e);
                this.route();
                this.setAnalysisStatus('failed');
                return null;
            }
        );
        return this.analysisPromise;
    }

    async runAnalysis(file, job) {
        const buffer = await this.decode(file);
        if (job !== this.analysisJob) return null;

        // Copies, handed over to the worker rather than shared with it
        const channels = [];
        for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c).slice());

        return new Promise((resolve, reject) => {
            const worker = new Worker(/* webpackChunkName: "analysis-worker" */ new URL('./analysis/analysis.worker.js', import.meta.url));
            this.analysisWorker = worker;
            const finish = (settle, value) => {
                worker.terminate();
                if (this.analysisWorker === worker) this.analysisWorker = null;
                settle(value);
            };
            worker.onmessage = (event) => {
                if (event.data.error) finish(reject, new Error(event.data.error));
                else finish(resolve, event.data.result);
            };
            worker.onerror = (event) => finish(reject, new Error(event.message || 'Analysis worker failed'));
            worker.postMessage({ channels, sampleRate: buffer.sampleRate }, channels.map((c) => c.buffer));
        });
    }

    // Decoded on a context of its own, which never plays anything
    async decode(file) {
        const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        return new Offline(1, 1, DECODE_RATE).decodeAudioData(await file.arrayBuffer());
    }

    setAnalysisStatus(status) {
        this.analysisStatus = status;
        if (this.onAnalysis) this.onAnalysis(status, this.analysis);
    }

    // Resolves once the current track's analysis has finished (null if it failed)
    analysisReady() {
        return this.analysisPromise ?? Promise.resolve(null);
    }

    // Once routed, the element plays through the audio context, so a context
    // that isn't running means a moving playhead and no sound. Browsers start it
    // suspended until the user acts, and Safari also parks it as
    // 'interrupted'.
    wakeOutput() {
        const state = this.audioContext?.state;
        if (!state || state === 'running' || state === 'closed') return;
        this.audioContext.resume().catch((e) => console.warn('Could not start audio output:', e));
    }

    play() {
        if (!this.isLoaded) return;
        // Here as well as on the element's play event: this is still inside
        // the click, which is when Safari allows it
        this.wakeOutput();
        this.audioElement.play();
    }

    pause() {
        if (!this.isLoaded) return;
        this.audioElement.pause();
    }

    togglePlay() {
        if (this.isPlaying) {
            this.pause();
        } else {
            this.play();
        }
    }

    seek(timeSeconds) {
        if (!this.isLoaded) return;
        this.audioElement.currentTime = timeSeconds;
    }

    // Playback position in seconds. Some browsers only move the media
    // element's clock every few tens of milliseconds; between those steps
    // this carries on from the last one so readings don't stutter.
    playhead() {
        const time = this.audioElement.currentTime;
        const seenAt = performance.now();
        if (time !== this.clockTime) {
            this.clockTime = time;
            this.clockSeenAt = seenAt;
        }
        return time + Math.min(0.25, (seenAt - this.clockSeenAt) / 1000);
    }

    update(now = Date.now()) {
        if (!this.isPlaying) return;

        if (this.analysis) {
            this.updateAt(this.playhead(), now);
            return;
        }
        if (!this.analyser) return;

        // Get frequency data
        this.analyser.getByteFrequencyData(this.dataArray);
        if (this.beatAnalyser) this.beatAnalyser.getByteFrequencyData(this.beatData);

        this._processSpectrum(now);
    }

    // Read the analysis at `timeSeconds` of the track. Used by update() with
    // the playback position and by the offline exporter with a simulated one.
    // Hits and beats passed since the previous call fire their callbacks.
    updateAt(timeSeconds, now) {
        const analysis = this.analysis;
        if (!analysis) return;

        const frame = analysis.sample(timeSeconds, this.frame);
        this.smoothedBass = frame.bass;
        this.smoothedMid = frame.mid;
        this.smoothedHigh = frame.high;
        this.smoothedAvg = frame.avg;

        const beat = this.beat;
        beat.isBeat = false;
        beat.bpm = analysis.bpm;

        // After a seek (or on the first reading) there is no "since last time"
        const last = this.lastAnalysisTime;
        if (last === null || Math.abs(timeSeconds - last) > 0.5) {
            this.lastAnalysisTime = timeSeconds;
            return;
        }
        if (timeSeconds <= last) return;
        this.lastAnalysisTime = timeSeconds;

        const kick = analysis.strongestBetween(analysis.kickTimes, analysis.kickStrengths, last, timeSeconds);
        if (kick >= 0) {
            beat.isBeat = true;
            beat.strength = 1 + kick; // 1..2, a typical kick ~1.5
            beat.lastBeatTime = now;
            this.beatCallbacks.forEach(cb => cb(beat.strength, beat.bpm));
        }

        // Without a steady tempo there's no grid; count kicks as beats instead
        const gridBeats = analysis.beatTimes.length
            ? analysis.countBetween(analysis.beatTimes, last, timeSeconds)
            : (kick >= 0 ? 1 : 0);
        for (let i = 0; i < gridBeats; i++) this.gridBeatCallbacks.forEach(cb => cb());
    }

    _processSpectrum(now) {
        // Calculate raw values
        const rawBass = this._calculateRawEnergy(0, 5);
        const rawMid = this._calculateRawEnergy(5, 40);
        const rawHigh = this._calculateRawEnergy(40, this.bufferLength);
        const rawAvg = this._calculateRawEnergy(0, this.bufferLength);

        // Apply low-pass filter (interpolation) for smooth, organic movement
        this.smoothedBass = (this.smoothedBass * this.smoothingFactor) + (rawBass * (1 - this.smoothingFactor));
        this.smoothedMid = (this.smoothedMid * this.smoothingFactor) + (rawMid * (1 - this.smoothingFactor));
        this.smoothedHigh = (this.smoothedHigh * this.smoothingFactor) + (rawHigh * (1 - this.smoothingFactor));
        this.smoothedAvg = (this.smoothedAvg * this.smoothingFactor) + (rawAvg * (1 - this.smoothingFactor));

        // Beat detection reads the fast-attack analyser (bins 0-5 = lows)
        if (this.beatData) {
            let sum = 0;
            for (let i = 0; i < 5; i++) sum += this.beatData[i];
            this._detectBeat(sum / (5 * 255), now);
        }
    }

    // kick / snare / hat / bands / time / analysis come from the track analysis
    // and read 0 / null while only the live analysers are available. Looks
    // that draw the sound read the spectrum and waveform from `analysis` at
    // `time` (see TrackAnalysis).
    getAudioData() {
        const fromAnalysis = this.analysis ? this.frame : null;
        return {
            bass: this.smoothedBass,
            mid: this.smoothedMid,
            high: this.smoothedHigh,
            avg: this.smoothedAvg,
            kick: fromAnalysis ? fromAnalysis.kick : 0,
            snare: fromAnalysis ? fromAnalysis.snare : 0,
            hat: fromAnalysis ? fromAnalysis.hat : 0,
            bands: fromAnalysis ? fromAnalysis.bands : null,
            time: fromAnalysis ? fromAnalysis.time : 0,
            analysis: this.analysis
        };
    }

    // The track as it stands at the playhead while paused, so looks that draw
    // the sound hold their picture instead of going blank. Null while playing
    // (use update() + getAudioData()) or when there's nothing analysed.
    stillData() {
        if (this.isPlaying || !this.analysis || !this.isLoaded) return null;
        this.analysis.sample(this.audioElement.currentTime, this.frame);
        return this.getAudioData();
    }

    // Clear smoothing and beat history. The exporter runs on a simulated
    // clock, so state from one clock must not leak into the other.
    resetAnalysis() {
        this.smoothedBass = this.smoothedMid = this.smoothedHigh = this.smoothedAvg = 0;
        this.beat.history = [];
        this.beat.intervals = [];
        this.beat.lastBeatTime = 0;
        this.beat.isBeat = false;
        this.lastAnalysisTime = null;
    }

    // Full decoded track for the offline exporter
    async decodeFile() {
        if (!this.file) throw new Error('No track loaded');
        return this.decode(this.file);
    }

    // Adaptive kick detection: a beat is an instant bass spike well above the
    // rolling local average, so it tracks the mix's own level instead of a
    // fixed absolute threshold. Variance tightens the ratio on steady material.
    _detectBeat(rawBass, now) {
        const beat = this.beat;
        beat.isBeat = false;

        const history = beat.history;
        history.push({ t: now, e: rawBass });
        while (history.length && now - history[0].t > 1000) history.shift();
        if (history.length < 20) return;

        let avg = 0;
        for (const s of history) avg += s.e;
        avg /= history.length;

        let variance = 0;
        for (const s of history) variance += (s.e - avg) * (s.e - avg);
        variance /= history.length;

        // A beat is a statistical outlier: clearly above the local mean by
        // 1.5 standard deviations. The ratio floor guards against firing on
        // tiny wiggles when the material is very steady (low variance).
        const threshold = Math.max(avg + 1.5 * Math.sqrt(variance), avg * 1.15);
        const refractoryMs = 250; // caps detection at ~240 BPM

        if (rawBass > 0.05 && rawBass > threshold && now - beat.lastBeatTime > refractoryMs) {
            const interval = now - beat.lastBeatTime;
            beat.lastBeatTime = now;
            beat.isBeat = true;
            beat.strength = avg > 0 ? rawBass / avg : 1;

            // BPM from the median of recent inter-beat intervals
            if (interval < 2000) {
                beat.intervals.push(interval);
                if (beat.intervals.length > 8) beat.intervals.shift();
                const sorted = [...beat.intervals].sort((a, b) => a - b);
                beat.bpm = Math.round(60000 / sorted[Math.floor(sorted.length / 2)]);
            }

            this.beatCallbacks.forEach(cb => cb(beat.strength, beat.bpm));
            this.gridBeatCallbacks.forEach(cb => cb());
        }
    }

    _calculateRawEnergy(startBin, endBin) {
        if (!this.dataArray) return 0;
        let sum = 0;
        const count = endBin - startBin;
        for (let i = startBin; i < endBin; i++) {
            sum += this.dataArray[i];
        }
        return sum / (count * 255); // Normalized 0-1
    }

    getBassEnergy() {
        return this.smoothedBass;
    }

    getMidEnergy() {
        return this.smoothedMid;
    }

    getHighEnergy() {
        return this.smoothedHigh;
    }

    getAverageEnergy() {
        return this.smoothedAvg;
    }

    // The playing track as a stream, for recording
    getStream() {
        if (!this.audioElement) return null;
        this.route();
        return this.streamDestination.stream;
    }
}
