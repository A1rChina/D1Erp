<script lang="ts">
	import Icon from "@iconify/svelte";
	import { t } from "svelte-i18n";
	import { erpModules, erpSections } from "$lib/erp/modules";
	import type { PageData } from "./$types";

	export let data: PageData;

	const primaryDb = data.dbms[0] ?? "default";

	const cockpitStats = [
		{ label: "业务中心", value: erpSections.length, icon: "mdi:apps", tone: "text-primary" },
		{ label: "页面路由", value: erpModules.length, icon: "mdi:routes", tone: "text-secondary" },
		{ label: "数据源", value: data.dbms.length, icon: "mdi:database-outline", tone: "text-success" },
		{ label: "异常入口", value: 3, icon: "mdi:alert-decagram-outline", tone: "text-warning" },
	];

	const activeTasks = [
		{ label: "统一业务路由", status: "已建立", tone: "badge-primary" },
		{ label: "首页左右分栏", status: "已建立", tone: "badge-secondary" },
		{ label: "业务数据接入", status: "待接入", tone: "badge-outline" },
	];
</script>

<svelte:head>
	<title>驾驶舱 | {$t("d1-manager.name")}</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div class="max-w-3xl">
				<p class="text-base-content/60 text-sm font-semibold">企业运营平台</p>
				<h1 class="mt-2 text-3xl font-black tracking-normal md:text-4xl">驾驶舱</h1>
				<p class="text-base-content/70 mt-3 text-sm leading-6">
					按需求、基础资料、资源、执行、异常和数据六个中心组织业务入口，当前阶段先完成页面框架与路由骨架。
				</p>
			</div>

			<div class="flex flex-wrap gap-2">
				<a class="btn btn-primary btn-sm" href="/forecast-demand">
					<Icon icon="mdi:database-clock-outline" class="text-lg" />
					Forecast需求池
				</a>
				<a class="btn btn-outline btn-sm" href="/db/{primaryDb}">
					<Icon icon="mdi:database-outline" class="text-lg" />
					数据库管理
				</a>
				<a class="btn btn-outline btn-sm" href="/db/{primaryDb}/grid">
					<Icon icon="mdi:table-large" class="text-lg" />
					多维表格
				</a>
			</div>
		</div>
	</section>

	<main class="mx-auto grid max-w-7xl gap-6 px-6 py-6 xl:grid-cols-[360px_minmax(0,1fr)]">
		<aside class="space-y-4">
			<section class="rounded-box border-base-300 bg-base-100 border">
				<div class="border-base-300 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">业务架构</h2>
						<p class="text-base-content/60 text-xs">按中心进入各业务页面</p>
					</div>
					<span class="badge badge-ghost">{erpModules.length} 个页面</span>
				</div>

				<nav class="space-y-4 p-4">
					{#each erpSections as section}
						<div>
							<div class="text-base-content/55 mb-2 flex items-center gap-2 px-1 text-xs font-bold">
								<Icon icon={section.icon} class="text-base" />
								<span>{section.title}</span>
							</div>
							<div class="space-y-1">
								{#each section.modules as module}
									<a
										class="hover:bg-base-200 flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition"
										href="/{module.slug}"
									>
										<span class="flex min-w-0 items-center gap-2">
											<Icon icon={module.icon} class="text-primary shrink-0 text-lg" />
											<span class="truncate font-semibold">{module.title}</span>
										</span>
										<Icon icon="mdi:chevron-right" class="text-base-content/35 shrink-0" />
									</a>
								{/each}
							</div>
						</div>
					{/each}
				</nav>
			</section>
		</aside>

		<section class="min-w-0 space-y-6">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{#each cockpitStats as stat}
					<div class="rounded-box border-base-300 bg-base-100 border p-4">
						<div class="flex items-center justify-between gap-3">
							<div class="text-base-content/60 text-xs font-semibold">{stat.label}</div>
							<Icon icon={stat.icon} class={`text-xl ${stat.tone}`} />
						</div>
						<div class={`mt-2 text-3xl font-black ${stat.tone}`}>{stat.value}</div>
					</div>
				{/each}
			</div>

			<section class="rounded-box border-base-300 bg-base-100 border">
				<div class="border-base-300 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">中心总览</h2>
						<p class="text-base-content/60 text-xs">页面风格统一，后续按模块补数据和动作。</p>
					</div>
					<span class="badge badge-primary">第一步框架</span>
				</div>

				<div class="grid gap-3 p-5 md:grid-cols-2">
					{#each erpSections as section}
						<div class="border-base-300 rounded-lg border p-4">
							<div class="flex items-start gap-3">
								<div class="bg-primary/10 text-primary rounded-lg p-2">
									<Icon icon={section.icon} class="text-xl" />
								</div>
								<div class="min-w-0 flex-1">
									<div class="flex items-center justify-between gap-3">
										<h3 class="font-bold">{section.title}</h3>
										<span class="badge badge-ghost badge-sm">{section.modules.length}</span>
									</div>
									<p class="text-base-content/60 mt-2 text-sm leading-6">{section.description}</p>
									<div class="mt-3 flex flex-wrap gap-2">
										{#each section.modules as module}
											<a class="badge badge-outline hover:badge-primary" href="/{module.slug}">
												{module.title}
											</a>
										{/each}
									</div>
								</div>
							</div>
						</div>
					{/each}
				</div>
			</section>

			<div class="grid gap-6 lg:grid-cols-[1fr_360px]">
				<section class="rounded-box border-base-300 bg-base-100 border">
					<div class="border-base-300 border-b px-5 py-4">
						<h2 class="text-lg font-bold">建设进度</h2>
						<p class="text-base-content/60 text-xs">当前仅表达页面骨架，不假设完整业务数据已经接入。</p>
					</div>
					<div class="divide-base-300 divide-y">
						{#each activeTasks as task}
							<div class="flex items-center justify-between gap-3 px-5 py-3 text-sm">
								<span class="font-semibold">{task.label}</span>
								<span class={`badge badge-sm ${task.tone}`}>{task.status}</span>
							</div>
						{/each}
					</div>
				</section>

				<section class="rounded-box border-base-300 bg-base-100 border">
					<div class="border-base-300 border-b px-5 py-4">
						<h2 class="text-lg font-bold">数据库入口</h2>
						<p class="text-base-content/60 text-xs">保留 D1 管理与多维表格入口</p>
					</div>
					<div class="space-y-3 p-5">
						{#if data.dbms.length > 0}
							{#each data.dbms as db}
								<div class="rounded-box border-base-300 border p-4">
									<div class="flex items-center justify-between gap-3">
										<div class="min-w-0">
											<div class="truncate font-bold">{db}</div>
											<div class="text-base-content/55 text-xs">D1 数据库</div>
										</div>
										<div class="flex shrink-0 gap-2">
											<a class="btn btn-outline btn-xs" href="/db/{db}">管理</a>
											<a class="btn btn-accent btn-xs" href="/db/{db}/grid">表格</a>
										</div>
									</div>
								</div>
							{/each}
						{:else}
							<div class="rounded-box border-base-300 bg-base-200/60 border p-4 text-sm">
								暂无已绑定数据库
							</div>
						{/if}
					</div>
				</section>
			</div>
		</section>
	</main>
</div>
