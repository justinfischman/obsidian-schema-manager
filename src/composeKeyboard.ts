import type { CommandContext } from './commands/CommandContext';
import type { EntityCreator } from './commands/EntityCreator';
import { TypeCommandPruner } from './commands/TypeCommandPruner';
import { TypeCommandSync, type TypeCommandHost } from './commands/TypeCommandSync';
import { InlineSuggestEngine } from './editor/InlineSuggestEngine';
import type { EventBus, Unsubscribe } from './services/EventBus';
import type { EntitySuggestions } from './services/EntitySuggestions';
import type { InlineEntityParser } from './services/InlineEntityParser';
import type { SettingsPatch } from './services/SettingsStore';
import type { SchemaManagerSettings } from './settings';

/** The keyboard-first entry points: parsing, suggestions, the shared create path and per-type commands. */
export interface KeyboardComposition {
	readonly parser: InlineEntityParser;
	readonly suggestions: EntitySuggestions;
	/** The single create path; inline creation uses it too. */
	readonly creator: EntityCreator;
	/** Logic behind the inline popup; reads the trigger and link style from settings on every use. */
	readonly inline: InlineSuggestEngine;
	/**
	 * Registers the per-type create commands and keeps them in step with the opted-in types and the
	 * entity types. Returns the function that stops watching and removes the commands.
	 */
	startTypeCommands(host: TypeCommandHost): Unsubscribe;
}

export interface KeyboardDeps {
	readonly context: CommandContext;
	readonly events: EventBus;
	readonly parser: InlineEntityParser;
	readonly suggestions: EntitySuggestions;
	readonly creator: EntityCreator;
	/** Calls the listener after each saved settings change. */
	readonly watchSettings: (listener: (settings: SchemaManagerSettings) => void) => Unsubscribe;
	/** Saves a settings change; calls are serialized. */
	readonly updateSettings: (patch: SettingsPatch) => Promise<void>;
}

export function composeKeyboard(deps: KeyboardDeps): KeyboardComposition {
	const { context, events, parser, suggestions, creator, watchSettings, updateSettings } = deps;
	return {
		parser,
		suggestions,
		creator,
		inline: new InlineSuggestEngine({
			parser,
			suggestions,
			creator,
			types: () => context.schemas.list(),
			getType: (id) => context.schemas.get(id),
			listEntities: (typeId) => context.repository.list(typeId),
			settings: context.settings,
			notifier: context.notifier,
		}),
		startTypeCommands: (host) => {
			const sync = new TypeCommandSync(host, context, creator);
			const pruner = new TypeCommandPruner(context, updateSettings);
			sync.sync();
			const stops = [
				events.on('types-changed', () => pruner.prune()),
				events.on('types-loaded', () => sync.sync()),
				events.on('types-changed', () => sync.sync()),
				watchSettings(() => sync.sync()),
			];
			return () => {
				for (const stop of stops) stop();
				sync.clear();
			};
		},
	};
}
