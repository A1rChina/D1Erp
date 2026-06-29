<script lang="ts">
	import Icon from "@iconify/svelte";
	import { createEventDispatcher } from "svelte";

	export let demands: any[] = [];
	export let selectedForecastCode = "";
	
	const dispatch = createEventDispatcher();

	let deliveryInputMode: "single" | "batch" = "single";
	let message = "";
	let isError = false;

	// Single Entry Form state
	let singleDeliveryDate = new Date().toISOString().slice(0, 10);
	let singleDeliveryQty = 1;
	let singleRemark = "";

	// Batch Generation Form state
	let batchStartDate = new Date().toISOString().slice(0, 10);
	let batchEndDate = new Date().toISOString().slice(0, 10);
	let batchQty = 1;
	let batchMode = "daily"; // daily | interval | consolidate
	let batchIntervalDays = 1;
	let batchConsolidateDays = 2;
	let batchExcludeWeekdays: number[] = [];
	let batchRemark = "";

	function toggleWeekday(day: number) {
		if (batchExcludeWeekdays.includes(day)) {
			batchExcludeWeekdays = batchExcludeWeekdays.filter((d) => d !== day);
		} else {
			batchExcludeWeekdays = [...batchExcludeWeekdays, day];
		}
	}

	async function createDeliveryReq() {
		if (!selectedForecastCode || !singleDeliveryDate || singleDeliveryQty <= 0) {
			message = "请填写完整交付需求信息，且交付数量必须大于0";
			isError = true;
			return;
		}
		try {
			const res = await fetch("/api/delivery-requirements", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "create",
					forecast_code: selectedForecastCode,
					delivery_date: singleDeliveryDate,
					delivery_qty: singleDeliveryQty,
					remark: singleRemark
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					message = "单笔交付需求录入成功！";
					isError = false;
					singleRemark = "";
					singleDeliveryQty = 1;
					dispatch("success", { action: "create", message });
					setTimeout(() => { if (message === "单笔交付需求录入成功！") message = ""; }, 4000);
				} else {
					message = json.error || "录入失败";
					isError = true;
				}
			} else {
				message = "请求失败";
				isError = true;
			}
		} catch (err: any) {
			message = "请求失败: " + err.message;
			isError = true;
		}
	}

	async function batchGenerateDeliveryReq() {
		if (!selectedForecastCode || !batchStartDate || !batchEndDate || batchQty <= 0) {
			message = "请填写完整批量生成参数，且数量必须大于0";
			isError = true;
			return;
		}
		try {
			const res = await fetch("/api/delivery-requirements", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "batch_generate",
					forecast_code: selectedForecastCode,
					start_date: batchStartDate,
					end_date: batchEndDate,
					qty: batchQty,
					mode: batchMode,
					interval_days: batchIntervalDays,
					consolidate_days: batchConsolidateDays,
					exclude_weekdays: batchExcludeWeekdays,
					remark: batchRemark
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					message = `批量生成成功，共生成了 ${json.count} 笔交付需求！`;
					isError = false;
					batchRemark = "";
					batchQty = 1;
					batchExcludeWeekdays = [];
					dispatch("success", { action: "batch_generate", message, count: json.count });
					setTimeout(() => { if (message.startsWith("批量生成成功")) message = ""; }, 4000);
				} else {
					message = json.error || "批量生成失败";
					isError = true;
				}
			} else {
				message = "请求失败";
				isError = true;
			}
		} catch (err: any) {
			message = "批量生成失败: " + err.message;
			isError = true;
		}
	}
</script>

