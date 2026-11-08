import { ButtonComponent, Modal, Setting, type App } from 'obsidian';
import { EntityType, derivedBasePath, joinFolder } from '../domain/EntityType';
import type { PropertyDefinition } from '../domain/PropertyDefinition';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { SchemaEditorDialog } from './contracts';
import { ModalKeyboard } from './ModalKeyboard';
import { FolderSuggest } from './FolderSuggest';
import { FolderField } from './state/FolderField';
import { OptionalPathField } from './state/OptionalPathField';
import { SchemaDraft } from './state/SchemaDraft';

export interface SchemaEditorTarget {
	readonly id: string;
	readonly name: string;
	readonly folder: string;
}

/** Edits an entity type's properties. Saving and migrating stay with the caller. Use once per `edit` call. */
export class SchemaEditorModal extends Modal implements SchemaEditorDialog {
	private draft: SchemaDraft | undefined;
	private folder: FolderField | undefined;
	private basePath: OptionalPathField | undefined;
	private baseInput: HTMLInputElement | undefined;
	private basePlaceholder: (() => string) | undefined;
	private templatePath: OptionalPathField | undefined;
	private type: EntityType | undefined;
	private showProblems = false;
	private focusNewProperty = false;
	private result: EntityType | undefined;
	private settle: ((type: EntityType | undefined) => void) | undefined;

	/** `targets` are the entity types an entity reference property may point to. */
	constructor(
		app: App,
		private readonly registry: PropertyTypeRegistry,
		private readonly newId: () => string,
		private readonly targets: readonly SchemaEditorTarget[],
	) {
		super(app);
	}

	edit(type: EntityType): Promise<EntityType | undefined> {
		this.type = type;
		this.draft = new SchemaDraft(type.schema, this.newId);
		this.folder = new FolderField(
			type.folder,
			this.targets.filter((target) => target.id !== type.id),
		);
		this.basePath = new OptionalPathField(type.basePath, 'The base path');
		this.templatePath = new OptionalPathField(type.templatePath, 'The template path');
		return new Promise((resolve) => {
			this.settle = resolve;
			this.open();
		});
	}

	onOpen(): void {
		const draft = this.draft;
		const folder = this.folder;
		const type = this.type;
		if (draft && folder && type) new ModalKeyboard(this.contentEl).onSubmit('mod', () => this.save(draft, folder, type));
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
		this.settle?.(this.result);
	}

