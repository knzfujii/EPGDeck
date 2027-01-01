<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import { router } from '../lib/router.svelte';
    import { snackbar } from '../lib/stores/snackbar.svelte';
    import { confirmDialog } from '../lib/stores/confirm.svelte';
    import { socketStore } from '../lib/stores/socket.svelte';
    import { readOnlyStore } from '../lib/stores/readOnly.svelte';
    import { formatDate, formatSize } from '../lib/utils/format';
    import api from '@/lib/apiClient';
    import type * as apid from '../../../api';
    import { Film, Clock, CheckCircle2, Trash2, RefreshCw } from '@lucide/svelte';
    import ReadOnlyGuard from '../lib/components/common/ReadOnlyGuard.svelte';
    import Button from '../lib/components/common/Button.svelte';
    import IconButton from '../lib/components/common/IconButton.svelte';

    const MAX_FINISHED_ITEMS = 10;

    let running = $state<apid.EncodeProgramItem[]>([]);
    let waitList = $state<apid.EncodeProgramItem[]>([]);
    let finishedList = $state<apid.EncodedProgramItem[]>([]);
    let isLoading = $state(true);

    $effect(() => {
        if (!readOnlyStore.canViewEncode) {
            router.replace('/recorded');
        }
    });

    let unsubscribeSockets: (() => void)[] = [];
    let encodeFetchSeq = 0;
    let activeEncodeController: AbortController | null = null;
    let isDestroyed = false;

    async function fetchEncode(isSilent = false) {
        const requestSeq = ++encodeFetchSeq;
        activeEncodeController?.abort();
        const controller = new AbortController();
        activeEncodeController = controller;

        if (!isSilent) isLoading = true;
        try {
            const res = await api.encode.$get(
                { query: { isHalfWidth: true } },
                { init: { signal: controller.signal } },
            );
            if (isDestroyed || requestSeq !== encodeFetchSeq || controller.signal.aborted) return;

            if (res.ok) {
                const data = await res.json();
                if (isDestroyed || requestSeq !== encodeFetchSeq || controller.signal.aborted) return;

                running = data.runningItems || [];
                waitList = data.waitItems || [];
                finishedList = (data.finishedItems || []).slice(0, MAX_FINISHED_ITEMS);
            }
        } catch (e) {
            if (isDestroyed || controller.signal.aborted || requestSeq !== encodeFetchSeq) return;
            console.error('Failed to fetch encode', e);
            if (!isSilent) snackbar.open({ text: 'エンコード情報の取得に失敗しました', color: 'error' });
        } finally {
            if (activeEncodeController === controller) {
                activeEncodeController = null;
            }
            if (!isDestroyed && requestSeq === encodeFetchSeq) {
                isLoading = false;
            }
        }
    }

    onMount(() => {
        if (!readOnlyStore.canViewEncode) {
            router.replace('/recorded');
            return;
        }
        void fetchEncode();

        // Socket.IO によるエンコード進捗通知・ステータス更新・再接続を受信
        unsubscribeSockets = [
            socketStore.on('updateEncode', () => {
                void fetchEncode(true);
            }),
            socketStore.on('updateStatus', () => {
                void fetchEncode(true);
            }),
            socketStore.on('connect', () => {
                void fetchEncode(true);
            }),
        ];
    });

    onDestroy(() => {
        isDestroyed = true;
        encodeFetchSeq++;
        activeEncodeController?.abort();
        activeEncodeController = null;
        for (const unsub of unsubscribeSockets) {
            unsub();
        }
        unsubscribeSockets = [];
    });

    function getRecordedDetailUrl(recordedId: number): string {
        return `/recorded/detail?recordedId=${recordedId}`;
    }

    function handleProgramLinkClick(e: MouseEvent, recordedId: number) {
        // 修飾キー併用や中クリック時はブラウザ標準の別タブ遷移を維持
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
            return;
        }
        e.preventDefault();
        router.push(getRecordedDetailUrl(recordedId));
    }

    function clampPercent(percent: number): number {
        return Math.min(100, Math.max(0, percent));
    }

    function formatPercent(percent: number): string {
        return (Math.floor(clampPercent(percent) * 10) / 10).toFixed(1);
    }

    async function cancelEncode(id: number) {
        const ok = await confirmDialog({
            title: 'エンコードのキャンセル',
            message: 'このエンコードジョブをキャンセルしますか？',
            confirmText: 'キャンセル実行',
            cancelText: '戻る',
            isDestructive: true,
        });
        if (!ok) return;

        try {
            await api.encode[':encodeId'].$delete({ param: { encodeId: String(id) } });
            snackbar.open({ text: 'エンコードをキャンセルしました', color: 'success' });
            void fetchEncode();
        } catch (e) {
            console.error('Cancel encode error', e);
            snackbar.open({ text: 'エンコードのキャンセルに失敗しました', color: 'error' });
        }
    }