<div class="space-y-4">
	<!-- Message banner -->
	{#if message}
		<div class="alert {isError ? 'alert-error' : 'alert-success'} py-2 px-3 text-xs shadow-sm flex items-center justify-between rounded-lg">
			<div class="flex items-center gap-1.5">
				<Icon icon={isError ? "mdi:alert-circle-outline" : "mdi:check-circle-outline"} class="text-base" />
				<span>{message}</span>
			</div>
			<button type="button" class="btn btn-ghost btn-xs btn-square" on:click={() => (message = "")}>
				<Icon icon="mdi:close" />
			</button>
		</div>
	{/if}

	<div class="form-control w-full">
		<label class="label py-1" for="forecast-code"><span class="label-text text-xs font-bold text-base-content/70">关联 Forecast 需求 *</span></label>
		<select id="forecast-code" class="select select-bordered w-full select-sm text-xs font-semibold" bind:value={selectedForecastCode}>
			<option value="" disabled>-- 选择需求项目 --</option>
			{#each demands as d}
				<option value={d.code}>
					[{d.yearWeek}] {d.project} - {d.materialName} ({d.code})
				</option>
			{/each}
		</select>
	</div>

	<!-- Tabs for single/batch -->
	<div class="tabs tabs-boxed justify-center py-0.5 bg-base-200 rounded-lg">
		<button 
			type="button" 
			class="tab tab-xs flex-1 py-1.5 font-bold {deliveryInputMode === 'single' ? 'tab-active text-primary bg-base-100 shadow-sm' : 'text-base-content/65'}" 
			on:click={() => (deliveryInputMode = "single")}>
			单笔录入
		</button>
		<button 
			type="button" 
			class="tab tab-xs flex-1 py-1.5 font-bold {deliveryInputMode === 'batch' ? 'tab-active text-primary bg-base-100 shadow-sm' : 'text-base-content/65'}" 
			on:click={() => (deliveryInputMode = "batch")}>
			批量生成
		</button>
	</div>

	{#if deliveryInputMode === 'single'}
		<!-- Single Form -->
		<form on:submit|preventDefault={createDeliveryReq} class="space-y-3 p-4 bg-base-200/25 rounded-xl border border-base-200/80">
			<div class="form-control w-full">
				<label class="label py-0.5" for="single-date"><span class="label-text text-[11px] font-bold text-base-content/65">交付日期 *</span></label>
				<input id="single-date" type="date" class="input input-bordered input-sm w-full text-xs" bind:value={singleDeliveryDate} />
			</div>

			<div class="form-control w-full">
				<label class="label py-0.5" for="single-qty"><span class="label-text text-[11px] font-bold text-base-content/65">交付数量 *</span></label>
				<input id="single-qty" type="number" class="input input-bordered input-sm w-full text-xs font-bold text-primary" bind:value={singleDeliveryQty} min="1" />
			</div>

			<div class="form-control w-full">
				<label class="label py-0.5" for="single-remark"><span class="label-text text-[11px] font-bold text-base-content/65">备注</span></label>
				<input id="single-remark" type="text" class="input input-bordered input-sm w-full text-xs" placeholder="选填，特殊交付备注" bind:value={singleRemark} />
			</div>

			<div class="pt-2">
				<button class="btn btn-primary btn-sm btn-block text-xs font-bold gap-1" type="submit">
					<Icon icon="mdi:plus" />
					保存交付需求
				</button>
			</div>
		</form>
	{:else}
		<!-- Batch Form -->
		<form on:submit|preventDefault={batchGenerateDeliveryReq} class="space-y-3 p-4 bg-base-200/25 rounded-xl border border-base-200/80">
			<div class="grid grid-cols-2 gap-3">
				<div class="form-control">
					<label class="label py-0.5" for="batch-start"><span class="label-text text-[11px] font-bold text-base-content/65">开始日期 *</span></label>
					<input id="batch-start" type="date" class="input input-bordered input-sm w-full text-xs" bind:value={batchStartDate} />
				</div>
				<div class="form-control">
					<label class="label py-0.5" for="batch-end"><span class="label-text text-[11px] font-bold text-base-content/65">结束日期 *</span></label>
					<input id="batch-end" type="date" class="input input-bordered input-sm w-full text-xs" bind:value={batchEndDate} />
				</div>
			</div>

			<div class="form-control w-full">
				<label class="label py-0.5" for="batch-mode"><span class="label-text text-[11px] font-bold text-base-content/65">交付模式 *</span></label>
				<select id="batch-mode" class="select select-bordered select-sm w-full text-xs" bind:value={batchMode}>
					<option value="daily">每日等额交付</option>
					<option value="interval">特定间隔交付</option>
					<option value="consolidate">集中交付 (累积多日一次性交)</option>
				</select>
			</div>

			<div class="grid grid-cols-2 gap-3">
				<div class="form-control">
					<label class="label py-0.5" for="batch-qty"><span class="label-text text-[11px] font-bold text-base-content/65">单次交付量 *</span></label>
					<input id="batch-qty" type="number" class="input input-bordered input-sm w-full text-xs font-bold text-primary" bind:value={batchQty} min="1" />
				</div>

				{#if batchMode === 'interval'}
					<div class="form-control">
						<label class="label py-0.5" for="batch-interval"><span class="label-text text-[11px] font-bold text-base-content/65">间隔天数 *</span></label>
						<input id="batch-interval" type="number" class="input input-bordered input-sm w-full text-xs" bind:value={batchIntervalDays} min="1" />
					</div>
				{:else if batchMode === 'consolidate'}
					<div class="form-control">
						<label class="label py-0.5" for="batch-consolidate"><span class="label-text text-[11px] font-bold text-base-content/65">集中合并天数 *</span></label>
						<input id="batch-consolidate" type="number" class="input input-bordered input-sm w-full text-xs" bind:value={batchConsolidateDays} min="2" />
					</div>
				{/if}
			</div>

			<!-- Exclude Weekdays Selector -->
			<div class="form-control w-full">
				<div class="label py-0.5 pb-1">
					<span class="label-text text-[11px] font-bold text-base-content/65">排除特定星期 (红色为排除)</span>
				</div>
				<div class="flex flex-wrap gap-1">
					{#each ['日', '一', '二', '三', '四', '五', '六'] as name, i}
						{@const isExcluded = batchExcludeWeekdays.includes(i)}
						<button
							type="button"
							class="btn btn-xs {isExcluded ? 'btn-error' : 'btn-outline btn-neutral'} scale-95 px-2 py-0.5 min-h-0 h-6 text-[10px]"
							on:click={() => toggleWeekday(i)}
						>
							{name} {isExcluded ? '✖' : ''}
						</button>
					{/each}
				</div>
			</div>

			<div class="form-control w-full">
				<label class="label py-0.5" for="batch-remark"><span class="label-text text-[11px] font-bold text-base-content/65">备注</span></label>
				<input id="batch-remark" type="text" class="input input-bordered input-sm w-full text-xs" placeholder="选填，交付需求备注" bind:value={batchRemark} />
			</div>

			<div class="pt-2">
				<button class="btn btn-primary btn-sm btn-block text-xs font-bold gap-1" type="submit">
					<Icon icon="mdi:cog" />
					执行规则批量生成
				</button>
			</div>
		</form>
	{/if}
</div>