	private render(): void {
		const { draft, type, folder, basePath, templatePath } = this;
		if (!draft || !type || !folder || !basePath || !templatePath) return;
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: `Edit ${type.name} properties` });
		if (this.showProblems) {
			for (const problem of draft.problems()) contentEl.createDiv({ cls: 'schema-manager-field-error', text: problem.message });
			const folderProblem = folder.problem();
			if (folderProblem !== undefined) contentEl.createDiv({ cls: 'schema-manager-field-error', text: folderProblem });
			for (const field of [basePath, templatePath]) {
				const problem = field.problem();
				if (problem !== undefined) contentEl.createDiv({ cls: 'schema-manager-field-error', text: problem });
			}
		}
		this.renderFolder(contentEl, folder, type.root);
		this.renderBasePath(contentEl, type, folder, basePath);
		this.renderPath(contentEl, 'Template path', 'The template used for new notes. Leave blank for none.', 'Templates/Book.md', templatePath);
		for (const property of draft.properties()) this.renderProperty(contentEl, draft, property);

		const footer = contentEl.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(footer).setButtonText('Add property').onClick(() => {
			const typeId = this.registry.list()[0]?.id;
			if (typeId === undefined) return;
			draft.add({ key: '', label: '', typeId });
			this.focusNewProperty = true;
			this.render();
		});
		new ButtonComponent(footer).setButtonText('Save').setCta().onClick(() => this.save(draft, folder, type));
		new ButtonComponent(footer).setButtonText('Cancel').onClick(() => this.close());
		new ModalKeyboard(contentEl).hint('Press Tab to move between fields, Ctrl+Enter or Cmd+Enter to save, Esc to cancel.');
		this.placeFocus();
	}

	private placeFocus(): void {
		const { contentEl } = this;
		const boxes = Array.from(contentEl.querySelectorAll<HTMLElement>('.schema-manager-schema-property'));
		const target = this.focusNewProperty
			? boxes[boxes.length - 1]?.querySelector<HTMLElement>('input')
			: contentEl.querySelector<HTMLElement>('input');
		this.focusNewProperty = false;
		target?.focus();
	}

	private renderFolder(parent: HTMLElement, folder: FolderField, root: string): void {
		new Setting(parent)
			.setName('Folder')
			.setDesc(root === '' ? 'Where new notes of this type are created. Existing notes are not moved.' : `Where new notes of this type are created, inside ${root}. Existing notes are not moved.`)
			.addText((text) => {
				text.setValue(folder.value).onChange((v) => {
					folder.set(v);
					this.refreshBasePlaceholder();
				});
				new FolderSuggest(this.app, text.inputEl, (path) => {
					folder.set(path);
					this.refreshBasePlaceholder();
				}, () => root);
			});
	}

	/** Blank means the default `<folder>/<name>.base`, shown as the placeholder and kept current as the folder changes. */
	private renderBasePath(parent: HTMLElement, type: EntityType, folder: FolderField, field: OptionalPathField): void {
		const placeholder = (): string => derivedBasePath(joinFolder(type.root, folder.value), type.name) ?? 'No default available';
		this.basePlaceholder = placeholder;
		new Setting(parent)
			.setName('Base path')
			.setDesc('The base file for this type. Leave blank to use the default.')
			.addText((text) => {
				this.baseInput = text.inputEl;
				text.setPlaceholder(placeholder()).setValue(field.text).onChange((v) => field.set(v));
			});
	}

	private refreshBasePlaceholder(): void {
		if (this.baseInput && this.basePlaceholder) this.baseInput.placeholder = this.basePlaceholder();
	}

	private renderPath(parent: HTMLElement, name: string, desc: string, placeholder: string, field: OptionalPathField): void {
		new Setting(parent)
			.setName(name)
			.setDesc(desc)
			.addText((text) => text.setPlaceholder(placeholder).setValue(field.text).onChange((v) => field.set(v)));
	}

	private renderProperty(parent: HTMLElement, draft: SchemaDraft, property: PropertyDefinition): void {
		const box = parent.createDiv({ cls: 'schema-manager-schema-property' });
		new Setting(box)
			.setName('Key')
			.addText((t) => t.setValue(property.key).onChange((v) => draft.rename(property.id, v.trim())))
			.addText((t) => t.setPlaceholder('Label').setValue(property.label).onChange((v) => draft.setLabel(property.id, v)));
		new Setting(box)
			.setName('Type')
			.addDropdown((d) => {
				for (const pt of this.registry.list()) d.addOption(pt.id, pt.label);
				d.setValue(property.typeId).onChange((v) => {
					draft.retype(property.id, v);
					this.render();
				});
			})
			.addToggle((t) => t.setTooltip('Required').setValue(property.required).onChange((v) => draft.setRequired(property.id, v)));
		this.renderOptions(box, draft, property);
		new Setting(box)
			.addButton((b) =>
				b.setIcon('arrow-up').setTooltip('Move up').onClick(() => {
					draft.moveUp(property.id);
					this.render();
				}),
			)
			.addButton((b) =>
				b.setIcon('arrow-down').setTooltip('Move down').onClick(() => {
					draft.moveDown(property.id);
					this.render();
				}),
			)
			.addButton((b) =>
				b.setIcon('trash').setTooltip('Remove property').setWarning().onClick(() => {
					draft.remove(property.id);
					this.render();
				}),
			);
	}

	private renderOptions(box: HTMLElement, draft: SchemaDraft, property: PropertyDefinition): void {
		const kind = this.registry.get(property.typeId).fieldDescriptor(property).kind;
		if (kind === 'select' || kind === 'multiSelect') {
			new Setting(box)
				.setName('Choices')
				.setDesc('Separate choices with commas.')
				.addText((t) =>
					t.setValue((property.options.choices ?? []).join(', ')).onChange((v) => {
						const choices = v.split(',').map((c) => c.trim()).filter((c) => c !== '');
						draft.setOptions(property.id, { ...property.options, choices });
					}),
				);
		} else if (kind === 'entityReference') {
			new Setting(box).setName('Points to').addDropdown((d) => {
				d.addOption('', '');
				for (const target of this.targets) d.addOption(target.id, target.name);
				d.setValue(property.options.targetEntityTypeId ?? '').onChange((v) => {
					draft.setOptions(property.id, { ...property.options, targetEntityTypeId: v === '' ? undefined : v });
				});
			});
		}
	}

	private save(draft: SchemaDraft, folder: FolderField, type: EntityType): void {
		const { basePath, templatePath } = this;
		if (!basePath || !templatePath) return;
		if (!draft.isValid() || folder.problem() !== undefined || basePath.problem() !== undefined || templatePath.problem() !== undefined) {
			this.showProblems = true;
			this.render();
			return;
		}
		this.result = new EntityType({
			id: type.id,
			name: type.name,
			icon: type.icon,
			folder: folder.value,
			root: type.root,
			schema: draft.toSchema(),
			templatePath: templatePath.value,
			basePath: basePath.value,
		});
		this.close();
	}
}
