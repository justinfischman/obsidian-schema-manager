/** Read-only access to notes and folders in the vault. */
export interface FileReader {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	/** Paths of markdown notes under `folder`, at any depth. */
	listNotes(folder: string): Promise<string[]>;
}
