<script lang="ts">
	import { browser } from "$app/environment";
	import { goto } from "$app/navigation";
	import { page } from "$app/stores";
	import { get } from "$lib/storage";
	import { onMount } from "svelte";
	import { locale, t } from "svelte-i18n";
	import { writable } from "svelte/store";
	import { themeChange } from "theme-change";
	import "../app.css";
	import type { LayoutData } from "./$types";
	import { preloadData } from "$app/navigation";
	import { erpSections } from "$lib/erp/modules";

	export let data: LayoutData;

	let lang = writable<string | null | undefined>(undefined);

	onMount(() => {
		themeChange(false);
		lang = get("lang", {
			default_value: window.navigator.language,
			ttl: 30 * 24 * 60 * 60 * 1000,
		});
		lang.subscribe((value) => {
			if (value) {
				locale.set(value);
			}
		});
	});

	function preload() {
		const database = $page.params.database || "";
		if (database) {
			if (data.dbms.length > 1) {
				preloadData(`/db/${database === data.dbms[0] ? data.dbms[1] : data.dbms[0]}`);
			}
		} else if (data.dbms[0]) {
			preloadData(`/db/${data.dbms[0]}`);
		}
	}

	function changeDatabase(event: Event) {
		if (!browser) return;
		const value = (event.currentTarget as HTMLSelectElement).value;
		if (value) {
			goto(`/db/${value}`);
		}
	}
</script>

<div class="flex h-full w-full flex-col">
	<div class="navbar border-base-300 bg-base-100 min-h-12 border-b px-4">
		<div class="flex-1 gap-2">
			<a class="btn-ghost btn-sm btn text-lg font-black normal-case" href="/">运营驾驶舱</a>
			<div class="dropdown">
				<button class="btn btn-ghost btn-sm" tabindex="0" type="button">业务中心</button>
				<ul
					class="menu dropdown-content bg-base-100 rounded-box border-base-300 z-20 mt-2 w-64 border p-2 shadow"
				>
					{#each erpSections as section}
						<li class="menu-title">{section.title}</li>
						{#each section.modules as module}
							<li><a href="/{module.slug}">{module.title}</a></li>
						{/each}
					{/each}
				</ul>
			</div>
			<a class="btn-ghost btn-sm btn" href="/forecast-demand">Forecast需求池</a>
			<a class="btn-ghost btn-sm btn" href="/warehouse">收货日历</a>
			<a class="btn-ghost btn-sm btn" href="/inventory">库存台账</a>
		</div>
		<div class="flex-none gap-2">
			{#if data.dbms.length > 1}
				<select
					class="select-border select select-sm w-full max-w-xs"
					value={$page.params.database || ""}
					on:click={preload}
					on:change={changeDatabase}
				>
					<option value="" disabled selected>{$t("select-database")}</option>
					{#each data.dbms as db}
						<option value={db}>{db}</option>
					{/each}
				</select>
			{:else if data.dbms[0]}
				<a class="btn btn-outline btn-sm" href="/db/{data.dbms[0]}">数据库管理</a>
			{/if}
		</div>
	</div>
	<div class="w-full flex-1 overflow-y-auto">
		<slot />
	</div>
</div>
