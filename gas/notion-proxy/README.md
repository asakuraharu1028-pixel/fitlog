# fitlog レシピ中継（GAS）

Notion の「DB_レシピリスト」を読み、fitlog の `Recipe` 形式（`src/types/index.ts`）で返す Web アプリです。
`listRecipes`（読み取り）、アプリからの `createRecipe`・`updateRecipe`・`deleteRecipe`（追加・編集・削除）、recipe-db.json から移すための `importRecipes` に対応しています。

- Notion のトークンは GAS のスクリプトプロパティに置き、アプリには持たせません。
- アプリから届いた Google アクセストークンで Drive の `about` を呼び、`ALLOWED_EMAIL` のアカウントか確かめます（アプリの `drive.appdata` スコープのままで呼べます）。
- 結果は5分間キャッシュします。`refresh: true` を付けると Notion から読み直します。

## 呼び出し方

`POST <WebアプリURL>`。`Content-Type: text/plain` で送ると CORS のプリフライトが起きません。

```json
{ "action": "listRecipes", "token": "<Google アクセストークン>", "refresh": false }
```

応答（GAS は HTTP ステータスを変えられないので `ok` で判定します）:

```json
{ "ok": true, "data": { "version": 1, "recipes": [ ... ], "fetchedAt": "2026-10-27T00:00:00.000Z" } }
{ "ok": false, "error": "unauthorized" }
```

`createRecipe`・`updateRecipe` は変換後の `Recipe` を、`deleteRecipe` は `{ id }` を返します。

```json
{ "action": "createRecipe", "token": "...", "recipe": { "name": "豚丼", "category": "staple", ... } }
{ "action": "updateRecipe", "token": "...", "id": "<ページID>", "recipe": { ... } }
{ "action": "deleteRecipe", "token": "...", "id": "<ページID>" }
```

- 編集はフォームの内容で上書きし、アプリで空にした項目は Notion でも空にします。カテゴリーは fitlog の分類が変わったときだけ書き換えるので、「主菜・副菜」のような複数指定は残ります。下味冷凍の「不可」と、アプリにない列（曜日・使う材料など）は変えません。
- 削除はページを Notion のゴミ箱に移すだけです（Notion から戻せます）。
- 編集・削除できるのは DB_レシピリスト のページだけです。ほかのページの ID には `recipe not found` を返します。
- Notion に列のないタグはメモの末尾に「タグ: …」で書き、読み込むときにタグへ戻します。

`importRecipes` は fitlog の `Recipe` の配列を受け取り、同じ料理名（空白・全角半角を無視）のページがあれば空の項目だけ埋め、なければ作ります。何度送っても重複しません。

```json
{ "action": "importRecipes", "token": "...", "recipes": [ { "id": "...", "name": "豚丼", ... } ] }
{ "ok": true, "data": { "results": [ { "id": "...", "status": "created", "notionId": "..." } ] } }
```

`status` は `created`・`updated`・`skipped`（埋める項目なし）・`failed`（`error` 付き）。Notion が 401/403 を返したときは全体を `ok: false` で止めます。主食（staple）は料理名から 丼・麺類・サンドイッチ・パン・ごはん に振り分け、冷凍可・下味冷凍可 以外のタグはメモに「タグ: …」で残します。

`error` は `unauthorized`（トークンなし・期限切れ）、`forbidden`（別アカウント）、`unknown action`、`notion 4xx: ...`、`script property ... is not set` のいずれかです。

## Notion の列と Recipe の対応

| Recipe | Notion | 備考 |
|---|---|---|
| `id` | ページID | |
| `name` | 料理名 | |
| `category` | カテゴリー | 弁当→bento、朝食→breakfast、主菜・お鍋→main、汁もの→soup、副菜→side、ごはん・丼・麺類・パン・サンドイッチ→staple、おやつ→snack。この順で最初に当たったもの。どれもなければ side |
| `tags` | 冷凍可・下味冷凍 | 「冷凍可」「下味冷凍可」 |
| `servings` | 人数 | 未入力なら `null` |
| `calories` `protein` `fat` `carbs` | kcal・たんぱく質・脂質・炭水化物 | 1食分。未入力なら `null` |
| `sodium` | 食塩相当量 | 未入力ならキーごと省く |
| `ingredients` | 分量 | 1行に「材料名｜量」 |
| `note` | メモ | |
| `sourceUrl` | URL | |
| `imageFileId` | fitlog画像ID | |
| `createdAt` `updatedAt` | 作成日時・最終更新日時 | |

`servings` と栄養値は `null` になることがあります。アプリ側で「栄養未登録」として扱ってください。

