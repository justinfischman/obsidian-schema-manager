import type { Notifier } from '../ports/Notifier';
import type { BaseGenerator } from './BaseGenerator';
import type { EventBus, SchemaChangedEvent, Unsubscribe } from './EventBus';
import type { TemplateSync } from './TemplateSync';

export interface AutomationFlags {
	readonly syncTemplatesOnChange: boolean;
	readonly regenerateBasesOnChange: boolean;
}

const DEFAULT_FLAGS: AutomationFlags = { syncTemplatesOnChange: true, regenerateBasesOnChange: true };

/** Keeps templates and bases current when a schema changes. Problems are reported, never thrown. */
export class SchemaChangeAutomation {
	constructor(
		private readonly events: EventBus,
		private readonly templates: TemplateSync,
		private readonly bases: BaseGenerator,
		private readonly notifier: Notifier,
		private readonly flags: () => AutomationFlags = () => DEFAULT_FLAGS,
	) {}

	start(): Unsubscribe {
		return this.events.on('schema-changed', (event) => {
			void this.handle(event);
		});
	}

	/** Resolves once both follow-ups finished; never rejects. */
	async handle(event: SchemaChangedEvent): Promise<void> {
		try {
			const { syncTemplatesOnChange, regenerateBasesOnChange } = this.flags();
			const { entityType } = event;
			if (syncTemplatesOnChange && entityType.templatePath !== undefined) {
				await this.guard(`template of ${entityType.name}`, async () => {
					const result = await this.templates.sync(entityType);
					if (result.status === 'damaged' || result.status === 'refused') {
						this.notifier.error(
							`Template of ${entityType.name} was not updated: ${result.problem ?? result.status}`,
						);
					}
				});
			}
			if (regenerateBasesOnChange && entityType.effectiveBasePath !== undefined) {
				await this.guard(`base of ${entityType.name}`, async () => {
					const result = await this.bases.generate(entityType);
					if (result.status === 'sibling-written') {
						this.notifier.info(`Base of ${entityType.name} has your edits; wrote ${result.path} instead`);
					} else if (result.status === 'sibling-edited') {
						this.notifier.error(`Base of ${entityType.name} and ${result.path} both have edits; nothing written`);
					}
				});
			}
		} catch (error) {
			this.notifier.error(`Schema change follow-up failed: ${message(error)}`);
		}
	}

	private async guard(what: string, work: () => Promise<void>): Promise<void> {
		try {
			await work();
		} catch (error) {
			this.notifier.error(`Could not update ${what}: ${message(error)}`);
		}
	}
}

function message(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
