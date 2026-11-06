/** Creates, changes and moves files in the vault. */
export interface FileWriter {
	/** Creates the file, and any missing parent folders. Rejects if the file exists. */
	create(path: string, content: string): Promise<void>;
	write(path: string, content: string): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	ensureFolder(path: string): Promise<void>;
}
