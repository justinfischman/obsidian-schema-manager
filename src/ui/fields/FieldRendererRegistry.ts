import type { FieldKind, FieldRenderContext, FieldRenderer } from './FieldRenderer';

/** Looks up the renderer for a field kind. */
export class FieldRendererRegistry {
	private readonly renderers = new Map<FieldKind, FieldRenderer>();

	constructor(
		renderers: readonly FieldRenderer[] = [],
		private readonly listFallback?: FieldRenderer,
	) {
		for (const renderer of renderers) this.register(renderer);
	}

	register(renderer: FieldRenderer): void {
		if (this.renderers.has(renderer.kind)) throw new Error(`Field renderer "${renderer.kind}" is already registered`);
		this.renderers.set(renderer.kind, renderer);
	}

	get(kind: FieldKind): FieldRenderer {
		const renderer = this.renderers.get(kind);
		if (!renderer) throw new Error(`No field renderer for kind "${kind}"`);
		return renderer;
	}

	render(context: FieldRenderContext): void {
		const renderer = this.get(context.field.descriptor.kind);
		if (!context.field.multiple) {
			renderer.render(context);
		} else if (renderer.renderMultiple) {
			renderer.renderMultiple(context);
		} else if (this.listFallback) {
			this.listFallback.render(context);
		} else {
			renderer.render(context);
		}
	}
}
