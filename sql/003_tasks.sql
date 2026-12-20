-- Fungsi API: task, fase, roadmap.

create or replace function umkm.api_create_task(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_id bigint;
  v_key text;
  v_phase bigint;
  v_created boolean := false;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  v_key := coalesce(
    nullif(payload ->> 'key', ''),
    'TASK-' || nextval('umkm.task_key_seq')
  );

  if nullif(payload ->> 'phase_id', '') is not null then
    v_phase := (payload ->> 'phase_id')::bigint;
  elsif nullif(payload ->> 'phase_seq', '') is not null then
    select id into v_phase
    from umkm.phases
    where project_id = v_pid and seq = (payload ->> 'phase_seq')::integer;
  end if;

  insert into umkm.tasks (
    project_id, phase_id, key, title, description, type, priority, status,
    estimate_hours, assignee, acceptance_criteria
  )
  values (
    v_pid,
    v_phase,
    v_key,
    coalesce(nullif(payload ->> 'title', ''), v_key),
    payload ->> 'description',
    coalesce(nullif(payload ->> 'type', ''), 'feature'),
    least(greatest(coalesce((payload ->> 'priority')::integer, 3), 1), 5),
    coalesce(nullif(payload ->> 'status', ''), 'backlog'),
    nullif(payload ->> 'estimate_hours', '')::numeric,
    payload ->> 'assignee',
    coalesce(payload -> 'acceptance_criteria', '[]'::jsonb)
  )
  on conflict (project_id, key) do nothing
  returning id into v_id;

  if v_id is not null then
    v_created := true;
  else
    select id into v_id
    from umkm.tasks
    where project_id = v_pid and key = v_key;
  end if;

  return jsonb_build_object(
    'ok', true,
    'created', v_created,
    'task', (select to_jsonb(t) from umkm.tasks t where t.id = v_id)
  );
end;
$$;

create or replace function umkm.api_update_task(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_task umkm.tasks;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  select * into v_task
  from umkm.tasks
  where project_id = v_pid
    and (
      (nullif(payload ->> 'key', '') is not null and key = payload ->> 'key')
      or (nullif(payload ->> 'id', '') is not null and id = (payload ->> 'id')::bigint)
    )
  limit 1;

  if v_task.id is null then
    return jsonb_build_object('ok', false, 'error', 'task_not_found', 'key', payload ->> 'key');
  end if;

  update umkm.tasks
  set title = coalesce(nullif(payload ->> 'title', ''), title),
      description = coalesce(payload ->> 'description', description),
      status = coalesce(nullif(payload ->> 'status', ''), status),
      priority = coalesce((payload ->> 'priority')::integer, priority),
      assignee = coalesce(payload ->> 'assignee', assignee),
      estimate_hours = coalesce(nullif(payload ->> 'estimate_hours', '')::numeric, estimate_hours),
      acceptance_criteria = coalesce(payload -> 'acceptance_criteria', acceptance_criteria),
      result = case when payload -> 'result' is not null then payload -> 'result' else result end,
      updated_at = now()
  where id = v_task.id
  returning * into v_task;

  if v_task.phase_id is not null then
    update umkm.phases ph
    set progress = sub.pct,
        status = case
          when sub.pct = 100 then 'done'
          when sub.pct > 0 then 'active'
          else ph.status
        end
    from (
      select round(
        100.0 * count(*) filter (where t.status = 'done') / greatest(count(*), 1)
      )::integer as pct
      from umkm.tasks t
      where t.phase_id = v_task.phase_id
        and t.status <> 'cancelled'
    ) sub
    where ph.id = v_task.phase_id;
  end if;

  update umkm.projects set updated_at = now() where id = v_pid;

  insert into umkm.events (project_id, type, payload)
  values (
    v_pid,
    'task.updated',
    jsonb_build_object('key', v_task.key, 'status', v_task.status)
  );

  return jsonb_build_object(
    'ok', true,
    'task', to_jsonb(v_task),
    'phase', (select to_jsonb(ph) from umkm.phases ph where ph.id = v_task.phase_id)
  );
end;
$$;

create or replace function umkm.api_next_task(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_task jsonb;
  v_counts jsonb;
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

  select coalesce(jsonb_object_agg(status, cnt), '{}'::jsonb)
  into v_counts
  from (
    select status, count(*) as cnt
    from umkm.tasks
    where project_id = v_pid and status not in ('done', 'cancelled')
    group by status
  ) s;

  return jsonb_build_object(
    'ok', true,
    'task', coalesce(v_task, 'null'::jsonb),
    'open_counts', v_counts
  );
end;
$$;

create or replace function umkm.api_list_tasks(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_limit integer;
  v_statuses text[];
  v_items jsonb;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  v_limit := least(greatest(coalesce((payload ->> 'limit')::integer, 50), 1), 200);

  if jsonb_typeof(payload -> 'statuses') = 'array' then
    select coalesce(array_agg(value), '{}'::text[])
    into v_statuses
    from jsonb_array_elements_text(payload -> 'statuses') as t(value);
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.priority, x.id), '[]'::jsonb)
  into v_items
  from (
    select t.*, ph.seq as phase_seq, ph.title as phase_title
    from umkm.tasks t
    left join umkm.phases ph on ph.id = t.phase_id
    where t.project_id = v_pid
      and (v_statuses is null or t.status = any (v_statuses))
      and (
        nullif(payload ->> 'phase_seq', '') is null
        or ph.seq = (payload ->> 'phase_seq')::integer
      )
    order by t.priority asc, t.id asc
    limit v_limit
  ) x;

  return jsonb_build_object('ok', true, 'items', v_items);
end;
$$;

create or replace function umkm.api_update_phase(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_phase umkm.phases;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  select * into v_phase
  from umkm.phases
  where project_id = v_pid
    and (
      (nullif(payload ->> 'id', '') is not null and id = (payload ->> 'id')::bigint)
      or (nullif(payload ->> 'phase_seq', '') is not null and seq = (payload ->> 'phase_seq')::integer)
    )
  limit 1;

  if v_phase.id is null then
    return jsonb_build_object('ok', false, 'error', 'phase_not_found', 'phase_seq', payload ->> 'phase_seq');
  end if;

  update umkm.phases
  set title = coalesce(nullif(payload ->> 'title', ''), title),
      goal = coalesce(payload ->> 'goal', goal),
      status = coalesce(nullif(payload ->> 'status', ''), status),
      progress = coalesce((payload ->> 'progress')::integer, progress),
      starts_on = coalesce((payload ->> 'starts_on')::date, starts_on),
      ends_on = coalesce((payload ->> 'ends_on')::date, ends_on)
  where id = v_phase.id
  returning * into v_phase;

  return jsonb_build_object('ok', true, 'phase', to_jsonb(v_phase));
end;
$$;

create or replace function umkm.api_roadmap(payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_pid uuid;
  v_result jsonb;
begin
  v_pid := umkm.ensure_project(
    coalesce(nullif(payload ->> 'project', ''), 'saas-umkm'),
    payload ->> 'project_name'
  );

  select jsonb_build_object(
    'ok', true,
    'project', (select to_jsonb(p) from umkm.projects p where p.id = v_pid),
    'phases', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', ph.id,
          'seq', ph.seq,
          'title', ph.title,
          'goal', ph.goal,
          'status', ph.status,
          'progress', ph.progress,
          'starts_on', ph.starts_on,
          'ends_on', ph.ends_on,
          'tasks', coalesce((
            select jsonb_agg(to_jsonb(t) order by t.priority, t.id)
            from umkm.tasks t
            where t.phase_id = ph.id
          ), '[]'::jsonb)
        )
        order by ph.seq
      )
      from umkm.phases ph
      where ph.project_id = v_pid
    ), '[]'::jsonb),
    'stats', (
      select jsonb_build_object(
        'tasks_total', count(*),
        'tasks_done', count(*) filter (where status = 'done'),
        'tasks_blocked', count(*) filter (where status = 'blocked'),
        'tasks_active', count(*) filter (where status in ('in_progress', 'review'))
      )
      from umkm.tasks
      where project_id = v_pid
    )
  )
  into v_result;

  return v_result;
end;
$$;
