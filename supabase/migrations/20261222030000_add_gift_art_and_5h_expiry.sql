-- OC描き合い (OC-kakiai) — 交換絵カラムと「5時間で消える」自動削除
-- マイグレーション名: add_gift_art_column (+ pg_cron ジョブ oc-kakiai-expire-old-rows)

-- マッチ後にキャンバスで描いた交換絵を相手へ渡すためのカラム
alter table public.oc_exchange_queue
  add column if not exists gift_art text check (char_length(gift_art) <= 250000);

-- 登録から5時間たった行を消す自動ジョブ（1時間毎 :07 に実行）
-- フロント側でも期限切れ行を除外・削除する二重の仕組みにしている。
create extension if not exists pg_cron;

select cron.unschedule(jobid)
  from cron.job
  where jobname = 'oc-kakiai-expire-old-rows';

select cron.schedule(
  'oc-kakiai-expire-old-rows',
  '7 * * * *',
  $$
  DO $do$
  BEGIN
    -- 期限切れの相手を参照している行は先に waiting に戻す（FK回避）
    UPDATE public.oc_exchange_queue q
       SET status = 'waiting', partner_id = NULL
     WHERE q.partner_id IS NOT NULL
       AND q.partner_id IN (
         SELECT client_id FROM public.oc_exchange_queue
          WHERE created_at < now() - interval '5 hours'
       );
    DELETE FROM public.oc_exchange_queue
     WHERE created_at < now() - interval '5 hours';
  END $do$;
  $$
);
