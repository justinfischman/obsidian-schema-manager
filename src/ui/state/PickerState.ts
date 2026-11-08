import type { EntityRef } from '../../domain/EntityRef';

/** A type the user can choose in the first picker step. */
export interface PickerTypeOption {
	readonly id: string;
	readonly name: string;
}

export type PickerStep = 'type' | 'entity';

/** What the picker produces: existing entities, or a request to create a new one. */
export type PickerResult =
	| { readonly kind: 'selection'; readonly refs: readonly EntityRef[] }
	| { readonly kind: 'create'; readonly typeId: string; readonly name: string };

export type PickerRow =
	| { readonly kind: 'entity'; readonly ref: EntityRef; readonly selected: boolean; readonly recent: boolean }
	| { readonly kind: 'create'; readonly typeId: string; readonly name: string; readonly label: string };

export interface PickerStateOptions {
	readonly types: readonly PickerTypeOption[];
	readonly multiple: boolean;
	readonly allowCreate: boolean;
	/** Searches one type; an empty query lists everything. */
	readonly find: (typeId: string, query: string) => Promise<readonly EntityRef[]>;
	/** Paths of recently used entities of a type, most recent first. */
	readonly recents?: (typeId: string) => readonly string[];
	/** Query in effect when a type is chosen (including a single-type start). Defaults to empty. */
	readonly initialQuery?: string;
}

/** Two-step (type, then entity) picker logic with no view dependency. */
export class PickerState {
	private currentStep: PickerStep;
	private typeId: string | undefined;
	private currentQuery: string;
	private results: readonly EntityRef[] = [];
	private readonly selected = new Map<string, EntityRef>();
	private createRequest: { typeId: string; name: string } | undefined;
	private searchToken = 0;

	constructor(private readonly options: PickerStateOptions) {
		this.currentQuery = options.initialQuery ?? '';
		this.currentStep = 'type';
		const only = options.types.length === 1 ? options.types[0] : undefined;
		if (only) {
			this.typeId = only.id;
			this.currentStep = 'entity';
		}
	}

	get step(): PickerStep {
		return this.currentStep;
	}

	get query(): string {
		return this.currentQuery;
	}

	get types(): readonly PickerTypeOption[] {
		return this.options.types;
	}

	get selectedTypeId(): string | undefined {
		return this.typeId;
	}

	/** False on the first visible step; a single-type picker starts on the entity step. */
	get canGoBack(): boolean {
		return this.currentStep === 'entity' && this.options.types.length > 1;
	}

	/** Moves to the entity step and loads that type's entities. */
	async chooseType(typeId: string): Promise<void> {
		if (!this.options.types.some((t) => t.id === typeId)) throw new Error(`Unknown picker type "${typeId}"`);
		this.typeId = typeId;
		this.currentStep = 'entity';
		this.currentQuery = this.options.initialQuery ?? '';
		this.selected.clear();
		this.createRequest = undefined;
		await this.refresh();
	}

	/** Re-runs the search for the current type and query. */
	async refresh(): Promise<void> {
		if (this.typeId === undefined) return;
		const token = ++this.searchToken;
		const found = await this.options.find(this.typeId, this.currentQuery.trim());
		if (token === this.searchToken) this.results = found;
	}

	async setQuery(query: string): Promise<void> {
		this.currentQuery = query;
		await this.refresh();
	}

	/** Returns to the type step, dropping the selection. Returns false when there is nowhere to go. */
	back(): boolean {
		if (!this.canGoBack) return false;
		this.currentStep = 'type';
		this.typeId = undefined;
		this.currentQuery = '';
		this.results = [];
		this.selected.clear();
		this.createRequest = undefined;
		return true;
	}

	/** Rows to show: recents first, then search order, then the create row when there is no exact match. */
	rows(): readonly PickerRow[] {
		if (this.currentStep !== 'entity' || this.typeId === undefined) return [];
		const recentPaths = this.options.recents?.(this.typeId) ?? [];
		const rank = new Map(recentPaths.map((p, i) => [p, i] as const));
		const ordered = this.results
			.map((ref, index) => ({ ref, index, recent: rank.get(ref.path) }))
			.sort((a, b) => {
				if (a.recent !== undefined && b.recent !== undefined) return a.recent - b.recent;
				if (a.recent !== undefined) return -1;
				if (b.recent !== undefined) return 1;
				return a.index - b.index;
			});
		const rows: PickerRow[] = ordered.map(({ ref, recent }) => ({
			kind: 'entity',
			ref,
			selected: this.selected.has(ref.path),
			recent: recent !== undefined,
		}));
		const create = this.createRow();
		if (create) rows.push(create);
		return rows;
	}

	/** Toggles an entity. In single-select mode the entity replaces any previous choice. */
	toggle(ref: EntityRef): void {
		if (this.currentStep !== 'entity') return;
		this.createRequest = undefined;
		if (this.selected.has(ref.path)) {
			this.selected.delete(ref.path);
			return;
		}
		if (!this.options.multiple) this.selected.clear();
		this.selected.set(ref.path, ref);
	}

	/** Chooses the create row, replacing any selection. Returns false when no create row is shown. */
	chooseCreate(): boolean {
		const row = this.createRow();
		if (!row || row.kind !== 'create') return false;
		this.selected.clear();
		this.createRequest = { typeId: row.typeId, name: row.name };
		return true;
	}

	/** Whether the confirm action is available. */
	canConfirm(): boolean {
		return this.createRequest !== undefined || this.selected.size > 0;
	}

	/** The final result, or undefined when nothing is chosen. Selection keeps the order it was made in. */
	result(): PickerResult | undefined {
		if (this.createRequest) return { kind: 'create', ...this.createRequest };
		if (this.selected.size === 0) return undefined;
		return { kind: 'selection', refs: [...this.selected.values()] };
	}

	private createRow(): PickerRow | undefined {
		if (!this.options.allowCreate || this.typeId === undefined) return undefined;
		const name = this.currentQuery.trim();
		if (name === '') return undefined;
		const lower = name.toLowerCase();
		if (this.results.some((r) => r.name.toLowerCase() === lower)) return undefined;
		const typeName = this.options.types.find((t) => t.id === this.typeId)?.name ?? this.typeId;
		return { kind: 'create', typeId: this.typeId, name, label: `Create ${name} as ${typeName}` };
	}
}
