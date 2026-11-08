import { EntityType } from '../domain/EntityType';
import { Schema } from '../domain/Schema';
import type { DiffOperationKind, SchemaDiff } from '../domain/SchemaDiff';
import { MigrationPlanner } from '../services/migration/MigrationPlanner';
import type { MigrationPlan } from '../services/migration/types';
import { folderProblem } from '../services/safePaths';
import { MigrationInProgressError } from '../services/migration/types';
import type { CommandContext } from './CommandContext';
import { identityProblem } from '../services/TypeIdentityCheck';

/** Operations that change no note, so no migration is needed for them. */
const NON_MIGRATING: ReadonlySet<DiffOperationKind> = new Set(['reorder', 'defaultChange']);
const MAX_REPORTED = 5;

function sameMetadata(a: EntityType, b: EntityType): boolean {
	return (
		a.name === b.name &&
		a.icon === b.icon &&
		a.folder === b.folder &&
		a.templatePath === b.templatePath &&
		a.basePath === b.basePath
	);
}

interface MigrateOutcome {
	readonly proceed: boolean;
	readonly recordId?: string;
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Edits an existing entity type: schema editor, diff, migration preview, migration run, and only then
 * save. A failed or declined migration leaves the stored schema untouched.
 */
export class EntityTypeEditing {
	constructor(private readonly context: CommandContext) {}

	async edit(type: EntityType): Promise<void> {
		const { dialogs, notifier, schemas } = this.context;
		let migrated: string | undefined;
		try {
			const edited = await dialogs.schemaEditor.edit(type);
			if (edited === undefined) return;
			if (edited.id !== type.id) {
				notifier.error('The id of an entity type cannot be changed');
				return;
			}
			if (edited.name !== type.name || edited.folder !== type.folder) {
				const problem = identityProblem(edited, schemas.list().filter((t) => t.id !== type.id));
				if (problem) {
					notifier.error(problem);
					return;
				}
			}
			const diff = type.schema.diff(edited.schema);
			if (diff.isEmpty()) {
				if (sameMetadata(type, edited)) {
					notifier.info('No changes to save');
					return;
				}
				await this.persist(this.withSchema(edited, type.schema.version, edited.schema));
				return;
			}
			const next = this.withSchema(edited, type.schema.version + 1, edited.schema);
			// Everything save would reject is checked before any note is rewritten.
			await this.context.schemaStore.validateForSave(next);
			if (diff.operations.some((op) => !NON_MIGRATING.has(op.kind))) {
				const outcome = await this.migrate(type, next, diff);
				if (!outcome.proceed) return;
				migrated = outcome.recordId;
			}
			await this.persist(next);
		} catch (error) {
			if (error instanceof MigrationInProgressError) {
				notifier.error('Another migration is already running. Try again when it has finished.');
			} else if (migrated !== undefined) {
				notifier.error(
					`Notes of ${type.name} were migrated (record ${migrated}) but the schema was not saved: ${describe(error)}. Run Undo last migration to restore the notes.`,
				);
			} else {
				notifier.error(`Could not update ${type.name}: ${describe(error)}`);
			}
		}
	}

	/** Asks for a name, opens the schema editor on a pre-filled type and saves the result. */
	async create(): Promise<void> {
		const { dialogs, schemas, notifier } = this.context;
		try {
			const entered = await dialogs.prompt.prompt('New entity type name', { placeholder: 'For example, Book' });
			if (entered === undefined) return;
			const name = entered.trim();
			const id = this.slug(name);
			if (id === '' || /[\\/]|\.\./.test(name) || folderProblem(name) !== null) {
				notifier.error('Enter a name of letters and digits, without slashes or dots');
				return;
			}
			const prefilled = new EntityType({ id: this.freeId(id), name, folder: name, schema: new Schema(1, []) });
			const problem = identityProblem(prefilled, schemas.list());
			if (problem) {
				notifier.error(problem);
				return;
			}
			const created = await dialogs.schemaEditor.edit(prefilled);
			if (created === undefined) return;
			// The id names the schema file and must stay as proposed; name and folder are re-validated.
			const recheck = created.id !== prefilled.id ? 'The id of a new entity type cannot be changed' : identityProblem(created, schemas.list());
			if (recheck) {
				notifier.error(recheck);
				return;
			}
			await this.persist(created);
		} catch (error) {
			notifier.error(`Could not create the entity type: ${describe(error)}`);
		}
	}

