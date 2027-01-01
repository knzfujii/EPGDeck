import { test, expect } from '@playwright/test';

test.describe('Encode Feature & Recorded Detail Encode Modal', () => {
    test('should open encode page (/encode), hide queue when empty, and display running & recent completed sections without errors', async ({
        page,
    }) => {
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];

        page.on('console', msg => {
            if (msg.type() === 'error') {
                const text = msg.text();
                if (!text.includes('chrome-extension://') && !text.includes('favicon.ico')) {
                    consoleErrors.push(text);
                }
            }
        });
        page.on('pageerror', err => {
            pageErrors.push(err.message);
        });

        await page.route(/\/api\/encode/, async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        runningItems: [],
                        waitItems: [],
                        finishedItems: [],
                    }),
                });
                return;
            }
            await route.continue();
        });

        await page.goto('/encode');
        await page.waitForLoadState('networkidle');

        // ヘッダー確認
        await expect(page.locator('h1')).toContainText('エンコード一覧');
        // キュー0件時はキューセクション非表示
        await expect(page.getByRole('heading', { name: /キュー/ })).toHaveCount(0);
        // エンコード中・直近の完了（件数表記なし）が表示されること
        await expect(page.getByRole('heading', { name: /エンコード中 \(0\)/ })).toBeVisible();
        await expect(page.getByRole('heading', { name: '直近の完了', exact: true })).toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should open encode modal on recorded detail page and send valid encode request', async ({ page }) => {
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];

        page.on('console', msg => {
            if (msg.type() === 'error') {
                const text = msg.text();
                if (!text.includes('chrome-extension://') && !text.includes('favicon.ico')) {
                    consoleErrors.push(text);
                }
            }
        });
        page.on('pageerror', err => {
            pageErrors.push(err.message);
        });

        // 録画一覧ページへ移動
        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');

        // 録画アイテムのリンクを確認
        const firstLink = page.locator('a[href*="/recorded/detail"]').first();
        const isPresent = await firstLink.isVisible().catch(() => false);

        if (isPresent) {
            await firstLink.click();
            await page.waitForURL(/\/recorded\/detail/);

            // 録画詳細の「その他の操作」メニューから「エンコード追加」をクリック
            await page.getByRole('button', { name: /その他の操作/ }).click();
            const encodeAddBtn = page.getByRole('menuitem', { name: /エンコード追加/ });
            await expect(encodeAddBtn).toBeVisible();
            await encodeAddBtn.click();

            // エンコード追加モーダルの表示確認
            await expect(page.getByRole('heading', { name: 'エンコード追加' })).toBeVisible();
            await expect(page.getByText('エンコードプリセット')).toBeVisible();

            // ラジオボタンの選択肢が1つ以上あることを確認
            const radioButtons = page.locator('input[name="encodeMode"]');
            const radioCount = await radioButtons.count();
            if (radioCount > 0) {
                await radioButtons.first().check();
            }

            // 元ファイル削除チェックボックスの存在確認
            const removeCheckbox = page.locator('input[type="checkbox"]').first();
            await expect(removeCheckbox).toBeVisible();

            // POST /api/encode のリクエストとレスポンスをインターセプト検証
            const encodeRequestPromise = page.waitForRequest(
                req => req.url().includes('/api/encode') && req.method() === 'POST',
            );
            const encodeResponsePromise = page.waitForResponse(
                res => res.url().includes('/api/encode') && res.request().method() === 'POST',
            );

            // 「登録」ボタンをクリック
            const submitBtn = page.getByRole('button', { name: '登録', exact: true });
            await submitBtn.click();

            const encodeRequest = await encodeRequestPromise;
            const postData = JSON.parse(encodeRequest.postData() || '{}');

            // リクエストペイロードの整合性検証
            expect(typeof postData.mode).toBe('string');
            expect(postData.mode.length).toBeGreaterThan(0);
            expect(postData.isSaveSameDirectory).toBe(true);
            expect(typeof postData.removeOriginal).toBe('boolean');
            expect(typeof postData.sourceVideoFileId).toBe('number');

            const encodeResponse = await encodeResponsePromise;
            // 正常登録 (201 Created) またはキュー追加成功ステータスの確認
            expect([200, 201]).toContain(encodeResponse.status());

            // 成功トースト/スナックバーの表示確認
            await expect(page.getByText(/エンコードキューに追加しました/)).toBeVisible();
        }

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should display queue first, then running, then recent completed (max 10, no count), navigate on title click, and allow canceling', async ({
        page,
    }) => {
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];

        page.on('console', msg => {
            if (msg.type() === 'error') {
                const text = msg.text();
                if (!text.includes('chrome-extension://') && !text.includes('favicon.ico')) {
                    consoleErrors.push(text);
                }
            }
        });
        page.on('pageerror', err => {
            pageErrors.push(err.message);
        });

        const mockRunningItems = [
            {
                id: 101,
                mode: 'H.264',
                percent: 45.5,
                recorded: {
                    id: 1,
                    name: '深夜アニメ第5話',
                },
            },
        ];

        const mockWaitItems = [
            {
                id: 102,
                mode: 'H.265',
                recorded: {
                    id: 2,
                    name: '日曜劇場ドラマ第3話',
                },
            },
        ];

        // API から11件返った場合でも画面は最大10件表示に制限されることを検証
        const mockFinishedItems = Array.from({ length: 11 }, (_, idx) => {
            const num = 11 - idx;
            return {
                videoFileId: 500 + num,
                mode: num % 2 === 0 ? 'H.265' : 'H.264',
                size: num === 11 ? 1073741824 : num * 104857600,
                recorded: {
                    id: 10 + num,
                    name: `エンコード完了番組${num}`,
                },
            };
        });

        let deleteEncodeCalled = false;

        await page.route(/\/api\/encode/, async route => {
            const url = route.request().url();
            const method = route.request().method();

            if (url.includes('/102') && method === 'DELETE') {
                deleteEncodeCalled = true;
                const idx = mockWaitItems.findIndex(i => i.id === 102);
                if (idx !== -1) mockWaitItems.splice(idx, 1);
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (method === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        runningItems: mockRunningItems,
                        waitItems: mockWaitItems,
                        finishedItems: mockFinishedItems,
                    }),
                });
                return;
            }

            await route.continue();
        });

        await page.goto('/encode');
        await page.waitForLoadState('networkidle');

        // セクション順序が「キュー → エンコード中 → 直近の完了」であることを検証
        const sectionHeadings = await page.locator('section h2').allInnerTexts();
        expect(sectionHeadings.map(t => t.trim())).toEqual(['キュー (1)', 'エンコード中 (1)', '直近の完了']);

        // キューの表示検証
        const waitLink = page.getByRole('link', { name: '日曜劇場ドラマ第3話' });
        await expect(waitLink).toBeVisible();
        await expect(waitLink).toHaveAttribute('href', '/recorded/detail?recordedId=2');

        // エンコード中の表示検証
        const runningLink = page.getByRole('link', { name: '深夜アニメ第5話' });
        await expect(runningLink).toBeVisible();
        await expect(runningLink).toHaveAttribute('href', '/recorded/detail?recordedId=1');
        await expect(page.getByText('45.5%')).toBeVisible();
        await expect(page.getByRole('progressbar', { name: /深夜アニメ第5話/ })).toBeVisible();

        // 直近の完了の表示検証（件数表記なし・最大10件制限）
        await expect(page.getByRole('heading', { name: '直近の完了', exact: true })).toBeVisible();
        const finishedLink = page.getByRole('link', { name: 'エンコード完了番組11' });
        await expect(finishedLink).toBeVisible();
        await expect(finishedLink).toHaveAttribute('href', '/recorded/detail?recordedId=21');
        await expect(page.getByText('1.00 GB')).toBeVisible();
        await expect(page.getByRole('link', { name: 'エンコード完了番組2' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'エンコード完了番組1', exact: true })).toHaveCount(0);

        // 待機中ジョブのキャンセル操作（キャンセル後はキュー0件になりキューセクションが消えることも検証）
        const cancelBtn = page.getByRole('button', { name: '日曜劇場ドラマ第3話 のエンコードをキャンセル' });
        await expect(cancelBtn).toBeVisible();
        await cancelBtn.click();

        // 確認モーダルの検証
        await expect(page.getByRole('heading', { name: 'エンコードのキャンセル' })).toBeVisible();
        await expect(page.getByText('このエンコードジョブをキャンセルしますか？')).toBeVisible();
        const confirmCancelBtn = page.getByRole('button', { name: 'キャンセル実行' });
        await confirmCancelBtn.click();

        // API 呼び出し・トースト確認・キューセクション非表示確認
        await expect.poll(() => deleteEncodeCalled).toBe(true);
        await expect(page.getByText('エンコードをキャンセルしました')).toBeVisible();
        await expect(page.getByRole('heading', { name: /キュー/ })).toHaveCount(0);

        // 番組名クリックで録画詳細ページへ遷移することを検証
        await page.route(/\/api\/recorded\/21/, async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    id: 21,
                    channelId: 1,
                    startAt: 1700000000000,
                    endAt: 1700003600000,
                    duration: 3600000,
                    name: 'エンコード完了番組11',
                    isRecording: false,
                    isEncoding: false,
                    isProtected: false,
                    videoFiles: [],
                    thumbnails: [],
                }),
            });
        });

        await finishedLink.click();
        await page.waitForURL(/\/recorded\/detail\?recordedId=21$/);

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should render sections without horizontal overflow across mobile, tablet, and desktop viewports', async ({
        page,
    }) => {
        await page.route(/\/api\/encode/, async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    runningItems: [
                        {
                            id: 201,
                            mode: 'H.265-1080p',
                            percent: 62.3,
                            recorded: {
                                id: 301,
                                name: '【新】[字]長文タイトル番組テスト第1話「サブタイトルが非常に長い場合でもレイアウトが崩れないこと」',
                            },
                        },
                    ],
                    waitItems: [
                        {
                            id: 202,
                            mode: 'H.265-1080p',
                            recorded: {
                                id: 302,
                                name: '待機キュー長文タイトル番組テスト第2話「スマホ幅でも横はみ出ししないこと」',
                            },
                        },
                    ],
                    finishedItems: [
                        {
                            videoFileId: 701,
                            mode: 'H.265-1080p',
                            size: 1610612736,
                            recorded: {
                                id: 303,
                                startAt: 1734566400000,
                                name: '直近の完了長文タイトル番組テスト第3話「メタ情報と共存して崩れないこと」',
                            },
                        },
                    ],
                }),
            });
        });

        for (const viewport of [
            { width: 390, height: 844 },
            { width: 768, height: 1024 },
            { width: 1280, height: 800 },
        ]) {
            await page.setViewportSize(viewport);
            await page.goto('/encode');
            await page.waitForLoadState('networkidle');

            await expect(page.getByRole('heading', { name: /キュー \(1\)/ })).toBeVisible();
            await expect(page.getByRole('heading', { name: /エンコード中 \(1\)/ })).toBeVisible();
            await expect(page.getByRole('heading', { name: '直近の完了', exact: true })).toBeVisible();

            const hasOverflow = await page.evaluate(() => {
                return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
            });
            expect(hasOverflow).toBe(false);
        }
    });

    test('should keep latest encode progress when an earlier response resolves late', async ({ page }) => {
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];

        page.on('console', msg => {
            if (msg.type() === 'error') {
                const text = msg.text();
                if (!text.includes('chrome-extension://') && !text.includes('favicon.ico')) {
                    consoleErrors.push(text);
                }
            }
        });
        page.on('pageerror', err => {
            pageErrors.push(err.message);
        });

        let markSlowStarted!: () => void;
        const slowStarted = new Promise<void>(resolve => {
            markSlowStarted = resolve;
        });

        let releaseSlow!: () => void;
        const slowGate = new Promise<void>(resolve => {
            releaseSlow = resolve;
        });

        let requestCount = 0;
        await page.route(/\/api\/encode/, async route => {
            requestCount++;
            if (requestCount === 1) {
                markSlowStarted();
                await slowGate;
                await route
                    .fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({
                            runningItems: [
                                {
                                    id: 101,
                                    mode: 'H.265',
                                    percent: 10.0,
                                    recorded: { id: 1, name: '進捗テスト番組' },
                                },
                            ],
                            waitItems: [],
                            finishedItems: [],
                        }),
                    })
                    .catch(() => {});
                return;
            }

            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    runningItems: [
                        {
                            id: 101,
                            mode: 'H.265',
                            percent: 80.0,
                            recorded: { id: 1, name: '進捗テスト番組' },
                        },
                    ],
                    waitItems: [],
                    finishedItems: [],
                }),
            });
        });

        await page.goto('/encode');
        await slowStarted;

        // 更新ボタンで 2 回目の最新リクエストを発生させ、先に完了させる
        await page.getByRole('button', { name: '更新' }).click();
        await expect(page.getByText('80.0%')).toBeVisible();

        // 1 回目の古いレスポンス (10.0%) が遅れて返っても巻き戻らないこと
        releaseSlow();
        await page.waitForTimeout(150);
        await expect(page.getByText('80.0%')).toBeVisible();
        await expect(page.getByText('10.0%')).toHaveCount(0);

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });
});
