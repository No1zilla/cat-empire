-- Сводный отчёт по игрокам «Империи Котиков». Только чтение, без имён и id.
-- Запуск: bash analytics/report.sh
-- Дни считаются по Москве, как в кабинете VK. Новичок = день первого события.
\set ON_ERROR_STOP off
\pset null '-'
\pset footer off
SET default_transaction_read_only = on;
SET statement_timeout = '60s';
SET TIME ZONE 'Europe/Moscow';

-- Временные таблицы в режиме чтения запрещены, поэтому общая часть живёт в переменных.
\set people 'p AS (SELECT user_id, MIN(created_at) AS t0, MAX(created_at) AS t1, MIN(created_at)::date AS d0, to_char(MIN(created_at), \'YYYY-MM\') AS cohort FROM analytics_events WHERE user_id IS NOT NULL AND user_id NOT IN (\'\', \'0\', \'guest\') GROUP BY user_id)'
\set testers 'testers AS (SELECT DISTINCT user_id FROM analytics_events WHERE event = \'iap_purchase_completed\' AND props->>\'test\' = \'true\')'

\echo '\n=== 1. Сколько людей: по месяцам прихода'
WITH :people
SELECT cohort AS "месяц", COUNT(*) AS "новых",
  COUNT(*) FILTER (WHERE user_id LIKE 'guest_%') AS "гости",
  COUNT(*) FILTER (WHERE user_id LIKE 'tg:%') AS "telegram",
  COUNT(*) FILTER (WHERE user_id !~ '^(guest_|tg:)') AS "vk"
FROM p GROUP BY 1 ORDER BY 1;

\echo '\n=== 2. Сохранения против событий: сколько игроков журнал не видит'
WITH u AS (SELECT vk_id, to_char(to_timestamp(created_at), 'YYYY-MM') AS cohort, max_cat_level FROM users)
SELECT cohort AS "месяц", COUNT(*) AS "сохранений",
  COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.user_id = u.vk_id)) AS "без событий",
  COUNT(*) FILTER (WHERE max_cat_level >= 5) AS "ур. 5+", COUNT(*) FILTER (WHERE max_cat_level >= 10) AS "ур. 10+"
FROM u GROUP BY 1 ORDER BY 1;

\echo '\n=== 3. Возвраты по дням (считаются только те, у кого этот день уже прошёл)'
WITH :people, a AS (SELECT DISTINCT user_id, created_at::date AS d FROM analytics_events)
SELECT cohort AS "месяц", n AS "день", COUNT(*) AS "могли вернуться",
  COUNT(a.user_id) AS "вернулись", ROUND(100.0 * COUNT(a.user_id) / COUNT(*), 1) AS "%"
FROM p CROSS JOIN (VALUES (1), (3), (7), (14), (30)) v(n)
LEFT JOIN a ON a.user_id = p.user_id AND a.d = p.d0 + n
WHERE p.d0 + n < CURRENT_DATE GROUP BY 1, 2 ORDER BY 1, 2;

\echo '\n=== 4. Воронка первого дня, люди'
WITH :people, f AS (
  SELECT p.cohort, p.user_id, array_agg(DISTINCT e.event::text) AS ev,
    MAX((e.props->>'level')::int) FILTER (WHERE e.event = 'max_cat_level_reached') AS lvl
  FROM p JOIN analytics_events e ON e.user_id = p.user_id AND e.created_at < p.t0 + INTERVAL '24 hours' GROUP BY 1, 2)
SELECT cohort AS "месяц", COUNT(*) AS "зашли",
  COUNT(*) FILTER (WHERE 'tutorial_started' = ANY(ev)) AS "обучение",
  COUNT(*) FILTER (WHERE 'tutorial_completed' = ANY(ev)) AS "прошли",
  COUNT(*) FILTER (WHERE 'tutorial_skipped' = ANY(ev)) AS "пропустили",
  COUNT(*) FILTER (WHERE ev && ARRAY['first_merge', 'merge_manual']) AS "слили",
  COUNT(*) FILTER (WHERE lvl >= 5) AS "ур. 5+", COUNT(*) FILTER (WHERE lvl >= 8) AS "ур. 8+",
  COUNT(*) FILTER (WHERE 'shop_opened' = ANY(ev)) AS "лавка",
  COUNT(*) FILTER (WHERE 'purchase_initiated' = ANY(ev)) AS "начали платить"
FROM f GROUP BY 1 ORDER BY 1;

\echo '\n=== 5. Первая сессия: длина и действия'
WITH s AS (SELECT DISTINCT ON (user_id) user_id, session_id FROM analytics_events WHERE event = 'session_start' ORDER BY user_id, created_at),
x AS (SELECT s.user_id, MIN(e.created_at) AS t0, MAX((e.props->>'duration_seconds')::numeric) FILTER (WHERE e.event = 'session_end') AS sec,
  COUNT(*) FILTER (WHERE e.event = 'merge_manual') AS merges FROM s JOIN analytics_events e USING (user_id, session_id) GROUP BY 1)