## 日用品の在庫（stockStatus）

家計簿スプレッドシートの「在庫」「保管場所」シート（家計簿GASの在庫管理）を読み、要購入の品目と棚卸しを勧める保管場所を返します。

```json
{ "action": "stockStatus", "token": "..." }
{ "ok": true, "data": {
  "appUrl": "https://script.google.com/macros/s/.../exec",
  "low": [ { "name": "シャンプー", "count": 0, "min": 0, "place": "洗面所・収納", "url": "" } ],
  "stocktake": { "place": "玄関", "placeId": "P04", "itemCount": 2, "lastChecked": "2026-10-10" },
  "fetchedAt": "..." } }
```

- `low`：在庫の数が入っていて、発注点以下の品目。
- `stocktake`：最後の確認から30日以上たった品目のある保管場所のうち、確認が一番古いもの（未確認の品目がある場所が先、同じなら保管場所シートの順）。候補がなければ `null`。アプリは `appUrl?place=<placeId>` を開いて、その場所だけ棚卸しする。
- スクリプトプロパティ `STOCK_SHEET_ID`（家計簿スプレッドシートのID）と `STOCK_APP_URL`（在庫アプリの /exec URL）が必要です。設定後、エディタで `debugStockStatus` を実行するとスプレッドシートの許可を求められます（`SpreadsheetApp.openById` は読み取り専用スコープでは呼べないため `spreadsheets` を使う）。

NFCタグ（`fitlog://stock?item=T01`）からアプリを開いたときは、次の2つを使います。

```json
{ "action": "stockItem", "token": "...", "id": "T01" }
{ "action": "stockChange", "token": "...", "id": "T01", "delta": -5, "reason": "使った" }
{ "ok": true, "data": { "id": "T01", "name": "トイレットペーパー", "place": "リビング・押入れ", "count": 19, "min": 5, "step": 5, "url": "...", "appUrl": "..." } }
```

- `stockChange` は在庫の数を増減し（0未満にはしない）、「在庫ログ」に家計簿GASと同じ形で1行残します（メモは「FitLog（NFCタグ）」）。`reason` は `使った` か `取り消し` だけ受け付けます。
- 書き込むのはこれだけです。棚卸し（実数の入力）や品目の編集は家計簿GASの在庫アプリで行います。

## セットアップ

1. **Notion のインテグレーションを作る**
   - https://www.notion.so/profile/integrations で「新しいインテグレーション」を作ります（種類：内部、機能：コンテンツを読み取る・更新する・挿入する）。
   - 表示されたシークレットを控えます。
   - Notion の「献立・レシピ管理」ページ右上の「…」→「接続」から、このインテグレーションを追加します。
2. **GAS プロジェクトを作る**
   - https://script.google.com で新しいプロジェクト（例：fitlog レシピ中継）を作ります。
   - `Code.gs` の中身を貼り付けます。
   - 「プロジェクトの設定」で「appsscript.json マニフェスト ファイルをエディタで表示する」をオンにし、`appsscript.json` も置き換えます。
3. **スクリプトプロパティを設定する**（プロジェクトの設定 → スクリプト プロパティ）

   | プロパティ | 値 |
   |---|---|
   | `NOTION_TOKEN` | 手順1のシークレット |
   | `RECIPE_DB_ID` | `bf5bbbea39368289b4048128b30dd433` |
   | `ALLOWED_EMAIL` | fitlog にログインしている Google アカウント |
   | `STOCK_SHEET_ID` | 家計簿スプレッドシートのID（日用品の在庫を使うときだけ） |
   | `STOCK_APP_URL` | 家計簿GASの在庫アプリの /exec URL（同上） |
   | `GOOGLE_CLIENT_SECRET` | Google ログインの Web クライアントのシークレット（Google Cloud Console の「認証情報」。Android のログインに使う） |

4. **動作確認**：エディタで `debugListRecipes` を実行します。初回は権限の承認が出ます。ログに `recipes: 68` と1件目の内容が出れば OK です。
5. **デプロイ**：「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」、次のユーザーとして実行「自分」、アクセスできるユーザー「全員」。
   - 発行された `https://script.google.com/macros/s/.../exec` の URL を控えます（手順3でアプリの環境変数に入れます）。
   - ブラウザでその URL を開き、`{"ok":true,"service":"fitlog-recipe-proxy"}` が出れば公開できています。
   - コードを直したときは「デプロイを管理」→ 編集 →「新バージョン」で更新すると、URL が変わりません。
   - clasp でも更新できます。作業用のフォルダに `.clasp.json`（`{"scriptId":"14cgvI7zwfgGaCdF6wcfwqQA0NyMin5b8zpHI479UjGQGe4uOhVJBAQo9"}`）を置いて `clasp pull` し（本番のコードは `コード.js` という名前）、`Code.gs` の中身を `コード.js` に写して `clasp push` → `clasp update-deployment <デプロイID>` で更新します。デプロイ ID は `clasp deployments` で出る、`@HEAD` ではない方です。

