<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import { router } from '../lib/router.svelte';
    import { channelStore } from '../lib/stores/channels.svelte';
    import { socketStore } from '../lib/stores/socket.svelte';
    import { readOnlyStore } from '../lib/stores/readOnly.svelte';
    import { snackbar } from '../lib/stores/snackbar.svelte';
    import { formatDate, formatTime, formatTimeRange, formatDuration, formatSize } from '../lib/utils/format';
    import {
        isReserveCurrentlyRecording,
        executeRecordingAction,
        getReserveStatusColorClass,
        type RecordingActionType,
    } from '../lib/utils/recording';
    import { getProgress } from '../lib/utils/onair';
    import { getSmartWatchUrl } from '../lib/utils/video';
    import StreamSelectModal from '../lib/components/video/StreamSelectModal.svelte';
    import RecordingActionModal from '../lib/components/recording/RecordingActionModal.svelte';
    import Badge from '../lib/components/common/Badge.svelte';
    import Button from '../lib/components/common/Button.svelte';
    import ReadOnlyGuard from '../lib/components/common/ReadOnlyGuard.svelte';
    import { saveLastReserveTargetId, saveRuleEditReturnPath } from '../lib/navigationHistory';
    import api from '@/lib/apiClient';
    import type * as apid from '../../../api';
    import {
        Video,
        Clock,
        ArrowRight,
        AlertTriangle,
        Play,
        HardDrive,
        Server,
        ChevronDown,
        ChevronRight,
        CheckCircle2,
        AlertCircle,
        Lock,
        Square,
    } from '@lucide/svelte';

    interface DashboardReserve extends apid.ReserveItem {
        isRecording?: boolean;
    }

    interface StorageItem {
        name: string;
        available: number;
        used: number;
        total: number;
    }

    let recordingActionItem = $state<DashboardReserve | null>(null);
    let isRecordingActionModalOpen = $state(false);
    let isRecordingActionProcessing = $state(false);

    let recordedTotal = $state(0);
    let reservesTotal = $state(0);
    let storages = $state<StorageItem[]>([]);
    let isStorageOpen = $state(false);
    let latestRecorded = $state<apid.RecordedItem[]>([]);
    let upcomingReserves = $state<DashboardReserve[]>([]);
    let isAlertsOpen = $state(false);
    let conflictReserves = $state<DashboardReserve[]>([]);
    let isLoading = $state(true);

    // 再生モーダル状態
    let isStreamModalOpen = $state(false);
    let selectedItemForStream = $state<apid.RecordedItem | null>(null);

    let unsubscribeSocket: (() => void) | null = null;

    async function fetchDashboard(isSilent = false) {
        if (!isSilent) isLoading = true;
        try {
            await channelStore.fetch();
            const [recordingRes, recordedRes, reservesRes, storagesRes] = await Promise.all([
                api.recording
                    .$get({ query: { isHalfWidth: true } })
                    .then(async r => (r.ok ? await r.json() : { records: [] }))
                    .catch(() => ({ records: [] })),
                api.recorded
                    .$get({ query: { limit: 8, isHalfWidth: true } })
                    .then(async r => (r.ok ? await r.json() : { records: [], total: 0 }))
                    .catch(() => ({ records: [], total: 0 })),
                api.reserves
                    .$get({ query: { isHalfWidth: true } })
                    .then(async r => (r.ok ? await r.json() : { reserves: [], total: 0 }))
                    .catch(() => ({ reserves: [], total: 0 })),
                api.storages
                    .$get()
                    .then(async r => (r.ok ? await r.json() : { items: [] }))
                    .catch(() => ({ items: [] })),
            ]);

            const recordingList = recordingRes.records || [];
            latestRecorded = (recordedRes.records as apid.RecordedItem[]) || [];
            recordedTotal = recordedRes.total || 0;
            storages = (storagesRes.items as StorageItem[]) || [];

            // 予約一覧に録画中フラグを付与
            const now = Date.now();
            const reservesList: apid.ReserveItem[] = (reservesRes.reserves as apid.ReserveItem[]) || [];
            const mappedReserves = reservesList.map((r: apid.ReserveItem) => {
                return {
                    ...r,
                    isRecording: isReserveCurrentlyRecording(r, recordingList, now),
                };
            });
            conflictReserves = mappedReserves.filter(r => r.isConflict);
            reservesTotal = reservesRes.total || mappedReserves.length;
            upcomingReserves = mappedReserves.slice(0, 10);
        } catch (e) {
            console.error('Failed to fetch dashboard data', e);
        } finally {
            if (!isSilent) isLoading = false;
        }
    }

    async function handleRecordingAction(action: RecordingActionType) {
        if (!recordingActionItem) return;
        isRecordingActionProcessing = true;

        try {
            const success = await executeRecordingAction(recordingActionItem, action, snackbar);
            if (success) {
                isRecordingActionModalOpen = false;
                recordingActionItem = null;
                await fetchDashboard(true);
            }
        } finally {
            isRecordingActionProcessing = false;
        }
    }

    $effect(() => {
        if (!readOnlyStore.canViewDashboard) {
            router.replace('/recorded');
        }
    });

    onMount(() => {
        if (!readOnlyStore.canViewDashboard) {
            router.replace('/recorded');
            return;
        }
        fetchDashboard();
        // 30秒タイマーポーリングと Socket.IO リアルタイム通知のハイブリッド
        const interval = setInterval(() => fetchDashboard(true), 30000);

        unsubscribeSocket = socketStore.on('updateStatus', () => {
            fetchDashboard(true);
        });

        return () => {
            clearInterval(interval);
        };
    });

    onDestroy(() => {
        unsubscribeSocket?.();
    });

    function getRecordingProgress(startAt: number, endAt: number): number {
        return getProgress(startAt, endAt, Date.now());
    }

    function formatGB(bytes?: number): string {
        if (typeof bytes !== 'number' || isNaN(bytes)) return '0 GB';
        const gb = bytes / (1024 * 1024 * 1024);
        if (gb >= 1000) {
            const tb = gb / 1024;
            return `${tb.toFixed(2)} TB`;
        }
        return `${gb.toFixed(1)} GB`;
    }

    function getUsagePercent(used: number, total: number): number {
        if (!total || total === 0) return 0;
        return Math.min(100, Math.max(0, Math.round((used / total) * 100)));
    }

    const worstStorageStatus = $derived.by(() => {
        if (storages.length === 0) return null;
        let maxPercent = 0;
        let worstDriveName = storages[0].name;
        for (const st of storages) {
            const pct = getUsagePercent(st.used, st.total);
            if (pct >= maxPercent) {
                maxPercent = pct;
                worstDriveName = st.name;
            }
        }
        if (maxPercent >= 90) {
            return {
                level: 'danger' as const,
                maxPercent,
                worstDriveName,
                label: `容量逼迫 (${maxPercent}%)`,
                badgeClass:
                    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-400 dark:border-rose-900',
                iconColor: 'text-rose-600 dark:text-rose-400',
            };
        } else if (maxPercent >= 75) {
            return {
                level: 'warning' as const,
                maxPercent,
                worstDriveName,
                label: `注意 (${maxPercent}%)`,
                badgeClass:
                    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-900',
                iconColor: 'text-amber-600 dark:text-amber-400',
            };
        } else {
            return {
                level: 'healthy' as const,
                maxPercent,
                worstDriveName,
                label: `健全 (最大 ${maxPercent}%)`,
                badgeClass:
                    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-900',
                iconColor: 'text-emerald-600 dark:text-emerald-400',
            };
        }
    });

    // スマート再生トリガー（最上位MP4があれば即座に直接再生、なければ再生方法選択モーダル）
    function handleRecordedPlay(item: apid.RecordedItem) {
        const watchUrl = getSmartWatchUrl(item.id, item.videoFiles);
        if (watchUrl) {
            router.push(watchUrl);
        } else {
            selectedItemForStream = item;
            isStreamModalOpen = true;
        }
    }
