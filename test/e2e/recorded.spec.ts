import { test, expect } from '@playwright/test';

test.describe('Recorded List Page (/recorded)', () => {
    test('should display recorded items, filter controls, view toggles, and navigate to details', async ({ page }) => {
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

        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');

        // 1. ヘッダーとタイトル
        await expect(page.locator('h1')).toContainText('録画一覧');

        // 2. 検索バーとフィルタ
        const searchInput = page.getByPlaceholder('録画を検索...');
        await expect(searchInput).toBeVisible();
        await searchInput.fill('NHK');
        await expect(searchInput).toHaveValue('NHK');
        await searchInput.clear();

        // 3. 表示切り替え (カード / テーブル)
        const viewModeButtons = page.locator('button[title*="表示"]');
        const viewBtnCount = await viewModeButtons.count();
        if (viewBtnCount > 0) {
            await viewModeButtons.first().click();
        }

        // 4. 録画カードから詳細ページへの遷移検証
        const detailLink = page.locator('a[href*="/recorded/detail"]').first();
        const hasRecordedItem = await detailLink.isVisible().catch(() => false);

        if (hasRecordedItem) {
            await detailLink.click();
            await page.waitForURL(/\/recorded\/detail/);

            // 詳細ページの要素確認
            await expect(page.locator('h1')).toBeVisible();
            await expect(page.getByRole('button', { name: /再生する/ })).toBeVisible();
            await expect(page.getByRole('button', { name: /その他の操作/ })).toBeVisible();
        }

        // 5. エラーゼロの検証
        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should support multiple selection mode and bulk operations (toggle, select all, deselect, delete modal)', async ({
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

        // モック録画データを用意
        const mockRecords = [
            {
                id: 101,
                channelId: 1,
                startAt: Date.now() - 3600000 * 3,
                endAt: Date.now() - 3600000 * 2,
                name: 'テスト番組1 (未保護)',
                description: 'テスト番組1の詳細',
                isRecording: false,
                isEncoding: false,
                isProtected: false,
                videoFiles: [{ id: 1, name: 'default', filename: 'test1.ts', type: 'ts', size: 1024 * 1024 * 100 }],
            },
            {
                id: 102,
                channelId: 1,
                startAt: Date.now() - 3600000 * 2,
                endAt: Date.now() - 3600000 * 1,
                name: 'テスト番組2 (保護中)',
                description: 'テスト番組2の詳細',
                isRecording: false,
                isEncoding: false,
                isProtected: true,
                videoFiles: [{ id: 2, name: 'default', filename: 'test2.ts', type: 'ts', size: 1024 * 1024 * 200 }],
            },
            {
                id: 103,
                channelId: 2,
                startAt: Date.now() - 3600000 * 1,
                endAt: Date.now(),
                name: 'テスト番組3 (未保護)',
                description: 'テスト番組3の詳細',
                isRecording: false,
                isEncoding: false,
                isProtected: false,
                videoFiles: [{ id: 3, name: 'default', filename: 'test3.ts', type: 'ts', size: 1024 * 1024 * 300 }],
            },
        ];

        await page.route('**/api/recorded*', async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records: mockRecords,
                        total: mockRecords.length,
                    }),
                });
            } else {
                await route.continue();
            }
        });

        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');

        // 番組が表示されていることを確認
        await expect(page.getByText('テスト番組1 (未保護)')).toBeVisible();
        await expect(page.getByText('テスト番組2 (保護中)')).toBeVisible();
        await expect(page.getByText('テスト番組3 (未保護)')).toBeVisible();

        // 1. 選択モードのトグル確認
        const selectModeBtn = page.getByRole('button', { name: /^選択$/ });
        await expect(selectModeBtn).toBeVisible();

        // フローティングバーは最初は非表示
        await expect(page.locator('text=/\\d+\\s*件選択中/')).not.toBeVisible();

        // 選択モードに切り替え
        await selectModeBtn.click();
        await expect(page.getByRole('button', { name: '選択終了' })).toBeVisible();
        await expect(page.locator('text=/0\\s*件選択中/')).toBeVisible();

        // 2. 保護番組のチェックボックスが無効化されていることを確認
        const protectedCheckbox = page.getByRole('checkbox', { name: 'テスト番組2 (保護中)を選択' });
        await expect(protectedCheckbox).toBeDisabled();

        // 3. 未保護番組を1件選択
        const item1Checkbox = page.getByRole('checkbox', { name: 'テスト番組1 (未保護)を選択' });
        await expect(item1Checkbox).not.toBeChecked();
        await item1Checkbox.click();
        await expect(item1Checkbox).toBeChecked();

        // フローティングバーが表示され、「1 件選択中」になっていることを確認
        await expect(page.locator('text=/1\\s*件選択中/')).toBeVisible();

        // 4. すべて選択ボタンをクリック（未保護番組のみが選択されることを確認）
        const selectAllBtn = page.getByRole('button', { name: 'すべて選択' });
        await expect(selectAllBtn).toBeVisible();
        await selectAllBtn.click();

        // 保護番組を除外した2件が選択される
        await expect(page.locator('text=/2\\s*件選択中/')).toBeVisible();
        const item3Checkbox = page.getByRole('checkbox', { name: 'テスト番組3 (未保護)を選択' });
        await expect(item3Checkbox).toBeChecked();
        await expect(protectedCheckbox).not.toBeChecked();

        // 5. テーブル表示に切り替えても選択状態が維持され、テーブルでも操作できることを確認
        const tableViewBtn = page.getByRole('button', { name: 'テーブル表示' });
        if (await tableViewBtn.isVisible()) {
            await tableViewBtn.click();
            await expect(page.locator('text=/2\\s*件選択中/')).toBeVisible();
        }

        // 6. 削除ボタンをクリックして確認モーダルを表示
        const bulkDeleteBtn = page.getByRole('button', { name: '削除', exact: true });
        await expect(bulkDeleteBtn).toBeVisible();
        await bulkDeleteBtn.click();

        // 確認モーダルの表示確認
        await expect(page.getByRole('heading', { name: '録画番組の一括削除' })).toBeVisible();
        await expect(page.getByText('選択した 2 件の録画番組')).toBeVisible();

        // キャンセルをクリック
        const cancelBtn = page.getByRole('button', { name: 'キャンセル' }).last();
        await cancelBtn.click();
        await expect(page.getByRole('heading', { name: '録画番組の一括削除' })).not.toBeVisible();

        // 選択状態が維持されていることを確認
        await expect(page.locator('text=/2\\s*件選択中/')).toBeVisible();

        // 7. 解除をクリック
        const deselectAllBtn = page.getByRole('button', { name: '解除', exact: true });
        await deselectAllBtn.click();

        // 0 件選択中になることを確認
        await expect(page.locator('text=/0\\s*件選択中/')).toBeVisible();

        // 8. 選択終了をクリックして選択モードを抜ける
        const exitSelectionBtn = page.getByRole('button', { name: '選択終了' });
        await exitSelectionBtn.click();
        await expect(page.getByRole('button', { name: /^選択$/ })).toBeVisible();
        await expect(page.locator('text=/\\d+\\s*件選択中/')).not.toBeVisible();

        // エラーゼロの検証
        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should execute bulk deletion of selected items via API and display success snackbar', async ({ page }) => {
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

        let records = [
            {
                id: 201,
                channelId: 1,
                startAt: Date.now() - 3600000 * 2,
                endAt: Date.now() - 3600000 * 1,
                name: '一括削除対象番組1',
                description: '説明1',
                isRecording: false,
                isEncoding: false,
                isProtected: false,
                videoFiles: [{ id: 1, name: 'default', filename: 'del1.ts', type: 'ts', size: 1024 * 1024 }],
            },
            {
                id: 202,
                channelId: 1,
                startAt: Date.now() - 3600000 * 1,
                endAt: Date.now(),
                name: '一括削除対象番組2',
                description: '説明2',
                isRecording: false,
                isEncoding: false,
                isProtected: false,
                videoFiles: [{ id: 2, name: 'default', filename: 'del2.ts', type: 'ts', size: 1024 * 1024 }],
            },
        ];

        const deletedIds: number[] = [];

        await page.route('**/api/recorded/**', async route => {
            const req = route.request();
            if (req.method() === 'DELETE') {
                const url = req.url();
                const match = url.match(/\/api\/recorded\/(\d+)/);
                if (match) {
                    const id = parseInt(match[1], 10);
                    deletedIds.push(id);
                    records = records.filter(r => r.id !== id);
                }
                await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
                return;
            }
            await route.continue();
        });

        await page.route('**/api/recorded?*', async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records,
                        total: records.length,
                    }),
                });
                return;
            }
            await route.continue();
        });

        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');

        await expect(page.getByText('一括削除対象番組1')).toBeVisible();
        await expect(page.getByText('一括削除対象番組2')).toBeVisible();

        // 選択モードに切り替え
        await page.getByRole('button', { name: /^選択$/ }).click();

        // すべて選択
        await page.getByRole('button', { name: 'すべて選択' }).click();
        await expect(page.locator('text=/2\\s*件選択中/')).toBeVisible();

        // 削除ボタンをクリック
        await page.getByRole('button', { name: '削除', exact: true }).click();

        // 確認モーダルで「2件を削除」をクリック
        const confirmDeleteBtn = page.getByRole('button', { name: '2件を削除' });
        await expect(confirmDeleteBtn).toBeVisible();
        await confirmDeleteBtn.click();

        // スナックバーで成功メッセージを確認
        await expect(page.getByText('2 件の録画を削除しました')).toBeVisible();

        // API が双方の ID で呼ばれたことを確認
        expect(deletedIds).toEqual([201, 202]);

        // 削除後に選択モードが自動終了していることを確認
        await expect(page.getByRole('button', { name: /^選択$/ })).toBeVisible();
        await expect(page.locator('text=/\\d+\\s*件選択中/')).not.toBeVisible();

        // エラーゼロの検証
        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should filter recorded items by rule and date (year/month), and allow clearing filters', async ({ page }) => {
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

        // モックルールと録画データ
        await page.route('**/api/rules?*', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    rules: [
                        { id: 10, searchOption: { keyword: 'アニメ録画ルール' } },
                        { id: 20, searchOption: { keyword: 'ドラマ録画ルール' } },
                    ],
                    total: 2,
                }),
            });
        });

        await page.route('**/api/recorded*', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    records: [
                        {
                            id: 301,
                            channelId: 1,
                            startAt: Date.now() - 3600000,
                            endAt: Date.now(),
                            name: 'ルール対象アニメ番組',
                            description: 'アニメ詳細',
                            isRecording: false,
                            isEncoding: false,
                            isProtected: false,
                            videoFiles: [],
                        },
                    ],
                    total: 1,
                }),
            });
        });

        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');

        // 1. ルール選択セレクトボックスの存在確認と選択
        const ruleSelect = page.locator('select').first();
        await expect(ruleSelect).toBeVisible();

        // ルール10を選択
        await ruleSelect.selectOption('10');
        await page.waitForURL(/ruleId=10/);

        // ルール絞り込み解除ボタン (X) が表示されることを確認
        const clearRuleBtn = page.getByTitle('ルール絞り込みを解除').first();
        await expect(clearRuleBtn).toBeVisible();

        // 解除ボタンをクリックしてリセット
        await clearRuleBtn.click();
        await expect(clearRuleBtn).not.toBeVisible();

        // 2. 年月選択セレクトボックスの操作
        const yearSelect = page.locator('select').filter({ hasText: /年/ });
        if (await yearSelect.isVisible()) {
            const currentYear = new Date().getFullYear();
            await yearSelect.selectOption(String(currentYear));

            const clearDateBtn = page.getByTitle('年月指定を解除').first();
            await expect(clearDateBtn).toBeVisible();
            await clearDateBtn.click();
            await expect(clearDateBtn).not.toBeVisible();
        }

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should display drop logs and quality metrics on recorded detail page', async ({ page }) => {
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

        // モック録画詳細データ（ドロップログ付き）
        const mockDetail = {
            id: 501,
            channelId: 1,
            startAt: Date.now() - 3600000,
            endAt: Date.now(),
            name: '品質検証対象番組 (ドロップあり)',
            description: '番組詳細情報',
            extended: { 詳細情報: 'テキスト' },
            isRecording: false,
            isEncoding: false,
            isProtected: false,
            videoFiles: [{ id: 1, name: 'TS', filename: 'drop_test.ts', type: 'ts', size: 1024 * 1024 * 50 }],
            dropLogFile: {
                id: 99,
                dropCnt: 12,
                errorCnt: 3,
                scramblingCnt: 0,
            },
        };

        await page.route('**/api/recorded/501*', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(mockDetail),
            });
        });

        await page.route('**/api/dropLogs/99', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'text/plain',
                body: 'pid: 0x0100, drop: 12, error: 3',
            });
        });

        await page.goto('/recorded/detail?recordedId=501');
        await page.waitForLoadState('networkidle');

        // 番組タイトルが表示されることを確認
        await expect(page.locator('h1')).toContainText('品質検証対象番組 (ドロップあり)');

        // ドロップログボタンをクリックしてモーダルを開く
        const dropLogBtn = page.getByRole('button', { name: 'ドロップログ' });
        await expect(dropLogBtn).toBeVisible();
        await dropLogBtn.click();

        // ドロップ情報モーダルの各メトリクスが表示されることを確認
        const dropModal = page.getByRole('dialog');
        await expect(dropModal).toBeVisible();
        await expect(dropModal.getByText('ドロップ', { exact: true })).toBeVisible();
        await expect(dropModal.getByText('12', { exact: true })).toBeVisible();
        await expect(dropModal.getByText('エラー', { exact: true })).toBeVisible();
        await expect(dropModal.getByText('3', { exact: true })).toBeVisible();
        await expect(dropModal.locator('pre')).toContainText('pid: 0x0100, drop: 12, error: 3');

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should control external player button visibility based on mobile/PC and display it next to play on mobile', async ({
        browser,
    }) => {
        // モック録画詳細データ
        const mockDetail = {
            id: 502,
            channelId: 1,
            startAt: Date.now() - 3600000,
            endAt: Date.now(),
            name: '外部プレイヤー連携検証番組',
            description: '番組詳細情報',
            extended: { 詳細情報: 'テキスト' },
            isRecording: false,
            isEncoding: false,
            isProtected: false,
            videoFiles: [{ id: 10, name: 'TS', filename: 'external_test.ts', type: 'ts', size: 1024 * 1024 * 100 }],
        };

        // 1. PC環境（デスクトップ）では外部再生ボタンが非表示であることを確認
        const pcContext = await browser.newContext();
        const pcPage = await pcContext.newPage();
        await pcPage.route('**/api/recorded/502*', async route => {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockDetail) });
        });
        await pcPage.goto('/recorded/detail?recordedId=502');
        await pcPage.waitForLoadState('networkidle');
        await expect(pcPage.getByRole('button', { name: /外部再生/ })).toHaveCount(0);
        await pcContext.close();

        // 2. モバイル環境（iPhone）では再生ボタンの次に外部再生ボタンが表示され、クリックできることを確認
        const mobileContext = await browser.newContext({
            userAgent:
                'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
            viewport: { width: 390, height: 844 },
        });
        await mobileContext.grantPermissions(['clipboard-read', 'clipboard-write']);
        const mobilePage = await mobileContext.newPage();
        await mobilePage.route('**/api/recorded/502*', async route => {
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockDetail) });
        });
        await mobilePage.goto('/recorded/detail?recordedId=502');
        await mobilePage.waitForLoadState('networkidle');

        const playBtn = mobilePage.getByRole('button', { name: /再生/ }).first();
        const externalPlayBtn = mobilePage.getByRole('button', { name: /外部再生/ }).first();

        await expect(playBtn).toBeVisible();
        await expect(externalPlayBtn).toBeVisible();
        await externalPlayBtn.click();

        await mobileContext.close();
    });

    test('should allow excluding from and re-adding to duplicate check on RecordedDetail', async ({ page }) => {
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

        const mockDetail = {
            id: 601,
            channelId: 1,
            startAt: Date.now() - 3600000,
            endAt: Date.now(),
            name: '災害特番差し替え番組',
            description: '番組詳細',
            isRecording: false,
            isEncoding: false,
            isProtected: false,
            hasDuplicateHistory: true,
            videoFiles: [{ id: 20, name: 'TS', filename: 'test.ts', type: 'ts', size: 1024 * 1024 * 10 }],
        };

        let historyDeleteCalled = false;
        let historyPostCalled = false;

        await page.route('**/api/recorded/601/history', async route => {
            if (route.request().method() === 'DELETE') {
                historyDeleteCalled = true;
                mockDetail.hasDuplicateHistory = false;
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ code: 200 }),
                });
            } else if (route.request().method() === 'POST') {
                historyPostCalled = true;
                mockDetail.hasDuplicateHistory = true;
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ code: 200 }),
                });
            } else {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ hasHistory: mockDetail.hasDuplicateHistory }),
                });
            }
        });

        await page.route('**/api/recorded/601*', async route => {
            if (route.request().url().includes('/history')) return;
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockDetail) });
        });

        await page.goto('/recorded/detail?recordedId=601');
        await page.waitForLoadState('networkidle');

        // 初期表示: 「その他の操作」メニューを開いて「重複判定から除外」が表示されることを確認
        await expect(page.getByText('重複判定対象')).toBeVisible();

        const moreBtn = page.getByRole('button', { name: 'その他の操作' });
        await expect(moreBtn).toBeVisible();
        await moreBtn.click();

        const excludeBtn = page.getByRole('menuitem', { name: /重複判定から除外/ });
        await expect(excludeBtn).toBeVisible();

        // 「重複判定から除外」をクリック -> 確認ダイアログが表示される
        await excludeBtn.click();
        await expect(page.getByRole('heading', { name: '重複判定からの除外' })).toBeVisible();
        await expect(page.getByText('二重録画防止（重複判定）の対象から除外しますか？')).toBeVisible();

        // ダイアログ内の「除外する」をクリック
        const confirmBtn = page.getByRole('button', { name: '除外する' });
        await confirmBtn.click();

        // DELETE API が呼ばれ、トーストが表示され、バッジは非表示になる
        await expect(page.getByText('重複判定から除外しました')).toBeVisible();
        expect(historyDeleteCalled).toBe(true);
        await expect(page.getByText('重複判定対象')).toHaveCount(0);

        // 「その他の操作」メニューを開き「重複判定に追加」をクリック
        await moreBtn.click();
        const addBtn = page.getByRole('menuitem', { name: /重複判定に追加/ });
        await expect(addBtn).toBeVisible();
        await addBtn.click();

        // POST API が呼ばれ、トーストが表示され、バッジが再表示される
        await expect(page.getByText('重複判定の対象に追加しました')).toBeVisible();
        expect(historyPostCalled).toBe(true);
        await expect(page.getByText('重複判定対象')).toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should open thumbnail recreation modal, specify time, and request recreation', async ({ page }) => {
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

        const mockDetail = {
            id: 701,
            name: 'サムネイル再作成テスト番組',
            description: 'サムネイル再作成の動作確認用番組',
            startAt: 1710000000000,
            endAt: 1710003600000,
            duration: 3600,
            isRecording: false,
            thumbnails: [888],
            videoFiles: [
                {
                    id: 901,
                    name: 'test_video.mp4',
                    filename: 'test_video.mp4',
                    type: 'encoded',
                    size: 104857600,
                },
            ],
            channel: {
                id: 1,
                name: 'テスト局',
                channelType: 'GR',
            },
        };

        let thumbnailPostCalled = false;
        let requestedSeconds = '';
        let requestedReplace = '';

        await page.route('**/api/recorded/701*', async route => {
            if (route.request().url().includes('/history')) {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ hasHistory: false }),
                });
                return;
            }
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockDetail) });
        });

        await page.route('**/api/thumbnails/888*', async route => {
            await route.fulfill({ status: 200, contentType: 'image/jpeg', body: Buffer.from('') });
        });

        await page.route('**/api/thumbnails/videos/901*', async route => {
            if (route.request().method() === 'POST') {
                thumbnailPostCalled = true;
                const url = new URL(route.request().url());
                requestedSeconds = url.searchParams.get('seconds') || '';
                requestedReplace = url.searchParams.get('replace') || '';
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ id: 888 }),
                });
                return;
            }
            await route.continue();
        });

        await page.goto('/recorded/detail?recordedId=701');
        await page.waitForLoadState('networkidle');

        // 「その他の操作」メニューから「サムネイル再作成...」をクリック
        const moreBtn = page.getByRole('button', { name: 'その他の操作' });
        await expect(moreBtn).toBeVisible({ timeout: 5000 });
        await moreBtn.click();

        const recreateItem = page.getByRole('menuitem', { name: /サムネイル再作成/ });
        await expect(recreateItem).toBeVisible();
        await recreateItem.click();

        // モーダルが表示されること
        const modal = page.getByRole('dialog');
        await expect(modal).toBeVisible();
        await expect(modal.getByText('サムネイル再作成')).toBeVisible();

        // 時間入力欄に「00:01:30」を入力（90秒）
        const timeInput = modal.locator('input[type="text"]');
        await timeInput.fill('00:01:30');

        // 「再作成を実行」ボタンをクリック
        const submitBtn = modal.getByRole('button', { name: /再作成を実行/ });
        await expect(submitBtn).toBeEnabled();
        await submitBtn.click();

        // API リクエストが送信され、パラメータが正しいこと
        expect(thumbnailPostCalled).toBe(true);
        expect(requestedSeconds).toBe('90');
        expect(requestedReplace).toBe('true');

        // 成功通知が表示され、モーダルが閉じること
        await expect(page.getByText('サムネイルの再作成をリクエストしました')).toBeVisible();
        await expect(modal).not.toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should allow toggling protect status and deleting single recorded item on RecordedDetail', async ({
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

        const mockRecorded = {
            id: 9901,
            ruleId: null,
            channelId: 1,
            startAt: Date.now() - 3600000,
            endAt: Date.now() - 1800000,
            duration: 1800,
            name: 'テスト特番「保護と削除の検証」',
            description: '番組保護トグルおよび個別削除のE2Eテスト用番組',
            extended: '出演: テスト太郎',
            genre1: 0,
            isProtected: false,
            hasDuplicateHistory: true,
            thumbnails: [],
            videoFiles: [
                {
                    id: 9001,
                    name: 'TS',
                    filename: 'test_protect_delete.ts',
                    type: 'ts',
                    size: 1024 * 1024 * 500,
                },
            ],
        };

        let protectCalled = false;
        let unprotectCalled = false;
        let deleteCalled = false;

        await page.route(/\/api\/recorded/, async route => {
            const url = route.request().url();
            const method = route.request().method();

            if (url.includes('/9901/protect') && method === 'PUT') {
                protectCalled = true;
                mockRecorded.isProtected = true;
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (url.includes('/9901/unprotect') && method === 'PUT') {
                unprotectCalled = true;
                mockRecorded.isProtected = false;
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (url.includes('/9901') && method === 'DELETE') {
                deleteCalled = true;
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (url.includes('/9901') && method === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(mockRecorded),
                });
                return;
            }

            if (method === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ records: [mockRecorded], total: 1 }),
                });
                return;
            }

            await route.continue();
        });

        await page.goto('/recorded/detail?recordedId=9901');
        await page.waitForLoadState('networkidle');

        // 1. 初期状態: 未保護、タイトル表示確認
        await expect(page.locator('h1')).toContainText('テスト特番「保護と削除の検証」');
        const protectBtn = page.getByRole('button', { name: '保護', exact: true });
        await expect(protectBtn).toBeVisible();

        // 「その他の操作」メニュー内に削除ボタンが表示されていること
        const moreBtn = page.getByRole('button', { name: 'その他の操作' });
        await expect(moreBtn).toBeVisible();
        await moreBtn.click();
        const deleteBtn = page.getByRole('menuitem', { name: '録画を削除' });
        await expect(deleteBtn).toBeVisible();

        // メニュー外クリックで閉じる
        await page.mouse.click(10, 10);
        await expect(deleteBtn).not.toBeVisible();

        // 2. 保護ボタンをクリック -> 保護状態へ
        await protectBtn.click();
        await expect.poll(() => protectCalled).toBe(true);
        await expect(page.getByText('番組を保護しました')).toBeVisible();

        // ボタンが「保護中」に変わり、保護中はメニュー内に削除ボタンが存在しないこと
        const unprotectBtn = page.getByRole('button', { name: '保護中' });
        await expect(unprotectBtn).toBeVisible();
        await moreBtn.click();
        await expect(page.getByRole('menuitem', { name: '録画を削除' })).not.toBeVisible();
        await page.mouse.click(10, 10);

        // 3. 「保護中」をクリック -> 保護解除へ
        await unprotectBtn.click();
        await expect.poll(() => unprotectCalled).toBe(true);
        await expect(page.getByText('保護を解除しました')).toBeVisible();

        // 4. メニューを開いて「録画を削除」をクリック -> 確認モーダル -> 削除実行
        await moreBtn.click();
        const finalDeleteBtn = page.getByRole('menuitem', { name: '録画を削除' });
        await expect(finalDeleteBtn).toBeVisible();
        await finalDeleteBtn.click();

        const confirmModal = page.getByRole('dialog');
        await expect(confirmModal.getByRole('heading', { name: '録画番組の削除' })).toBeVisible();
        await expect(confirmModal.getByText(/テスト特番「保護と削除の検証」.*を削除しますか/)).toBeVisible();

        const confirmDeleteBtn = confirmModal.getByRole('button', { name: '削除' });
        await confirmDeleteBtn.click();

        // 削除 API 呼び出し、トースト、および /recorded への自動遷移確認
        await expect.poll(() => deleteCalled).toBe(true);
        await expect(page.getByText('録画を削除しました')).toBeVisible();
        await page.waitForURL(/\/recorded$/);

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should filter recorded items by genre chips, sync search keyword with URL query, and support history back/forward', async ({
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

        const requestedQueries: Array<Record<string, string>> = [];
        await page.route('**/api/recorded?*', async route => {
            const url = new URL(route.request().url());
            const q: Record<string, string> = {};
            url.searchParams.forEach((val, key) => {
                q[key] = val;
            });
            requestedQueries.push(q);
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    records: [],
                    total: 0,
                }),
            });
        });

        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');

        // 1. ジャンルチップ「アニメ」をクリック
        const animeBtn = page.getByRole('button', { name: 'アニメ' });
        await expect(animeBtn).toBeVisible();
        await animeBtn.click();
        await page.waitForURL(/genre=7/);
        await expect(animeBtn).toHaveClass(/bg-blue-600/);

        // 2. 検索キーワードを入力して送信 (1回目のEnterで直ちにAPIがキーワード付きで発火することを検証)
        requestedQueries.length = 0;
        const searchInput = page.getByPlaceholder('録画を検索...');
        await searchInput.fill('最新アニメ');
        await searchInput.press('Enter');
        await page.waitForURL(/genre=7/);
        await expect(page).toHaveURL(/keyword=%E6%9C%80%E6%96%B0%E3%82%A2%E3%83%8B%E3%83%A1/);
        await expect.poll(() => requestedQueries.some(q => q.keyword === '最新アニメ')).toBe(true);

        // キーワード検索バッジが表示されていることを確認
        await expect(page.getByTitle('キーワード検索を解除')).toBeVisible();

        // 3. ブラウザの「戻る」で前の状態（キーワードなし、ジャンル=7）に戻る
        requestedQueries.length = 0;
        await page.goBack();
        await page.waitForURL(url => !url.searchParams.has('keyword') && url.searchParams.get('genre') === '7');
        await expect(searchInput).toHaveValue('');
        await expect.poll(() => requestedQueries.some(q => !q.keyword)).toBe(true);

        // 4. ブラウザの「進む」でキーワードあり状態に復帰
        requestedQueries.length = 0;
        await page.goForward();
        await page.waitForURL(url => url.searchParams.get('keyword') === '最新アニメ');
        await expect(searchInput).toHaveValue('最新アニメ');
        await expect.poll(() => requestedQueries.some(q => q.keyword === '最新アニメ')).toBe(true);

        // 5. ジャンル「すべて」をクリックしてジャンル絞り込みを解除
        const allGenreBtn = page.getByRole('button', { name: 'すべて' }).first();
        await allGenreBtn.click();
        await page.waitForURL(url => !url.searchParams.has('genre'));
        await expect(allGenreBtn).toHaveClass(/bg-blue-600/);

        // 6. 入力欄のクリアボタンをクリックしてクリア
        requestedQueries.length = 0;
        const clearBtn = page.getByTitle('検索をクリア');
        await expect(clearBtn).toBeVisible();
        await clearBtn.click();
        await page.waitForURL(url => !url.searchParams.has('keyword'));
        await expect(searchInput).toHaveValue('');
        await expect.poll(() => requestedQueries.some(q => !q.keyword)).toBe(true);

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should open stream select modal on recorded detail, and delete individual video file', async ({ page }) => {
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

        let videoFiles = [
            {
                id: 8001,
                name: 'TS',
                filename: 'sample_raw.ts',
                type: 'ts',
                size: 1024 * 1024 * 500,
            },
            {
                id: 8002,
                name: 'MP4',
                filename: 'sample_encoded.mp4',
                type: 'encoded',
                size: 1024 * 1024 * 100,
            },
        ];

        let deleteFileCalled = false;
        let deletedFileId: number | null = null;

        await page.route(/\/api\/recorded\/9903(\?.*)?$/, async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 9903,
                        channelId: 1,
                        startAt: Date.now() - 3600000,
                        endAt: Date.now() - 1800000,
                        duration: 1800,
                        name: '複数ファイル保持録画番組',
                        description: '個別ファイル削除とストリームモーダル検証用',
                        extended: '',
                        genre1: 7,
                        isProtected: false,
                        videoFiles,
                    }),
                });
                return;
            }
            await route.continue();
        });

        await page.route(/\/api\/videos\/8001/, async route => {
            if (route.request().method() === 'DELETE') {
                deleteFileCalled = true;
                deletedFileId = 8001;
                videoFiles = videoFiles.filter(f => f.id !== 8001);
                await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
                return;
            }
            await route.continue();
        });

        await page.goto('/recorded/detail?recordedId=9903');
        await page.waitForLoadState('networkidle');

        // 1. 詳細画面の表示確認
        await expect(page.locator('h1')).toContainText('複数ファイル保持録画番組');

        // 2. 「その他の操作」メニューから「再生オプション...」をクリックして再生方法選択モーダルが開くことを確認
        const moreBtn = page.getByRole('button', { name: 'その他の操作' });
        await expect(moreBtn).toBeVisible();
        await moreBtn.click();

        const playOptionItem = page.getByRole('menuitem', { name: /再生オプション/ });
        await expect(playOptionItem).toBeVisible();
        await playOptionItem.click();

        const streamModal = page.getByRole('dialog');
        await expect(streamModal).toBeVisible();
        await expect(streamModal.getByText('録画再生設定')).toBeVisible();

        // モーダル内のキャンセルボタンをクリックして安全に閉じる
        const cancelModalBtn = streamModal.getByRole('button', { name: 'キャンセル' });
        await cancelModalBtn.click();
        await expect(streamModal).not.toBeVisible();

        // 3. 動画ファイル一覧のTSファイル削除ボタンを検証
        await expect(page.getByText('sample_raw.ts')).toBeVisible();

        const deleteTsBtn = page.getByTitle('この動画ファイルのみ削除').first();
        await expect(deleteTsBtn).toBeVisible();
        await deleteTsBtn.click();

        // 確認モーダルが表示されること
        const confirmModal = page.getByRole('dialog');
        await expect(confirmModal.getByRole('heading', { name: '動画ファイルの削除' })).toBeVisible();
        await expect(confirmModal.getByText(/ファイル「sample_raw.ts」を削除しますか/)).toBeVisible();

        const confirmDeleteBtn = confirmModal.getByRole('button', { name: '削除' });
        await confirmDeleteBtn.click();

        // 削除 API 呼び出しとトースト確認
        await expect.poll(() => deleteFileCalled).toBe(true);
        expect(deletedFileId).toBe(8001);
        await expect(page.getByText('動画ファイルを削除しました')).toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should preserve filtering, pagination, and keyword state when returning from detail page via "戻る"', async ({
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

        const mockItem = {
            id: 9950,
            channelId: 1,
            startAt: Date.now() - 3600000,
            endAt: Date.now(),
            name: '状態復元テスト録画番組',
            description: '絞り込み・ページネーション復元の検証用番組です',
            isRecording: false,
            isEncoding: false,
            isProtected: false,
            videoFiles: [
                { id: 9951, name: 'default', filename: 'restore_test.ts', type: 'ts', size: 1024 * 1024 * 50 },
            ],
        };

        await page.route(/\/api\/recorded(\?.*)?$/, async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records: [mockItem],
                        total: 120, // 複数ページ存在するように設定
                    }),
                });
                return;
            }
            await route.continue();
        });

        await page.route(/\/api\/recorded\/9950(\?.*)?$/, async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(mockItem),
                });
                return;
            }
            await route.continue();
        });

        // 1. 絞り込み条件（キーワード、ジャンル、ページ）付きで録画一覧を開く
        await page.goto('/recorded?keyword=%E3%83%86%E3%82%B9%E3%83%88&genre=7&page=2');
        await page.waitForLoadState('networkidle');

        // 2. 検索バーにキーワードが入力され、該当番組が表示されていることを確認
        const searchInput = page.getByPlaceholder('録画を検索...');
        await expect(searchInput).toHaveValue('テスト');
        await expect(page.getByText('状態復元テスト録画番組').first()).toBeVisible();

        // 3. 録画カードをクリックして詳細画面へ遷移
        const card = page.getByText('状態復元テスト録画番組').first();
        await card.click();
        await page.waitForURL(/\/recorded\/detail\?recordedId=9950/);

        // 詳細画面が表示されていること
        await expect(page.locator('h1')).toContainText('状態復元テスト録画番組');

        // 4. 「戻る」ボタンを押下
        const backBtn = page.getByRole('button', { name: /^戻る$/ }).first();
        await expect(backBtn).toBeVisible();
        await backBtn.click();

        // 5. 元の絞り込み・ページネーション状態のURLへ復元されたことを検証
        await page.waitForURL(/\/recorded\?/);
        const currentUrl = page.url();
        expect(currentUrl).toContain('page=2');
        expect(currentUrl).toContain('keyword=');
        expect(currentUrl).toContain('genre=7');

        // 6. UI上の検索入力値および一覧表示が復元されていること
        await expect(page.getByPlaceholder('録画を検索...')).toHaveValue('テスト');
        const restoredItem = page.locator('#recorded-item-9950');
        await expect(restoredItem).toBeVisible();
        await expect(restoredItem).toBeInViewport();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should restore year/month filter state and scroll to target item when returning from detail page', async ({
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

        // 25件の録画アイテムを生成
        const manyRecords = Array.from({ length: 25 }, (_, i) => ({
            id: 8000 + i,
            channelId: 1,
            startAt: new Date(2026, 2, 10, 12, 0).getTime(),
            endAt: new Date(2026, 2, 10, 13, 0).getTime(),
            name: i === 20 ? '年月絞り込みターゲット番組' : `録画番組 ${i + 1}`,
            description: '番組概要',
            extended: {},
            genre1: 7,
            subGenre1: 0,
            videoType: 'ts',
            isRecording: false,
            isProtected: false,
            hasThumbnail: false,
            thumbnails: [],
            videoFiles: [{ id: 8000 + i, name: 'TS', filename: 'test.ts', type: 'ts', size: 1024 }],
            dropLog: null,
            tags: [],
            isNeedCheckConflict: false,
        }));

        await page.route(/\/api\/recorded(\?.*)?$/, async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records: manyRecords,
                        total: manyRecords.length,
                    }),
                });
                return;
            }
            await route.continue();
        });

        await page.route(/\/api\/recorded\/8020(\?.*)?$/, async route => {
            if (route.request().method() === 'GET') {
                const found = manyRecords.find(r => r.id === 8020);
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(found),
                });
                return;
            }
            await route.continue();
        });

        // 1. 年月絞り込み（2026年3月）付きで録画一覧を開く
        await page.goto('/recorded?year=2026&month=3');
        await page.waitForLoadState('networkidle');

        // 2. 21番目の番組（下の方: id=8020）をクリックして詳細へ遷移
        const targetItem = page.locator('#recorded-item-8020');
        await expect(targetItem).toBeVisible();
        await targetItem.click();

        await page.waitForURL(/\/recorded\/detail\?recordedId=8020/);
        await expect(page.locator('h1')).toContainText('年月絞り込みターゲット番組');

        // 3. 「戻る」ボタンを押下
        const backBtn = page.getByRole('button', { name: /^戻る$/ }).first();
        await expect(backBtn).toBeVisible();
        await backBtn.click();

        // 4. 年月クエリが維持されたURLへ復元されたことを検証
        await page.waitForURL(/\/recorded\?/);
        const currentUrl = page.url();
        expect(currentUrl).toContain('year=2026');
        expect(currentUrl).toContain('month=3');

        // 5. ターゲット番組が Viewport 内にある（スクロール復帰）ことを検証
        const restoredItem = page.locator('#recorded-item-8020');
        await expect(restoredItem).toBeVisible();
        await expect(restoredItem).toBeInViewport();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should navigate with controllable pagination (direct page input, first/last/prev/next buttons)', async ({
        page,
    }) => {
        const pageErrors: Error[] = [];
        const consoleErrors: string[] = [];
        page.on('pageerror', err => pageErrors.push(err));
        page.on('console', msg => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });

        // モックデータ (total: 120, limit: 50 -> 全3ページ)
        const mockItem = {
            id: 8888,
            channelId: 1,
            startAt: Date.now() - 3600000,
            endAt: Date.now(),
            name: 'ページネーションテスト番組',
            description: 'ページネーション動作検証用',
            isRecording: false,
            isEncoding: false,
            isProtected: false,
            videoFiles: [],
        };

        await page.route(/\/api\/recorded(\?.*)?$/, async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records: Array.from({ length: 10 }, (_, i) => ({ ...mockItem, id: 8888 + i })),
                        total: 120,
                    }),
                });
                return;
            }
            await route.continue();
        });

        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');

        // 1. 初期状態（1ページ目）の確認（上部ページャーを検証）
        const nav = page.getByRole('navigation', { name: 'ページネーション' }).first();
        await expect(nav).toBeVisible();

        const firstBtn = nav.getByRole('button', { name: '最初のページへ' });
        const prevBtn = nav.getByRole('button', { name: '前のページへ' });
        const nextBtn = nav.getByRole('button', { name: '次のページへ' });
        const lastBtn = nav.getByRole('button', { name: '最後のページへ' });

        const pageInput = nav.getByRole('spinbutton', { name: 'ページ番号を入力' });
        await expect(firstBtn).toBeDisabled();
        await expect(prevBtn).toBeDisabled();
        await expect(nextBtn).toBeEnabled();
        await expect(lastBtn).toBeEnabled();
        await expect(pageInput).toHaveValue('1');
        await expect(nav.getByText(/\/ 3/)).toBeVisible();

        // 2. 「最後」ボタンをクリックして最終ページへジャンプ
        await lastBtn.click();
        await page.waitForURL(url => url.searchParams.has('page') && url.searchParams.get('page') !== '1');
        await expect(firstBtn).toBeEnabled();
        await expect(prevBtn).toBeEnabled();
        await expect(nextBtn).toBeDisabled();
        await expect(lastBtn).toBeDisabled();
        await expect(pageInput).toHaveValue('3');

        // 3. 「最初」ボタンをクリックして 1 ページ目へジャンプ
        await firstBtn.click();
        await page.waitForURL(url => !url.searchParams.has('page') || url.searchParams.get('page') === '1');
        await expect(firstBtn).toBeDisabled();
        await expect(prevBtn).toBeDisabled();
        await expect(nextBtn).toBeEnabled();
        await expect(lastBtn).toBeEnabled();
        await expect(pageInput).toHaveValue('1');

        // 4. 常時表示の入力欄から直接ページ番号を指定してジャンプ
        await expect(pageInput).toBeVisible();
        await expect(pageInput).toHaveValue('1');

        // 2 を入力して Go ボタン押下
        await pageInput.fill('2');
        const jumpBtn = nav.getByRole('button', { name: 'Go' });
        await jumpBtn.click();

        // 2ページ目にジャンプしたことを検証
        await page.waitForURL(/\/recorded\?page=2/);
        await expect(firstBtn).toBeEnabled();
        await expect(prevBtn).toBeEnabled();
        await expect(nextBtn).toBeEnabled();
        await expect(lastBtn).toBeEnabled();
        await expect(pageInput).toHaveValue('2');

        // 5. Enter キーによる直接入力ジャンプの検証
        await pageInput.fill('1');
        await pageInput.press('Enter');
        await page.waitForURL(url => !url.searchParams.has('page') || url.searchParams.get('page') === '1');
        await expect(firstBtn).toBeDisabled();
        await expect(pageInput).toHaveValue('1');

        // 6. PC 表示（幅 1280px）ではページング後に強制スクロールされないことを検証
        const bottomNav = page.getByRole('navigation', { name: 'ページネーション' }).nth(1);
        await bottomNav.scrollIntoViewIfNeeded();
        const initialScrollTop = await page.evaluate(() => document.querySelector('main')?.scrollTop || 0);
        const bottomNextBtn = bottomNav.getByRole('button', { name: '次のページへ' });
        await bottomNextBtn.click();
        await page.waitForURL(/\/recorded\?page=2/);

        // PC では上部へ強制スクロールされず位置が維持されることを検証
        const pcScrollTop = await page.evaluate(() => document.querySelector('main')?.scrollTop || 0);
        expect(pcScrollTop).toBeGreaterThanOrEqual(initialScrollTop - 50);

        // 7. スマホ表示（幅 390px）では、ページング時に画面上端の上部ページャー位置へスクロールすることを検証
        await page.setViewportSize({ width: 390, height: 844 });
        await bottomNav.scrollIntoViewIfNeeded();
        const bottomPrevBtn = bottomNav.getByRole('button', { name: '前のページへ' });
        await bottomPrevBtn.click();
        await page.waitForURL(url => !url.searchParams.has('page') || url.searchParams.get('page') === '1');

        // スマホでは上部ページャーがビューポート最上部付近（0〜30px以内）に吸着していることを検証
        const topNav = page.getByRole('navigation', { name: 'ページネーション' }).first();
        await expect(topNav).toBeInViewport();
        const topNavBox = await topNav.boundingBox();
        const mainBox = await page.locator('main').boundingBox();
        expect(topNavBox).not.toBeNull();
        expect(mainBox).not.toBeNull();
        const distance = topNavBox!.y - mainBox!.y;
        expect(distance).toBeGreaterThanOrEqual(0);
        expect(distance).toBeLessThanOrEqual(30);

        // 8. 表示件数セレクター（10/25/50/100）の切り替え動作検証
        const limitSelect = page.getByRole('combobox', { name: '1ページの表示件数' });
        await expect(limitSelect).toBeVisible();
        await expect(limitSelect).toHaveValue('50');

        // 25 件 / 頁 に変更 -> 全 5 ページに再計算され、URLに limit=25 が反映
        await limitSelect.selectOption('25');
        await page.waitForURL(url => url.searchParams.get('limit') === '25');
        await expect(nav.getByText(/\/ 5/)).toBeVisible();
        await expect(pageInput).toHaveValue('1');

        // 10 件 / 頁 に変更 -> 全 12 ページに再計算され、URLに limit=10 が反映
        await limitSelect.selectOption('10');
        await page.waitForURL(url => url.searchParams.get('limit') === '10');
        await expect(nav.getByText(/\/ 12/)).toBeVisible();
        await expect(pageInput).toHaveValue('1');

        // 100 件 / 頁 に変更 -> 全 2 ページに再計算され、URLに limit=100 が反映
        await limitSelect.selectOption('100');
        await page.waitForURL(url => url.searchParams.get('limit') === '100');
        await expect(nav.getByText(/\/ 2/)).toBeVisible();
        await expect(pageInput).toHaveValue('1');

        // 100 件の状態から直接 10 件 / 頁 に変更（100 -> 10 遷移の検証）
        await limitSelect.selectOption('10');
        await page.waitForURL(url => url.searchParams.get('limit') === '10');
        await expect(nav.getByText(/\/ 12/)).toBeVisible();
        await expect(pageInput).toHaveValue('1');

        // 50 件 / 頁（デフォルト）に戻す -> クエリから limit が除去され全 3 ページに再計算
        await limitSelect.selectOption('50');
        await page.waitForURL(url => !url.searchParams.has('limit'));
        await expect(nav.getByText(/\/ 3/)).toBeVisible();

        // 9. limit=100 のクエリ付きで新規アクセスした状態から 10 件へ変更する検証
        await page.goto('/recorded?limit=100');
        await page.waitForLoadState('networkidle');
        const newNav = page.getByRole('navigation', { name: 'ページネーション' }).first();
        const newLimitSelect = page.getByRole('combobox', { name: '1ページの表示件数' });
        await expect(newLimitSelect).toHaveValue('100');
        await expect(newNav.getByText(/\/ 2/)).toBeVisible();

        // 100 から 10 に切り替え -> 正しく 10 件 / 全 12 ページに即座に反映されることを検証
        await newLimitSelect.selectOption('10');
        await page.waitForURL(url => url.searchParams.get('limit') === '10');
        await expect(newNav.getByText(/\/ 12/)).toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should trigger delete confirmation modal without navigating to detail page when delete button is clicked in table view', async ({
        page,
    }) => {
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];
        page.on('console', msg => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('pageerror', err => {
            pageErrors.push(err.message);
        });

        const mockItem = {
            id: 8801,
            ruleId: null,
            channelId: 1,
            startAt: Date.now() - 3600000,
            endAt: Date.now() - 1800000,
            duration: 1800,
            name: 'テーブル削除テスト番組',
            description: 'テーブル行からの直接削除検証',
            genre1: 0,
            isProtected: false,
            videoFiles: [{ id: 8001, name: 'TS', filename: 'table_delete.ts', type: 'ts', size: 1000 }],
        };

        let deleted = false;
        let deleteApiCalled = false;

        await page.route(/\/api\/recorded/, async route => {
            const url = route.request().url();
            const method = route.request().method();

            if (url.includes('/8801') && method === 'DELETE') {
                deleteApiCalled = true;
                deleted = true;
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (method === 'GET' && !url.includes('/8801/')) {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records: deleted ? [] : [mockItem],
                        total: deleted ? 0 : 1,
                    }),
                });
                return;
            }

            await route.continue();
        });

        // 1. テーブル表示モードで録画一覧を開く
        await page.goto('/recorded?isTable=true');
        await page.waitForLoadState('networkidle');

        // テーブル行が表示されていること
        const tableRow = page.locator('#recorded-item-8801');
        await expect(tableRow).toBeVisible();

        // 2. 行内の削除ボタンをクリック
        const deleteBtn = tableRow.getByRole('button', { name: '番組を削除' });
        await expect(deleteBtn).toBeVisible();
        await deleteBtn.click();

        // 3. 削除確認モーダルが表示され、詳細画面 (/recorded/detail) へ遷移していないことを検証
        const confirmModal = page.getByRole('dialog');
        await expect(confirmModal).toBeVisible();
        await expect(confirmModal.getByRole('heading', { name: '録画番組の削除' })).toBeVisible();
        expect(page.url()).not.toContain('/recorded/detail');
        expect(page.url()).toContain('/recorded');

        // 4. キャンセルをクリック -> モーダルが閉じ、依然として詳細画面に遷移していないこと
        const cancelBtn = confirmModal.getByRole('button', { name: 'キャンセル' }).last();
        await cancelBtn.click();
        await expect(confirmModal).not.toBeVisible();
        expect(page.url()).not.toContain('/recorded/detail');
        expect(deleteApiCalled).toBe(false);

        // 5. 再度削除ボタンをクリック -> モーダルで「削除」をクリック
        await deleteBtn.click();
        await expect(confirmModal).toBeVisible();
        const confirmDeleteBtn = confirmModal.getByRole('button', { name: '削除' });
        await confirmDeleteBtn.click();

        // 6. 削除APIが呼び出され、詳細画面へ飛ばずにトースト通知が表示されること
        await expect(page.getByText('録画を削除しました')).toBeVisible();
        expect(deleteApiCalled).toBe(true);
        expect(page.url()).not.toContain('/recorded/detail');

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should preserve search keyword and filters when returning from 404 non-existent recorded detail', async ({
        page,
    }) => {
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];
        page.on('console', msg => {
            if (msg.type() === 'error') {
                const text = msg.text();
                if (!text.includes('404')) {
                    consoleErrors.push(text);
                }
            }
        });
        page.on('pageerror', err => {
            pageErrors.push(err.message);
        });

        await page.route(/\/api\/recorded/, async route => {
            const url = route.request().url();
            if (url.includes('/99999')) {
                await route.fulfill({
                    status: 404,
                    contentType: 'application/json',
                    body: JSON.stringify({ error: 'Not Found' }),
                });
                return;
            }
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ records: [], total: 0 }),
                });
                return;
            }
            await route.continue();
        });

        // 1. 検索キーワードとジャンル付きで一覧画面へアクセス
        await page.goto('/recorded?keyword=%E6%9C%80%E6%96%B0%E3%82%A2%E3%83%8B%E3%83%A1&genre=7');
        await page.waitForLoadState('networkidle');
        const searchInput = page.getByPlaceholder('録画を検索...');
        await expect(searchInput).toHaveValue('最新アニメ');

        // 2. 存在しない番組詳細画面へ遷移
        await page.goto('/recorded/detail?recordedId=99999');

        // 3. トーストが表示され、元の検索状態付き一覧画面へ自動復帰することを検証
        await expect(page.getByText('番組情報が存在しないため、録画一覧に戻ります')).toBeVisible();
        await page.waitForURL(url => url.pathname === '/recorded' && url.searchParams.get('keyword') === '最新アニメ');
        expect(page.url()).toContain('genre=7');
        await expect(searchInput).toHaveValue('最新アニメ');

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should show rule edit buttons on recorded detail and navigate to rule edit page with return path', async ({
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

        const mockRecordedItem = {
            id: 9980,
            channelId: 1,
            startAt: 1774915200000,
            endAt: 1774917000000,
            name: 'ルール予約テスト録画番組',
            description: 'ルール編集リンク検証用の詳細概要',
            extended: '詳細情報テキスト',
            genre1: 7,
            videoFiles: [
                {
                    id: 101,
                    name: 'TS',
                    filename: 'test.m2ts',
                    type: 'ts',
                    size: 1024000,
                },
            ],
            ruleId: 42,
            isProtected: false,
            hasDuplicateHistory: true,
        };

        const mockRule = {
            id: 42,
            isEnable: true,
            searchOption: {
                keyword: 'ルール予約テスト',
            },
            targetOption: {},
            encodeOption: {},
            reserveOption: {
                enable: true,
                allowEndLack: true,
            },
        };

        await page.route('**/api/recorded/9980*', async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(mockRecordedItem),
                });
                return;
            }
            await route.continue();
        });

        await page.route('**/api/rules/42*', async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(mockRule),
                });
                return;
            }
            await route.continue();
        });

        await page.route('**/api/recorded?*ruleId=42*', async route => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records: [mockRecordedItem],
                        total: 1,
                    }),
                });
                return;
            }
            await route.continue();
        });

        // 1. 録画詳細画面を開く
        await page.goto('/recorded/detail?recordedId=9980');
        await page.waitForLoadState('networkidle');

        // 2. 詳細画面ヘッダーの「戻る」ボタンが表示されていることを検証（「録画一覧へ戻る」ではなく「戻る」）
        const backBtn = page.getByRole('button', { name: /^戻る$/ }).first();
        await expect(backBtn).toBeVisible();

        // 3. 番組タイトル上のバッジ列に「ルール編集」ボタンが表示されていること
        const ruleEditBtn = page.getByRole('button', { name: /ルール編集/ });
        await expect(ruleEditBtn).toBeVisible();
        await expect(ruleEditBtn).toHaveCount(1);

        // 4. 「同じルールの録画」セクションが表示されていること
        const sameRuleHeading = page.getByRole('heading', { name: /同じルールの録画/ });
        await expect(sameRuleHeading).toBeVisible();

        // 5. 「ルール編集」ボタンをクリック
        await ruleEditBtn.click();

        // 6. ルール編集画面（/rule/edit?ruleId=42）へ遷移したことを検証
        await page.waitForURL(/\/rule\/edit\?ruleId=42/);
        await expect(page.locator('h1')).toContainText('ルール編集');

        // 7. ルール編集画面の「戻る」ボタンを押すと録画詳細画面に戻ること
        const ruleEditBackBtn = page.getByRole('button', { name: /戻る/ }).first();
        await ruleEditBackBtn.click();
        await page.waitForURL(/\/recorded\/detail\?recordedId=9980/);
        await expect(page.locator('h1')).toContainText('ルール予約テスト録画番組');

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should keep latest search results when an earlier search resolves later (race condition guard)', async ({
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

        let markSlowRequestStarted!: () => void;
        const slowRequestStarted = new Promise<void>(resolve => {
            markSlowRequestStarted = resolve;
        });

        let releaseSlowResponse!: () => void;
        const slowResponseGate = new Promise<void>(resolve => {
            releaseSlowResponse = resolve;
        });

        const buildItem = (id: number, name: string) => ({
            id,
            channelId: 1,
            startAt: Date.now() - 3600000 * 2,
            endAt: Date.now() - 3600000 * 1,
            name,
            description: `${name}の説明`,
            isRecording: false,
            isEncoding: false,
            isProtected: false,
            videoFiles: [{ id, name: 'default', filename: `file_${id}.ts`, type: 'ts', size: 1024 * 1024 * 100 }],
        });

        await page.route('**/api/recorded*', async route => {
            if (route.request().method() !== 'GET') {
                await route.continue();
                return;
            }
            const url = new URL(route.request().url());
            const kw = url.searchParams.get('keyword');

            if (kw === '遅い検索') {
                markSlowRequestStarted();
                await slowResponseGate;
                await route
                    .fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({
                            records: [buildItem(9991, '遅い検索ヒット番組')],
                            total: 1,
                        }),
                    })
                    .catch(() => {});
                return;
            }

            if (kw === '速い検索') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        records: [buildItem(9992, '速い検索ヒット番組')],
                        total: 1,
                    }),
                });
                return;
            }

            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    records: [buildItem(9990, '初期番組')],
                    total: 1,
                }),
            });
        });

        await page.goto('/recorded');
        await expect(page.getByText('初期番組', { exact: true })).toBeVisible();

        const searchInput = page.getByPlaceholder('録画を検索...');

        // 1回目の検索（遅いレスポンス）を開始
        await searchInput.fill('遅い検索');
        await searchInput.press('Enter');
        await slowRequestStarted;

        // 1回目の完了前に2回目の検索（速いレスポンス）を実行
        await searchInput.fill('速い検索');
        await searchInput.press('Enter');
        await expect(page).toHaveURL(/keyword=%E9%80%9F%E3%81%84%E6%A4%9C%E7%B4%A2/);
        await expect(page.getByText('速い検索ヒット番組', { exact: true })).toBeVisible();

        // 遅延していた1回目のレスポンスを解放しても、最新（2回目）の結果が維持されること
        releaseSlowResponse();
        await page.waitForTimeout(150);

        await expect(page.getByText('速い検索ヒット番組', { exact: true })).toBeVisible();
        await expect(page.getByText('遅い検索ヒット番組', { exact: true })).not.toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should ignore Enter and Escape during IME composition in recorded search input', async ({ page }) => {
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

        const requestedKeywords: Array<string | null> = [];
        await page.route('**/api/recorded*', async route => {
            if (route.request().method() !== 'GET') {
                await route.continue();
                return;
            }
            const url = new URL(route.request().url());
            requestedKeywords.push(url.searchParams.get('keyword'));
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ records: [], total: 0 }),
            });
        });

        await page.goto('/recorded');
        await page.waitForLoadState('networkidle');
        requestedKeywords.length = 0;

        const searchInput = page.getByPlaceholder('録画を検索...');
        await searchInput.fill('変換中ワード');

        // 1. IME 変換中の Enter（isComposing: true / keyCode: 229）は無視される
        await searchInput.evaluate(el => {
            el.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }),
            );
            const safariConfirmEvent = new KeyboardEvent('keydown', {
                key: 'Enter',
                isComposing: false,
                bubbles: true,
                cancelable: true,
            });
            Object.defineProperty(safariConfirmEvent, 'keyCode', { value: 229 });
            el.dispatchEvent(safariConfirmEvent);
        });

        await page.waitForTimeout(100);
        expect(page.url()).not.toContain('keyword=');
        expect(requestedKeywords).toEqual([]);

        // 2. IME 変換中の Escape はクリアを誤爆させない
        await searchInput.evaluate(el => {
            el.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }),
            );
        });
        await expect(searchInput).toHaveValue('変換中ワード');

        // 3. 通常の Enter は従来通り検索を実行する
        await searchInput.press('Enter');
        await expect(page).toHaveURL(/keyword=%E5%A4%89%E6%8F%9B%E4%B8%AD%E3%83%AF%E3%83%BC%E3%83%89/);
        await expect.poll(() => requestedKeywords.includes('変換中ワード')).toBe(true);

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });
});
