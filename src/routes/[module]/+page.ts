import { findErpModule, findErpSection } from "$lib/erp/modules";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = ({ params }) => {
	const module = findErpModule(params.module);
	if (!module) {
		error(404, "Module not found");
	}

	const section = findErpSection(module.section);
	if (!section) {
		error(404, "Section not found");
	}

	return {
		module,
		section,
	};
};
