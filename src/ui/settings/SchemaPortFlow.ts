import type { Notifier } from '../../ports/Notifier';
import { SchemaImportError, type ImportPlan, type ImportResult, type SchemaPorter } from '../../services/SchemaPorter';
import type { TextAreaDialog } from '../contracts';

export interface SchemaPortDeps {
	readonly porter: Pick<SchemaPorter, 'exportAll' | 'prepare' | 'apply'>;
	readonly entityTypeCount: () => number;
	readonly logTypeCount: () => number;
	readonly copy: (text: string) => Promise<void>;
	readonly textArea: TextAreaDialog;
	readonly confirm: (message: string) => Promise<boolean>;
	readonly notifier: Notifier;
	/** Runs the work unless another schema edit is open. */
	readonly exclusive: (work: () => Promise<void>) => Promise<boolean>;
}

/** What the import and export section can trigger. */
export interface SchemaPortActions {
	exportToClipboard(): Promise<void>;
	importFromDialog(): Promise<void>;
}

export const NO_MIGRATION_NOTE =
	'Importing does not migrate notes. Existing notes keep their current properties until you edit and save the type.';

function describeError(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function summary(plan: ImportPlan): string {
	const names = (action: string): string[] => plan.entries.filter((e) => e.action === action).map((e) => e.type.name);
	const parts: string[] = [];
	const added = names('add');
	const replaced = names('replace');
	const unchanged = names('unchanged');
	if (added.length > 0) parts.push(`Add ${added.length}: ${added.join(', ')}.`);
	if (replaced.length > 0) parts.push(`Overwrite ${replaced.length}: ${replaced.join(', ')}.`);
	if (unchanged.length > 0) parts.push(`${unchanged.length} already match.`);
	const logTypes = plan.logTypeEntries.filter((e) => e.action !== 'unchanged').map((e) => e.type.name);
	if (logTypes.length > 0) parts.push(`Write ${logTypes.length} log types: ${logTypes.join(', ')}.`);
	return parts.join(' ');
}

function describeResult(result: ImportResult): string {
	const base = `Imported ${result.added} new and ${result.replaced} overwritten entity types (${result.unchanged} unchanged).`;
	if (result.logTypes === undefined) return base;
	return `${base} Log types: ${result.logTypes.added} new, ${result.logTypes.replaced} overwritten, ${result.logTypes.unchanged} unchanged.`;
}

/** Export to the clipboard and import from pasted text, with a confirmation before anything is written. */
export class SchemaPortFlow implements SchemaPortActions {
	constructor(private readonly deps: SchemaPortDeps) {}

	async exportToClipboard(): Promise<void> {
		const { notifier } = this.deps;
		if (this.deps.entityTypeCount() + this.deps.logTypeCount() === 0) {
			notifier.info('No entity types or log types to export');
			return;
		}
		try {
			await this.deps.copy(this.deps.porter.exportAll());
			notifier.info('Entity types and log types copied to the clipboard');
		} catch (error) {
			notifier.error(`Could not copy the export: ${describeError(error)}`);
		}
	}

	async importFromDialog(): Promise<void> {
		await this.deps.exclusive(() => this.runImport());
	}

	private async runImport(): Promise<void> {
		const { notifier, porter } = this.deps;
		const text = await this.deps.textArea.prompt('Import entity types', {
			description: `Paste an export from Schema Manager. ${NO_MIGRATION_NOTE}`,
			submitLabel: 'Check',
		});
		if (text === undefined || text.trim() === '') return;
		try {
			const plan = await porter.prepare(text);
			const entries = [...plan.entries, ...plan.logTypeEntries];
			if (entries.every((entry) => entry.action === 'unchanged')) {
				notifier.info('Nothing to import: every entity type already matches');
				return;
			}
			if (!(await this.deps.confirm(`${summary(plan)} ${NO_MIGRATION_NOTE} Continue?`))) return;
			notifier.info(describeResult(await porter.apply(plan)));
		} catch (error) {
			const prefix = error instanceof SchemaImportError ? 'Import rejected, nothing was changed: ' : 'Import failed: ';
			notifier.error(`${prefix}${describeError(error)}`);
		}
	}
}