「全員」に公開しても、正しい Google アカウントのトークンがない呼び出しは `forbidden` / `unauthorized` で断ります。

## Android のログイン（exchangeAuthCode）

Android のアプリは Google ログインで `serverAuthCode` を受け取り、この中継でアクセストークンに換えます。Web クライアントのシークレットはここ（スクリプトプロパティ `GOOGLE_CLIENT_SECRET`）にだけ置き、アプリには持たせません（画面の JS に入れると誰でも読めるため）。

```json
{ "action": "exchangeAuthCode", "code": "<serverAuthCode>", "clientId": "<Web クライアントID>" }
{ "ok": true, "data": { "accessToken": "...", "expiresIn": 3599 } }
```

- ログインの前に呼ぶので、これだけは `token` なしで受け付けます。
- 換えたトークンで `ALLOWED_EMAIL` のアカウントか確かめ、違えばトークンを無効にして `forbidden` を返します。
- リフレッシュトークンはアプリに渡さず、スクリプトプロパティ `GOOGLE_REFRESH_TOKEN` に保存します（自動。手で入れる必要はありません）。

### トークンの取り直し（refreshAccessToken）

Drive のアクセストークンは1時間で切れます。Android の `GoogleAuth.refresh()` が返すトークンは profile/email だけで Drive には使えないため、それで本人か確かめてから、保存したリフレッシュトークンで Drive のトークンを取り直します。

```json
{ "action": "refreshAccessToken", "token": "<GoogleAuth.refresh() のトークン>", "clientId": "<Web クライアントID>" }
{ "ok": true, "data": { "accessToken": "...", "expiresIn": 3599 } }
```

- `ALLOWED_EMAIL` のアカウントで、同じ Google Cloud プロジェクトのクライアントに出されたトークンでなければ `forbidden` を返します。
- リフレッシュトークンがない・無効になったときは `reauth_required` を返します。アプリは Google ログインをやり直し、そのとき新しいリフレッシュトークンが保存されます。
- シークレットを作り直したら、`GOOGLE_CLIENT_SECRET` を新しい値に変えるだけで済みます（アプリの作り直しは要りません）。

## 棚卸しと保管場所の変更（stockPlace / stockSetCount / stockSetPlace）

FitLog の品目画面（`#/stock?item=T01`）と保管場所の棚卸し画面（`#/stock?place=P01`）が使います。

```json
{ "action": "stockPlace", "token": "...", "id": "P01" }
{ "action": "stockSetCount", "token": "...", "id": "T01", "count": 12 }
{ "action": "stockSetPlace", "token": "...", "id": "T01", "placeId": "P02" }
```

- `stockPlace` はその保管場所の品目を在庫シートの順に返します（`{ place, items, appUrl }`）。
- `stockSetCount` は実際の数を入れ、最終確認日を今日にし、「在庫ログ」に理由「棚卸し」で残します（家計簿GASの `setStockCount` と同じ）。
- `stockSetPlace` は保管場所シートにある場所（ID で指定）にだけ移せます。
- `stockItem` / `stockChange` / `stockSetCount` / `stockSetPlace` の結果には、最終確認日 `checked` と保管場所の一覧 `places` が付きます。

## NFCタグの書き込み（stockTags / stockTagDone）

FitLog の「NFCタグを書き込む」画面（`#/stock/tags`）が使います。

```json
{ "action": "stockTags", "token": "..." }
{ "action": "stockTagDone", "token": "...", "id": "T01" }
```

- `stockTags` は「保管場所」シートの全場所と「在庫」シートの全品目（ID が `T01` の形のもの）を、`{ type, id, name, place, uri, done, memo }` の一覧で返します。並びは保管場所 → 品目（保管場所の順、同じ場所なら在庫シートの順）。家計簿の在庫アプリで品目を足せば、「NFCタグ」シートを触らなくても一覧に出ます。
- `done` と `memo` は「NFCタグ」シートの同じ ID の行から取ります（行がなければ未書き込み・メモなし）。
- `stockTagDone` は、その ID の行の「書き込み済み」にチェックを入れます。行がなければ末尾に足します。
