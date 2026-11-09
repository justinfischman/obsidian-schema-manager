import type { PropertyTypeRegistry } from './domain/properties/PropertyTypeRegistry';
import type { HiddenFileStore } from './ports/HiddenFileStore';
import type { Notifier } from './ports/Notifier';
import type { EventBus } from './services/EventBus';
import { LogTypePorter } from './services/LogTypePorter';
import { LogTypeRegistry } from './services/LogTypeRegistry';
import { LogTypeStore } from './services/LogTypeStore';
import type { SchemaRegistry } from './services/SchemaRegistry';

export interface LogsComposition {
	readonly logTypeStore: LogTypeStore;
	readonly logTypes: LogTypeRegistry;
	readonly logTypePorter: LogTypePorter;
	/** Reads the log type files into the registry. Call after the entity types are loaded. */
	readonly loadLogTypes: () => Promise<void>;
}

/** Builds the log type store, registry and porter, and the startup load that reports unusable files. */
export function composeLogs(
	files: HiddenFileStore,
	propertyTypes: PropertyTypeRegistry,
	events: EventBus,
	schemas: SchemaRegistry,
	notifier: Notifier,
): LogsComposition {
	const logTypeStore = new LogTypeStore(files, propertyTypes);
	const logTypes = new LogTypeRegistry(events);
	return {
		logTypeStore,
		logTypes,
		logTypePorter: new LogTypePorter(logTypeStore, logTypes),
		loadLogTypes: async () => {
			const { types, problems } = await logTypeStore.loadAll();
			for (const problem of problems) notifier.error(`Skipped log type file ${problem.path}: ${problem.reason}`);
			for (const type of types) {
				const missing = type.referencedEntityTypeIds().filter((id) => schemas.get(id) === undefined);
				if (missing.length > 0) notifier.error(`Log type ${type.name} refers to missing entity types: ${missing.join(', ')}`);
			}
			logTypes.load(types);
		},
	};
}
