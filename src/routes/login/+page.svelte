<script lang="ts">
	import Icon from "@iconify/svelte";
	import type { ActionData } from "./$types";

	export let form: ActionData;
</script>

<svelte:head>
	<title>登录 | 运营驾驶舱</title>
</svelte:head>

<main class="grid min-h-full bg-base-200 lg:grid-cols-[1fr_460px]">
	<section class="relative hidden overflow-hidden bg-neutral text-neutral-content lg:block">
		<div class="absolute inset-0 bg-[linear-gradient(135deg,rgba(20,184,166,0.36),rgba(15,23,42,0.88))]"></div>
		<div class="relative flex h-full flex-col justify-between p-10">
			<div class="flex items-center gap-3">
				<div class="rounded-lg bg-white/12 p-3">
					<Icon icon="mdi:view-dashboard-outline" class="text-2xl" />
				</div>
				<div>
					<div class="text-xl font-black">运营驾驶舱</div>
					<div class="text-sm text-neutral-content/65">D1 Manager</div>
				</div>
			</div>

			<div class="max-w-2xl">
				<p class="text-sm font-semibold text-neutral-content/65">企业运营平台</p>
				<h1 class="mt-3 text-5xl font-black leading-tight tracking-normal">
					让需求、计划、仓储和执行在同一套权限下流转
				</h1>
				<div class="mt-8 grid max-w-xl grid-cols-3 gap-3">
					<div class="border border-white/15 bg-white/10 p-4">
						<div class="text-2xl font-black">4</div>
						<div class="mt-1 text-xs text-neutral-content/65">内置角色</div>
					</div>
					<div class="border border-white/15 bg-white/10 p-4">
						<div class="text-2xl font-black">5</div>
						<div class="mt-1 text-xs text-neutral-content/65">动作权限</div>
					</div>
					<div class="border border-white/15 bg-white/10 p-4">
						<div class="text-2xl font-black">8h</div>
						<div class="mt-1 text-xs text-neutral-content/65">会话时效</div>
					</div>
				</div>
			</div>

			<div class="text-xs text-neutral-content/55">计划、仓库、执行、数据入口统一纳入角色管理。</div>
		</div>
	</section>

	<section class="flex min-h-full items-center justify-center px-5 py-8">
		<div class="w-full max-w-sm">
			<div class="mb-8 lg:hidden">
				<div class="flex items-center gap-3">
					<div class="rounded-lg bg-primary/10 p-3 text-primary">
						<Icon icon="mdi:view-dashboard-outline" class="text-2xl" />
					</div>
					<div>
						<div class="text-xl font-black">运营驾驶舱</div>
						<div class="text-sm text-base-content/55">D1 Manager</div>
					</div>
				</div>
			</div>

			<div class="border-base-300 bg-base-100 border p-6 shadow-sm">
				<div class="mb-6">
					<h1 class="text-2xl font-black tracking-normal">登录系统</h1>
					<p class="text-base-content/60 mt-2 text-sm">使用已分配的角色账号进入业务工作台。</p>
				</div>

				{#if form?.message}
					<div class="alert alert-error mb-4 py-3 text-sm">
						<Icon icon="mdi:alert-circle-outline" class="text-lg" />
						<span>{form.message}</span>
					</div>
				{/if}

				<form method="POST" class="space-y-4">
					<label class="form-control">
						<div class="label">
							<span class="label-text font-semibold">账号</span>
						</div>
						<label class="input input-bordered flex items-center gap-2">
							<Icon icon="mdi:account-outline" class="text-base-content/45 text-lg" />
							<input
								name="username"
								class="grow"
								autocomplete="username"
								value={form?.username ?? "admin"}
							/>
						</label>
					</label>

					<label class="form-control">
						<div class="label">
							<span class="label-text font-semibold">密码</span>
						</div>
						<label class="input input-bordered flex items-center gap-2">
							<Icon icon="mdi:lock-outline" class="text-base-content/45 text-lg" />
							<input name="password" type="password" class="grow" autocomplete="current-password" value="admin123" />
						</label>
					</label>

					<button class="btn btn-primary w-full" type="submit">
						<Icon icon="mdi:login" class="text-lg" />
						登录
					</button>
				</form>

				<div class="bg-base-200/70 mt-5 space-y-2 p-4 text-xs">
					<div class="flex items-center justify-between gap-3">
						<span class="font-semibold">管理员</span>
						<code>admin / admin123</code>
					</div>
					<div class="flex items-center justify-between gap-3">
						<span class="font-semibold">计划员</span>
						<code>planner / plan123</code>
					</div>
					<div class="flex items-center justify-between gap-3">
						<span class="font-semibold">仓库执行</span>
						<code>warehouse / wh123</code>
					</div>
				</div>
			</div>
		</div>
	</section>
</main>
