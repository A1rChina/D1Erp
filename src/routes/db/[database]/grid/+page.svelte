<script lang="ts">
	import { onMount, onDestroy } from "svelte";
	import { page } from "$app/stores";
	import { t } from "svelte-i18n";

	let container: HTMLDivElement;
	let root: any;
	let loading = true;

	onMount(async () => {
		try {
			// 动态导入 React 和 ReactDOM 模块以及主 React 工作台组件
			const [React, ReactDOM, { GridWorkspace }] = await Promise.all([
				import("react"),
				import("react-dom/client"),
				import("../../../../pages/GridWorkspace")
			]);

			if (container) {
				root = ReactDOM.default.createRoot(container);
				root.render(
					React.default.createElement(GridWorkspace, {
						database: $page.params.database || ""
					})
				);
				loading = false;
			}
		} catch (err) {
			console.error("加载多维表格 React 组件失败:", err);
			loading = false;
		}
	});

	onDestroy(() => {
		if (root) {
			root.unmount();
		}
	});
</script>

<svelte:head>
	<title>{$page.params.database} 多维表格工作台 | {$t("d1-manager.name")}</title>
</svelte:head>

<div class="h-full w-full relative flex flex-col">
	{#if loading}
		<div class="absolute inset-0 flex items-center justify-center bg-base-100/50 z-10">
			<div class="flex flex-col items-center gap-3">
				<span class="loading loading-spinner loading-lg text-primary"></span>
				<span class="text-sm font-semibold opacity-70">加载多维表格中...</span>
			</div>
		</div>
	{/if}
	
	<!-- React 挂载的目标节点 -->
	<div class="flex-1 w-full h-full min-h-0 min-w-0" bind:this={container}></div>
</div>
