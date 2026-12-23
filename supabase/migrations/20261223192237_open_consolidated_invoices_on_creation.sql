-- Keep creation and the customer notes wrapper in sync without changing grants.
do $migration$
declare
  fn regprocedure;
  definition text;
  old_fragment text;
  new_fragment text;
begin
  for fn, old_fragment, new_fragment in
    select * from (values
      ('public.create_contractor_consolidated_invoice(uuid,uuid[],date,date)'::regprocedure,
       $a$'Consolidated completed services', 'Draft', p_issue_date$a$,
       $a$'Consolidated completed services', 'Open', p_issue_date$a$),
      ('public.create_contractor_consolidated_invoice(uuid,uuid[],date,date,text)'::regprocedure,
       $a$and status = 'Draft';$a$,
       $a$and status = 'Open';$a$)
    ) as changes(proc, previous, replacement)
  loop
    definition := pg_get_functiondef(fn);
    if strpos(definition,new_fragment)>0 then continue; end if;
    if strpos(definition,old_fragment)=0 then
      raise exception 'Unexpected invoice function definition for %',fn;
    end if;
    execute replace(definition,old_fragment,new_fragment);
  end loop;
end;
$migration$;
