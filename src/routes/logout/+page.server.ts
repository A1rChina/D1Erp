import { AUTH_COOKIE } from "$lib/server/auth";
import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ cookies }) => {
	cookies.delete(AUTH_COOKIE, { path: "/" });
	redirect(303, "/login");
};
