-- Run in your private Supabase SQL Editor (project owner only).
-- One row per Kyiv-local date. Daily browser counts are approximate, not people.
with days as (
  select generate_series(
    (now() at time zone 'Europe/Kyiv')::date - 29,
    (now() at time zone 'Europe/Kyiv')::date,
    interval '1 day'
  )::date as d
),
pages as (
  select visit_date,
    sum(pageviews) filter (where page='home') as home,
    sum(pageviews) filter (where page='history') as history,
    sum(pageviews) filter (where page='community') as community,
    sum(pageviews) filter (where page='chat') as chat,
    sum(pageviews) filter (where page='library') as library,
    sum(pageviews) filter (where page='market') as market,
    sum(pageviews) filter (where page='education') as education,
    sum(pageviews) filter (where page='projects') as projects,
    sum(pageviews) filter (where page='events') as events
  from orynin_private.analytics_pages
  group by visit_date
)
select days.d as "Дата",
  coalesce(a.unique_browsers,0) as "Браузери за день",
  coalesce(a.pageviews,0) as "Перегляди за день",
  coalesce(p.home,0) as "Головна",coalesce(p.history,0) as "Історія",
  coalesce(p.library,0) as "Бібліотека",coalesce(p.community,0) as "Спільнота",
  coalesce(p.chat,0) as "Чат",coalesce(p.market,0) as "Ринок",
  coalesce(p.education,0) as "Освіта",coalesce(p.projects,0) as "Ініціативи",
  coalesce(p.events,0) as "Події"
from days
left join orynin_private.analytics_daily a on a.visit_date=days.d
left join pages p on p.visit_date=days.d
order by days.d desc;
