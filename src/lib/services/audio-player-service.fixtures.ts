/** What the specs sharing the `audioPlayerService` singleton need to empty its track list. */
import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';

/** The current track last: removing it while others remain hands it on to one of them. */
export function clearTracks(): void {
	const current = audioPlayerService.trackId;
	for (const { id } of audioPlayerService.tracks) {
		if (id !== current) audioPlayerService.removeTrack(id);
	}
	if (current !== null) audioPlayerService.removeTrack(current);
}
