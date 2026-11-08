/** Files in dot-folders, which Obsidian does not index. Paths are vault-relative. */
export interface HiddenFileStore {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	write(path: string, content: string): Promise<void>;
	remove(path: string): Promise<void>;
	/** Removes a folder and everything in it. A missing folder is not an error. */
	removeFolder(path: string): Promise<void>;
	/** File paths directly inside `folder`. */
	list(folder: string): Promise<string[]>;
}