	private slug(name: string): string {
		return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
	}

	private freeId(base: string): string {
		let id = base;
		for (let n = 2; this.context.schemas.get(id); n++) id = `${base}-${n}`;
		return id;
	}

	private withSchema(source: EntityType, version: number, schema: Schema): EntityType {
		return new EntityType({
			id: source.id,
			name: source.name,
			icon: source.icon,
			folder: source.folder,
			templatePath: source.templatePath,
			basePath: source.basePath,
			schema: new Schema(version, schema.properties),
		});
	}

	private async persist(type: EntityType): Promise<void> {
		const { schemaStore, schemas, notifier } = this.context;
		await schemaStore.save(type);
		const previous = schemas.get(type.id);
		schemas.set(type);
		notifier.info(`Saved ${type.name}`);
		// A schema change already regenerates the base through the automation; this covers a new or changed base path alone.
		const schemaChanged = previous !== undefined && !previous.schema.diff(type.schema).isEmpty();
		if (type.effectiveBasePath !== undefined && type.effectiveBasePath !== previous?.effectiveBasePath && !schemaChanged) {
			await this.generateBase(type);
		}
	}

	/** Writes the base file without overwriting user edits; problems are reported, not thrown. */
	private async generateBase(type: EntityType): Promise<void> {
		const { baseGenerator, notifier } = this.context;
		try {
			const result = await baseGenerator.generate(type);
			if (result.status === 'sibling-written') notifier.info(`Base of ${type.name} has your edits; wrote ${result.path} instead`);
			else if (result.status === 'sibling-edited') notifier.error(`Base of ${type.name} and ${result.path} both have edits; nothing written`);
		} catch (error) {
			notifier.error(`Could not write the base of ${type.name}: ${describe(error)}`);
		}
	}

	/** Previews, confirms and runs the migration. `proceed` is true when the schema may be saved. */
	private async migrate(current: EntityType, next: EntityType, diff: SchemaDiff): Promise<MigrateOutcome> {
		const { settings, dialogs, migrationRunner, notifier } = this.context;
		const config = settings();
		const removes = diff.operations.some((op) => op.kind === 'remove');
		const configured = config.removedPropertyPolicy;
		// With 'ask' the preview shows the delete plan, so its counts include every value that could be lost.
		let policy: 'keep' | 'delete' = configured === 'keep' ? 'keep' : 'delete';
		let plan = await this.plan(current.id, diff, next, removes ? policy : undefined);

		const answer = await dialogs.migrationPreview.confirm(plan, diff);
		if (!answer.confirmed) return { proceed: false };
		if (removes && configured === 'ask') {
			const answered = answer.removedPolicy ?? 'keep';
			// Re-plan only when the answer differs from the previewed plan, so the applied plan matches the answer.
			if (answered !== policy) plan = await this.plan(current.id, diff, next, answered);
			policy = answered;
		}
		if (plan.notes.length === 0) return { proceed: true };

		const result = await migrationRunner.run(plan, {
			batchSize: config.migrationBatchSize,
			backup: config.backupBeforeMigration,
			schemaBefore: this.context.schemaStore.snapshot(current),
		});
		if (result.failed.length === 0) return { proceed: true, recordId: result.recordId };
		const shown = result.failed.slice(0, MAX_REPORTED).map((f) => `${f.path}: ${f.message}`);
		const more = result.failed.length > shown.length ? ` (and ${result.failed.length - shown.length} more)` : '';
		notifier.error(
			`Migration failed for ${result.failed.length} note${result.failed.length === 1 ? '' : 's'}: ${shown.join('; ')}${more}. The schema was not saved. Migration record ${result.recordId} for ${current.name}; run Undo last migration to restore the notes.`,
		);
		return { proceed: false };
	}

	private plan(typeId: string, diff: SchemaDiff, next: EntityType, policy?: 'keep' | 'delete'): Promise<MigrationPlan> {
		const { repository, frontmatter, propertyTypes } = this.context;
		return new MigrationPlanner(repository, frontmatter, propertyTypes).plan(typeId, diff, {
			removedPolicy: policy,
			properties: next.schema.properties,
		});
	}
}
