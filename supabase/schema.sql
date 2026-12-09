-- ============================================================
-- 音樂互動站：Supabase 資料庫設定（只需要在 SQL Editor 執行一次）
-- 內容：玩家資料（暱稱不可重複）、各歌曲排行榜（每人只留最高分）、聖誕樹便條（最多 100 張、冷卻 90 秒）
-- 安全原則：所有人都能「讀取」；寫入一律走下面的函式，由資料庫檢查規則，前端不能直接亂改。
-- ============================================================

-- 1) 玩家資料 ------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  nick       text not null check (char_length(nick) between 1 and 9 and nick = btrim(nick)),
  avatar     text not null check (char_length(avatar) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_nick_unique on public.profiles (lower(nick));   -- 暱稱不分大小寫，不可重複

alter table public.profiles enable row level security;
drop policy if exists "profiles_read"   on public.profiles;
drop policy if exists "profiles_insert" on public.profiles;
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_read"   on public.profiles for select using (true);
create policy "profiles_insert" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- 檢查暱稱是否可用（排除自己）
create or replace function public.nick_available(p_nick text)
returns boolean language sql security definer set search_path = public stable as $$
  select not exists (select 1 from public.profiles where lower(nick) = lower(btrim(p_nick)) and id is distinct from auth.uid());
$$;

-- 2) 排行榜：每位玩家每首歌只保留最高分 --------------------
create table if not exists public.scores (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  song_id    text not null check (char_length(song_id) between 1 and 40),
  score      int  not null check (score between 0 and 3000000),
  diff       smallint not null check (diff between 1 and 5),
  acc        real,
  combo      int,
  updated_at timestamptz not null default now(),
  primary key (user_id, song_id)
);
create index if not exists scores_song_score on public.scores (song_id, score desc);

alter table public.scores enable row level security;
drop policy if exists "scores_read" on public.scores;
create policy "scores_read" on public.scores for select using (true);          -- 沒有寫入政策：只能透過 submit_score()

create or replace function public.submit_score(p_song text, p_score int, p_diff int, p_acc real, p_combo int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'no_profile'; end if;
  insert into public.scores (user_id, song_id, score, diff, acc, combo)
  values (auth.uid(), p_song, p_score, p_diff, p_acc, p_combo)
  on conflict (user_id, song_id) do update
    set score = excluded.score, diff = excluded.diff, acc = excluded.acc, combo = excluded.combo, updated_at = now()
    where excluded.score > public.scores.score;                                  -- 只有破自己的紀錄才更新
end $$;

-- 3) 聖誕樹便條：最多 100 張，滿了就換掉最舊的；每人 90 秒冷卻 ----------
create table if not exists public.wishes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 50),
  nick       text not null default '' check (char_length(nick) <= 12),
  slot       smallint not null check (slot between 0 and 99),
  color      smallint not null default 0 check (color between 0 and 5),
  created_at timestamptz not null default now()
);
create unique index if not exists wishes_slot_unique on public.wishes (slot);    -- 一個位置只會有一張便條，不會重疊

create table if not exists public.wish_cooldown (user_id uuid primary key references public.profiles(id) on delete cascade, last_at timestamptz not null);
alter table public.wish_cooldown enable row level security;                      -- 沒有任何政策：前端完全讀不到、寫不到

alter table public.wishes enable row level security;
drop policy if exists "wishes_read" on public.wishes;
create policy "wishes_read" on public.wishes for select using (true);

create or replace function public.add_wish(p_text text, p_nick text, p_color int)
returns public.wishes language plpgsql security definer set search_path = public as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
  v_nick text := left(btrim(coalesce(p_nick, '')), 12);
  v_last timestamptz; v_cnt int; v_slot int; v_old bigint; v_row public.wishes;
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'no_profile'; end if;
  if char_length(v_text) < 1 or char_length(v_text) > 50 then raise exception 'bad_text'; end if;
  perform pg_advisory_xact_lock(7001);                                           -- 同一時間只處理一張，避免兩個人搶到同一格
  select last_at into v_last from public.wish_cooldown where user_id = auth.uid();
  if v_last is not null and v_last > now() - interval '90 seconds' then
    raise exception 'cooldown:%', ceil(extract(epoch from (v_last + interval '90 seconds' - now())));
  end if;
  select count(*) into v_cnt from public.wishes;
  if v_cnt >= 100 then                                                           -- 滿 100 張：最舊的被換掉（畫面上會淡出）
    select id, slot into v_old, v_slot from public.wishes order by created_at asc, id asc limit 1;
    delete from public.wishes where id = v_old;
  else                                                                           -- 還有空位：隨機挑一個空的位置
    select s into v_slot from generate_series(0, 99) s
      where not exists (select 1 from public.wishes w where w.slot = s) order by random() limit 1;
  end if;
  insert into public.wishes (user_id, text, nick, slot, color)
  values (auth.uid(), v_text, v_nick, v_slot, ((coalesce(p_color, 0) % 6) + 6) % 6) returning * into v_row;
  insert into public.wish_cooldown (user_id, last_at) values (auth.uid(), now())
  on conflict (user_id) do update set last_at = now();
  return v_row;
end $$;

-- 4) 資料表與函式權限 ------------------------------------------
-- 新版 Supabase 建立的資料表預設不會開放給網頁使用，必須明確授權（否則會出現 permission denied / 403）。
-- 這裡只開放「讀取」；寫入只開放玩家資料（再由上面的 RLS 規則限制只能改自己的）。
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.scores, public.wishes to anon, authenticated;
grant insert, update on public.profiles to authenticated;
-- 注意：scores、wishes、wish_cooldown 不開放直接寫入，只能透過下面的函式。

revoke all on function public.submit_score(text, int, int, real, int) from public;
revoke all on function public.add_wish(text, text, int) from public;
grant execute on function public.submit_score(text, int, int, real, int) to authenticated;
grant execute on function public.add_wish(text, text, int) to authenticated;
grant execute on function public.nick_available(text) to anon, authenticated;

-- 5) 開啟即時推播（讓別人新增 / 被換掉的便條，你的畫面立刻更新）-------
do $$ begin
  alter publication supabase_realtime add table public.wishes;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.scores;                  -- 排行榜有人破紀錄時，大家的畫面即時更新
exception when duplicate_object then null; end $$;
