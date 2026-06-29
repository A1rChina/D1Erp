import { AUTH_COOKIE, verifyCredentials } from "$lib/server/auth";
import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) {
		redirect(303, "/");
	}
};

export const actions: Actions = {
	default: async ({ cookies, request, platform, url }) => {
		const formData = await request.formData();
		const username = String(formData.get("username") ?? "");
		const password = String(formData.get("password") ?? "");
		const user = verifyCredentials(username, password);

		if (!user) {
			return fail(400, {
				message: "账号或密码不正确",
				username,
			});
		}

		cookies.set(AUTH_COOKIE, user.id, {
			httpOnly: true,
			path: "/",
			sameSite: "lax",
			secure: url.protocol === "https:" && platform?.env.AUTH_COOKIE_SECURE !== "false",
			maxAge: 60 * 60 * 8,
		});

		redirect(303, "/");
	},
};
