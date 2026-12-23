-- OC描き合い (OC-kakiai) — anon/authenticated へのテーブルGRANT追加
-- マイグレーション名: add_anon_authenticated_table_grants
-- 背景: テーブル作成時は postgres / service_role にしか権限が無く、
--       RLSポリシーを anon に付けても GRANT が無いためブラウザからの
--       RESTリクエストが "permission denied for table" になっていた。
--       (管理用SQLでは成功して見えるため見逃しやすい)

grant select, insert, update, delete
  on public.oc_exchange_queue
  to anon, authenticated;
