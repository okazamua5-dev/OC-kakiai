# OC描き合い (OC-kakiai)

自分のオリジナルキャラクター（OC）を登録すると、待機中の誰かとランダムにマッチングし、
お互いのOCを描き合い交換するサービスです。

## 仕組み

- フロントエンド: 静的サイト（`index.html` / `styles.css` / `app.js`、ビルド不要）
- バックエンド: Supabase プロジェクト **oc-kakiai**（リージョン: ap-northeast-1 東京）
  - テーブル: `public.oc_exchange_queue`
    - `client_id` uuid PK（ブラウザが生成し localStorage に保存）
    - `name` text（30文字まで）
    - `note` text（140文字まで）
    - `art` text（250,000文字まで: 画像URL / アップロード画像のデータURL / キャンバスで描いた絵 / テキスト絵）
    - `status` `waiting` | `matched`
    - `partner_id` uuid（マッチした相手の `client_id` への外部キー）
    - `created_at` timestamptz（**登録から5時間たった行は自動削除**。DBのpg_cron＋フロント側の期限切れ処理）
    - `gift_art` text（マッチ後にキャンバスで描いて相手へ渡す交換絵のデータURL）
  - スキーマ再現: [`supabase/schema.sql`](supabase/schema.sql)
  - RLSポリシー: [`supabase/migrations/20261222010000_add_public_rls_policies.sql`](supabase/migrations/20261222010000_add_public_rls_policies.sql)
    （公開キューとして anon/authenticated に select/insert/update/delete を付与）

マッチングはクライアント側でランダムに相手を選び、相手行→自分の行の順に
`status='waiting'` ガード付きで更新します（競合時は0件が返り、次回再試行されます）。

## デプロイ

### GitHub Pages（本番URL）

- リポジトリ: `okazamua5-dev/OC-kakiai`
- Pages ソース: 作業ブランチ `arena/94eb031b-oc-kakiai` のルート（`/`）
- 公開URLは Pages 有効化後に表示されます（通常 `https://okazamua5-dev.github.io/OC-kakiai/`）

初回のみ、リポジトリの **Settings → Pages → Build and deployment → Deploy from a branch** で
ブランチ `arena/94eb031b-oc-kakiai` / フォルダ `/ (root)` を選んで保存してください
（Arena セッションのトークンには Pages 有効化権限がないため、API経由では有効化できませんでした）。
保存後、数分で `https://okazamua5-dev.github.io/OC-kakiai/` が公開されます。

以後の更新は、このブランチへ push するだけで Pages が再ビルドします。
`main` へ取り込む場合は PR 経由でマージしてください。

### ローカル確認

```bash
python3 -m http.server 8000 --bind 0.0.0.0
# http://localhost:8000/
```

## セキュリティ上の注意

- フロントエンドに埋めているのは Supabase の **publishable（公開用）キー** のみです。
- `service_role` キーは絶対にコード・リポジトリへ入れないでください。
- 現行のRLSポリシーは公開キュー前提のため、誰でも行の更新・削除が可能です（趣味用途の割り切り）。
  本格運用する場合は、認証導入や Edge Function によるマッチングのサーバー側移行を推奨します。
