/**
 * Lets bulk writers hide their own edits from the plugin's file-change listeners,
 * so a migration does not trigger itself through "modify" events.
 */
export interface ChangeSuppressor {
	/** Runs `work` while the plugin's own change listeners ignore vault modifications. */
	suppress<T>(work: () => Promise<T>): Promise<T>;
}