</script>

{#if !readOnlyStore.canViewEncode}
    <ReadOnlyGuard
        description="エンコード一覧の閲覧は制限されています。録画一覧へリダイレクトします..."
        returnPath="/recorded"
        returnText="録画一覧へ"
    />
{:else}
    <div class="flex flex-col gap-4 sm:gap-5 w-full max-w-full min-w-0">
        <!-- ヘッダー -->
        <div
            class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
            <div class="min-w-0">
                <h1 class="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                    <Film size={20} class="text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    エンコード一覧
                </h1>
                <p class="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    キュー
                    <span class="font-bold text-slate-900 dark:text-slate-100">{waitList.length}</span>
                    件 / エンコード中
                    <span class="font-bold text-slate-900 dark:text-slate-100">{running.length}</span>
                    件
                </p>
            </div>
            <Button variant="secondary" onclick={() => fetchEncode()} class="whitespace-nowrap shrink-0">
                <RefreshCw size={14} class={isLoading ? 'animate-spin' : ''} aria-hidden="true" /> 更新
            </Button>
        </div>

        <!-- キュー（1件以上ある時のみ先頭表示） -->
        {#if waitList.length > 0}
            <section
                class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
                <div class="flex items-center justify-between gap-2">
                    <h2
                        class="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100"
                    >
                        <Clock size={16} class="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                        <span>キュー ({waitList.length})</span>
                    </h2>
                </div>

                <ul role="list" class="mt-3 flex flex-col gap-2">
                    {#each waitList as item (item.id)}
                        <li
                            class="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-3 text-xs sm:text-sm dark:border-slate-800 dark:bg-slate-800/40"
                        >
                            <div class="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                                <span
                                    class="inline-block w-fit shrink-0 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-900/60"
                                >
                                    {item.mode || 'MP4'}
                                </span>
                                {#if item.recorded?.id}
                                    <a
                                        href={getRecordedDetailUrl(item.recorded.id)}
                                        onclick={e => handleProgramLinkClick(e, item.recorded.id)}
                                        class="min-w-0 font-bold text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 hover:underline break-words line-clamp-2 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors"
                                    >
                                        {item.recorded.name}
                                    </a>
                                {:else}
                                    <span class="min-w-0 font-bold text-slate-800 dark:text-slate-200 break-words">
                                        {item.recorded?.name}
                                    </span>
                                {/if}
                            </div>
                            {#if !readOnlyStore.isReadOnly}
                                <IconButton
                                    variant="danger-outline"
                                    size="sm"
                                    onclick={() => cancelEncode(item.id)}
                                    class="mr-1 shrink-0"
                                    title="キャンセル"
                                    aria-label={`${item.recorded?.name ?? 'エンコード'} のエンコードをキャンセル`}
                                >
                                    <Trash2 size={15} aria-hidden="true" />
                                </IconButton>
                            {/if}
                        </li>
                    {/each}
                </ul>
            </section>
        {/if}

        <!-- エンコード中 -->
        <section
            class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
            <div class="flex items-center justify-between gap-2">
                <h2 class="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    <Film size={16} class="text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span>エンコード中 ({running.length})</span>
                </h2>
            </div>

            {#if running.length === 0}
                <p class="py-6 text-center text-xs sm:text-sm text-slate-400">現在エンコード中の番組はありません</p>
            {:else}
                <ul role="list" class="mt-3 flex flex-col gap-3">
                    {#each running as item (item.id)}
                        <li
                            class="rounded-xl border border-slate-100 bg-slate-50/50 p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-800/40 flex flex-col gap-2.5"
                        >
                            <div class="flex items-start justify-between gap-3">
                                <div class="min-w-0 flex-1">
                                    <span
                                        class="inline-block rounded-md bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-900/60"
                                    >
                                        {item.mode || 'MP4'}
                                    </span>
                                    <h3
                                        class="mt-1.5 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100"
                                    >
                                        {#if item.recorded?.id}
                                            <a
                                                href={getRecordedDetailUrl(item.recorded.id)}
                                                onclick={e => handleProgramLinkClick(e, item.recorded.id)}
                                                class="break-words text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 hover:underline rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors"
                                            >
                                                {item.recorded.name}
                                            </a>
                                        {:else}
                                            <span class="break-words">{item.recorded?.name}</span>
                                        {/if}
                                    </h3>
                                </div>
                                {#if !readOnlyStore.isReadOnly}
                                    <IconButton
                                        variant="danger-outline"
                                        onclick={() => cancelEncode(item.id)}
                                        class="mr-1 shrink-0"
                                        title="キャンセル"
                                        aria-label={`${item.recorded?.name ?? 'エンコード'} のエンコードをキャンセル`}
                                    >
                                        <Trash2 size={16} aria-hidden="true" />
                                    </IconButton>
                                {/if}
                            </div>

                            {#if typeof item.percent === 'number'}
                                <div class="space-y-1.5">
                                    <div
                                        class="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400"
                                    >
                                        <span>進捗</span>
                                        <span>{formatPercent(item.percent)}%</span>
                                    </div>
                                    <progress
                                        class="encode-progress block h-2.5 w-full"
                                        value={clampPercent(item.percent)}
                                        max="100"
                                        aria-label={`${item.recorded?.name ?? 'エンコード'} の進捗`}
                                    ></progress>
                                </div>
                            {:else}
                                <p class="text-xs text-slate-500 dark:text-slate-400">
                                    この動画は進捗の表示はできません
                                </p>
                            {/if}
                        </li>
                    {/each}
                </ul>
            {/if}
        </section>

        <!-- 直近の完了（最新最大10件） -->
        <section
            class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
            <div class="flex items-center justify-between gap-2">
                <h2 class="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    <CheckCircle2
                        size={16}
                        class="text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-hidden="true"
                    />
                    <span>直近の完了</span>
                </h2>
            </div>

            {#if finishedList.length === 0}
                <p class="py-6 text-center text-xs sm:text-sm text-slate-400">完了したエンコードはありません</p>
            {:else}
                <ul role="list" class="mt-3 flex flex-col gap-2">
                    {#each finishedList as item (item.videoFileId)}
                        <li
                            class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/50 p-3 text-xs sm:text-sm dark:border-slate-800 dark:bg-slate-800/40"
                        >
                            <div class="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                                <span
                                    class="inline-block w-fit shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60"
                                >
                                    {item.mode || 'MP4'}
                                </span>
                                {#if item.recorded?.id}
                                    <a
                                        href={getRecordedDetailUrl(item.recorded.id)}
                                        onclick={e => handleProgramLinkClick(e, item.recorded.id)}
                                        class="min-w-0 font-bold text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 hover:underline break-words line-clamp-2 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors"
                                    >
                                        {item.recorded.name}
                                    </a>
                                {:else}
                                    <span class="min-w-0 font-bold text-slate-800 dark:text-slate-200 break-words">
                                        {item.recorded?.name}
                                    </span>
                                {/if}
                            </div>
                            {#if item.size > 0 || item.recorded?.startAt}
                                <div
                                    class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums"
                                >
                                    {#if item.recorded?.startAt}
                                        <span>{formatDate(item.recorded.startAt)}</span>
                                    {/if}
                                    {#if item.size > 0}
                                        <span class="font-medium text-slate-600 dark:text-slate-300">
                                            {formatSize(item.size)}
                                        </span>
                                    {/if}
                                </div>
                            {/if}
                        </li>
                    {/each}
                </ul>
            {/if}
        </section>
    </div>
{/if}

<style>
    .encode-progress {
        appearance: none;
        border: 0 solid;
        border-radius: 9999px;
        overflow: clip;
        background-color: var(--color-slate-200, #e2e8f0);
    }

    :global(.dark) .encode-progress {
        background-color: var(--color-slate-700, #334155);
    }

    .encode-progress::-webkit-progress-bar {
        background: transparent;
    }

    .encode-progress::-webkit-progress-value {
        background-color: var(--color-blue-600, #2563eb);
        border-radius: 9999px;
        transition: inline-size 0.3s ease;
    }

    .encode-progress::-moz-progress-bar {
        background-color: var(--color-blue-600, #2563eb);
        border-radius: 9999px;
        transition: inline-size 0.3s ease;
    }

    @media (prefers-reduced-motion: reduce) {
        .encode-progress::-webkit-progress-value {
            transition: none;
        }

        .encode-progress::-moz-progress-bar {
            transition: none;
        }
    }
</style>
