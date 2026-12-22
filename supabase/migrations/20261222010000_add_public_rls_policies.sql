-- OC描き合い (OC-kakiai) — 公開キュー用 RLS ポリシー
-- マイグレーション名: add_public_rls_policies_oc_exchange_queue
-- 背景: テーブル作成直後は RLS 有効・ポリシー0件のため anon では読み書き不可だった。
--       公開の描き合いキューとして、anon/authenticated に最低限の権限を付与する。

alter table public.oc_exchange_queue enable row level security;

create policy "Anyone can view the exchange queue"
  on public.oc_exchange_queue for select
  to anon, authenticated
  using (true);

create policy "Anyone can join the exchange queue"
  on public.oc_exchange_queue for insert
  to anon, authenticated
  with check (status = 'waiting' and partner_id is null);

create policy "Anyone can update match status"
  on public.oc_exchange_queue for update
  to anon, authenticated
  using (true)
  with check (true);

create policy "Anyone can leave the exchange queue"
  on public.oc_exchange_queue for delete
  to anon, authenticated
  using (true);
