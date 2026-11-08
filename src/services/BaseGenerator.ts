import type { EntityType } from '../domain/EntityType';
import type { FileReader } from '../ports/FileReader';
import type { FileWriter } from '../ports/FileWriter';
import type { HiddenFileStore } from '../ports/HiddenFileStore';
import { BaseContentBuilder } from './bases/BaseContentBuilder';
import { BaseHashStore } from './bases/BaseHashStore';
import { contentHash } from './bases/fnv1a';
import { filePathProblem } from './safePaths';

export type BaseGenerationStatus = 'created' | 'updated' | 'unchanged' | 'sibling-written' | 'sibling-edited';

export interface BaseGenerationResult {
	readonly status: BaseGenerationStatus;
	/** The file that now holds the generated content. */
	readonly path: string;
	/** For `sibling-edited` nothing was written and `path` is the edited sibling. False when the hash record was corrupt or newer and therefore left untouched. */
	readonly hashRecorded: boolean;
}

/** Writes the `.base` file of an entity type, never overwriting edits the user made. */
export class BaseGenerator {
	private readonly builder: BaseContentBuilder;
	private readonly hashes: BaseHashStore;

	constructor(
		private readonly reader: FileReader,
		private readonly writer: FileWriter,
		hiddenFiles: HiddenFileStore,
		entityTypeKey = 'entityType',
	) {
		this.builder = new BaseContentBuilder(entityTypeKey);
		this.hashes = new BaseHashStore(hiddenFiles);
	}

	/** Content only, without touching any file. */
	render(type: EntityType): string {
		return this.builder.build(type);
	}

	async generate(type: EntityType): Promise<BaseGenerationResult> {
		const path = type.effectiveBasePath;
		if (path === undefined) throw new Error(`Entity type "${type.id}" has no usable base path`);
		const problem = filePathProblem(path);
		if (problem) throw new Error(`basePath ${problem}`);

		const content = this.builder.build(type);
		if (!(await this.reader.exists(path))) {
			await this.writer.create(path, content);
			return { status: 'created', path, hashRecorded: await this.hashes.set(path, contentHash(content)) };
		}

		const current = await this.reader.read(path);
		if (current === content) {
			const hash = contentHash(content);
			const hashRecorded = (await this.hashes.get(path)) === hash || (await this.hashes.set(path, hash));
			return { status: 'unchanged', path, hashRecorded };
		}
		const stored = await this.hashes.get(path);
		if (stored === undefined || contentHash(current) !== stored) return this.writeSibling(path, content);
		await this.writer.write(path, content);
		return { status: 'updated', path, hashRecorded: await this.hashes.set(path, contentHash(content)) };
	}

	private async writeSibling(path: string, content: string): Promise<BaseGenerationResult> {
		const sibling = siblingPath(path);
		const hash = contentHash(content);
		if (await this.reader.exists(sibling)) {
			const current = await this.reader.read(sibling);
			if (current !== content) {
				const stored = await this.hashes.get(sibling);
				if (stored === undefined || contentHash(current) !== stored) {
					return { status: 'sibling-edited', path: sibling, hashRecorded: false };
				}
				await this.writer.write(sibling, content);
			}
		} else {
			await this.writer.create(sibling, content);
		}
		return { status: 'sibling-written', path: sibling, hashRecorded: await this.hashes.set(sibling, hash) };
	}
}

/** `Library/Books.base` becomes `Library/Books.generated.base`. */
export function siblingPath(path: string): string {
	return path.endsWith('.base') ? `${path.slice(0, -'.base'.length)}.generated.base` : `${path}.generated.base`;
}
