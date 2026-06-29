import { permissionActions, roles, users } from "$lib/server/auth";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => {
	return {
		permissionActions,
		roles: roles.map(({ permissions, ...role }) => ({
			...role,
			permissions,
			enabledCount: permissions.reduce(
				(total, item) => total + Object.values(item.permissions).filter(Boolean).length,
				0,
			),
		})),
		users: users.map(({ password: _password, ...user }) => ({
			...user,
			roleName: roles.find((role) => role.id === user.roleId)?.name ?? "未分配",
		})),
	};
};