SELECT to_char(t0, 'YYYY-MM') AS "месяц", COUNT(*) AS "людей", COUNT(sec) AS "длина известна",
  ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY sec)::numeric) AS "медиана, сек",
  COUNT(*) FILTER (WHERE sec < 30) AS "до 30 сек", COUNT(*) FILTER (WHERE sec BETWEEN 30 AND 180) AS "30-180",
  COUNT(*) FILTER (WHERE sec > 180) AS "дольше", COUNT(*) FILTER (WHERE merges = 0) AS "без слияний",
  percentile_cont(0.5) WITHIN GROUP (ORDER BY merges) AS "медиана слияний"
FROM x GROUP BY 1 ORDER BY 1;

\echo '\n=== 6. Последнее, что сделал ушедший (нет 7 дней)'
WITH :people, l AS (SELECT DISTINCT ON (e.user_id) e.user_id, e.event, e.props->>'reason' AS reason FROM analytics_events e
  WHERE e.event NOT IN ('session_end', 'session_start', 'return_session') ORDER BY e.user_id, e.created_at DESC, e.id DESC)
SELECT COALESCE(l.event, 'ничего') AS "последнее", l.reason AS "причина", COUNT(*) AS "людей"
FROM p LEFT JOIN l USING (user_id) WHERE p.t1 < NOW() - INTERVAL '7 days' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 15;

\echo '\n=== 7. На каком уровне остановились'
WITH :people, l AS (SELECT user_id, MAX((props->>'level')::int) AS lvl FROM analytics_events WHERE event = 'max_cat_level_reached' GROUP BY 1)
SELECT COALESCE(lvl, 1) AS "уровень", COUNT(*) AS "людей", COUNT(*) FILTER (WHERE t1 < NOW() - INTERVAL '7 days') AS "из них ушли"
FROM p LEFT JOIN l USING (user_id) GROUP BY 1 ORDER BY 1;

\echo '\n=== 8. Отказы: чего не хватило'
SELECT props->>'reason' AS "причина", props->>'context' AS "где", COUNT(*) AS "раз", COUNT(DISTINCT user_id) AS "людей"
FROM analytics_events WHERE event = 'action_blocked' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 15;

\echo '\n=== 9. Лавка и предложения: показали, начали платить, заплатили (без тестовых)'
WITH :testers, e AS (SELECT * FROM analytics_events WHERE user_id NOT IN (SELECT user_id FROM testers))
SELECT COALESCE(props->>'pack', '(лавка: ' || (props->>'source') || ')') AS "товар",
  COUNT(DISTINCT user_id) FILTER (WHERE event IN ('offer_shown', 'shop_opened')) AS "видели",
  COUNT(DISTINCT user_id) FILTER (WHERE event = 'purchase_initiated') AS "нажали",
  COUNT(DISTINCT user_id) FILTER (WHERE event = 'iap_purchase_completed') AS "купили"
FROM e WHERE event IN ('offer_shown', 'shop_opened', 'purchase_initiated', 'iap_purchase_completed') GROUP BY 1 ORDER BY 4 DESC, 3 DESC, 2 DESC;

\echo '\n=== 10. Покупатели: сколько покупок на человека (id скрыты)'
WITH :testers
SELECT ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC) AS "№", COUNT(DISTINCT COALESCE(NULLIF(props->>'order_id', ''), id::text)) AS "покупок",
  MIN(created_at)::date AS "первая", MAX(created_at)::date AS "последняя", user_id IN (SELECT user_id FROM testers) AS "тестировщик"
FROM analytics_events WHERE event IN ('iap_purchase_completed', 'iap_starter_tribute', 'iap_edict_bought') GROUP BY user_id ORDER BY 2 DESC LIMIT 20;

\echo '\n=== 11. На что тратят рубины'
SELECT COALESCE(props->>'item', 'соединить') AS "трата", COUNT(*) AS "раз", COUNT(DISTINCT user_id) AS "людей",
  SUM(COALESCE((props->>'rubies')::numeric, (props->>'gems_spent')::numeric)) AS "рубинов"
FROM analytics_events WHERE event IN ('rubies_spent', 'merge_auto_triggered') GROUP BY 1 ORDER BY 4 DESC NULLS LAST;

\echo '\n=== 12. Рубины и монеты на руках по уровням'
SELECT max_cat_level AS "уровень", COUNT(*) AS "людей", percentile_cont(0.5) WITHIN GROUP (ORDER BY gems) AS "рубины, медиана",
  ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY coins / GREATEST(total_cats_bought, 1))::numeric) AS "монет хватит на котов"
FROM users GROUP BY 1 ORDER BY 1;

