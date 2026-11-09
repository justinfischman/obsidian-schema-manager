/** The cursor of the editor that is active right now. */
export interface EditorTarget {
	/** Inserts text at the cursor; returns false when there is no active editor. */
	insertAtCursor(text: string): boolean;
}

/** Where a finished line can be written: at the cursor, or at the end of an existing note. */
export interface LineInserter extends EditorTarget {
	/**
	 * Inserts the text as a line of its own after the cursor or selection, starting a new line first
	 * when the cursor is not at the start of an empty line. Returns false when there is no active editor.
	 */
	insertLineAtCursor(text: string): boolean;
	/**
	 * Appends the text as a final line of the note. Never creates the note or its folder;
	 * rejects with a clear error when the note does not exist.
	 */
	appendToNote(path: string, text: string): Promise<void>;
}
