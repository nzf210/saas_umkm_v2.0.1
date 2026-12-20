-- Fungsi API: statistik, konteks untuk AI, dan ringkasan.

create or replace function umkm.api_stats(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_days integer;
  v_hours integer;
  v_since timestamptz;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  if nullif(payload ->> 'window_hours', '') is not null then
    v_hours := least(greatest((payload ->> 'window_hours')::integer, 1), 2160);
    v_days := greatest(ceil(v_hours / 24.0)::integer, 1);
    v_since := now() - make_interval(hours => v_hours);
  else
    v_days := least(greatest(coalesce((payload ->> 'window_days')::integer, 1), 1), 90);
    v_hours := v_days * 24;
    v_since := now() - make_interval(days => v_days);
  end if;

  return jsonb_build_object(
    'ok', true,
    'window_days', v_days,
    'window_hours', v_hours,
    'window_since', v_since,
    'generated_at', now(),
    'project', (select to_jsonb(p) from umkm.projects p where p.id = v_pid),

    'tasks_by_status', (
      select coalesce(jsonb_object_agg(status, cnt), '{}'::jsonb)
      from (
        select status, count(*) as cnt
        from umkm.tasks
        where project_id = v_pid
        group by status
      ) s
    ),

    'phases', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'seq', ph.seq,
          'title', ph.title,
          'goal', ph.goal,
          'status', ph.status,
          'progress', ph.progress,
          'tasks_total', (select count(*) from umkm.tasks t where t.phase_id = ph.id),
          'tasks_done', (select count(*) from umkm.tasks t where t.phase_id = ph.id and t.status = 'done'),
          'tasks_blocked', (select count(*) from umkm.tasks t where t.phase_id = ph.id and t.status = 'blocked')
        )
        order by ph.seq
      )
      from umkm.phases ph
      where ph.project_id = v_pid
    ), '[]'::jsonb),

    'done_in_window', coalesce((
      select jsonb_agg(
        jsonb_build_object('key', t.key, 'title', t.title, 'updated_at', t.updated_at)
        order by t.updated_at desc
      )
      from umkm.tasks t
      where t.project_id = v_pid
        and t.status = 'done'
        and t.updated_at >= v_since
    ), '[]'::jsonb),

    'in_progress', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', t.key,
          'title', t.title,
          'priority', t.priority,
          'phase_seq', ph.seq,
          'updated_at', t.updated_at
        )
        order by t.priority, t.id
      )
      from umkm.tasks t
      left join umkm.phases ph on ph.id = t.phase_id
      where t.project_id = v_pid and t.status in ('in_progress', 'review')
    ), '[]'::jsonb),

    'blocked', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', t.key,
          'title', t.title,
          'priority', t.priority,
          'updated_at', t.updated_at,
          'result', t.result
        )
        order by t.updated_at asc
      )
      from umkm.tasks t
      where t.project_id = v_pid and t.status = 'blocked'
    ), '[]'::jsonb),

    'next_tasks', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', x.key,
          'title', x.title,
          'priority', x.priority,
          'status', x.status,
          'phase_seq', x.phase_seq
        )
        order by x.priority, x.id
      )
      from (
        select t.key, t.title, t.priority, t.status, t.id, ph.seq as phase_seq
        from umkm.tasks t
        left join umkm.phases ph on ph.id = t.phase_id
        where t.project_id = v_pid
          and t.status in ('ready', 'backlog', 'in_progress')
        order by t.priority, t.id
        limit 5
      ) x
    ), '[]'::jsonb),

    'recent_memories', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'kind', m.kind,
          'title', m.title,
          'excerpt', left(m.content, 400),
          'created_at', m.created_at
        )
        order by m.created_at desc
      )
      from (
        select * from umkm.memories
        where project_id = v_pid
        order by created_at desc
        limit 10
      ) m
    ), '[]'::jsonb),

    'last_standup', (
      select left(m.content, 1500)
      from umkm.memories m
      where m.project_id = v_pid and m.kind = 'standup'
      order by m.created_at desc
      limit 1
    ),

    'last_retro', (
      select left(m.content, 1500)
      from umkm.memories m
      where m.project_id = v_pid and m.kind = 'retro'
      order by m.created_at desc
      limit 1
    )
  );
end;
$$;

create or replace function umkm.api_context(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_task jsonb;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  select to_jsonb(t) || jsonb_build_object(
    'phase_title', ph.title,
    'phase_seq', ph.seq,
    'phase_goal', ph.goal
  )
  into v_task
  from umkm.tasks t
  left join umkm.phases ph on ph.id = t.phase_id
  where t.project_id = v_pid
    and t.status in ('in_progress', 'ready', 'backlog')
  order by
    case t.status when 'in_progress' then 0 when 'ready' then 1 else 2 end,
    t.priority asc,
    t.id asc
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'project', (select to_jsonb(p) from umkm.projects p where p.id = v_pid),
    'next_task', coalesce(v_task, 'null'::jsonb),

    'phases', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'seq', ph.seq,
          'title', ph.title,
          'goal', ph.goal,
          'status', ph.status,
          'progress', ph.progress,
          'tasks_total', (select count(*) from umkm.tasks t where t.phase_id = ph.id),
          'tasks_done', (select count(*) from umkm.tasks t where t.phase_id = ph.id and t.status = 'done')
        )
        order by ph.seq
      )
      from umkm.phases ph
      where ph.project_id = v_pid
    ), '[]'::jsonb),

    'recent_memories', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'kind', m.kind,
          'title', m.title,
          'excerpt', left(m.content, 600),
          'created_at', m.created_at
        )
        order by m.created_at desc
      )
      from (
        select * from umkm.memories
        where project_id = v_pid
        order by created_at desc
        limit 8
      ) m
    ), '[]'::jsonb),

    'decisions', coalesce((
      select jsonb_agg(
        jsonb_build_object('title', m.title, 'content', left(m.content, 600), 'created_at', m.created_at)
        order by m.created_at desc
      )
      from (
        select * from umkm.memories
        where project_id = v_pid and kind = 'decision'
        order by created_at desc
        limit 5
      ) m
    ), '[]'::jsonb),

    'documents', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'path', d.path,
          'title', d.title,
          'chars', length(d.content),
          'updated_at', d.updated_at
        )
        order by d.path
      )
      from umkm.documents d
      where d.project_id = v_pid
    ), '[]'::jsonb)
  );
end;
$$;
