<script lang="ts">
	import Icon from "@iconify/svelte";
	import type { ActionData } from "./$types";

	export let form: ActionData;

	const demoAccounts = [
		{ role: "管理员", account: "admin / admin123", icon: "mdi:shield-crown-outline" },
		{ role: "计划员", account: "planner / plan123", icon: "mdi:calendar-edit" },
		{ role: "仓库执行", account: "warehouse / wh123", icon: "mdi:warehouse" },
	];
</script>

<svelte:head>
	<title>登录 | 运营驾驶舱</title>
</svelte:head>

<main class="relative min-h-full overflow-hidden bg-[#07111d] text-white">
	<div class="pointer-events-none absolute inset-0">
		<div class="absolute inset-0 bg-[radial-gradient(circle_at_18%_22%,rgba(20,184,166,0.24),transparent_34%),radial-gradient(circle_at_88%_12%,rgba(59,130,246,0.18),transparent_28%),linear-gradient(135deg,#07111d_0%,#102235_48%,#061018_100%)]"></div>
		<div class="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,.1)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.1)_1px,transparent_1px)] [background-size:56px_56px]"></div>
		<div class="absolute left-0 top-0 h-full w-3/5 bg-[linear-gradient(90deg,rgba(6,17,29,0.88),transparent)]"></div>
	</div>

	<section class="relative grid min-h-full grid-cols-1 xl:grid-cols-[minmax(0,1fr)_520px]">
		<div class="flex min-h-[500px] flex-col px-5 py-6 sm:px-8 lg:px-12 xl:min-h-screen xl:py-10">
			<header class="flex items-center justify-between gap-4">
				<div class="flex items-center gap-3">
					<div class="grid h-12 w-12 place-items-center rounded-lg border border-white/15 bg-white/10 shadow-[0_0_32px_rgba(45,212,191,0.24)] backdrop-blur">
						<Icon icon="mdi:view-dashboard-outline" class="text-2xl text-cyan-100" />
					</div>
					<div>
						<div class="text-lg font-black tracking-normal">运营驾驶舱</div>
						<div class="text-xs font-semibold uppercase text-cyan-100/60">D1 Manager Command Center</div>
					</div>
				</div>
				<div class="hidden items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-4 py-2 text-xs font-bold text-emerald-100 sm:flex">
					<span class="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_14px_rgba(110,231,183,0.9)]"></span>
					系统在线
				</div>
			</header>

			<div class="flex flex-1 items-center py-12">
				<div class="max-w-3xl">
					<div class="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-200/20 bg-cyan-200/10 px-4 py-2 text-xs font-bold text-cyan-50 backdrop-blur">
						<Icon icon="mdi:radar" class="text-base" />
						企业运营中枢入口
					</div>
					<h1 class="text-4xl font-black leading-tight tracking-normal text-white sm:text-5xl lg:text-6xl">
						让业务流转进入同一座数字驾驶舱
					</h1>
					<p class="mt-6 max-w-2xl text-base leading-8 text-slate-200/72">
						面向 Forecast需求池、计划、仓储与执行闭环的统一工作台入口，按角色权限进入对应业务场景。
					</p>
				</div>
			</div>
		</div>

		<aside class="flex items-center justify-center border-t border-white/10 bg-white/[0.05] px-5 py-8 backdrop-blur-2xl xl:min-h-screen xl:border-l xl:border-t-0 xl:px-10">
			<div class="w-full max-w-[430px]">
				<div class="mb-6 flex items-center justify-between gap-4">
					<div>
						<div class="text-sm font-bold text-cyan-100/70">Secure Access</div>
						<h2 class="mt-1 text-3xl font-black tracking-normal text-white">登录系统</h2>
					</div>
					<div class="grid h-12 w-12 place-items-center rounded-lg border border-white/14 bg-white/10 text-cyan-100">
						<Icon icon="mdi:fingerprint" class="text-2xl" />
					</div>
				</div>

				<div class="rounded-lg border border-white/14 bg-slate-950/44 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.32)] backdrop-blur-2xl sm:p-6">
					<div class="mb-5 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.06] px-4 py-3">
						<div>
							<div class="text-xs font-semibold text-slate-300/64">当前入口</div>
							<div class="mt-1 text-sm font-black text-white">业务运营工作台</div>
						</div>
						<div class="rounded-full bg-emerald-300/12 px-3 py-1 text-xs font-bold text-emerald-100">8h 会话</div>
					</div>

					{#if form?.message}
						<div class="mb-4 flex items-center gap-3 rounded-lg border border-rose-300/25 bg-rose-400/12 px-4 py-3 text-sm font-semibold text-rose-100">
							<Icon icon="mdi:alert-circle-outline" class="shrink-0 text-lg" />
							<span>{form.message}</span>
						</div>
					{/if}

					<form method="POST" class="space-y-4">
						<label class="block">
							<span class="mb-2 block text-sm font-bold text-slate-100">账号</span>
							<span class="flex h-12 items-center gap-3 rounded-lg border border-white/12 bg-white/[0.08] px-4 transition focus-within:border-cyan-200/60 focus-within:bg-white/[0.11]">
								<Icon icon="mdi:account-outline" class="text-xl text-cyan-100/72" />
								<input
									name="username"
									class="min-w-0 grow bg-transparent text-sm font-semibold text-white outline-none placeholder:text-slate-400"
									autocomplete="username"
									value={form?.username ?? "admin"}
								/>
							</span>
						</label>

						<label class="block">
							<span class="mb-2 block text-sm font-bold text-slate-100">密码</span>
							<span class="flex h-12 items-center gap-3 rounded-lg border border-white/12 bg-white/[0.08] px-4 transition focus-within:border-cyan-200/60 focus-within:bg-white/[0.11]">
								<Icon icon="mdi:lock-outline" class="text-xl text-cyan-100/72" />
								<input
									name="password"
									type="password"
									class="min-w-0 grow bg-transparent text-sm font-semibold text-white outline-none placeholder:text-slate-400"
									autocomplete="current-password"
									value="admin123"
								/>
							</span>
						</label>

						<button class="btn h-12 w-full rounded-lg border-0 bg-gradient-to-r from-cyan-300 via-emerald-300 to-lime-200 text-sm font-black text-slate-950 shadow-[0_18px_42px_rgba(45,212,191,0.28)] hover:brightness-105" type="submit">
							<Icon icon="mdi:login" class="text-lg" />
							进入驾驶舱
						</button>
					</form>

					<div class="mt-5 grid gap-2">
						{#each demoAccounts as account}
							<div class="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2 text-xs">
								<div class="flex min-w-0 items-center gap-2 font-bold text-slate-200">
									<Icon icon={account.icon} class="shrink-0 text-base text-cyan-100/72" />
									<span>{account.role}</span>
								</div>
								<code class="shrink-0 text-[11px] font-bold text-slate-300/80">{account.account}</code>
							</div>
						{/each}
					</div>
				</div>

				<div class="mt-5 grid grid-cols-3 gap-2 text-center text-[11px] font-bold text-slate-300/60">
					<div class="rounded-lg border border-white/10 bg-white/[0.04] py-2">角色权限</div>
					<div class="rounded-lg border border-white/10 bg-white/[0.04] py-2">数据隔离</div>
					<div class="rounded-lg border border-white/10 bg-white/[0.04] py-2">闭环追踪</div>
				</div>
			</div>
		</aside>
	</section>
</main>