\echo '\n=== 13. Ролики за всё время'
SELECT to_char(created_at, 'YYYY-MM') AS "месяц", props->>'ad_type' AS "место", COUNT(*) FILTER (WHERE event = 'ad_requested') AS "просили",
  COUNT(*) FILTER (WHERE event = 'ad_shown') AS "показали", COUNT(*) FILTER (WHERE event = 'ad_completed') AS "досмотрели",
  mode() WITHIN GROUP (ORDER BY props->>'error_reason') AS "частый отказ"
FROM analytics_events WHERE event LIKE 'ad\_%' GROUP BY 1, 2 ORDER BY 1, 3 DESC;

\echo '\n=== 14. Возвращаются ли чаще те, кто трогал эти вещи (связь, не причина)'
WITH :people, a AS (SELECT p.user_id, p.t1 > p.t0 + INTERVAL '24 hours' AS back FROM p WHERE p.t0 < NOW() - INTERVAL '48 hours')
SELECT f AS "что сделал в первый день", COUNT(*) AS "людей", COUNT(*) FILTER (WHERE back) AS "вернулись",
  ROUND(100.0 * COUNT(*) FILTER (WHERE back) / COUNT(*), 1) AS "%"
FROM a CROSS JOIN (VALUES ('session_start'), ('merge_manual'), ('fill_all_triggered'), ('merge_auto_triggered'), ('daily_reward_claimed'), ('quest_claimed'),
  ('wheel_spin'), ('minigame_start'), ('offline_bonus_claimed'), ('community_joined'), ('share_triggered'), ('shop_opened')) v(f)
WHERE EXISTS (SELECT 1 FROM analytics_events e JOIN p ON p.user_id = e.user_id
  WHERE e.user_id = a.user_id AND e.event = f AND e.created_at < p.t0 + INTERVAL '24 hours')
GROUP BY 1 ORDER BY 2 DESC;

\echo '\n=== 15. Устройства'
SELECT CASE WHEN props->>'user_agent' ~ 'iPhone|iPad' THEN 'iPhone' WHEN props->>'user_agent' ~ 'Android' THEN 'Android'
  WHEN props->>'user_agent' ~* 'headless|playwright' THEN 'робот' ELSE 'компьютер' END AS "устройство", COUNT(DISTINCT user_id) AS "людей"
FROM analytics_events WHERE event = 'session_start' GROUP BY 1 ORDER BY 2 DESC;

\echo '\n=== 16. Приглашения, прайды, турнир, напоминания'
SELECT (SELECT COUNT(*) FROM referrals) AS "приглашённых", (SELECT COUNT(*) FROM prides) AS "прайдов",
  (SELECT COUNT(*) FROM pride_members) AS "в прайдах", (SELECT COUNT(DISTINCT user_key) FROM weekly_scores) AS "в турнире",
  (SELECT COUNT(*) FROM reminders WHERE enabled) AS "включили напоминания", (SELECT COALESCE(SUM(total), 0) FROM reminders) AS "отправлено";

\echo '\n=== 17. Вход новичков: открыл, загрузилось, тронул, соединил (с выкатки этих событий)'
WITH since AS (SELECT MIN(created_at) AS t FROM analytics_events WHERE event = 'game_loaded'),
fresh AS (SELECT user_id FROM analytics_events WHERE user_id IS NOT NULL GROUP BY user_id HAVING MIN(created_at) >= (SELECT t FROM since))
SELECT COUNT(DISTINCT user_id) AS "открыли", COUNT(DISTINCT user_id) FILTER (WHERE event = 'game_loaded') AS "загрузилось",
  COUNT(DISTINCT user_id) FILTER (WHERE event = 'first_touch') AS "тронули экран",
  COUNT(DISTINCT user_id) FILTER (WHERE event = 'first_merge') AS "соединили",
  COUNT(DISTINCT user_id) FILTER (WHERE event = 'load_failed') AS "не загрузилось"
FROM analytics_events WHERE user_id IN (SELECT user_id FROM fresh);

\echo '\n=== 18. Сколько грузится игра, секунд'
SELECT ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY (props->>'load_ms')::numeric) / 1000)::numeric, 1) AS "у половины быстрее",
  ROUND((percentile_cont(0.9) WITHIN GROUP (ORDER BY (props->>'load_ms')::numeric) / 1000)::numeric, 1) AS "у девяти из десяти быстрее"
FROM analytics_events WHERE event = 'game_loaded';

\echo '\n=== 19. Ошибки у игроков'
SELECT event AS "что", props->>'message' AS "текст", COUNT(DISTINCT user_id) AS "людей", COUNT(*) AS "раз"
FROM analytics_events WHERE event IN ('client_error', 'load_failed') GROUP BY 1, 2 ORDER BY 3 DESC, 4 DESC LIMIT 20;
