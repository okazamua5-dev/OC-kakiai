-- OC描き合い (OC-kakiai) — Supabase スキーマ再現用
-- 実際のプロジェクト (oc-kakiai / tfizkipxbntseeydarxl) に適用済みの内容です。
-- マイグレーション名: create_random_oc_exchange (20261222004551)

create table if not exists public.oc_exchange_queue (
  client_id  uuid primary key,
  name       text not null check (char_length(name) <= 30),
  note       text not null default '' check (char_length(note) <= 140),
  art        text not null check (char_length(art) <= 250000),
  status     text not null default 'waiting'
             check (status in ('waiting', 'matched')),
  partner_id uuid references public.oc_exchange_queue (client_id),
  created_at timestamptz not null default now(),
  -- マッチ後に相手へ渡す交換絵（キャンバスのデータURL）。5時間経過行は自動削除される
  gift_art   text check (char_length(gift_art) <= 250000)
);

alter table public.oc_exchange_queue enable row level security;
