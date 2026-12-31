import { test, expect } from '@playwright/test';

test.describe('Search and Rules Management Pages', () => {
    test('should search programs and display search options on /search', async ({ page }) => {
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

        await page.goto('/search');
        await page.waitForLoadState('networkidle');

        // 1. ヘッダーと検索バー
        await expect(page.locator('h1')).toContainText('番組検索');
        const searchInput = page.getByPlaceholder(/番組名やキーワード/);
        await expect(searchInput).toBeVisible();

        // 2. 検索実行
        await searchInput.fill('ニュース');
        const searchButton = page.getByRole('button', { name: '検索', exact: true });
        await expect(searchButton).toBeVisible();
        await searchButton.click();

        // クエリパラメータの同期検証
        await expect(page).toHaveURL(/keyword=%E3%83%8B%E3%83%A5%E3%83%BC%E3%82%B9/);

        // 3. ルール追加ボタンの存在確認
        await expect(page.locator('form').getByRole('button', { name: 'ルール追加' })).toBeVisible();

        // 4. クリアボタンの表示確認とクリックによるクリア動作
        const clearBtn = page.getByTitle('検索をクリア');
        await expect(clearBtn).toBeVisible();
        await clearBtn.click();
        await expect(searchInput).toHaveValue('');
        await page.waitForURL(url => !url.searchParams.has('keyword'));
        await expect(clearBtn).not.toBeVisible();

        // 5. 空文字で Enter を押しても URL クエリがリセットされた状態が維持されることを検証
        await searchInput.fill('ドラマ');
        await searchInput.press('Enter');
        await expect(page).toHaveURL(/keyword=%E3%83%89%E3%83%A9%E3%83%9E/);
        await searchInput.clear();
        await searchInput.press('Enter');
        await page.waitForURL(url => !url.searchParams.has('keyword'));
        await expect(page.getByRole('button', { name: 'ルール追加' })).not.toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should prefill search input and execute search from query params', async ({ page }) => {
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

        // クエリパラメータ付きでアクセス
        await page.goto('/search?keyword=%E3%83%8B%E3%83%A5%E3%83%BC%E3%82%B9');
        await page.waitForLoadState('networkidle');

        // 検索ボックスに値がセットされ、検索が自動実行されていることを検証
        const searchInput = page.getByPlaceholder(/番組名やキーワード/);
        await expect(searchInput).toHaveValue('ニュース');
        await expect(page.locator('form').getByRole('button', { name: 'ルール追加' })).toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should allow navigating back and forth across search history with browser back/forward', async ({ page }) => {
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

        await page.goto('/search');
        await page.waitForLoadState('networkidle');

        const searchInput = page.getByPlaceholder(/番組名やキーワード/);
        const searchButton = page.getByRole('button', { name: '検索', exact: true });

        // 1回目の検索: 「ニュース」
        await searchInput.fill('ニュース');
        await searchButton.click();
        await expect(page).toHaveURL(/keyword=%E3%83%8B%E3%83%A5%E3%83%BC%E3%82%B9/);

        // 2回目の検索: 「アニメ」
        await searchInput.fill('アニメ');
        await searchButton.click();
        await expect(page).toHaveURL(/keyword=%E3%82%A2%E3%83%8B%E3%83%A1/);

        // ブラウザの戻るを実行 -> 「ニュース」の検索状態に復元
        await page.goBack();
        await expect(page).toHaveURL(/keyword=%E3%83%8B%E3%83%A5%E3%83%BC%E3%82%B9/);
        await expect(searchInput).toHaveValue('ニュース');

        // ブラウザの進むを実行 -> 「アニメ」の検索状態に復元
        await page.goForward();
        await expect(page).toHaveURL(/keyword=%E3%82%A2%E3%83%8B%E3%83%A1/);
        await expect(searchInput).toHaveValue('アニメ');

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should open rule management page (/rule) and navigate to rule edit page', async ({ page }) => {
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

        await page.goto('/rule');
        await page.waitForLoadState('networkidle');

        // 1. ルール一覧ヘッダー
        await expect(page.locator('h1')).toContainText('ルール一覧');

        // 2. ルール新規作成ボタン
        const addRuleButton = page.getByRole('button', { name: /ルール追加|新規ルール/ }).first();
        await expect(addRuleButton).toBeVisible();
        await addRuleButton.click();

        // 3. ルール編集ページ (/rule/edit) への遷移
        await page.waitForURL('**/rule/edit');
        await expect(page).toHaveURL(/\/rule\/edit(\?.*)?$/);

        // 4. 新規ルール作成ページのヘッダー確認
        await expect(page.locator('h1')).toContainText('新規自動録画ルール');

        // 5. 検索条件セクションの確認
        await expect(page.getByPlaceholder(/葬送のフリーレン/)).toBeVisible();

        // 6. 各セクション見出しの確認 (縦長レイアウト)
        await expect(page.getByRole('heading', { name: /検索条件/ })).toBeVisible();
        await expect(page.getByRole('heading', { name: /予約設定/ })).toBeVisible();
        await expect(page.getByRole('heading', { name: /録画オプション/ })).toBeVisible();

        // 詳細条件アコーディオンを展開して確認
        const detailBtn = page.getByRole('button', { name: /詳細条件/ });
        await expect(detailBtn).toBeVisible();
        await detailBtn.click();
        await expect(page.getByRole('heading', { name: /放送波・放送局/ })).toBeVisible();

        // 7. キャンセルでルール一覧に戻る
        const cancelBtn = page.getByRole('button', { name: 'キャンセル' });
        await cancelBtn.click();
        await page.waitForURL('**/rule');
        await expect(page.locator('h1')).toContainText('ルール一覧');

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should filter rules by keyword, sync URL, support browser back/forward, and clear filter', async ({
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

        const mockRules = [
            {
                id: 1,
                searchOption: { keyword: '機動戦士ガンダム' },
                reserveOption: { enable: true },
            },
            {
                id: 2,
                searchOption: { keyword: '日曜朝アニメ' },
                reserveOption: { enable: true },
            },
            {
                id: 3,
                searchOption: { keyword: 'ニュース7' },
                reserveOption: { enable: true },
                encodeOption: {
                    mode1: 'H.264',
                    mode2: 'H.265',
                    mode3: 'VP9',
                    isDeleteOriginalAfterEncode: true,
                },
            },
        ];

        await page.route('**/api/rules?*', async route => {
            const url = new URL(route.request().url());
            const kw = url.searchParams.get('keyword');
            if (kw) {
                const filtered = mockRules.filter(r => r.searchOption.keyword.includes(kw));
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ rules: filtered, total: filtered.length }),
                });
            } else {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ rules: mockRules, total: mockRules.length }),
                });
            }
        });

        await page.goto('/rule');
        await page.waitForLoadState('networkidle');

        const table = page.locator('table');

        // 1. 初期表示: 全3件
        await expect(page.locator('text=表示中: 3 件')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();
        await expect(table.getByText('日曜朝アニメ')).toBeVisible();
        await expect(table.getByText('ニュース7')).toBeVisible();
        await expect(table.getByText('H.264')).toBeVisible();
        await expect(table.getByText('H.265')).toBeVisible();
        await expect(table.getByText('VP9')).toBeVisible();
        await expect(table.getByText('TS削除')).toBeVisible();

        const searchInput = page.getByPlaceholder('ルールを検索...');
        await expect(searchInput).toBeVisible();

        // 2. キーワード検索: 「ガンダム」
        await searchInput.fill('ガンダム');
        await searchInput.press('Enter');

        // URL クエリの同期検証
        await expect(page).toHaveURL(/keyword=%E3%82%AC%E3%83%B3%E3%83%80%E3%83%A0/);
        await expect(page.locator('text=絞り込み結果: 1 件')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();
        await expect(table.getByText('日曜朝アニメ')).not.toBeVisible();

        // アクティブキーワードバッジの表示確認
        const activeBadge = page.locator('span', { hasText: 'ガンダム' }).first();
        await expect(activeBadge).toBeVisible();

        // 3. キーワード変更: 「アニメ」
        await searchInput.fill('アニメ');
        await searchInput.press('Enter');
        await expect(page).toHaveURL(/keyword=%E3%82%A2%E3%83%8B%E3%83%A1/);
        await expect(page.locator('text=絞り込み結果: 1 件')).toBeVisible();
        await expect(table.getByText('日曜朝アニメ')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).not.toBeVisible();

        // 4. ブラウザの戻る操作 -> 「ガンダム」の絞り込み状態に復元
        await page.goBack();
        await expect(page).toHaveURL(/keyword=%E3%82%AC%E3%83%B3%E3%83%80%E3%83%A0/);
        await expect(searchInput).toHaveValue('ガンダム');
        await expect(page.locator('text=絞り込み結果: 1 件')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();

        // 5. 絞り込み解除ボタンをクリック -> 全件復元
        const clearFilterBtn = page.getByRole('button', { name: '絞り込みを解除' }).first();
        await clearFilterBtn.click();
        await expect(page).toHaveURL(/\/rule(\?.*)?$/);
        await expect(page.url()).not.toContain('keyword=');
        await expect(page.locator('text=表示中: 3 件')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();
        await expect(table.getByText('ニュース7')).toBeVisible();

        // 6. 該当なしキーワードでのエンプティステート検証
        await searchInput.fill('存在しない架空タイトル');
        await searchInput.press('Enter');
        await expect(
            page.locator('text=「存在しない架空タイトル」に一致する有効なルールは見つかりませんでした'),
        ).toBeVisible();
        const emptyClearBtn = page.getByRole('button', { name: 'キーワード絞り込みを解除' });
        await expect(emptyClearBtn).toBeVisible();
        await emptyClearBtn.click();
        await expect(page.locator('text=表示中: 3 件')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();

        // 7. モバイルビューポート (390x844) での動作検証
        await page.setViewportSize({ width: 390, height: 844 });
        const mobileSearchInput = page.getByPlaceholder('ルールを検索...');
        await expect(mobileSearchInput).toBeVisible();
        await mobileSearchInput.fill('ニュース');
        await mobileSearchInput.press('Enter');
        await expect(page.locator('text=絞り込み結果: 1 件')).toBeVisible();
        // モバイルカード内にニュース7およびエンコード3種バッジが表示されていること
        const mobileCard = page.locator('.md\\:hidden').filter({ hasText: 'ニュース7' });
        await expect(mobileCard).toBeVisible();
        await expect(mobileCard.getByText('H.264')).toBeVisible();
        await expect(mobileCard.getByText('H.265')).toBeVisible();
        await expect(mobileCard.getByText('VP9')).toBeVisible();
        await expect(mobileCard.getByText('TS削除')).toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should not reset rule search filter on input clear until Enter or clear button is triggered', async ({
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

        const mockRules = [
            { id: 1, searchOption: { keyword: '機動戦士ガンダム' }, reserveOption: { enable: true } },
            { id: 2, searchOption: { keyword: '日曜朝アニメ' }, reserveOption: { enable: true } },
        ];

        await page.route('**/api/rules?*', async route => {
            const url = new URL(route.request().url());
            const kw = url.searchParams.get('keyword');
            const filtered = kw ? mockRules.filter(r => r.searchOption.keyword.includes(kw)) : mockRules;
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ rules: filtered, total: filtered.length }),
            });
        });

        await page.goto('/rule');
        await page.waitForLoadState('networkidle');

        const table = page.locator('table');
        const searchInput = page.getByPlaceholder('ルールを検索...');

        // 1. 「ガンダム」で絞り込み
        await searchInput.fill('ガンダム');
        await searchInput.press('Enter');
        await expect(page).toHaveURL(/keyword=%E3%82%AC%E3%83%B3%E3%83%80%E3%83%A0/);
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();
        await expect(table.getByText('日曜朝アニメ')).not.toBeVisible();

        // 2. 入力欄を空にしただけでは URL クエリや絞り込み状態が解除されないこと
        await searchInput.clear();
        await page.waitForTimeout(150);
        await expect(page).toHaveURL(/keyword=%E3%82%AC%E3%83%B3%E3%83%80%E3%83%A0/);
        await expect(page.locator('text=絞り込み結果: 1 件')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();
        await expect(table.getByText('日曜朝アニメ')).not.toBeVisible();

        // 3. そのまま「アニメ」を入力して Enter で絞り込み切替
        await searchInput.fill('アニメ');
        await searchInput.press('Enter');
        await expect(page).toHaveURL(/keyword=%E3%82%A2%E3%83%8B%E3%83%A1/);
        await expect(table.getByText('日曜朝アニメ')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).not.toBeVisible();

        // 4. 空にして Enter を押すと絞り込みが解除され全件表示に戻ること
        await searchInput.clear();
        await searchInput.press('Enter');
        await page.waitForURL(url => !url.searchParams.has('keyword'));
        await expect(page.locator('text=表示中: 2 件')).toBeVisible();
        await expect(table.getByText('機動戦士ガンダム')).toBeVisible();
        await expect(table.getByText('日曜朝アニメ')).toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should filter rules by status (enabled, disabled, all) with count badges and URL query sync', async ({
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

        const statusMockRules = [
            {
                id: 101,
                searchOption: { keyword: '有効ルール1' },
                reserveOption: { enable: true },
            },
            {
                id: 102,
                searchOption: { keyword: '有効ルール2' },
                reserveOption: { enable: true },
            },
            {
                id: 103,
                searchOption: { keyword: '無効ルール1' },
                reserveOption: { enable: false },
            },
        ];

        await page.route('**/api/rules?*', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ rules: statusMockRules, total: statusMockRules.length }),
            });
        });

        // 1. デフォルトアクセス: 有効ルールのみ（2件）が表示されること
        await page.goto('/rule');
        await page.waitForLoadState('networkidle');

        const table = page.locator('table');
        const enabledBtn = page.getByRole('button', { name: /有効 \(2\)/ });
        const disabledBtn = page.getByRole('button', { name: /無効 \(1\)/ });
        const allBtn = page.getByRole('button', { name: /すべて \(3\)/ });

        await expect(enabledBtn).toBeVisible();
        await expect(disabledBtn).toBeVisible();
        await expect(allBtn).toBeVisible();

        await expect(table.getByText('有効ルール1')).toBeVisible();
        await expect(table.getByText('有効ルール2')).toBeVisible();
        await expect(table.getByText('無効ルール1')).not.toBeVisible();
        await expect(page.locator('text=表示中: 2 件')).toBeVisible();

        // 2. 「無効 (1)」タブをクリック -> URL に ?status=disabled が付き、無効ルールのみ表示
        await disabledBtn.click();
        await page.waitForURL(/\/rule\?status=disabled/);
        await expect(table.getByText('無効ルール1')).toBeVisible();
        await expect(table.getByText('有効ルール1')).not.toBeVisible();
        await expect(table.getByText('有効ルール2')).not.toBeVisible();
        await expect(page.locator('text=表示中: 1 件')).toBeVisible();

        // 3. 「すべて (3)」タブをクリック -> URL に ?status=all が付き、全3件表示
        await allBtn.click();
        await page.waitForURL(/\/rule\?status=all/);
        await expect(table.getByText('有効ルール1')).toBeVisible();
        await expect(table.getByText('有効ルール2')).toBeVisible();
        await expect(table.getByText('無効ルール1')).toBeVisible();
        await expect(page.locator('text=表示中: 3 件')).toBeVisible();

        // 4. 「有効 (2)」タブをクリック -> URL から status が外れクリーンな /rule に復元
        await enabledBtn.click();
        await page.waitForURL(/\/rule$/);
        await expect(table.getByText('有効ルール1')).toBeVisible();
        await expect(table.getByText('無効ルール1')).not.toBeVisible();

        // 5. ブラウザバックの検証: 有効 -> すべて -> 無効
        await page.goBack();
        await expect(page).toHaveURL(/status=all/);
        await expect(table.getByText('無効ルール1')).toBeVisible();
        await expect(table.getByText('有効ルール1')).toBeVisible();

        await page.goBack();
        await expect(page).toHaveURL(/status=disabled/);
        await expect(table.getByText('無効ルール1')).toBeVisible();
        await expect(table.getByText('有効ルール1')).not.toBeVisible();

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should pass search conditions to rule edit page when clicking create rule buttons', async ({ page }) => {
        const mockPrograms = [
            {
                id: 1001,
                channelId: 1,
                startAt: Date.now() + 3600000,
                endAt: Date.now() + 7200000,
                name: '【字】スペシャル探偵物語 第1話',
                description: '難事件に挑む名探偵の活躍を描くドラマ',
                extended: '出演: 山田太郎 ほか',
                genre1: 3,
                channel: {
                    id: 1,
                    serviceId: 101,
                    networkId: 32736,
                    name: 'テスト総合',
                    halfWidthName: 'テスト総合',
                    channelType: 'GR',
                    channel: '27',
                },
            },
        ];

        await page.route('**/api/schedules/search*', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(mockPrograms),
            });
        });

        await page.goto('/search');
        await page.waitForLoadState('networkidle');

        // 1. 検索バーにキーワードを入力して検索
        const searchInput = page.getByPlaceholder(/番組名やキーワード/);
        await searchInput.fill('探偵物語');
        const searchBtn = page.getByRole('button', { name: '検索', exact: true });
        await searchBtn.click();

        // 検索結果カードが表示されることを確認
        await expect(page.getByText('【字】スペシャル探偵物語 第1話')).toBeVisible();

        // 2. 「ルール追加」ボタンをクリック
        const createRuleFromConditionBtn = page.locator('form').getByRole('button', { name: 'ルール追加' });
        await expect(createRuleFromConditionBtn).toBeVisible();
        await createRuleFromConditionBtn.click();

        // /rule/edit に遷移し、クエリパラメータと入力欄にキーワードが引き継がれていることを確認
        await page.waitForURL(/\/rule\/edit\?.*keyword=/);
        expect(page.url()).toContain('keyword=%E6%8E%A2%E5%81%B5%E7%89%A9%E8%AA%9E'); // 探偵物語
        const ruleKeywordInput = page.getByPlaceholder('例: 葬送のフリーレン');
        await expect(ruleKeywordInput).toHaveValue('探偵物語');

        // 3. 再度 /search に戻り、番組カードの「ルール追加」ボタンをクリック
        await page.goto('/search?keyword=%E6%8E%A2%E5%81%B5%E7%89%A9%E8%AA%9E');
        await page.waitForLoadState('networkidle');
        await expect(page.getByText('【字】スペシャル探偵物語 第1話')).toBeVisible();

        // 番組カード内の「ルール追加」ボタンをクリック
        const cardRuleBtn = page.getByTitle('この番組名でルール追加');
        await expect(cardRuleBtn).toBeVisible();
        await cardRuleBtn.click();

        // /rule/edit に遷移し、記号除去後のタイトル（「スペシャル探偵物語」）がプリフィルされていること
        await page.waitForURL(/\/rule\/edit\?.*keyword=/);
        await expect(ruleKeywordInput).toHaveValue('スペシャル探偵物語');
    });

    test('should allow toggling rule enable status and deleting rule from rule list', async ({ page }) => {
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

        const mockRules = [
            {
                id: 501,
                searchOption: {
                    keyword: 'アニメ「勇者物語」',
                },
                targetOption: {},
                saveOption: {},
                encodeOption: {},
                reserveOption: {
                    enable: true,
                },
            },
        ];

        let disableRuleCalled = false;
        let enableRuleCalled = false;
        let deleteRuleCalled = false;

        await page.route(/\/api\/rules/, async route => {
            const url = route.request().url();
            const method = route.request().method();

            if (url.includes('/501/disable') && method === 'PUT') {
                disableRuleCalled = true;
                mockRules[0].reserveOption.enable = false;
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (url.includes('/501/enable') && method === 'PUT') {
                enableRuleCalled = true;
                mockRules[0].reserveOption.enable = true;
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (url.includes('/501') && method === 'DELETE') {
                deleteRuleCalled = true;
                mockRules.length = 0;
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
                return;
            }

            if (method === 'GET') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        rules: mockRules,
                        total: mockRules.length,
                    }),
                });
                return;
            }

            await route.continue();
        });

        await page.goto('/rule?status=all');
        await page.waitForLoadState('networkidle');

        const table = page.locator('table');

        // 1. 初期表示でルールが描画されていること
        await expect(table.getByText('アニメ「勇者物語」')).toBeVisible();

        // 2. 有効状態のスイッチ（無効化ボタン）をクリック
        const disableBtn = table.locator('button[title="クリックして無効化"]').first();
        await expect(disableBtn).toBeVisible();
        await disableBtn.click();

        // PUT /api/rules/501/disable の呼び出しとトースト確認
        await expect.poll(() => disableRuleCalled).toBe(true);
        await expect(page.getByText('ルールを無効にしました')).toBeVisible();

        // 3. 無効状態のスイッチ（有効化ボタン）をクリック
        const enableBtn = table.locator('button[title="クリックして有効化"]').first();
        await expect(enableBtn).toBeVisible();
        await enableBtn.click();

        // PUT /api/rules/501/enable の呼び出しとトースト確認
        await expect.poll(() => enableRuleCalled).toBe(true);
        await expect(page.getByText('ルールを有効にしました')).toBeVisible();

        // 4. 削除ボタンをクリック -> 確認モーダル -> 削除実行
        const row = table.locator('tr').filter({ hasText: 'アニメ「勇者物語」' });
        const deleteActionBtn = row.locator('button[title="削除"]');
        await expect(deleteActionBtn).toBeVisible();
        await deleteActionBtn.click();

        // 確認モーダルが表示されること
        const confirmModal = page.getByRole('dialog');
        await expect(confirmModal.getByRole('heading', { name: 'ルールの削除' })).toBeVisible();
        await expect(confirmModal.getByText(/ルール「アニメ「勇者物語」」を削除しますか？/)).toBeVisible();

        const confirmDeleteBtn = confirmModal.getByRole('button', { name: '削除' });
        await confirmDeleteBtn.click();

        // DELETE /api/rules/501 の呼び出しとトースト確認
        await expect.poll(() => deleteRuleCalled).toBe(true);

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });

    test('should keep latest search results on /search and preserve query when navigating to rule edit', async ({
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

        let markSlowStarted!: () => void;
        const slowStarted = new Promise<void>(resolve => {
            markSlowStarted = resolve;
        });

        let releaseSlow!: () => void;
        const slowGate = new Promise<void>(resolve => {
            releaseSlow = resolve;
        });

        const buildProgram = (id: number, name: string) => ({
            id,
            channelId: 1,
            startAt: Date.now() + 3600000,
            endAt: Date.now() + 7200000,
            isFree: true,
            name,
            description: `${name}の概要`,
            genre1: 7,
        });

        await page.route('**/api/schedules/search', async route => {
            const payload = route.request().postDataJSON() as { option?: { keyword?: string } };
            const kw = payload?.option?.keyword;
            if (kw === '遅い番組検索') {
                markSlowStarted();
                await slowGate;
                await route
                    .fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify([buildProgram(8101, '遅い番組結果')]),
                    })
                    .catch(() => {});
                return;
            }
            if (kw === '速い番組検索') {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify([buildProgram(8102, '速い番組結果')]),
                });
                return;
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify([]),
            });
        });

        await page.goto('/search');
        await page.waitForLoadState('networkidle');

        const searchInput = page.getByPlaceholder(/番組名やキーワード/);

        // 1回目の遅い検索を開始
        await searchInput.fill('遅い番組検索');
        await searchInput.press('Enter');
        await slowStarted;

        // 2回目の速い検索を実行
        await searchInput.fill('速い番組検索');
        await searchInput.press('Enter');
        await expect(page.getByText('速い番組結果', { exact: true })).toBeVisible();

        // 1回目のレスポンスを解放しても2回目の結果が維持されること
        releaseSlow();
        await page.waitForTimeout(150);
        await expect(page.getByText('速い番組結果', { exact: true })).toBeVisible();
        await expect(page.getByText('遅い番組結果', { exact: true })).not.toBeVisible();

        // 番組カードの「ルール追加」から /rule/edit へ遷移した際、遷移先クエリが保持されること
        await page.locator('button[title="この番組名でルール追加"]').first().click();
        await page.waitForURL(/\/rule\/edit\?/);
        const ruleEditUrl = new URL(page.url());
        expect(ruleEditUrl.searchParams.get('name')).toBe('1');
        expect(ruleEditUrl.searchParams.get('description')).toBe('0');

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });
});
