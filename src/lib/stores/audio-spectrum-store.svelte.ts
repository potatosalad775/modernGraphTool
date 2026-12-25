class AudioSpectrumStore {
	/** Whether the user wants the spectrum overlay visible */
	isEnabled = $state(false);
	/** Set by `audio-player-service`, read by `GraphContainer`, which hands it to the overlay. */
	analyserNode = $state<AnalyserNode | null>(null);
}

export const audioSpectrumStore = new AudioSpectrumStore();