</script>

{#if !readOnlyStore.canViewDashboard}
    <ReadOnlyGuard
        description="ダッシュボードの閲覧は制限されています。録画一覧へリダイレクトします..."
        returnPath="/recorded"
        returnText="録画一覧へ"
    />
{:else}
    <div class="flex flex-col gap-5 w-full max-w-full min-w-0">
        <!-- ストレージ使用状況カード (デフォルト折りたたみ) -->
        {#if storages.length > 0}
            <div
                class="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 transition overflow-hidden"
            >
                <button
                    type="button"
                    onclick={() => (isStorageOpen = !isStorageOpen)}
                    class="flex w-full items-center justify-between p-4 sm:p-5 text-left transition hover:bg-slate-50/60 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                    <div class="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                        <h2 class="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                            <HardDrive
                                size={18}
                                class={worstStorageStatus?.iconColor || 'text-blue-600 dark:text-blue-400'}
                            />
                            ストレージ容量
                        </h2>

                        <!-- 健全性ステータスバッジ (一番悪いステータス) -->
                        {#if worstStorageStatus}
                            <span
                                class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold {worstStorageStatus.badgeClass}"
                            >
                                {#if worstStorageStatus.level === 'danger'}
                                    <AlertTriangle size={13} />
                                {:else if worstStorageStatus.level === 'warning'}
                                    <AlertCircle size={13} />
                                {:else}
                                    <CheckCircle2 size={13} />
                                {/if}
                                {worstStorageStatus.label}
                            </span>
                        {/if}

                        <span class="text-sm text-slate-500 dark:text-slate-400 hidden sm:inline">
                            ({storages.length} ドライブ)
                        </span>
                    </div>

                    <div class="flex items-center gap-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                        <span>{isStorageOpen ? '閉じる' : '詳細'}</span>
                        {#if isStorageOpen}
                            <ChevronDown size={16} />
                        {:else}
                            <ChevronRight size={16} />
                        {/if}
                    </div>
                </button>

                {#if isStorageOpen}
                    <div
                        class="border-t border-slate-100 p-4 sm:p-5 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/40"
                    >
                        <div class="grid grid-cols-1 gap-4 {storages.length > 1 ? 'sm:grid-cols-2' : ''}">
                            {#each storages as st}
                                {const percent = $derived(getUsagePercent(st.used, st.total))}
                                <div
                                    class="rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-800/60"
                                >
                                    <div class="flex items-center justify-between text-sm sm:text-base">
                                        <span
                                            class="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200"
                                        >
                                            <Server size={18} class="text-blue-500" />
                                            {st.name}
                                        </span>
                                        <span
                                            class="font-bold {percent > 90
                                                ? 'text-rose-600 dark:text-rose-400'
                                                : percent > 75
                                                  ? 'text-amber-600 dark:text-amber-400'
                                                  : 'text-slate-600 dark:text-slate-300'}"
                                        >
                                            {percent}% 使用中
                                        </span>
                                    </div>

                                    <!-- プログレスバー -->
                                    <div
                                        class="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                                    >
                                        <div
                                            class="h-full rounded-full transition-all duration-500 {percent > 90
                                                ? 'bg-rose-500'
                                                : percent > 75
                                                  ? 'bg-amber-500'
                                                  : 'bg-blue-600'}"
                                            style="width: {percent}%"
                                        ></div>
                                    </div>

                                    <!-- 容量詳細数値 -->
                                    <div
                                        class="mt-3 flex items-center justify-between text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium"
                                    >
                                        <span>
                                            使用: <strong class="text-slate-800 dark:text-slate-200">
                                                {formatGB(st.used)}
                                            </strong>
                                        </span>
                                        <span>
                                            空き: <strong class="text-slate-800 dark:text-slate-200">
                                                {formatGB(st.available)}
                                            </strong>
                                        </span>
                                        <span>
                                            合計: <strong class="text-slate-800 dark:text-slate-200">
                                                {formatGB(st.total)}
                                            </strong>
                                        </span>
                                    </div>
                                </div>
                            {/each}
                        </div>
                    </div>
                {/if}
            </div>
        {/if}

        <!-- チューナー競合アコーディオン通知カード -->
        {#if conflictReserves.length > 0}
            <div
                class="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 transition overflow-hidden"
            >
                <button
                    type="button"
                    onclick={() => (isAlertsOpen = !isAlertsOpen)}
                    class="flex w-full items-center justify-between p-4 sm:p-5 text-left transition hover:bg-slate-50/60 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                    <div class="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                        <h2
                            class="flex items-center gap-2 text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100"
                        >
                            <AlertTriangle size={20} class="text-rose-500" />
                            予約の注意・警告
                        </h2>

                        <span
                            class="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-400"
                        >
                            <AlertTriangle size={13} />
                            競合 {conflictReserves.length}件
                        </span>
                    </div>

                    <div class="flex items-center gap-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                        <span>{isAlertsOpen ? '閉じる' : '詳細'}</span>
                        {#if isAlertsOpen}
                            <ChevronDown size={16} />
                        {:else}
                            <ChevronRight size={16} />
                        {/if}
                    </div>
                </button>

                {#if isAlertsOpen}
                    <div
                        class="border-t border-slate-100 p-4 sm:p-5 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/40"
                    >
                        <div class="flex flex-col gap-2">
                            <div
                                class="flex items-center justify-between pb-1 border-b border-slate-200/60 dark:border-slate-800"
                            >
                                <span
                                    class="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5"
                                >
                                    <AlertTriangle size={15} /> チューナー競合 ({conflictReserves.length}件)
                                </span>
                                <button
                                    type="button"
                                    onclick={() => router.push('/reserves')}
                                    class="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                                >
                                    予約一覧へ
                                </button>
                            </div>
                            <div class="flex flex-col gap-2">
                                {#each conflictReserves as item}
                                    <div
                                        class="flex items-center justify-between gap-2.5 rounded-xl border border-rose-100 bg-white p-3 shadow-2xs dark:border-rose-950/50 dark:bg-slate-800/60"
                                    >
                                        <div class="min-w-0 flex-1">
                                            <div class="flex items-center gap-2 flex-wrap">
                                                <span
                                                    class="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
                                                >
                                                    {channelStore.getChannelName(item.channelId)}
                                                </span>
                                                <span class="text-xs text-slate-400 whitespace-nowrap">
                                                    {formatDate(item.startAt)}
                                                    {formatTime(item.startAt)}
                                                </span>
                                            </div>
                                            <h4 class="program-title mt-1 truncate" title={item.name}>
                                                {item.name}
                                            </h4>
                                        </div>
                                        <div class="flex items-center gap-2 shrink-0">
                                            {#if !readOnlyStore.isReadOnly && item.ruleId}
                                                <button
                                                    type="button"
                                                    onclick={() => {
                                                        saveRuleEditReturnPath('/');
                                                        router.push(`/rule/edit?ruleId=${item.ruleId}`);
                                                    }}
                                                    class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                                                >
                                                    ルール編集
                                                </button>
                                            {/if}
                                            <button
                                                type="button"
                                                onclick={() => {
                                                    saveLastReserveTargetId(item.id, item.ruleId);
                                                    router.push('/reserves');
                                                }}
                                                class="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
                                            >
                                                確認 <ArrowRight size={13} />
                                            </button>
                                        </div>
                                    </div>
                                {/each}
                            </div>
                        </div>
                    </div>
                {/if}
            </div>
        {/if}

        <!-- 最新録画 & 直近の予約 2カラム -->
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <!-- 録画一覧 (再生ボタンを目立たせて配置) -->
            <div
                class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
                <div class="mb-4 flex items-center justify-between">
                    <div class="flex items-center gap-2">
                        <h2 class="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                            <Video size={18} class="text-emerald-500" />
                            録画一覧
                        </h2>
                        <span
                            class="rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                        >
                            {recordedTotal.toLocaleString()} 件
                        </span>
                    </div>
                    <button
                        type="button"
                        onclick={() => router.push('/recorded')}
                        class="flex items-center gap-1 text-sm font-bold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                    >
                        すべて <ArrowRight size={15} />
                    </button>
                </div>
                {#if isLoading}
                    <p class="py-8 text-center text-sm text-slate-400">読み込み中...</p>
                {:else if latestRecorded.length === 0}
                    <p class="py-8 text-center text-sm text-slate-400">録画データがありません</p>
                {:else}
                    <div class="flex flex-col gap-3">
                        {#each latestRecorded as item}
                            <div
                                class="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 transition hover:border-blue-200 dark:border-slate-800 dark:bg-slate-800/40"
                            >
                                <div
                                    onclick={() => router.push(`/recorded/detail?recordedId=${item.id}`)}
                                    class="min-w-0 flex-1 cursor-pointer group"
                                    role="button"
                                    tabindex="0"
                                    onkeydown={e => {
                                        if (e.key === 'Enter') router.push(`/recorded/detail?recordedId=${item.id}`);
                                    }}
                                >
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span
                                            class="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
                                        >
                                            {channelStore.getChannelName(item.channelId)}
                                        </span>
                                        <span class="text-xs text-slate-400 whitespace-nowrap">
                                            {formatTimeRange(item.startAt, item.endAt)}
                                        </span>
                                    </div>
                                    <h3
                                        class="program-title mt-1 truncate transition group-hover:text-blue-600 dark:group-hover:text-blue-400"
                                    >
                                        {item.name}
                                    </h3>
                                </div>

                                <!-- 再生ボタン (目立つ青色ボタン) -->
                                {#if readOnlyStore.canPlayRecorded(item.videoFiles)}
                                    <Button
                                        variant="primary"
                                        size="compact"
                                        onclick={e => {
                                            e.stopPropagation();
                                            handleRecordedPlay(item);
                                        }}
                                        class="shrink-0 whitespace-nowrap"
                                        title="今すぐ再生"
                                    >
                                        <Play size={14} fill="currentColor" /> 再生
                                    </Button>
                                {/if}
                            </div>
                        {/each}
                    </div>
                {/if}
            </div>

            <!-- 予約一覧 (一覧の中で録画中を自然に表現) -->
            <div
                class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
                <div class="mb-4 flex items-center justify-between">
                    <div class="flex items-center gap-2">
                        <h2 class="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                            <Clock size={18} class="text-amber-500" />
                            予約一覧
                        </h2>
                        <span
                            class="rounded-full bg-amber-50 px-3 py-1 text-sm font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                        >
                            {reservesTotal.toLocaleString()} 件
                        </span>
                    </div>
                    <button
                        type="button"
                        onclick={() => router.push('/reserves')}
                        class="flex items-center gap-1 text-sm font-bold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                    >
                        すべて <ArrowRight size={15} />
                    </button>
                </div>

                {#if isLoading}
                    <p class="py-8 text-center text-sm text-slate-400">読み込み中...</p>
                {:else if upcomingReserves.length === 0}
                    <p class="py-8 text-center text-sm text-slate-400">直近の予約はありません</p>
                {:else}
                    <div class="flex flex-col gap-3">
                        {#each upcomingReserves as item}
                            <div
                                class="flex flex-col gap-2 rounded-xl border p-3.5 transition {getReserveStatusColorClass(
                                    item,
                                ) ||
                                    'border-slate-100 bg-slate-50/50 hover:border-blue-200 dark:border-slate-800 dark:bg-slate-800/40'}"
                            >
                                <div class="flex items-center justify-between gap-3">
                                    <div
                                        onclick={() => {
                                            saveLastReserveTargetId(item.id, item.ruleId);
                                            router.push('/reserves');
                                        }}
                                        class="min-w-0 flex-1 cursor-pointer group"
                                        role="button"
                                        tabindex="0"
                                        onkeydown={e => {
                                            if (e.key === 'Enter') {
                                                saveLastReserveTargetId(item.id, item.ruleId);
                                                router.push('/reserves');
                                            }
                                        }}
                                    >
                                        <div class="flex items-center gap-2 flex-wrap">
                                            {#if item.isRecording}
                                                <Badge variant="recording" />
                                            {:else if item.isConflict}
                                                <Badge variant="conflict" text="チューナー競合" />
                                            {:else if item.isSkip}
                                                <Badge variant="skip" text="スキップ中" />
                                            {:else if item.isOverlap}
                                                <Badge variant="overlap" text="重複スキップ" />
                                            {/if}

                                            <span
                                                class="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
                                            >
                                                {channelStore.getChannelName(item.channelId)}
                                            </span>
                                            <span class="text-xs text-slate-400 whitespace-nowrap">
                                                {formatTimeRange(item.startAt, item.endAt)}
                                            </span>
                                        </div>
                                        <h3
                                            class="program-title mt-1 truncate transition group-hover:text-blue-600 dark:group-hover:text-blue-400"
                                        >
                                            {item.name}
                                        </h3>
                                    </div>

                                    {#if item.isRecording}
                                        <div class="shrink-0 flex items-center gap-2">
                                            {#if readOnlyStore.canLiveStream}
                                                <Button
                                                    variant="primary"
                                                    size="compact"
                                                    onclick={e => {
                                                        e.stopPropagation();
                                                        router.push(
                                                            `/onair/watch?channelId=${item.channelId}&type=m2tsll&mode=0`,
                                                        );
                                                    }}
                                                    class="shrink-0 whitespace-nowrap"
                                                >
                                                    <Play size={13} fill="currentColor" /> 視聴
                                                </Button>
                                            {/if}
                                            {#if !readOnlyStore.isReadOnly}
                                                <Button
                                                    variant="danger-outline"
                                                    size="compact"
                                                    onclick={e => {
                                                        e.stopPropagation();
                                                        recordingActionItem = item;
                                                        isRecordingActionModalOpen = true;
                                                    }}
                                                    class="shrink-0 whitespace-nowrap"
                                                    title="録画を停止・破棄"
                                                >
                                                    <Square size={12} fill="currentColor" /> 停止
                                                </Button>
                                            {/if}
                                        </div>
                                    {/if}
                                </div>

                                <!-- 録画中番組の進行状況バー -->
                                {#if item.isRecording}
                                    <div
                                        class="flex items-center gap-2 pt-1 border-t border-rose-200/50 dark:border-rose-900/30"
                                    >
                                        <div
                                            class="h-2 flex-1 overflow-hidden rounded-full bg-rose-200 dark:bg-rose-950"
                                        >
                                            <div
                                                class="h-full rounded-full bg-rose-600 transition-all duration-500"
                                                style="width: {getRecordingProgress(item.startAt, item.endAt)}%"
                                            ></div>
                                        </div>
                                        <span
                                            class="text-xs font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap"
                                        >
                                            {getRecordingProgress(item.startAt, item.endAt).toFixed(1)}%
                                        </span>
                                    </div>
                                {/if}
                            </div>
                        {/each}
                    </div>
                {/if}
            </div>
        </div>
    </div>
{/if}

<!-- ストリーム選択モーダル -->
{#if selectedItemForStream}
    <StreamSelectModal
        isOpen={isStreamModalOpen}
        title={selectedItemForStream.name}
        channelName={channelStore.getChannelName(selectedItemForStream.channelId)}
        recordedId={selectedItemForStream.id}
        videoFiles={selectedItemForStream.videoFiles || []}
        onClose={() => {
            isStreamModalOpen = false;
            selectedItemForStream = null;
        }}
    />
{/if}

<!-- 録画中番組の操作モーダル -->
{#if isRecordingActionModalOpen && recordingActionItem}
    <RecordingActionModal
        isOpen={isRecordingActionModalOpen}
        item={recordingActionItem}
        isProcessing={isRecordingActionProcessing}
        onClose={() => {
            isRecordingActionModalOpen = false;
            recordingActionItem = null;
        }}
        onAction={handleRecordingAction}
    />
{/if}
