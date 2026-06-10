<script lang="ts">
	import Icon from "@iconify/svelte";
	import type { PageData } from "./$types";

	export let data: PageData;

	const placeholderMetrics = [
		{ label: "待处理", value: "-", tone: "text-primary" },
		{ label: "本周新增", value: "-", tone: "text-secondary" },
		{ label: "异常项", value: "-", tone: "text-warning" },
		{ label: "已关闭", value: "-", tone: "text-success" },
	];
</script>

<svelte:head>
	<title>{data.module.title} | 运营驾驶舱</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">驾驶舱</a></li>
						<li>{data.section.title}</li>
						<li>{data.module.title}</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon={data.module.icon} class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">{data.module.title}</h1>
						<p class="text-base-content/65 mt-1 text-sm">{data.module.description}</p>
					</div>
				</div>
			</div>

			<div class="flex flex-wrap gap-2">
				<span class="badge badge-primary">{data.section.title}</span>
				<span class="badge badge-outline">{data.module.status}</span>
			</div>
		</div>
	</section>

	<main class="mx-auto grid max-w-7xl gap-6 px-6 py-6 xl:grid-cols-[1.2fr_0.8fr]">
		<section class="space-y-6">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{#each placeholderMetrics as metric}
					<div class="rounded-box border-base-300 bg-base-100 border p-4">
						<div class="text-base-content/60 text-xs font-semibold">{metric.label}</div>
						<div class={`mt-2 text-3xl font-black ${metric.tone}`}>{metric.value}</div>
					</div>
				{/each}
			</div>

			<section class="rounded-box border-base-300 bg-base-100 border">
				<div class="border-base-300 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">页面框架</h2>
						<p class="text-base-content/60 text-xs">当前阶段先建立统一入口、指标区和工作区。</p>
					</div>
					<Icon icon="mdi:view-dashboard-outline" class="text-base-content/45 text-xl" />
				</div>
				<div class="grid gap-3 p-5 md:grid-cols-3">
					<div class="border-base-300 rounded-lg border p-4">
						<div class="text-sm font-bold">筛选区</div>
						<p class="text-base-content/60 mt-2 text-sm leading-6">预留业务条件、日期范围、状态和责任人筛选。</p>
					</div>
					<div class="border-base-300 rounded-lg border p-4">
						<div class="text-sm font-bold">列表区</div>
						<p class="text-base-content/60 mt-2 text-sm leading-6">预留主数据表格、明细列表和批量操作入口。</p>
					</div>
					<div class="border-base-300 rounded-lg border p-4">
						<div class="text-sm font-bold">详情区</div>
						<p class="text-base-content/60 mt-2 text-sm leading-6">预留单据详情、处理记录和关联数据。</p>
					</div>
				</div>
			</section>
		</section>

		<aside class="space-y-6">
			<section class="rounded-box border-base-300 bg-base-100 border">
				<div class="border-base-300 border-b px-5 py-4">
					<h2 class="text-lg font-bold">所属中心</h2>
					<p class="text-base-content/60 text-xs">{data.section.description}</p>
				</div>
				<div class="space-y-3 p-5">
					{#each data.section.modules as module}
						<a
							class={`border-base-300 hover:border-primary flex items-center gap-3 rounded-lg border p-3 transition ${module.slug === data.module.slug ? "bg-primary text-primary-content" : ""}`}
							href="/{module.slug}"
						>
							<Icon icon={module.icon} class="shrink-0 text-xl" />
							<span class="font-semibold">{module.title}</span>
						</a>
					{/each}
				</div>
			</section>

			<section class="rounded-box border-base-300 bg-base-100 border">
				<div class="border-base-300 border-b px-5 py-4">
					<h2 class="text-lg font-bold">建设说明</h2>
				</div>
				<div class="space-y-3 p-5 text-sm leading-6">
					<p>本页已接入统一路由、面包屑、指标区和工作区样式。</p>
					<p class="text-base-content/60">后续可以按真实数据源补充表格、表单、审批动作和分析组件。</p>
				</div>
			</section>
		</aside>
	</main>
</div>
